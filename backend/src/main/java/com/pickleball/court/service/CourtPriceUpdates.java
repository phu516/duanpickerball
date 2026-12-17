package com.pickleball.court.service;

import java.io.IOException;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Service
public class CourtPriceUpdates {
    private final Set<SseEmitter> clients = ConcurrentHashMap.newKeySet();

    public SseEmitter subscribe() {
        SseEmitter emitter = new SseEmitter(60_000L);
        emitter.onCompletion(() -> clients.remove(emitter));
        emitter.onTimeout(() -> {
            clients.remove(emitter);
            emitter.complete();
        });
        emitter.onError(error -> clients.remove(emitter));
        clients.add(emitter);
        send(emitter, "ready");
        return emitter;
    }

    public void changed() {
        clients.forEach(emitter -> send(emitter, "court-prices-changed"));
    }

    private void send(SseEmitter emitter, String eventName) {
        try {
            emitter.send(SseEmitter.event().name(eventName).data("refresh"));
        } catch (IOException | IllegalStateException error) {
            clients.remove(emitter);
            emitter.complete();
        }
    }
}
