package com.pickleball.auth;

import com.pickleball.auth.controller.AuthController;
import com.pickleball.auth.controller.PlayerAuthController;
import com.pickleball.auth.entity.UserAccount;
import com.pickleball.auth.repository.UserAccountRepository;
import com.pickleball.auth.service.PlayerAccountService;
import com.pickleball.common.exception.GlobalExceptionHandler;
import com.pickleball.config.SecurityConfig;
import com.pickleball.court.controller.CourtController;
import com.pickleball.court.service.CourtPriceUpdates;
import com.pickleball.court.service.CourtService;
import com.pickleball.booking.controller.GuestBookingController;
import com.pickleball.booking.dto.BookingRequest;
import com.pickleball.booking.service.BookingService;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Profile;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringBootTest(classes = PlayerAuthHttpIntegrationTest.TestApplication.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.config.import=", "spring.datasource.url=jdbc:h2:mem:player-http;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "spring.flyway.enabled=false",
        "spring.sql.init.mode=always",
        "spring.sql.init.schema-locations=classpath:db/migration/V1__create_users_and_access.sql,classpath:db/migration/V17__create_elo.sql,classpath:db/test/player_account_tokens.sql",
        "spring.mail.host=example.invalid", "app.mail-from=no-reply@example.com", "app.public-url=http://localhost:5173",
        "app.frontend-origin=http://localhost:5173", "server.shutdown=immediate"
})
@ActiveProfiles({"test", "player-http"})
class PlayerAuthHttpIntegrationTest {
    @Configuration(proxyBeanMethods = false)
    @Profile("player-http")
    @EnableAutoConfiguration
    @EntityScan(basePackageClasses = UserAccount.class)
    @EnableJpaRepositories(basePackageClasses = UserAccountRepository.class)
    @Import({SecurityConfig.class, AuthController.class, PlayerAuthController.class,
            PlayerAccountService.class, GlobalExceptionHandler.class, GuestBookingController.class, CourtController.class,
            CourtPriceUpdates.class,
            com.pickleball.booking.controller.AdminBookingController.class, com.pickleball.booking.controller.StaffBookingController.class,
            com.pickleball.booking.controller.CustomerBookingController.class})
    static class TestApplication {
        @Bean JavaMailSender mailSender() { return mock(JavaMailSender.class); }
        @Bean BookingService bookingService() { return mock(BookingService.class); }
        @Bean com.pickleball.booking.service.CustomerBookingService customerBookingService() { return mock(com.pickleball.booking.service.CustomerBookingService.class); }
        @Bean CourtService courtService() { return mock(CourtService.class); }
        @Bean com.pickleball.booking.service.BookingOperationsQueries bookingOperationsQueries() { return mock(com.pickleball.booking.service.BookingOperationsQueries.class); }
        @Bean com.pickleball.booking.service.BookingUpdates bookingUpdates() { return mock(com.pickleball.booking.service.BookingUpdates.class); }
    }

    @LocalServerPort int port;
    @Autowired JavaMailSender mail;
    @Autowired ObjectMapper mapper;
    @Autowired BookingService bookings;
    @Autowired com.pickleball.booking.service.CustomerBookingService customerBookings;
    @Autowired CourtService courts;
    @Autowired UserAccountRepository users;
    @Autowired org.springframework.security.crypto.password.PasswordEncoder passwords;

    @org.junit.jupiter.api.BeforeEach
    void clearBookingInvocations() { clearInvocations(bookings, courts); }

    @Test
    @Timeout(15)
    void adminPriceChangeNotifiesAnAlreadyConnectedAnonymousCustomer() throws Exception {
        String admin = "pricing-admin-" + java.util.UUID.randomUUID();
        users.save(new UserAccount(admin, passwords.encode("Password123"), "ADMIN"));

        try (var adminBrowser = HttpClient.newBuilder().cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build();
             var customerBrowser = HttpClient.newHttpClient()) {
            login(adminBrowser, "/admin/auth", admin);
            var adminCsrf = csrf(adminBrowser, "/admin/auth");
            var events = customerBrowser.send(request("/courts/price-events")
                    .header("Accept", "text/event-stream").GET().build(), HttpResponse.BodyHandlers.ofLines());
            try (var lines = events.body()) {
                assertEquals(200, events.statusCode());
                var messages = lines.filter(line -> line.startsWith("event:")).iterator();
                assertEquals("event:ready", messages.next());

                var saved = post(adminBrowser, "/admin/courts/2/price-rules/slot-price", adminCsrf,
                        """
                        {"dayOfWeek":1,"startTime":"09:00:00","endTime":"10:00:00",
                         "hourlyPrice":9000,"effectiveFrom":"2030-01-01","applyAllDays":false}
                        """);
                assertEquals(200, saved.statusCode(), saved.body());
                verify(courts).setSlotPrice(eq(2L), any(CourtService.SlotPriceChange.class));
                assertEquals("event:court-prices-changed", messages.next());
            }
        }
    }

