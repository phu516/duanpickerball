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
import com.pickleball.payment.provider.ZaloPayPaymentProvider;
import com.pickleball.payment.repository.PaymentRepository;
import com.pickleball.payment.service.PaymentService;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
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
class MobileBankCheckoutIntegrationTest {
    @Autowired PaymentService service;
    @Autowired BookingRepository bookings;
    @Autowired CourtRepository courts;
    @Autowired PaymentRepository payments;
    @Autowired GuestAccessService access;
    @MockitoBean PayosPaymentProvider payos;
    @MockitoBean ZaloPayPaymentProvider zalopay;

    @BeforeEach
    void setUp() {
        when(payos.code()).thenReturn("PAYOS");
        when(zalopay.code()).thenReturn("ZALOPAY");
        when(payos.createCheckout(any(), any(), any())).thenAnswer(call -> {
            Payment payment = call.getArgument(0);
            return new PaymentCheckout(1_000_000_000_000L + payment.getId(), "payos-" + payment.getId(),
                    "https://example.invalid/payos", "payos-qr", "Test", "123", "PZ");
        });
        when(zalopay.createCheckout(any(), any(), any())).thenAnswer(call -> {
            Payment payment = call.getArgument(0);
            return new PaymentCheckout(null, "261213_PZ" + payment.getId(),
                    "https://example.invalid/zalopay", "zalo-qr", null, null, "PZ", "order-token");
        });
    }

    private Booking booking(int holdMinutes) {
        Court court = courts.save(new Court("T" + UUID.randomUUID().toString().substring(0, 8),
                "Test", "Acrylic", true, ""));
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        return bookings.saveAndFlush(new Booking("PZ" + UUID.randomUUID().toString().replace("-", "").substring(0, 12),
                court, "Test", "0900000001", null, null, now.plusHours(1), now.plusHours(2),
                BigDecimal.valueOf(120000), BigDecimal.valueOf(36000), "{}", "{}", now.plusMinutes(holdMinutes), 60, 30));
    }

    @Test
    void newPhoneCheckoutUsesZaloPayAndDesktopCheckoutKeepsPayos() {
        Booking phone = booking(30);
        var phonePayment = service.bookingCheckout(phone.getBookingCode(), access.issue("BOOKING", phone.getId()), true).payment();
        assertEquals("ZALOPAY", phonePayment.provider());
        assertEquals("order-token", payments.findById(phonePayment.paymentId()).orElseThrow().getProviderOrderToken());
        Booking desktop = booking(30);
        var desktopPayment = service.bookingCheckout(desktop.getBookingCode(), access.issue("BOOKING", desktop.getId())).payment();
        assertEquals("PAYOS", desktopPayment.provider());
        verify(zalopay, times(1)).createCheckout(any(), any(), any());
        verify(payos, times(1)).createCheckout(any(), any(), any());
    }

    @Test
    void existingPayosPaymentIsReusedInsteadOfCreatingSecondCharge() {
        Booking booked = booking(30);
        String token = access.issue("BOOKING", booked.getId());
        var old = service.bookingCheckout(booked.getBookingCode(), token).payment();
        var openedOnPhone = service.bookingCheckout(booked.getBookingCode(), token, true).payment();
        assertEquals(old.paymentId(), openedOnPhone.paymentId());
        assertEquals("PAYOS", openedOnPhone.provider());
        verify(zalopay, never()).createCheckout(any(), any(), any());
    }

    @Test
    void phoneCheckoutNearHoldExpiryNeverFallsBackToQr() {
        Booking booked = booking(4);
        String token = access.issue("BOOKING", booked.getId());
        BusinessException failure = assertThrows(BusinessException.class,
                () -> service.bookingCheckout(booked.getBookingCode(), token, true));
        assertEquals("MOBILE_BANK_HOLD_TOO_SHORT", failure.code());
        assertTrue(payments.findByBookingId(booked.getId()).isEmpty());
        verify(payos, never()).createCheckout(any(), any(), any());
        verify(zalopay, never()).createCheckout(any(), any(), any());
    }
}
