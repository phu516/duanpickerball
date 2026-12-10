package com.pickleball.booking.dto;

import com.pickleball.booking.entity.Booking;
import com.pickleball.booking.entity.BookingItem;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;

public record BookingResponse(Long id, String bookingCode, Long courtId, String courtName,
                              String guestName, String guestPhone, String guestEmail,
                              OffsetDateTime startAt, OffsetDateTime endAt,
                              OffsetDateTime createdAt,
                              BigDecimal totalAmount, BigDecimal courtAmount, BigDecimal itemsAmount,
                              BigDecimal depositRequired,
                              String status, OffsetDateTime holdExpiresAt,
                              OffsetDateTime cancelledAt, String cancelReason,
                              int lateArrivalGraceMinutes,
                              String currency, String guestAccessToken,
                              OffsetDateTime arrivedAt, OffsetDateTime arrivalRecordedAt,
                              OffsetDateTime checkedInAt, OffsetDateTime checkInRecordedAt,
                              OffsetDateTime completedAt, OffsetDateTime completionRecordedAt,
                              boolean noShowReviewRequired,
                              List<Item> items) {
    public record Item(Long id, Long variantId, Long loanAccessoryId, String productName, String sku,
                       BigDecimal unitPrice, int quantity, BigDecimal lineTotal, String status, String itemKind) {}

    public static BookingResponse from(Booking booking, String token) {
        return from(booking, token, List.of());
    }

    public static BookingResponse from(Booking booking, String token, List<BookingItem> bookingItems) {
        List<BookingItem> activeItems = bookingItems == null ? List.of()
                : bookingItems.stream().filter(item -> !"RELEASED".equals(item.getStatus())).toList();
        BigDecimal itemsAmount = activeItems.stream()
                .map(item -> item.getUnitPrice().multiply(BigDecimal.valueOf(item.getQuantity())))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal courtAmount = booking.getTotalAmount().subtract(itemsAmount).max(BigDecimal.ZERO);
        List<Item> mappedItems = activeItems.stream()
                .map(item -> new Item(item.getId(),
                        item.getVariant() != null ? item.getVariant().getId() : null,
                        item.getLoanAccessory() != null ? item.getLoanAccessory().getId() : null,
                        item.getProductName(),
                        item.getSku(), item.getUnitPrice(), item.getQuantity(),
                        item.getUnitPrice().multiply(BigDecimal.valueOf(item.getQuantity())),
                        item.getStatus(), item.getItemKind()))
                .toList();
        return new BookingResponse(booking.getId(), booking.getBookingCode(),
                booking.getCourt().getId(), booking.getCourt().getName(),
                booking.getGuestName(), booking.getGuestPhone(), booking.getGuestEmail(),
                booking.getStartAt().atOffset(ZoneOffset.UTC),
                booking.getEndAt().atOffset(ZoneOffset.UTC),
                booking.getCreatedAt().atOffset(ZoneOffset.UTC),
                booking.getTotalAmount(), courtAmount, itemsAmount,
                booking.getDepositRequired(), booking.getStatus(),
                booking.getHoldExpiresAt().atOffset(ZoneOffset.UTC),
                booking.getCancelledAt() == null ? null : booking.getCancelledAt().atOffset(ZoneOffset.UTC),
                booking.getCancelReason(),
                booking.getLateArrivalGraceMinutesSnapshot(), "VND", token,
                utc(booking.getArrivedAt()), utc(booking.getArrivalRecordedAt()),
                utc(booking.getCheckedInAt()), utc(booking.getCheckInRecordedAt()),
                utc(booking.getCompletedAt()), utc(booking.getCompletionRecordedAt()),
                booking.isNoShowReviewRequired(), mappedItems);
    }
    private static OffsetDateTime utc(java.time.LocalDateTime value) { return value == null ? null : value.atOffset(ZoneOffset.UTC); }
}