    @Test
    void bookingAndMatchSearchRequireVerifiedPlayerLogin() throws Exception {
        try (var browser = HttpClient.newBuilder().cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build()) {
            assertEquals(401, send(browser, request("/elo/queue/missing").GET().build()).statusCode());
            var csrf = mapper.readTree(send(browser, request("/auth/csrf").GET().build()).body());
            var anonymousBooking = send(browser, bookingRequest(csrf));
            assertEquals(401, anonymousBooking.statusCode(), anonymousBooking.body());
            assertEquals("LOGIN_REQUIRED", mapper.readTree(anonymousBooking.body()).get("code").asString());
            verifyNoInteractions(bookings);
            var registered = send(browser, request("/auth/register")
                    .header(csrf.get("headerName").asString(), csrf.get("token").asString())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString("{\"username\":\"web_player\",\"fullName\":\"Nguyễn Văn A\",\"phone\":\"0900000001\",\"email\":\"web@example.com\",\"password\":\"Password123\"}"))
                    .build());
            assertEquals(200, registered.statusCode(), registered.body());

            var messages = org.mockito.ArgumentCaptor.forClass(SimpleMailMessage.class);
            verify(mail).send(messages.capture());
            var matcher = Pattern.compile("(?<![0-9])[0-9]{6}(?![0-9])").matcher(messages.getValue().getText());
            assertTrue(matcher.find());
            String verificationOtp = matcher.group();
            csrf = mapper.readTree(send(browser, request("/auth/csrf").GET().build()).body());
            var verified = send(browser, request("/auth/verify-email")
                    .header(csrf.get("headerName").asString(), csrf.get("token").asString())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString("{\"email\":\"web@example.com\",\"otp\":\"" + verificationOtp + "\"}"))
                    .build());
            assertEquals(200, verified.statusCode(), verified.body());

