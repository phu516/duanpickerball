package com.pickleball.elo;

import com.pickleball.common.exception.BusinessException;
import java.sql.Statement;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Service
public class MatchRoomService {
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final MatchChatUpdates updates;

    public MatchRoomService(JdbcTemplate jdbc, PlatformTransactionManager manager, MatchChatUpdates updates) {
        this.jdbc = jdbc;
        this.transactions = new TransactionTemplate(manager);
        this.updates = updates;
    }

    public SseEmitter subscribe(long matchId, String username) {
        member(matchId, username);
        return updates.subscribe(matchId);
    }

    @Transactional(readOnly = true)
    public Room room(long matchId, String username, long afterId, Long beforeId) {
        if (afterId < 0 || beforeId != null && (beforeId < 1 || afterId != 0)) {
            throw error(HttpStatus.BAD_REQUEST, "INVALID_CHAT_CURSOR", "Mốc tải tin nhắn không hợp lệ.");
        }
        Membership viewer = member(matchId, username);
        var participants = jdbc.query("""
                select p.id, p.full_name, mp.team, p.rating, p.games_played,
                       coalesce(p.doubles_rating,p.rating), p.doubles_games_played, p.deleted_at,
                       coalesce(nullif(u.phone,''),p.phone) as phone
                from elo_match_players mp join elo_players p on p.id=mp.player_id
                left join users u on u.elo_player_id=p.id and u.enabled=true and u.role='PLAYER'
                where mp.match_id=? order by mp.team,p.id
                """, (rs, row) -> new Participant(rs.getLong(1), rs.getString(2), rs.getString(3),
                rs.getInt(4), rs.getInt(5), rs.getInt(6), rs.getInt(7),
                rs.getTimestamp(8) == null ? rs.getString("phone") : null), matchId);
        boolean forward = afterId > 0;
        String condition = beforeId != null ? " and msg.id < ?" : forward ? " and msg.id > ?" : "";
        String order = forward ? " asc" : " desc";
        var arguments = new ArrayList<Object>();
        arguments.add(matchId);
        if (beforeId != null) arguments.add(beforeId);
        else if (forward) arguments.add(afterId);
        List<Message> messages = new ArrayList<>(jdbc.query(messageSql() + condition
                + " order by msg.id" + order + " limit 51", this::messageRow, arguments.toArray()));
        boolean hasMore = messages.size() > 50;
        if (hasMore) messages.removeLast();
        if (!forward) Collections.reverse(messages);
        return new Room(matchId, viewer.playerId(), viewer.mode(), viewer.status(),
                !"READY".equals(viewer.status()), participants, messages, hasMore);
    }

