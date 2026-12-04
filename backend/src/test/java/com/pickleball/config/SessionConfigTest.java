package com.pickleball.config;

import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.session.SessionRegistryImpl;

import static org.junit.jupiter.api.Assertions.*;

class SessionConfigTest {
    @Test
    void numericTimeoutUsesSecondsAndExpiredSessionsAreRemovedFromSecurityRegistry() {
        var registry = new SessionRegistryImpl();
        var repository = new SessionConfig().sessionRepository(registry, "1800");
        var session = repository.createSession();
        assertEquals(Duration.ofMinutes(30), session.getMaxInactiveInterval());
        session.setLastAccessedTime(Instant.now().minus(Duration.ofHours(1)));
        repository.save(session);
        registry.registerNewSession(session.getId(), "player");

        repository.removeExpiredSessions();

        assertNull(repository.findById(session.getId()));
        assertNull(registry.getSessionInformation(session.getId()));
    }

    @Test
    void logoutDeletesOnlyTheSelectedSessionAndItsRegistration() {
        var registry = new SessionRegistryImpl();
        var repository = new SessionConfig().sessionRepository(registry, "30m");
        var admin = repository.createSession();
        var player = repository.createSession();
        repository.save(admin);
        repository.save(player);
        registry.registerNewSession(admin.getId(), "admin");
        registry.registerNewSession(player.getId(), "player");

        repository.deleteById(player.getId());

        assertNull(repository.findById(player.getId()));
        assertNull(registry.getSessionInformation(player.getId()));
        assertNotNull(repository.findById(admin.getId()));
        assertNotNull(registry.getSessionInformation(admin.getId()));
    }

    @Test
    void rotatingSessionIdRemovesTheOldSecurityRegistration() {
        var registry = new SessionRegistryImpl();
        var repository = new SessionConfig().sessionRepository(registry, "30m");
        var session = repository.createSession();
        repository.save(session);
        String oldId = session.getId();
        registry.registerNewSession(oldId, "player");
        session.changeSessionId();
        registry.registerNewSession(session.getId(), "player");

        repository.save(session);

        assertNull(repository.findById(oldId));
        assertNull(registry.getSessionInformation(oldId));
        assertNotNull(repository.findById(session.getId()));
        assertNotNull(registry.getSessionInformation(session.getId()));
    }
}
