package com.pickleball.payment;

import com.pickleball.booking.entity.Booking;
import com.pickleball.booking.repository.BookingRepository;
import com.pickleball.common.exception.BusinessException;
import com.pickleball.common.security.GuestAccessService;
import com.pickleball.court.entity.Court;
import com.pickleball.court.repository.CourtRepository;
import com.pickleball.payment.entity.Payment;
import com.pickleball.payment.provider.PaymentCheckout;
import com.pickleball.payment.provider.PayosPaymentProvider;
import com.pickleball.payment.repository.PaymentRepository;
import com.pickleball.payment.service.PaymentService;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.concurrent.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@SpringBootTest(properties = {"spring.config.import=", "spring.flyway.enabled=false",
        "spring.jpa.hibernate.ddl-auto=create-drop", "app.payment.provider=PAYOS",
        "app.payment.payos.client-id=test", "app.payment.payos.api-key=test", "app.payment.payos.checksum-key=test"})
@ActiveProfiles("test")
class BookingCheckoutIntegrationTest {
    @Autowired PaymentService service;
    @Autowired BookingRepository bookings;
    @Autowired CourtRepository courts;
    @Autowired PaymentRepository payments;
    @Autowired GuestAccessService access;
    @MockitoBean PayosPaymentProvider provider;
    Booking booking;
    String token;

    @BeforeEach
    void setUp() {
        when(provider.code()).thenReturn("PAYOS");
        when(provider.createCheckout(any(), any(), any())).thenAnswer(invocation -> {
            Payment payment = invocation.getArgument(0);
            return new PaymentCheckout(1_000_000_000_000L + payment.getId(), "link-" + payment.getId(),
                    "https://example.invalid/checkout", "qr-" + payment.getId(), "Test", "123", "PZ" + payment.getId());
        });
        Court court = courts.save(new Court("T" + UUID.randomUUID().toString().substring(0, 8), "Test", "Acrylic", true, ""));
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        booking = bookings.saveAndFlush(new Booking("PZ" + UUID.randomUUID().toString().replace("-", "").substring(0, 12),
                court, "Test", "0900000001", null, null, now.plusHours(1), now.plusHours(2),
                BigDecimal.valueOf(120000), BigDecimal.valueOf(36000), "{}", "{}", now.plusMinutes(30), 60, 30));
        token = access.issue("BOOKING", booking.getId());
    }

    @Test
    void oneRequestReturnsBookingAndQrAndReopeningDoesNotContactPayosAgain() {
        var first = service.bookingCheckout(booking.getBookingCode(), token);
        assertEquals(booking.getId(), first.booking().id());
        assertEquals("PENDING", first.payment().status());
        assertNotNull(first.payment().qrCode());
        var reopened = service.bookingCheckout(booking.getBookingCode(), token);
        assertEquals(first.payment().paymentId(), reopened.payment().paymentId());
        verify(provider, times(1)).createCheckout(any(), any(), any());
        verify(provider, never()).getPaymentLink(any());
    }

    @Test
    void simultaneousCheckoutRequestsCreateOnlyOnePayment() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2), go = new CountDownLatch(1);
        Callable<Long> checkout = () -> {
            ready.countDown();
            go.await();
            return service.bookingCheckout(booking.getBookingCode(), token).payment().paymentId();
        };
        try {
            var first = pool.submit(checkout);
            var second = pool.submit(checkout);
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            go.countDown();
            assertEquals(first.get(10, TimeUnit.SECONDS), second.get(10, TimeUnit.SECONDS));
            verify(provider, times(1)).createCheckout(any(), any(), any());
        } finally { pool.shutdownNow(); }
    }

    @Test
    void wrongAccessTokenDoesNotCreatePayment() {
        assertThrows(BusinessException.class, () -> service.bookingCheckout(booking.getBookingCode(), "wrong"));
        verify(provider, never()).createCheckout(any(), any(), any());
    }

    @Test
    void phoneCheckoutDoesNotCreateAnUnusableQrChargeBeforeMerchantIsConfigured() {
        BusinessException failure = assertThrows(BusinessException.class,
                () -> service.bookingCheckout(booking.getBookingCode(), token, true));
        assertEquals("MOBILE_BANK_NOT_CONFIGURED", failure.code());
        assertTrue(payments.findByBookingId(booking.getId()).isEmpty());
        verify(provider, never()).createCheckout(any(), any(), any());
    }

    @Test
    void closedBookingDoesNotCreatePayment() {
        booking.expire();
        bookings.saveAndFlush(booking);
        assertNull(service.bookingCheckout(booking.getBookingCode(), token).payment());
        verify(provider, never()).createCheckout(any(), any(), any());
    }

    @Test
    void receivedAndReviewRequiredDepositsDoNotCreateAnotherCharge() {
        var first = service.bookingCheckout(booking.getBookingCode(), token);
        Payment payment = payments.findById(first.payment().paymentId()).orElseThrow();
        payment.review("review");
        payments.saveAndFlush(payment);
        assertEquals("REVIEW_REQUIRED", service.bookingCheckout(booking.getBookingCode(), token).payment().status());
        payment.succeed("paid");
        payments.saveAndFlush(payment);
        assertEquals("SUCCEEDED", service.bookingCheckout(booking.getBookingCode(), token).payment().status());
        verify(provider, times(1)).createCheckout(any(), any(), any());
        verify(provider, never()).getPaymentLink(any());
    }

    @Test
    void measuresFirstCheckoutAndReuseWithASimulatedSlowProvider() throws Exception {
        doAnswer(invocation -> {
            Thread.sleep(250);
            Payment payment = invocation.getArgument(0);
            return new PaymentCheckout(1_000_000_000_000L + payment.getId(), "slow-link-" + payment.getId(),
                    "https://example.invalid/checkout", "qr", "Test", "123", "PZ");
        }).when(provider).createCheckout(any(), any(), any());
        long started = System.nanoTime();
        var first = service.bookingCheckout(booking.getBookingCode(), token);
        long firstMs = (System.nanoTime() - started) / 1_000_000;
        started = System.nanoTime();
        var reused = service.bookingCheckout(booking.getBookingCode(), token);
        long reusedMs = (System.nanoTime() - started) / 1_000_000;
        assertEquals(first.payment().paymentId(), reused.payment().paymentId());
        verify(provider, times(1)).createCheckout(any(), any(), any());
        verify(provider, never()).getPaymentLink(any());
        System.out.printf("checkout_benchmark simulated_provider_ms=250 first_ms=%d reuse_ms=%d%n", firstMs, reusedMs);
    }
}
