package com.pickleball.order;

import com.pickleball.auth.entity.UserAccount;
import com.pickleball.auth.repository.UserAccountRepository;
import com.pickleball.booking.entity.Booking;
import com.pickleball.booking.repository.BookingRepository;
import com.pickleball.cart.service.CartService;
import com.pickleball.category.entity.Category;
import com.pickleball.category.repository.CategoryRepository;
import com.pickleball.common.exception.BusinessException;
import com.pickleball.common.security.GuestAccessService;
import com.pickleball.court.entity.Court;
import com.pickleball.court.repository.CourtRepository;
import com.pickleball.order.service.OrderCheckoutService;
import com.pickleball.order.service.OrderService;
import com.pickleball.payment.entity.Payment;
import com.pickleball.payment.provider.PaymentCheckout;
import com.pickleball.payment.provider.PayosPaymentProvider;
import com.pickleball.product.entity.*;
import com.pickleball.product.repository.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@SpringBootTest(properties = {"spring.config.import=", "spring.flyway.enabled=false",
        "spring.jpa.database-platform=com.pickleball.config.TiDBMySQLDialect",
        "spring.jpa.properties.hibernate.session_factory.statement_inspector=com.pickleball.order.OrderCheckoutIntegrationTest$TiDBLockSqlInspector",
        "spring.jpa.hibernate.ddl-auto=create-drop", "app.payment.provider=PAYOS",
        "app.payment.payos.client-id=test", "app.payment.payos.api-key=test", "app.payment.payos.checksum-key=test"})
@ActiveProfiles("test")
class OrderCheckoutIntegrationTest {
    public static class TiDBLockSqlInspector implements org.hibernate.resource.jdbc.spi.StatementInspector {
        static final java.util.Queue<String> lockingSql = new java.util.concurrent.ConcurrentLinkedQueue<>();
        @Override public String inspect(String sql) {
            String normalized = sql.toLowerCase(java.util.Locale.ROOT);
            if (normalized.matches("(?s).*for\\s+(update|share)\\s+of\\s+.*")) {
                throw new IllegalStateException("TiDB does not support alias-qualified locks: " + sql);
            }
            if (normalized.contains("for update")) lockingSql.add(normalized);
            return sql;
        }
    }
    @Autowired OrderCheckoutService checkout;
    @Autowired OrderService orders;
    @Autowired CartService carts;
    @Autowired UserAccountRepository users;
    @Autowired BookingRepository bookings;
    @Autowired CourtRepository courts;
    @Autowired GuestAccessService access;
    @Autowired CategoryRepository categories;
    @Autowired ProductRepository products;
    @Autowired ProductVariantRepository variants;
    @Autowired ProductFulfillmentRepository fulfillment;
    @Autowired com.pickleball.inventory.service.InventoryService inventory;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactionManager;
    @MockitoBean PayosPaymentProvider provider;
    UserAccount owner;
    Booking playing;
    String cart;
    ProductVariant variant;

