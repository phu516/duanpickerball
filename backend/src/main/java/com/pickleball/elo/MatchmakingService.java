package com.pickleball.elo;

import com.pickleball.common.exception.BusinessException;
import java.sql.Statement;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class MatchmakingService {
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    public MatchmakingService(JdbcTemplate jdbc, PlatformTransactionManager manager) {
        this.jdbc = jdbc;
        this.transactions = new TransactionTemplate(manager);
    }

    // A database lock coordinates all application instances, including score and erasure operations.
    public <T> T locked(Supplier<T> action) {
        return transactions.execute(status -> {
            jdbc.queryForObject("select id from elo_queue_lock where id=1 for update", Integer.class);
            return action.get();
        });
    }

    public State join(long playerId, long accountId, String mode) {
        if (!List.of("SINGLES", "DOUBLES").contains(mode)) throw new IllegalArgumentException("Chọn đánh đơn hoặc đánh đôi.");
        return locked(() -> {
            cleanup();
            if (jdbc.queryForObject("select count(*) from elo_players where id=? and deleted_at is null", Integer.class, playerId) != 1)
                throw error("ELO_PLAYER_NOT_FOUND", "Hồ sơ Elo không còn hoạt động.");
            var existing = jdbc.queryForList("select id,mode,status from elo_queue where active_player_id=?", playerId);
            if (!existing.isEmpty()) {
                var previous = existing.getFirst();
                if (!mode.equals(previous.get("mode"))) throw error("ALREADY_QUEUED", "Hãy hủy lượt tìm trận hiện tại trước khi đổi chế độ.");
                return state(previous.get("id").toString(), accountId);
            }
            if (jdbc.queryForObject("select count(*) from elo_match_players p join elo_matches m on m.id=p.match_id where p.player_id=? and m.status='READY'", Integer.class, playerId) > 0)
                throw error("MATCH_IN_PROGRESS", "Bạn đang có trận chờ kết quả. Hãy báo admin hoàn tất trận trước.");
            if (mode.equals("DOUBLES")) jdbc.update("update elo_players set doubles_rating=rating where id=? and doubles_rating is null", playerId);
            String id = UUID.randomUUID().toString();
            jdbc.update("insert into elo_queue(id,player_id,account_id,active_player_id,mode,status,created_ms) values(?,?,?,?,?,'WAITING',?)",
                    id, playerId, accountId, playerId, mode, System.currentTimeMillis());
            propose();
            return state(id, accountId);
        });
    }

    public State poll(String id, long accountId) {
        return locked(() -> { owned(id, accountId); cleanup(); propose(); return state(id, accountId); });
    }

    public State accept(String id, long accountId, String groupId) {
        return locked(() -> {
            owned(id, accountId);
            cleanup();
            Entry entry = owned(id, accountId);
            if (entry.status.equals("READY") || entry.status.equals("EXPIRED") || entry.status.equals("WAITING")) return state(id, accountId);
            if (!entry.status.equals("PROPOSED")) throw error("NOT_PAIRED", "Lượt tìm trận không còn hoạt động.");
            if ((entry.mode.equals("DOUBLES") || groupId != null) && !Objects.equals(entry.groupId, groupId))
                throw error("PROPOSAL_CHANGED", "Nhóm ghép trận đã thay đổi. Vui lòng kiểm tra lại đội hình.");
            jdbc.update("update elo_queue set accepted=true where id=?", id);
            List<Entry> group = group(entry.groupId);
            if (group.stream().allMatch(Entry::accepted)) {
                List<Long> a = group.stream().filter(e -> "A".equals(e.team)).map(Entry::playerId).toList();
                List<Long> b = group.stream().filter(e -> "B".equals(e.team)).map(Entry::playerId).toList();
                long match = createMatch(entry.mode, a, b);
                jdbc.update("update elo_queue set status='READY',match_id=? where group_id=?", match, entry.groupId);
            }
            return state(id, accountId);
        });
    }

    public void cancel(String id, long accountId) {
        locked(() -> {
            cleanup();
            Entry entry = owned(id, accountId);
            if (entry.status.equals("READY")) throw error("MATCH_IN_PROGRESS", "Trận đã được tạo. Hãy liên hệ admin.");
            if (!List.of("WAITING", "PROPOSED").contains(entry.status)) return null;
            release(entry.groupId, false);
            jdbc.update("update elo_queue set status='CANCELLED',active_player_id=null,group_id=null,team=null,accepted=false,deadline_ms=0 where id=?", id);
            propose();
            return null;
        });
    }

    public void erase(long playerId) {
        for (Entry entry : entries("select * from elo_queue where active_player_id=?", playerId)) release(entry.groupId, false);
        jdbc.update("update elo_matches set status='CANCELLED' where status='READY' and id in (select match_id from elo_match_players where player_id=?)", playerId);
        jdbc.update("update elo_queue set status='CANCELLED',active_player_id=null where player_id=? or match_id in (select id from elo_matches where status='CANCELLED')", playerId);
    }

    public long createMatch(String mode, List<Long> a, List<Long> b) {
        var key = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            var statement = connection.prepareStatement("insert into elo_matches(player_a_id,player_b_id,mode,status,created_at) values(?,?,?,'READY',?)", Statement.RETURN_GENERATED_KEYS);
            statement.setLong(1, a.getFirst()); statement.setLong(2, b.getFirst()); statement.setString(3, mode);
            statement.setObject(4, LocalDateTime.now(ZoneOffset.UTC));
            return statement;
        }, key);
        long id = Objects.requireNonNull(key.getKey()).longValue();
        for (long player : a) jdbc.update("insert into elo_match_players(match_id,player_id,team) values(?,?,'A')", id, player);
        for (long player : b) jdbc.update("insert into elo_match_players(match_id,player_id,team) values(?,?,'B')", id, player);
        return id;
    }

    public void complete(long matchId) {
        jdbc.update("update elo_queue set status='COMPLETED',active_player_id=null where match_id=?", matchId);
    }

    private void cleanup() {
        long now = System.currentTimeMillis();
        var expiredGroups = jdbc.queryForList("select distinct group_id from elo_queue where status='PROPOSED' and deadline_ms<=?", String.class, now);
        for (String group : expiredGroups) release(group, true);
        jdbc.update("update elo_queue set status='EXPIRED',active_player_id=null where status='WAITING' and created_ms<=?", now - 600_000);
        jdbc.update("update elo_queue set status='COMPLETED',active_player_id=null where match_id in (select id from elo_matches where status='COMPLETED')");
        jdbc.update("update elo_queue set status='CANCELLED',active_player_id=null where match_id in (select id from elo_matches where status='CANCELLED')");
    }

    private void release(String groupId, boolean timeout) {
        if (groupId == null) return;
        for (Entry entry : group(groupId)) {
            if (!entry.status.equals("PROPOSED")) continue;
            boolean expire = timeout && !entry.accepted;
            jdbc.update("update elo_queue set status=?,active_player_id=?,group_id=null,team=null,accepted=false,deadline_ms=0 where id=?",
                    expire ? "EXPIRED" : "WAITING", expire ? null : entry.playerId, entry.id);
        }
    }

    private void propose() {
        for (String mode : List.of("SINGLES", "DOUBLES")) {
            var waiting = new ArrayList<>(entries("select q.* from elo_queue q join elo_players p on p.id=q.player_id where q.status='WAITING' and q.mode=? and p.deleted_at is null order by q.created_ms,q.id", mode));
            Map<Long, Integer> ratings = new HashMap<>();
            for (Entry entry : waiting) ratings.put(entry.playerId, jdbc.queryForObject("select " + (mode.equals("DOUBLES") ? "coalesce(doubles_rating,rating)" : "rating") + " from elo_players where id=?", Integer.class, entry.playerId));
            int size = mode.equals("DOUBLES") ? 4 : 2;
            while (waiting.size() >= size) {
                List<Entry> selected = null;
                // For the oldest eligible player, consider each possible 100-point rating window containing them.
                for (Entry anchor : waiting) {
                    int rating = ratings.get(anchor.playerId);
                    for (int lower : waiting.stream().map(e -> ratings.get(e.playerId)).filter(r -> r <= rating && rating-r <= 100).distinct().sorted().toList()) {
                        var candidates = waiting.stream().filter(e -> !e.id.equals(anchor.id) && ratings.get(e.playerId)>=lower && ratings.get(e.playerId)<=lower+100).limit(size-1).toList();
                        if (candidates.size() == size-1) { selected = new ArrayList<>(); selected.add(anchor); selected.addAll(candidates); break; }
                    }
                    if (selected != null) break;
                }
                if (selected == null) break;
                String groupId = UUID.randomUUID().toString();
                long deadline = System.currentTimeMillis()+30_000;
                Set<String> teamA = new HashSet<>(); teamA.add(selected.getFirst().id);
                if (size == 4) {
                    int best = Integer.MAX_VALUE, partner = 1;
                    int total = selected.stream().mapToInt(e -> ratings.get(e.playerId)).sum();
                    for (int i=1; i<4; i++) {
                        int difference = Math.abs(2*(ratings.get(selected.getFirst().playerId)+ratings.get(selected.get(i).playerId))-total);
                        if (difference < best) { best=difference; partner=i; }
                    }
                    teamA.add(selected.get(partner).id);
                }
                for (Entry entry : selected) jdbc.update("update elo_queue set status='PROPOSED',group_id=?,team=?,accepted=false,deadline_ms=? where id=?", groupId, teamA.contains(entry.id)?"A":"B", deadline, entry.id);
                waiting.removeAll(selected);
            }
        }
    }

    private Entry owned(String id, long accountId) {
        var entries = entries("select * from elo_queue where id=?", id);
        if (entries.isEmpty()) throw new BusinessException(HttpStatus.NOT_FOUND,"QUEUE_EXPIRED","Lượt tìm trận đã hết hạn.");
        Entry entry = entries.getFirst();
        if (entry.accountId != accountId) throw new BusinessException(HttpStatus.FORBIDDEN,"QUEUE_FORBIDDEN","Bạn không có quyền thao tác lượt tìm trận này.");
        return entry;
    }
    private List<Entry> group(String id) { return entries("select * from elo_queue where group_id=? order by team,created_ms,id", id); }
    private List<Entry> entries(String sql, Object... args) {
        return jdbc.query(sql, (rs,n) -> new Entry(rs.getString("id"),rs.getLong("player_id"),rs.getLong("account_id"),rs.getString("mode"),rs.getString("status"),rs.getString("group_id"),rs.getString("team"),rs.getBoolean("accepted"),rs.getLong("deadline_ms"),(Long)rs.getObject("match_id")), args);
    }
    private State state(String id, long accountId) {
        Entry entry = owned(id, accountId);
        List<Member> members = entry.groupId == null ? List.of() : group(entry.groupId).stream().map(e -> jdbc.queryForObject("select full_name,rating,coalesce(doubles_rating,rating) from elo_players where id=?", (rs,n) -> new Member(e.playerId, rs.getString(1), entry.mode.equals("DOUBLES")?rs.getInt(3):rs.getInt(2),e.team,e.accepted), e.playerId)).toList();
        return new State(entry.id,entry.playerId,entry.mode,entry.status,members,entry.accepted,entry.deadline,entry.matchId,entry.groupId);
    }
    private BusinessException error(String code, String message) { return new BusinessException(HttpStatus.CONFLICT,code,message); }
    private record Entry(String id,long playerId,long accountId,String mode,String status,String groupId,String team,boolean accepted,long deadline,Long matchId) {}
    public record Member(long playerId,String fullName,int rating,String team,boolean accepted) {}
    public record State(String ticketId,long playerId,String mode,String status,List<Member> members,boolean accepted,long deadline,Long matchId,String groupId) {}
}
