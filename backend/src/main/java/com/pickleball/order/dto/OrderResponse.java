package com.pickleball.order.dto;

import com.pickleball.order.entity.*;
import java.math.BigDecimal;
import java.util.List;

public record OrderResponse(Long id, String orderCode, String guestName, String guestPhone,
                            String fulfillmentMethod, String deliveryAddress, Long bookingId, String courtName,
                            String status, BigDecimal subtotal, BigDecimal deliveryFee,
                            BigDecimal totalAmount, String currency,
                            List<Line> items, String guestAccessToken, Tracking tracking, BigDecimal paidAmount) {
    public static OrderResponse from(StoreOrder order, List<OrderItem> items, String token) {
        return from(order, items, token, null);
    }

    public static OrderResponse from(StoreOrder order, List<OrderItem> items, String token, BigDecimal paidAmount) {
        Long bookingId = order.getBooking() == null ? null : order.getBooking().getId();
        String courtName = order.getBooking() == null ? null : order.getBooking().getCourt().getName();
        return new OrderResponse(order.getId(), order.getOrderCode(), order.getGuestName(),
                order.getGuestPhone(), order.getFulfillmentMethod(), order.getDeliveryAddress(), bookingId, courtName,
                "REFUND_PENDING".equals(order.getStatus()) ? "CANCELLED" : order.getStatus(),
                order.getSubtotal(), order.getDeliveryFee(),
                order.getTotalAmount(), "VND", items.stream().map(item -> new Line(
                item.getProductName(), item.getSku(), item.getVariantLabel(),
                item.getUnitPrice(), item.getQuantity(), item.getVariant() == null ? null
                        : item.getVariant().getProduct().getImageUrl())).toList(), token,
                new Tracking(time(order.getCreatedAt()), time(order.getConfirmedAt()), time(order.getShippedAt()),
                        time(order.getReceivedAt()), time(order.getCompletedAt()), order.getDeliveryFailureReason(),
                        time(order.getCreatedAt().plusHours(1))), paidAmount);
    }

    private static java.time.OffsetDateTime time(java.time.LocalDateTime value) {
        return value == null ? null : value.atOffset(java.time.ZoneOffset.UTC);
    }

    public record Tracking(java.time.OffsetDateTime createdAt, java.time.OffsetDateTime confirmedAt,
                           java.time.OffsetDateTime shippedAt, java.time.OffsetDateTime receivedAt,
                           java.time.OffsetDateTime completedAt, String failureReason,
                           java.time.OffsetDateTime paymentDeadline) {}

    public record Line(String productName, String sku, String variantLabel,
                       BigDecimal unitPrice, int quantity, String imageUrl) {}
}
