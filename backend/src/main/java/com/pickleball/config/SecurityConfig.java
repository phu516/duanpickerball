package com.pickleball.config;

import com.pickleball.auth.repository.UserAccountRepository;
import com.pickleball.common.response.ApiError;
import jakarta.servlet.DispatcherType;
import tools.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.security.core.session.SessionRegistryImpl;
import org.springframework.security.web.session.HttpSessionEventPublisher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
@Import(SessionConfig.class)
public class SecurityConfig {
    @Bean
    public SessionRegistry sessionRegistry() { return new SessionRegistryImpl(); }

    @Bean
    public HttpSessionEventPublisher httpSessionEventPublisher() { return new HttpSessionEventPublisher(); }

    @Bean
    public PasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(); }

    @Bean
    public UserDetailsService userDetailsService(UserAccountRepository users) {
        return username -> users.findByUsername(username)
                .map(account -> User.withUsername(account.getUsername())
                        .password(account.getPasswordHash())
                        .roles(normalizeRole(account.getRole()))
                        .disabled(!account.isEnabled()).build())
                .orElseThrow(() -> new org.springframework.security.core.userdetails.UsernameNotFoundException(username));
    }

    private static String normalizeRole(String role) {
        String normalized = role == null ? "" : role.trim().toUpperCase(Locale.ROOT);
        return normalized.startsWith("ROLE_") ? normalized.substring("ROLE_".length()) : normalized;
    }

    @Bean
    @Order(1)
    public SecurityFilterChain managementSecurityFilterChain(HttpSecurity http, ObjectMapper mapper,
            SessionRegistry sessions, UserDetailsService users, PasswordEncoder passwords,
            @Value("${app.frontend-origin}") String origin,
            @Value("${server.servlet.session.cookie.same-site:lax}") String cookieSameSite,
            @Value("${server.servlet.session.cookie.secure:false}") boolean secureCookies) throws Exception {
        http.securityMatcher("/api/v1/admin/**", "/api/v1/staff/**");
        return configure(http, mapper, sessions, users, passwords, origin, cookieSameSite, secureCookies, true);
    }

    @Bean
    @Order(2)
    public SecurityFilterChain securityFilterChain(HttpSecurity http, ObjectMapper mapper, SessionRegistry sessions,
                                                   UserDetailsService users, PasswordEncoder passwords,
                                                   @Value("${app.frontend-origin}") String origin,
                                                   @Value("${server.servlet.session.cookie.same-site:lax}") String cookieSameSite,
                                                   @Value("${server.servlet.session.cookie.secure:false}") boolean secureCookies) throws Exception {
        return configure(http, mapper, sessions, users, passwords, origin, cookieSameSite, secureCookies, false);
    }

    private SecurityFilterChain configure(HttpSecurity http, ObjectMapper mapper, SessionRegistry sessions,
            UserDetailsService users, PasswordEncoder passwords, String origin, String cookieSameSite,
            boolean secureCookies, boolean management) throws Exception {
        CorsConfiguration cors = new CorsConfiguration();
        cors.setAllowedOrigins(java.util.List.of(origin));
        cors.setAllowedMethods(java.util.List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        cors.setAllowedHeaders(java.util.List.of("Content-Type", "X-XSRF-TOKEN", "X-Guest-Access-Token", "Idempotency-Key"));
        cors.setAllowCredentials(true);
        cors.setExposedHeaders(java.util.List.of("Retry-After"));
        UrlBasedCorsConfigurationSource corsSource = new UrlBasedCorsConfigurationSource();
        corsSource.registerCorsConfiguration("/**", cors);

        CookieCsrfTokenRepository csrfTokens = CookieCsrfTokenRepository.withHttpOnlyFalse();
        csrfTokens.setCookieName(management ? "PICKLE_ADMIN_XSRF" : "XSRF-TOKEN");
        csrfTokens.setCookiePath("/");
        csrfTokens.setCookieCustomizer(cookie -> {
            cookie.sameSite(cookieSameSite);
            if (secureCookies) cookie.secure(true);
        });

        // Reject accounts from the other realm before replacing an existing login.
        var provider = new DaoAuthenticationProvider(username -> {
            var user = users.loadUserByUsername(username);
            boolean allowed = user.getAuthorities().stream().anyMatch(authority -> management
                    ? java.util.Set.of("ROLE_ADMIN", "ROLE_STAFF").contains(authority.getAuthority())
                    : "ROLE_PLAYER".equals(authority.getAuthority()));
            if (!allowed) throw new UsernameNotFoundException(username);
            return user;
        });
        provider.setPasswordEncoder(passwords);
        http.authenticationManager(new ProviderManager(provider))
                .cors(c -> c.configurationSource(corsSource))
                .sessionManagement(session -> session.maximumSessions(-1).sessionRegistry(sessions))
                .csrf(c -> c.csrfTokenRepository(csrfTokens)
                        .ignoringRequestMatchers("/api/v1/webhooks/payos", "/api/v1/webhooks/zalopay"))
                .authorizeHttpRequests(auth -> auth
                        // Render the original HTTP error instead of replacing it
                        // with a 403 when the servlet container dispatches to /error.
                        .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                        .requestMatchers("/api/v1/admin/auth/csrf", "/api/v1/admin/auth/login").permitAll()
                        // Keep already-authenticated sessions working if their authority was
                        // created from a lowercase legacy role before normalizeRole was applied.
                        .requestMatchers("/api/v1/admin/**").hasAnyAuthority("ROLE_ADMIN", "ROLE_admin")
                        .requestMatchers("/api/v1/staff/**").hasAnyRole("STAFF", "ADMIN")
                        .requestMatchers("/api/v1/guest/cart", "/api/v1/guest/cart/**",
                                "/api/v1/guest/order-checkout-context", "/api/v1/guest/order-checkout",
                                "/api/v1/guest/order-quotes", "/api/v1/guest/orders")
                                .hasAnyAuthority("ROLE_PLAYER", "ROLE_player")
                        .requestMatchers("/api/v1/auth/me", "/api/v1/elo/**", "/api/v1/me/bookings", "/api/v1/me/bookings/**").hasAnyAuthority("ROLE_PLAYER", "ROLE_player")
                        .requestMatchers(HttpMethod.POST, "/api/v1/guest/bookings").hasAnyAuthority("ROLE_PLAYER", "ROLE_player")
                        .requestMatchers("/api/v1/**").permitAll()
                        .anyRequest().denyAll())
                .formLogin(form -> form.loginProcessingUrl(management ? "/api/v1/admin/auth/login" : "/api/v1/auth/login")
                        .successHandler((request, response, authentication) -> {
                            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
                            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                            mapper.writeValue(response.getWriter(), Map.of("username", authentication.getName()));
                        })
                        .failureHandler((request, response, exception) -> {
                            response.setStatus(401);
                            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
                            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                            mapper.writeValue(response.getWriter(), ApiError.of("LOGIN_FAILED", "Sai tài khoản hoặc mật khẩu"));
                        }))
                .logout(logout -> logout.logoutUrl(management ? "/api/v1/admin/auth/logout" : "/api/v1/auth/logout")
                        .logoutSuccessHandler((request, response, authentication) -> response.setStatus(204)))
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint((request, response, exception) -> {
                            response.setStatus(401);
                            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
                            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                            mapper.writeValue(response.getWriter(), ApiError.of("LOGIN_REQUIRED", "Cần đăng nhập"));
                        })
                        .accessDeniedHandler((request, response, exception) -> {
                            response.setStatus(403);
                            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
                            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                            if (exception instanceof CsrfException) {
                                mapper.writeValue(response.getWriter(), ApiError.of("CSRF_INVALID",
                                        "Không duy trì được phiên bảo mật. Vui lòng tải lại trang và thử lại."));
                            } else {
                                mapper.writeValue(response.getWriter(), ApiError.of("ACCESS_DENIED", "Không đủ quyền"));
                            }
                        }));
        return http.build();
    }
}
