package com.pickleball.order.service;

import com.pickleball.auth.repository.UserAccountRepository;
import com.pickleball.booking.entity.Booking;
import com.pickleball.booking.repository.BookingRepository;
import com.pickleball.common.security.GuestAccessService;
import com.pickleball.order.dto.OrderResponse;
import com.pickleball.payment.dto.PaymentResponse;
import com.pickleball.payment.service.PaymentService;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OrderCheckoutService {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(OrderCheckoutService.class);
    private final UserAccountRepository users;
    private final BookingRepository bookings;
    private final GuestAccessService access;
    private final OrderService orders;
    private final PaymentService payments;

    public OrderCheckoutService(UserAccountRepository users, BookingRepository bookings,
            GuestAccessService access, OrderService orders, PaymentService payments) {
        this.users = users; this.bookings = bookings; this.access = access;
        this.orders = orders; this.payments = payments;
    }

    @Transactional(readOnly = true)
    public Context context(Authentication auth, List<BookingProof> proofs) {
        var account = auth == null || !auth.isAuthenticated() ? null
                : users.findByUsername(auth.getName()).filter(user -> user.isEnabled()).orElse(null);
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        Map<Long, Booking> available = new LinkedHashMap<>();
        if (account != null) bookings.findPlayingByOwner(account.getId(), now)
                .forEach(booking -> available.put(booking.getId(), booking));
        // Existing bookings may predate account ownership. A valid guest token remains proof of access.
        // Bulk authorization avoids one database round trip for every old browser token.
        var ids = access.permittedResourceIds((proofs == null ? List.<BookingProof>of() : proofs)
                .stream().map(BookingProof::token).toList(), "BOOKING");
        if (!ids.isEmpty()) bookings.findPlayingByIds(ids, now)
                .forEach(booking -> available.put(booking.getId(), booking));
        var playing = available.values().stream().filter(booking -> "CHECKED_IN".equals(booking.getStatus())
                && now.isBefore(booking.getEndAt())
                && !now.isBefore(booking.getCheckedInAt() == null ? booking.getStartAt() : booking.getCheckedInAt()))
                .map(booking -> new PlayingBooking(booking.getBookingCode(), booking.getCourt().getName(), booking.getGuestName(), booking.getGuestPhone()))
                .toList();
        return new Context(account == null ? "" : Objects.toString(account.getFullName(), ""),
                account == null ? "" : Objects.toString(account.getPhone(), ""),
                account == null ? "" : Objects.toString(account.getEmail(), ""), playing);
    }

    // Deliberately no encompassing transaction: retain the committed order and stock reservation
    // when the payment provider is unavailable, so retries reuse the same order.
    public Checkout checkout(String cookie, OrderService.CreateOrder request, String key) {
        return checkout(cookie, request, key, false);
    }

    public Checkout checkout(String cookie, OrderService.CreateOrder request, String key, boolean mobileBank) {
        payments.requireMobileBankReady(mobileBank);
        OrderResponse order = orders.create(cookie, request, key);
        try {
            return new Checkout(order, payments.createOrderPayment(order.orderCode(), order.guestAccessToken(), mobileBank), null);
        } catch (RuntimeException failure) {
            log.warn("order_checkout payment_unavailable order_id={} failure_type={}", order.id(), failure.getClass().getSimpleName());
            return new Checkout(order, null, "Đơn đã được tạo. Chưa tải được phương thức thanh toán, vui lòng thử lại trên đơn này.");
        }
    }

    public record BookingProof(@NotBlank @Size(max = 40) String code, @NotBlank @Size(max = 2000) String token) {}
    public record PlayingBooking(String bookingCode, String courtName, String name, String phone) {}
    public record Context(String name, String phone, String email, List<PlayingBooking> bookings) {}
    public record Checkout(OrderResponse order, PaymentResponse payment, String paymentError) {}
}
