package com.pickleball.booking.service;

import java.io.IOException;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Service
public class BookingUpdates {
    public record DepositConfirmed(Long bookingId) {}
    public record LifecycleChanged(Long bookingId) {}
    private final Set<SseEmitter> clients = ConcurrentHashMap.newKeySet();

    public SseEmitter subscribe() {
        // Periodic reconnection rechecks the admin session and reloads missed changes.
        SseEmitter emitter = new SseEmitter(60_000L);
        clients.add(emitter);
        emitter.onCompletion(() -> clients.remove(emitter));
        emitter.onTimeout(() -> { clients.remove(emitter); emitter.complete(); });
        emitter.onError(error -> clients.remove(emitter));
        send(emitter, "ready");
        return emitter;
    }

    @TransactionalEventListener
    public void confirmed(DepositConfirmed event) {
        // AFTER_COMMIT: a refresh can now see both the booking and successful payment.
        clients.forEach(emitter -> send(emitter, "bookings-changed"));
    }

    @TransactionalEventListener
    public void changed(LifecycleChanged event) { clients.forEach(emitter -> send(emitter, "bookings-changed")); }

    private void send(SseEmitter emitter, String name) {
        try {
            emitter.send(SseEmitter.event().name(name).data("refresh"));
        } catch (IOException | IllegalStateException error) {
            clients.remove(emitter);
            emitter.complete();
        }
    }
}
