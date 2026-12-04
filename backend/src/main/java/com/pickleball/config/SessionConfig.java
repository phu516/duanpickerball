package com.pickleball.config;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.convert.DurationStyle;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.session.MapSession;
import org.springframework.session.MapSessionRepository;
import org.springframework.session.Session;
import org.springframework.session.config.annotation.web.http.EnableSpringHttpSession;
import org.springframework.session.web.http.CookieHttpSessionIdResolver;
import org.springframework.session.web.http.DefaultCookieSerializer;
import org.springframework.session.web.http.HttpSessionIdResolver;

/** Customer and management requests must never resolve each other's session cookie. */
@Configuration(proxyBeanMethods = false)
@EnableSpringHttpSession
public class SessionConfig {
    public static boolean isManagementRequest(HttpServletRequest request) {
        String path = request.getRequestURI().substring(request.getContextPath().length());
        return path.startsWith("/api/v1/admin/") || path.equals("/api/v1/admin")
                || path.startsWith("/api/v1/staff/") || path.equals("/api/v1/staff");
    }

    @Bean
    public ExpiringSessionRepository sessionRepository(SessionRegistry registry,
            @Value("${server.servlet.session.timeout:30m}") String timeout) {
        var repository = new ExpiringSessionRepository(registry);
        repository.setDefaultMaxInactiveInterval(DurationStyle.detectAndParse(timeout, ChronoUnit.SECONDS));
        return repository;
    }

    @Bean
    public HttpSessionIdResolver httpSessionIdResolver(
            @Value("${server.servlet.session.cookie.same-site:lax}") String sameSite,
            @Value("${server.servlet.session.cookie.secure:false}") boolean secure) {
        var customer = cookieResolver("PICKLE_PLAYER_SESSION", sameSite, secure);
        var management = cookieResolver("PICKLE_ADMIN_SESSION", sameSite, secure);
        return new HttpSessionIdResolver() {
            private HttpSessionIdResolver resolver(HttpServletRequest request) {
                return isManagementRequest(request) ? management : customer;
            }

            @Override
            public List<String> resolveSessionIds(HttpServletRequest request) {
                return resolver(request).resolveSessionIds(request);
            }

            @Override
            public void setSessionId(HttpServletRequest request, HttpServletResponse response, String sessionId) {
                resolver(request).setSessionId(request, response, sessionId);
            }

            @Override
            public void expireSession(HttpServletRequest request, HttpServletResponse response) {
                resolver(request).expireSession(request, response);
            }
        };
    }

    private CookieHttpSessionIdResolver cookieResolver(String name, String sameSite, boolean secure) {
        var serializer = new DefaultCookieSerializer();
        serializer.setCookieName(name);
        serializer.setCookiePath("/");
        serializer.setUseHttpOnlyCookie(true);
        serializer.setUseSecureCookie(secure);
        serializer.setSameSite(sameSite);
        var resolver = new CookieHttpSessionIdResolver();
        resolver.setCookieSerializer(serializer);
        return resolver;
    }

    // Sessions remain in memory, as with the previous servlet sessions. Remove expired
    // entries and security registrations as well as rejecting them on incoming requests.
    static class ExpiringSessionRepository extends MapSessionRepository {
        private final Map<String, Session> sessions;
        private final SessionRegistry registry;

        ExpiringSessionRepository(SessionRegistry registry) {
            this(new ConcurrentHashMap<>(), registry);
        }

        private ExpiringSessionRepository(Map<String, Session> sessions, SessionRegistry registry) {
            super(sessions);
            this.sessions = sessions;
            this.registry = registry;
        }

        @Override
        public void deleteById(String id) {
            super.deleteById(id);
            registry.removeSessionInformation(id);
        }

        @Override
        public void save(MapSession session) {
            String originalId = session.getOriginalId();
            super.save(session);
            if (!originalId.equals(session.getId())) registry.removeSessionInformation(originalId);
        }

        @Scheduled(fixedDelay = 60_000)
        public void removeExpiredSessions() {
            sessions.keySet().forEach(id -> sessions.computeIfPresent(id, (key, session) -> {
                if (session.isExpired()) {
                    registry.removeSessionInformation(id);
                    return null;
                }
                return session;
            }));
        }
    }
}