    @BeforeEach void setup() {
        TiDBLockSqlInspector.lockingSql.clear();
        when(provider.code()).thenReturn("PAYOS");
        when(provider.createCheckout(any(), any(), any())).thenAnswer(call -> {
            Payment payment = call.getArgument(0);
            return new PaymentCheckout(1_000_000_000_000L + payment.getId(), "link-" + payment.getId(),
                    "https://example.invalid/checkout", "qr-" + payment.getId(), "Test", "123", "PZ" + payment.getId());
        });
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        owner = users.save(new UserAccount("shop-" + suffix, "unused", "PLAYER"));
        var court = courts.save(new Court("T" + suffix, "Sân thử", "Acrylic", true, ""));
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        playing = new Booking("PZ" + suffix, court, "Khách thử", "0901234567", null, null,
                now.minusMinutes(15), now.plusHours(1), BigDecimal.valueOf(120000), BigDecimal.valueOf(36000),
                "{}", "{}", now.plusMinutes(30), 60, 30);
        playing.assignOwner(owner.getId()); playing.checkIn(now.minusMinutes(10), now);
        playing = bookings.saveAndFlush(playing);
        var category = categories.save(new Category("Test " + suffix, "shop-" + suffix, 1));
        var product = products.save(new Product(category, "Nước", "Test", "Test", ""));
        variant = variants.save(new ProductVariant(product, "SHOP-" + suffix, "Mặc định", BigDecimal.valueOf(12000), 5));
        for (String method : List.of("STORE_PICKUP", "COURT_DELIVERY", "HOME_DELIVERY"))
            fulfillment.save(new ProductFulfillmentOption(product, method));
        cart = carts.createOrRestore(null).token(); carts.add(cart, variant.getId(), 1);
    }
    @AfterEach void clearAuthentication() { SecurityContextHolder.clearContext(); }
    private void signIn(UserAccount user) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user.getUsername(), "unused", List.of()));
    }
    private OrderService.CreateOrder request(String method, String address, String code, String token) {
        return new OrderService.CreateOrder("Khách thử", "0901234567", null, method, address, code, token);
    }

    @Test void lockedSkuRefreshesAnEntityLoadedBeforeAnotherReservationCommits() {
        var transaction = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        var worker = java.util.concurrent.Executors.newSingleThreadExecutor();
        try {
            transaction.executeWithoutResult(status -> {
                ProductVariant stale = variants.findById(variant.getId()).orElseThrow();
                assertEquals(0, stale.getStockReserved());
                try {
                    worker.submit(() -> transaction.executeWithoutResult(other -> inventory.lockVariant(variant.getId()).reserve(1)))
                            .get(10, java.util.concurrent.TimeUnit.SECONDS);
                } catch (Exception failure) { throw new RuntimeException(failure); }
                ProductVariant locked = inventory.lockVariant(variant.getId());
                assertSame(stale, locked);
                assertEquals(1, locked.getStockReserved());
                assertEquals(4, locked.available());
            });
        } finally { worker.shutdownNow(); }
    }

    @Test void currentAccountFindsOnlyItsPlayingBookingsWithoutEnteringACode() {
        signIn(owner);
        var context = checkout.context(SecurityContextHolder.getContext().getAuthentication(), List.of());
        assertEquals(List.of(playing.getBookingCode()), context.bookings().stream().map(OrderCheckoutService.PlayingBooking::bookingCode).toList());
        assertTrue(checkout.context(null, List.of()).bookings().isEmpty());
        var stranger = users.save(new UserAccount("other-" + UUID.randomUUID(), "unused", "PLAYER"));
        signIn(stranger);
        assertTrue(checkout.context(SecurityContextHolder.getContext().getAuthentication(), List.of()).bookings().isEmpty());
    }

    @Test void legacyBookingRequiresItsValidBrowserToken() {
        playing.assignOwner(null); bookings.saveAndFlush(playing);
        assertTrue(checkout.context(null, List.of(new OrderCheckoutService.BookingProof(playing.getBookingCode(), "wrong"))).bookings().isEmpty());
        String token = access.issue("BOOKING", playing.getId());
        assertEquals(1, checkout.context(null, List.of(new OrderCheckoutService.BookingProof(playing.getBookingCode(), token))).bookings().size());
    }

    @Test void ownerGetsAnOrderAndQrInOneCallAndRetryDoesNotReserveStockTwice() {
        signIn(owner);
        String key = UUID.randomUUID().toString();
        var request = request("COURT_DELIVERY", null, playing.getBookingCode(), null);
        var first = checkout.checkout(cart, request, key);
        assertEquals("Sân thử", first.order().courtName());
        assertEquals("PENDING", first.payment().status()); assertNotNull(first.payment().qrCode());
        assertTrue(TiDBLockSqlInspector.lockingSql.stream().anyMatch(sql -> sql.contains("product_variants")), "Stock must still be locked");
        assertTrue(TiDBLockSqlInspector.lockingSql.stream().anyMatch(sql -> sql.contains("orders")), "Order payment creation must still be locked");
        var retryOrder = orders.create(cart, request, key);
        assertEquals(first.order().id(), retryOrder.id());
        assertEquals(1, variants.findById(variant.getId()).orElseThrow().getStockReserved());
    }

    @Test void simultaneousOrdersCannotReserveTheLastSkuTwice() throws Exception {
        variant.adjust(-4);
        variants.saveAndFlush(variant);
        String secondCart = carts.createOrRestore(null).token();
        carts.add(secondCart, variant.getId(), 1);
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        var ready = new java.util.concurrent.CountDownLatch(2);
        var go = new java.util.concurrent.CountDownLatch(1);
        try {
            java.util.function.Function<String, String> purchase = token -> {
                ready.countDown();
                try { go.await(); }
                catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); throw new RuntimeException(interrupted); }
                try {
                    orders.create(token, request("STORE_PICKUP", null, null, null), UUID.randomUUID().toString());
                    return "CREATED";
                } catch (BusinessException failure) { return failure.code(); }
            };
            var first = pool.submit(() -> purchase.apply(cart));
            var second = pool.submit(() -> purchase.apply(secondCart));
            assertTrue(ready.await(5, java.util.concurrent.TimeUnit.SECONDS));
            go.countDown();
            var outcomes = List.of(first.get(15, java.util.concurrent.TimeUnit.SECONDS), second.get(15, java.util.concurrent.TimeUnit.SECONDS));
            assertEquals(1, outcomes.stream().filter("CREATED"::equals).count());
            assertEquals(1, outcomes.stream().filter("INSUFFICIENT_STOCK"::equals).count());
            assertEquals(1, variants.findById(variant.getId()).orElseThrow().getStockReserved());
        } finally { go.countDown(); pool.shutdownNow(); }
    }

    @Test void anotherAccountCannotAttachSomeoneElsesBookingByGuessingCode() {
        signIn(users.save(new UserAccount("other-" + UUID.randomUUID(), "unused", "PLAYER")));
        var failure = assertThrows(BusinessException.class, () -> checkout.checkout(cart,
                request("COURT_DELIVERY", null, playing.getBookingCode(), null), UUID.randomUUID().toString()));
        assertEquals("GUEST_ACCESS_DENIED", failure.code());
        verify(provider, never()).createCheckout(any(), any(), any());
    }

    @Test void earlyCheckedInCustomerCanReceiveItemsBeforeScheduledStart() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        var early = new Booking("PZ" + UUID.randomUUID().toString().substring(0, 12), playing.getCourt(), "Test", "0901234567", null, null,
                now.plusMinutes(15), now.plusHours(2), BigDecimal.valueOf(120000), BigDecimal.valueOf(36000), "{}", "{}", now.plusMinutes(30), 60, 30);
        early.assignOwner(owner.getId()); early.checkIn(now.minusMinutes(1), now); early = bookings.saveAndFlush(early);
        signIn(owner);
        var result = checkout.checkout(cart, request("COURT_DELIVERY", null, early.getBookingCode(), null), UUID.randomUUID().toString());
        assertEquals(early.getId(), result.order().bookingId());
    }

    @Test void paymentOutageKeepsOrderAndRetryUsesSameReservation() {
        doThrow(new IllegalStateException("offline")).when(provider).createCheckout(any(), any(), any());
        String key = UUID.randomUUID().toString();
        var request = request("STORE_PICKUP", null, null, null);
        var first = checkout.checkout(cart, request, key);
        var retry = checkout.checkout(cart, request, key);
        assertNull(first.payment()); assertNotNull(first.paymentError());
        assertEquals(first.order().id(), retry.order().id());
        assertEquals(1, variants.findById(variant.getId()).orElseThrow().getStockReserved());
        assertEquals("NEW", orders.guestDetail(first.order().orderCode(), first.order().guestAccessToken()).status());
    }

    @Test void homeDeliveryRequiresAddressButCounterPickupDoesNot() {
        var failure = assertThrows(BusinessException.class, () -> checkout.checkout(cart,
                request("HOME_DELIVERY", " ", null, null), UUID.randomUUID().toString()));
        assertEquals("ADDRESS_REQUIRED", failure.code());
        var result = checkout.checkout(cart, request("STORE_PICKUP", null, null, null), UUID.randomUUID().toString());
        assertNull(result.order().deliveryAddress()); assertNotNull(result.payment());
    }

    @Test void completedBookingCannotReceiveCourtDeliveryEvenWithValidToken() {
        playing.complete(); bookings.saveAndFlush(playing);
        String token = access.issue("BOOKING", playing.getId());
        assertTrue(checkout.context(null, List.of(new OrderCheckoutService.BookingProof(playing.getBookingCode(), token))).bookings().isEmpty());
        var failure = assertThrows(BusinessException.class, () -> checkout.checkout(cart,
                request("COURT_DELIVERY", null, playing.getBookingCode(), token), UUID.randomUUID().toString()));
        assertEquals("BOOKING_NOT_PLAYING", failure.code());
    }
}
