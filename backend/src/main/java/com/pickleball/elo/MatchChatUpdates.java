package com.pickleball.elo;

import java.io.IOException;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Service
public class MatchChatUpdates {
    private final JdbcTemplate jdbc;
    private final Map<Long, Channel> channels = new ConcurrentHashMap<>();

    public MatchChatUpdates(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    // Call only after validating the signed-in account's match membership.
    public SseEmitter subscribe(long matchId) {
        var emitter = new SseEmitter(60_000L);
        emitter.onCompletion(() -> remove(matchId, emitter));
        emitter.onTimeout(() -> { remove(matchId, emitter); emitter.complete(); });
        emitter.onError(error -> remove(matchId, emitter));
        channels.compute(matchId, (id, channel) -> {
            if (channel == null) channel = new Channel();
            channel.clients.add(emitter);
            return channel;
        });
        send(matchId, emitter, "ready");
        return emitter;
    }

    public void changed(long matchId) {
        Channel channel = channels.get(matchId);
        if (channel != null) channel.clients.forEach(client -> send(matchId, client, "messages-changed"));
    }

    // Cover messages committed by another backend instance, and match status changes.
    // A single indexed query serves every currently open room; no clients means no query.
    @Scheduled(fixedDelay = 500)
    public void checkForChanges() {
        var ids = new ArrayList<>(channels.keySet());
        if (ids.isEmpty()) return;
        jdbc.query("select m.id,m.status,coalesce(max(msg.id),0) as latest_id from elo_matches m "
                + "left join elo_match_messages msg on msg.match_id=m.id where m.id in ("
                + String.join(",", Collections.nCopies(ids.size(), "?")) + ") group by m.id,m.status", rs -> {
            long id = rs.getLong("id");
            Channel channel = channels.get(id);
            if (channel != null) {
                var snapshot = new Snapshot(rs.getLong("latest_id"), rs.getString("status"));
                Snapshot previous = channel.snapshot;
                channel.snapshot = snapshot;
                if (!snapshot.equals(previous)) changed(id);
            }
        }, ids.toArray());
    }

    private void send(long matchId, SseEmitter emitter, String event) {
        try {
            // Notifications contain no message content or contact information.
            emitter.send(SseEmitter.event().name(event).data("refresh"));
        } catch (IOException | IllegalStateException error) {
            remove(matchId, emitter);
            emitter.complete();
        }
    }

    private void remove(long matchId, SseEmitter emitter) {
        channels.computeIfPresent(matchId, (id, channel) -> {
            channel.clients.remove(emitter);
            return channel.clients.isEmpty() ? null : channel;
        });
    }

    private static class Channel {
        final Set<SseEmitter> clients = ConcurrentHashMap.newKeySet();
        volatile Snapshot snapshot;
    }
    private record Snapshot(long lastId, String status) {}
}