    public Message send(long matchId, String username, SendMessage request) {
        if (request == null || request.content() == null || request.content().isBlank()
                || request.content().length() > 2000 || request.content().indexOf('\0') >= 0) {
            throw error(HttpStatus.BAD_REQUEST, "INVALID_CHAT_MESSAGE", "Tin nhắn cần có nội dung, tối đa 2.000 ký tự.");
        }
        String clientId;
        try { clientId = UUID.fromString(request.clientMessageId()).toString(); }
        catch (IllegalArgumentException | NullPointerException exception) {
            throw error(HttpStatus.BAD_REQUEST, "INVALID_CHAT_MESSAGE_ID", "Mã gửi tin nhắn không hợp lệ.");
        }
        String content = request.content().strip();
        return transactions.execute(transaction -> {
            // Serialize only this room, independently of the global matchmaking queue.
            // Completion/cancellation updates the same row, so a closed match cannot accept new messages.
            // Take the lock before any snapshot read so concurrent retries see the committed first message.
            String status = jdbc.query("select status from elo_matches where id=? for update",
                    rs -> rs.next() ? rs.getString(1) : null, matchId);
            Membership viewer = member(matchId, username);
            var previous = jdbc.query(messageSql()
                    + " and msg.sender_account_id=? and msg.client_message_id=?",
                    this::messageRow, matchId, viewer.accountId(), clientId);
            if (!previous.isEmpty()) {
                if (!previous.getFirst().content().equals(content))
                    throw error(HttpStatus.CONFLICT, "CHAT_MESSAGE_CHANGED", "Mã gửi này đã dùng cho nội dung khác.");
                return previous.getFirst();
            }
            if (!"READY".equals(status))
                throw error(HttpStatus.CONFLICT, "MATCH_CHAT_CLOSED", "Trận đã kết thúc. Bạn có thể xem lại tin nhắn.");
            var key = new GeneratedKeyHolder();
            jdbc.update(connection -> {
                var statement = connection.prepareStatement("""
                        insert into elo_match_messages(match_id,sender_player_id,sender_account_id,
                        client_message_id,content,created_at) values(?,?,?,?,?,?)
                        """, Statement.RETURN_GENERATED_KEYS);
                statement.setLong(1, matchId);
                statement.setLong(2, viewer.playerId());
                statement.setLong(3, viewer.accountId());
                statement.setString(4, clientId);
                statement.setString(5, content);
                statement.setObject(6, LocalDateTime.now(ZoneOffset.UTC));
                return statement;
            }, key);
            Message message = jdbc.queryForObject(messageSql() + " and msg.id=?", this::messageRow, matchId, key.getKey());
            // Never announce a message before its transaction has committed.
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { updates.changed(matchId); }
            });
            return message;
        });
    }

    private Membership member(long matchId, String username) {
        if (username == null || username.isBlank())
            throw error(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED", "Vui lòng đăng nhập để mở phòng trận.");
        // TiDB rejects subqueries inside JOIN ... ON. Keep the ownership EXISTS in WHERE.
        var viewers = jdbc.query("""
                select u.id,mp.player_id,m.mode,m.status
                from users u join elo_match_players mp on mp.match_id=?
                join elo_matches m on m.id=mp.match_id
                join elo_players p on p.id=mp.player_id and p.deleted_at is null
                where u.username=? and u.role='PLAYER' and u.enabled=true
                  and (mp.player_id=u.elo_player_id or exists
                       (select 1 from elo_queue q where q.match_id=mp.match_id
                        and q.player_id=mp.player_id and q.account_id=u.id))
                """, (rs, row) -> new Membership(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getString(4)),
                matchId, username);
        if (viewers.size() != 1)
            throw error(HttpStatus.FORBIDDEN, "MATCH_ROOM_FORBIDDEN", "Bạn không thuộc trận đấu này.");
        return viewers.getFirst();
    }

    private String messageSql() {
        return """
                select msg.id,msg.sender_player_id,p.full_name,mp.team,msg.content,msg.created_at,msg.client_message_id
                from elo_match_messages msg join elo_players p on p.id=msg.sender_player_id
                join elo_match_players mp on mp.match_id=msg.match_id and mp.player_id=msg.sender_player_id
                where msg.match_id=?
                """;
    }

    private Message messageRow(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
        return new Message(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getTimestamp(6).toLocalDateTime().atOffset(ZoneOffset.UTC), rs.getString(7));
    }

    private BusinessException error(HttpStatus status, String code, String message) {
        return new BusinessException(status, code, message);
    }

    private record Membership(long accountId, long playerId, String mode, String status) {}
    public record SendMessage(String clientMessageId, String content) {}
    public record Participant(long playerId, String fullName, String team, int rating, int gamesPlayed,
                              int doublesRating, int doublesGamesPlayed, String phone) {}
    public record Message(long id, long playerId, String fullName, String team, String content,
                          OffsetDateTime createdAt, String clientMessageId) {}
    public record Room(long matchId, long playerId, String mode, String status, boolean readOnly,
                       List<Participant> members, List<Message> messages, boolean hasMore) {}
}
