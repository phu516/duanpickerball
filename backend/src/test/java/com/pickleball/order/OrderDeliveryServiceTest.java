package com.pickleball.order;

import com.pickleball.audit.service.AuditService;
import com.pickleball.common.exception.BusinessException;
import com.pickleball.inventory.service.InventoryService;
import com.pickleball.order.entity.OrderItem;
import com.pickleball.order.entity.StoreOrder;
import com.pickleball.order.repository.OrderItemRepository;
import com.pickleball.order.repository.OrderRepository;
import com.pickleball.order.service.OrderDeliveryService;
import com.pickleball.payment.entity.Payment;
import com.pickleball.payment.entity.Refund;
import com.pickleball.payment.repository.PaymentRepository;
import com.pickleball.payment.repository.RefundRepository;
import com.pickleball.payment.service.PaymentLinkLifecycleService;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class OrderDeliveryServiceTest {
    OrderRepository orders = mock(OrderRepository.class);
    OrderItemRepository items = mock(OrderItemRepository.class);
    InventoryService inventory = mock(InventoryService.class);
    PaymentRepository payments = mock(PaymentRepository.class);
    RefundRepository refunds = mock(RefundRepository.class);
    PaymentLinkLifecycleService links = mock(PaymentLinkLifecycleService.class);
    AuditService audit = mock(AuditService.class);
    OrderDeliveryService service = new OrderDeliveryService(orders, items, inventory, payments,
            refunds, links, audit, mock(JdbcTemplate.class),
            mock(com.pickleball.order.service.OrderSettlementService.class));
    StoreOrder order;

    @BeforeEach
    void setup() {
        order = new StoreOrder("DH-TEST", null, "Khách thử", "0900000000", null,
                "HOME_DELIVERY", "Địa chỉ", BigDecimal.valueOf(100000), BigDecimal.ZERO);
        order.changeStatus("SHIPPING");
        when(orders.findLockedById(1L)).thenReturn(Optional.of(order));
        when(items.findByOrderId(1L)).thenReturn(List.of());
        when(payments.findByOrderId(1L)).thenReturn(List.of());
    }

    OrderDeliveryService.Request reason() {
        return new OrderDeliveryService.Request("Khách từ chối nhận", null, null);
    }

    @Test
    void failedDeliveryKeepsInventoryReservedAndRejectsRetry() {
        service.act(1L, "delivery-failed", reason());
        assertEquals("DELIVERY_FAILED", order.getStatus());
        assertThrows(BusinessException.class, () -> service.act(1L, "delivery-failed", reason()));
        assertThrows(BusinessException.class, () -> service.act(1L, "retry-delivery", reason()));
        assertEquals("DELIVERY_FAILED", order.getStatus());
        verifyNoInteractions(inventory);
        verify(audit).record("ORDER_DELIVERY_FAILED", "ORDER", 1L, reason().reason());
    }

    @Test
    void receiptIsAnExplicitStepAndDoesNotDeductStock() {
        var result = service.act(1L, "received",
                new OrderDeliveryService.Request("Khách đã nhận đủ hàng", null, null));
        assertEquals("RECEIVED", result.status());
        assertNotNull(result.tracking().receivedAt());
        verifyNoInteractions(inventory);
        assertThrows(BusinessException.class, () -> service.act(1L, "received", reason()));
    }

    @Test
    void cannotCancelBeforeReceivingReturnedGoods() {
        service.act(1L, "delivery-failed", reason());
        service.act(1L, "return-requested", reason());
        assertThrows(BusinessException.class, () -> service.act(1L, "cancel-returned", reason()));
        verifyNoInteractions(inventory);
    }

    @Test
    void returnRequiresEverySkuAndRejectsRepeatStockRestoration() {
        order.changeStatus("RETURN_PENDING");
        OrderItem item = mock(OrderItem.class);
        when(item.getSku()).thenReturn("SKU-1");
        when(item.getQuantity()).thenReturn(3);
        when(items.findByOrderId(1L)).thenReturn(List.of(item));
        assertThrows(BusinessException.class, () -> service.act(1L, "receive-return",
                new OrderDeliveryService.Request("Kiểm hàng", Map.of(), null)));
        var request = new OrderDeliveryService.Request("Đã nhận đủ, một chiếc hỏng", Map.of("SKU-1", 2), null);
        service.act(1L, "receive-return", request);
        assertEquals("CANCELLED", order.getStatus());
        assertThrows(BusinessException.class, () -> service.act(1L, "receive-return", request));
        verify(inventory, times(1)).receiveReturned(List.of(item), Map.of("SKU-1", 2));
    }

    @Test
    void returnStepsAcceptNoNotesAndDefaultToAllOrderedProducts() {
        order.changeStatus("DELIVERY_FAILED");
        service.act(1L, "return-requested", new OrderDeliveryService.Request("", null, null));
        assertEquals("RETURN_PENDING", order.getStatus());
        OrderItem first = mock(OrderItem.class);
        OrderItem second = mock(OrderItem.class);
        when(first.getSku()).thenReturn("PZ-001");
        when(first.getQuantity()).thenReturn(1);
        when(second.getSku()).thenReturn("PZ-002");
        when(second.getQuantity()).thenReturn(3);
        when(items.findByOrderId(1L)).thenReturn(List.of(first, second));
        var noNotes = new OrderDeliveryService.Request(null, null, null);
        service.act(1L, "receive-return", noNotes);
        assertEquals("CANCELLED", order.getStatus());
        verify(inventory).receiveReturned(List.of(first, second), Map.of("PZ-001", 1, "PZ-002", 3));
        assertThrows(BusinessException.class, () -> service.act(1L, "receive-return", noNotes));
        verify(inventory, times(1)).receiveReturned(anyList(), anyMap());
    }

    @Test
    void receivedMoneyMustBeRefundedBeforeCancelling() {
        order.changeStatus("RETURN_PENDING");
        Payment payment = mock(Payment.class);
        when(payment.getStatus()).thenReturn("SUCCEEDED");
        when(payment.getId()).thenReturn(8L);
        when(payment.getAmount()).thenReturn(BigDecimal.valueOf(100000));
        when(payments.findByOrderId(1L)).thenReturn(List.of(payment));
        when(refunds.findByPaymentId(8L)).thenReturn(List.of());
        service.act(1L, "receive-return", new OrderDeliveryService.Request(null, null, null));
        assertEquals("REFUND_PENDING", order.getStatus());
        Refund refund = new Refund(payment, BigDecimal.valueOf(100000), "Hoàn tiền");
        refund.complete("BANK-REFUND-1");
        when(refunds.findByPaymentId(8L)).thenReturn(List.of(refund));
        service.act(1L, "cancel-returned", reason());
        assertEquals("CANCELLED", order.getStatus());
    }

    @Test
    void unpaidReturnedOrderCanBeCancelledWithoutReleasingStockTwice() {
        order.changeStatus("RETURNED");
        service.act(1L, "cancel-returned", reason());
        assertEquals("CANCELLED", order.getStatus());
        verifyNoInteractions(inventory);
        verify(links).cancelForOrder(1L);
    }

    @Test
    void removedRefundConfirmationCannotChangeOrderOrRefundRecords() {
        order.changeStatus("REFUND_PENDING");
        assertThrows(BusinessException.class, () -> service.act(1L, "refund-returned",
                new OrderDeliveryService.Request("Đã chuyển lại tiền", null, "BANK-REFUND-1")));
        assertEquals("REFUND_PENDING", order.getStatus());
        verifyNoInteractions(refunds, inventory);
    }
}