            csrf = mapper.readTree(send(browser, request("/auth/csrf").GET().build()).body());
            var login = send(browser, request("/auth/login")
                    .header(csrf.get("headerName").asString(), csrf.get("token").asString())
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString("username=web_player&password=Password123"))
                    .build());
            assertEquals(200, login.statusCode(), login.body());
            var me = send(browser, request("/auth/me").GET().build());
            assertEquals(200, me.statusCode(), me.body());
            assertEquals("PLAYER", mapper.readTree(me.body()).get("role").asString());
            assertEquals(404, send(browser, request("/elo/queue/missing").GET().build()).statusCode());

            csrf = mapper.readTree(send(browser, request("/auth/csrf").GET().build()).body());
            var playerBooking = send(browser, bookingRequest(csrf));
            assertEquals(201, playerBooking.statusCode(), playerBooking.body());
            assertTrue(playerBooking.headers().firstValue("Server-Timing").orElse("").startsWith("booking;dur="));
            verify(bookings).create(any(BookingRequest.class), eq("player-http-booking"),
                    eq(users.findByUsername("web_player").orElseThrow().getId()));

            csrf = mapper.readTree(send(browser, request("/auth/csrf").GET().build()).body());
            var logout = send(browser, request("/auth/logout")
                    .header(csrf.get("headerName").asString(), csrf.get("token").asString())
                    .POST(HttpRequest.BodyPublishers.noBody()).build());
            assertEquals(204, logout.statusCode(), logout.body());
            csrf = mapper.readTree(send(browser, request("/auth/csrf").GET().build()).body());
            assertEquals(401, send(browser, bookingRequest(csrf)).statusCode());

            for (String role : java.util.List.of("STAFF", "ADMIN")) {
                String username = "booking_" + role.toLowerCase(java.util.Locale.ROOT);
                users.save(new UserAccount(username, passwords.encode("Password123"), role));
                csrf = mapper.readTree(send(browser, request("/auth/csrf").GET().build()).body());
                var roleLogin = send(browser, request("/auth/login")
                        .header(csrf.get("headerName").asString(), csrf.get("token").asString())
                        .header("Content-Type", "application/x-www-form-urlencoded")
                        .POST(HttpRequest.BodyPublishers.ofString("username=" + username + "&password=Password123")).build());
                assertEquals(401, roleLogin.statusCode(), roleLogin.body());
                csrf = mapper.readTree(send(browser, request("/auth/csrf").GET().build()).body());
                var forbidden = send(browser, bookingRequest(csrf));
                assertEquals(401, forbidden.statusCode(), forbidden.body());
                assertEquals("LOGIN_REQUIRED", mapper.readTree(forbidden.body()).get("code").asString());
                assertEquals(204, send(browser, request("/auth/logout")
                        .header(csrf.get("headerName").asString(), csrf.get("token").asString())
                        .POST(HttpRequest.BodyPublishers.noBody()).build()).statusCode());
            }
            verifyNoMoreInteractions(bookings);

            csrf = mapper.readTree(send(browser, request("/auth/csrf").GET().build()).body());
            var forgot = send(browser, request("/auth/forgot-password")
                    .header(csrf.get("headerName").asString(), csrf.get("token").asString())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString("{\"email\":\"web@example.com\"}")).build());
            assertEquals(200, forgot.statusCode(), forgot.body());
            messages = org.mockito.ArgumentCaptor.forClass(SimpleMailMessage.class);
            verify(mail, times(2)).send(messages.capture());
            matcher = Pattern.compile("(?<![0-9])[0-9]{8}(?![0-9])").matcher(messages.getAllValues().getLast().getText());
            assertTrue(matcher.find());
            String otp = matcher.group();

            csrf = mapper.readTree(send(browser, request("/auth/csrf").GET().build()).body());
            var otpResponse = send(browser, request("/auth/verify-reset-otp")
                    .header(csrf.get("headerName").asString(), csrf.get("token").asString())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString("{\"email\":\"web@example.com\",\"otp\":\"" + otp + "\"}")).build());
            assertEquals(200, otpResponse.statusCode(), otpResponse.body());
            String resetToken = mapper.readTree(otpResponse.body()).get("resetToken").asString();

            csrf = mapper.readTree(send(browser, request("/auth/csrf").GET().build()).body());
            var reset = send(browser, request("/auth/reset-password")
                    .header(csrf.get("headerName").asString(), csrf.get("token").asString())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString("{\"resetToken\":\"" + resetToken + "\",\"password\":\"ChangedPassword123\"}")).build());
            assertEquals(200, reset.statusCode(), reset.body());

        }
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(booleans = {true, false})
    void customerAndAdminStayIndependentInOneBrowser(boolean adminFirst) throws Exception {
        String suffix = java.util.UUID.randomUUID().toString();
        String admin = "admin-" + suffix;
        String player = "player-" + suffix;
        users.save(new UserAccount(admin, passwords.encode("Password123"), "ADMIN"));
        users.save(new UserAccount(player, passwords.encode("Password123"), "PLAYER"));
        var cookies = new CookieManager(null, CookiePolicy.ACCEPT_ALL);
        try (var browser = HttpClient.newBuilder().cookieHandler(cookies).build()) {
            login(browser, adminFirst ? "/admin/auth" : "/auth", adminFirst ? admin : player);
            login(browser, adminFirst ? "/auth" : "/admin/auth", adminFirst ? player : admin);
            assertAccount(browser, "/admin/me", admin);
            assertAccount(browser, "/auth/me", player);

            var sessionCookies = cookies.getCookieStore().getCookies().stream()
                    .filter(cookie -> cookie.getName().endsWith("_SESSION")).toList();
            assertEquals(2, sessionCookies.size());
            assertTrue(sessionCookies.stream().allMatch(java.net.HttpCookie::isHttpOnly));
            assertNotEquals(sessionCookies.get(0).getValue(), sessionCookies.get(1).getValue());

            var adminCsrf = csrf(browser, "/admin/auth");
            var playerCsrf = csrf(browser, "/auth");
            String priceBody = """
                    {"dayOfWeek":5,"startTime":"06:00:00","endTime":"23:00:00",
                     "hourlyPrice":8000,"effectiveFrom":"2030-01-01","applyAllDays":false}
                    """;
            var price = post(browser, "/admin/courts/1/price-rules/slot-price", adminCsrf, priceBody);
            assertEquals(200, price.statusCode(), price.body());
            verify(courts, atLeastOnce()).setSlotPrice(eq(1L), argThat(change -> change.hourlyPrice().intValue() == 8000));
            var crossedToken = post(browser, "/admin/courts/1/price-rules/slot-price", playerCsrf, priceBody);
            assertEquals(403, crossedToken.statusCode());
            assertEquals("CSRF_INVALID", mapper.readTree(crossedToken.body()).get("code").asString());

            assertEquals(204, post(browser, "/auth/logout", playerCsrf, null).statusCode());
            assertEquals(401, send(browser, request("/auth/me").GET().build()).statusCode());
            assertAccount(browser, "/admin/me", admin);
            // The admin CSRF token also survives customer logout/login.
            login(browser, "/auth", player);
            assertEquals(200, post(browser, "/admin/courts/1/price-rules/slot-price", adminCsrf, priceBody).statusCode());
            playerCsrf = csrf(browser, "/auth");
            assertEquals(204, post(browser, "/admin/auth/logout", adminCsrf, null).statusCode());
            assertEquals(401, send(browser, request("/admin/me").GET().build()).statusCode());
            assertAccount(browser, "/auth/me", player);
            assertEquals(204, post(browser, "/auth/logout", playerCsrf, null).statusCode());
        }
    }

    @Test
    void playerCannotAuthenticateThroughManagementLogin() throws Exception {
        String player = "wrong-realm-" + java.util.UUID.randomUUID();
        users.save(new UserAccount(player, passwords.encode("Password123"), "PLAYER"));
        try (var browser = HttpClient.newBuilder().cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build()) {
            var token = csrf(browser, "/admin/auth");
            var response = send(browser, request("/admin/auth/login")
                    .header(token.get("headerName").asString(), token.get("token").asString())
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString("username=" + player + "&password=Password123")).build());
            assertEquals(401, response.statusCode(), response.body());
            assertEquals(401, send(browser, request("/admin/me").GET().build()).statusCode());
        }
    }

    @Test
    void customerHistoryRequiresPlayerSessionAndUsesTheAuthenticatedOwner() throws Exception {
        String player = "history-player-" + java.util.UUID.randomUUID();
        var owner = users.save(new UserAccount(player, passwords.encode("Password123"), "PLAYER"));
        when(customerBookings.history(owner.getId(), "all", 0)).thenReturn(
                new com.pickleball.booking.service.CustomerBookingService.History(java.util.List.of(), 0, 0, 0));
        try (var browser = HttpClient.newBuilder().cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build()) {
            assertEquals(401, send(browser, request("/me/bookings").GET().build()).statusCode());
            assertEquals(401, send(browser, request("/me/bookings/PZOTHER").GET().build()).statusCode());
            String admin = "history-admin-" + java.util.UUID.randomUUID();
            users.save(new UserAccount(admin, passwords.encode("Password123"), "ADMIN"));
            login(browser, "/admin/auth", admin);
            assertEquals(401, send(browser, request("/me/bookings").GET().build()).statusCode());
            login(browser, "/auth", player);
            var response = send(browser, request("/me/bookings?userId=999999").GET().build());
            assertEquals(200, response.statusCode(), response.body());
            assertTrue(response.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
            verify(customerBookings).history(owner.getId(), "all", 0);
            when(customerBookings.ticket(owner.getId(), "PZOTHER")).thenThrow(
                    new com.pickleball.common.exception.BusinessException(org.springframework.http.HttpStatus.NOT_FOUND,
                            "BOOKING_NOT_FOUND", "Không tìm thấy phiếu đặt sân của bạn"));
            assertEquals(404, send(browser, request("/me/bookings/PZOTHER").GET().build()).statusCode());
        }
    }

    private tools.jackson.databind.JsonNode csrf(HttpClient browser, String realm) throws Exception {
        var response = send(browser, request(realm + "/csrf").GET().build());
        assertEquals(200, response.statusCode(), response.body());
        return mapper.readTree(response.body());
    }

    private void login(HttpClient browser, String realm, String username) throws Exception {
        var token = csrf(browser, realm);
        var response = send(browser, request(realm + "/login")
                .header(token.get("headerName").asString(), token.get("token").asString())
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString("username=" + username + "&password=Password123")).build());
        assertEquals(200, response.statusCode(), response.body());
    }

    private void assertAccount(HttpClient browser, String path, String username) throws Exception {
        var response = send(browser, request(path).GET().build());
        assertEquals(200, response.statusCode(), response.body());
        assertEquals(username, mapper.readTree(response.body()).get("username").asString());
    }

    private HttpResponse<String> post(HttpClient browser, String path, tools.jackson.databind.JsonNode token, String body) throws Exception {
        return send(browser, request(path)
                .header(token.get("headerName").asString(), token.get("token").asString())
                .header("Content-Type", "application/json")
                .POST(body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body)).build());
    }

    @Test
    void staffCanRecordArrivalAndReturnButCannotUseAdminCorrectionEndpoints() throws Exception {
        String username = "staff-operations-" + java.util.UUID.randomUUID();
        users.save(new UserAccount(username, passwords.encode("Password123"), "STAFF"));
        try (var browser = HttpClient.newBuilder().cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build()) {
            login(browser, "/admin/auth", username);
            var token = csrf(browser, "/admin/auth");
            assertEquals(200, post(browser, "/staff/bookings/123/arrive", token, "{\"reason\":\"Ghi nhận khách đến\"}").statusCode());
            verify(bookings).arrive(eq(123L), any(), eq(false));
            assertEquals(200, post(browser, "/staff/bookings/123/complete", token, "{\"reason\":\"Khách trả sân sớm\"}").statusCode());
            verify(bookings).complete(eq(123L), any());
            assertEquals(200, post(browser, "/staff/bookings/123/reschedule", token,
                    "{\"startAt\":\"2030-01-01T07:45:00+07:00\",\"expectedStartAt\":\"2030-01-01T08:00:00+07:00\"}").statusCode());
            verify(bookings).reschedule(eq(123L), any());
            assertEquals(200, post(browser, "/staff/bookings/123/reschedule-preview", token,
                    "{\"startAt\":\"2030-01-01T07:00:00+07:00\",\"expectedStartAt\":\"2030-01-01T07:00:00+07:00\",\"endAt\":\"2030-01-01T09:00:00+07:00\",\"expectedEndAt\":\"2030-01-01T08:00:00+07:00\"}").statusCode());
            verify(bookings).previewReschedule(eq(123L), any());
            assertEquals(400, post(browser, "/staff/bookings/123/reschedule", token, "{}").statusCode());
            assertEquals(403, post(browser, "/admin/bookings/123/arrive", token, "{\"reason\":\"Sửa phiếu\"}").statusCode());
            verify(bookings, never()).arrive(eq(123L), any(), eq(true));
            assertEquals(403, post(browser, "/admin/bookings/123/cancel", token, "{\"reason\":\"Test\"}").statusCode());
            assertEquals(403, post(browser, "/admin/bookings/123/restore", token, "{\"reason\":\"Test\"}").statusCode());
            verify(bookings, never()).restoreNoShow(anyLong(), any());
        }
    }

    @Test
    void adminCanRestoreNoShowToUnreceivedBooking() throws Exception {
        String username = "restore-admin-" + java.util.UUID.randomUUID();
        users.save(new UserAccount(username, passwords.encode("Password123"), "ADMIN"));
        try (var browser = HttpClient.newBuilder().cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build()) {
            login(browser, "/admin/auth", username);
            var token = csrf(browser, "/admin/auth");
            assertEquals(200, post(browser, "/admin/bookings/123/restore", token, "{\"reason\":\"Đánh dấu nhầm\"}").statusCode());
            verify(bookings).restoreNoShow(eq(123L), any());
        }
    }

    private HttpRequest bookingRequest(tools.jackson.databind.JsonNode csrf) {
        return request("/guest/bookings")
                .header(csrf.get("headerName").asString(), csrf.get("token").asString())
                .header("Content-Type", "application/json")
                .header("Idempotency-Key", "player-http-booking")
                .POST(HttpRequest.BodyPublishers.ofString("""
                        {"courtId":1,"name":"Nguyễn Văn A","phone":"0900000001",
                         "startAt":"2030-01-01T17:00:00+07:00","endAt":"2030-01-01T19:00:00+07:00"}
                        """)).build();
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1" + path))
                .timeout(Duration.ofSeconds(15)).header("Origin", "http://localhost:5173");
    }

    private HttpResponse<String> send(HttpClient browser, HttpRequest request) throws Exception {
        return browser.send(request, HttpResponse.BodyHandlers.ofString());
    }
}
