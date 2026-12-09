package com.pickleball.booking.service;

import com.pickleball.booking.dto.BookingResponse;
import com.pickleball.booking.entity.Booking;
import com.pickleball.booking.entity.BookingItem;
import com.pickleball.booking.repository.BookingItemRepository;
import com.pickleball.booking.repository.BookingRepository;
import com.pickleball.common.exception.BusinessException;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class CustomerBookingService {
    private final BookingRepository bookings;
    private final BookingItemRepository bookingItems;
    private final BookingOperationsQueries operations;

    public CustomerBookingService(BookingRepository bookings, BookingItemRepository bookingItems,
                                  BookingOperationsQueries operations) {
        this.bookings = bookings;
        this.bookingItems = bookingItems;
        this.operations = operations;
    }

    public record History(List<Item> items, int page, int totalPages, long totalElements) {}
    public record Item(BookingResponse booking, String status) {}
    public record Ticket(BookingResponse booking, String status, BookingOperationsQueries.Balance balance) {}

    public History history(Long userId, String group, int page) {
        if (userId == null) throw new BusinessException(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED", "Cần đăng nhập");
        if (page < 0 || !Set.of("all", "upcoming", "completed", "cancelled").contains(group)) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "INVALID_BOOKING_FILTER", "Bộ lọc hoặc trang không hợp lệ");
        }
        var now = LocalDateTime.now(ZoneOffset.UTC);
        var result = bookings.findCustomerHistory(userId, group, now, PageRequest.of(page, 12));
        List<Long> ids = result.getContent().stream().map(Booking::getId).toList();
        Map<Long, List<BookingItem>> byBooking = ids.isEmpty() ? Map.of()
                : bookingItems.findByBookingIdInOrderByIdAsc(ids).stream()
                        .collect(Collectors.groupingBy(item -> item.getBooking().getId()));
        return new History(result.getContent().stream()
                .map(b -> new Item(BookingResponse.from(b, null, byBooking.getOrDefault(b.getId(), List.of())), effectiveStatus(b, now))).toList(),
                result.getNumber(), result.getTotalPages(), result.getTotalElements());
    }

    public Ticket ticket(Long userId, String code) {
        if (userId == null) throw new BusinessException(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED", "Cần đăng nhập");
        // A missing code and another customer's code deliberately have the same response.
        Booking booking = bookings.findOwnedByCode(code, userId).orElseThrow(() ->
                new BusinessException(HttpStatus.NOT_FOUND, "BOOKING_NOT_FOUND", "Không tìm thấy phiếu đặt sân của bạn"));
        return new Ticket(BookingResponse.from(booking, null, bookingItems.findByBookingIdOrderByIdAsc(booking.getId())),
                effectiveStatus(booking, LocalDateTime.now(ZoneOffset.UTC)),
                operations.balance(booking.getId(), booking.getTotalAmount()));
    }

    private static String effectiveStatus(Booking booking, LocalDateTime now) {
        return "HOLD".equals(booking.getStatus()) && !booking.getHoldExpiresAt().isAfter(now)
                ? "EXPIRED" : booking.getStatus();
    }
}
