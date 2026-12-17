package com.pickleball.order.service;

import com.pickleball.audit.service.AuditService;
import com.pickleball.common.exception.BusinessException;
import com.pickleball.inventory.service.InventoryService;
import com.pickleball.order.dto.OrderResponse;
import com.pickleball.order.repository.OrderRepository;
import com.pickleball.order.repository.OrderItemRepository;
import com.pickleball.payment.repository.PaymentRepository;
import com.pickleball.payment.repository.RefundRepository;
import com.pickleball.payment.service.PaymentLinkLifecycleService;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OrderDeliveryService {
    private final OrderRepository orders;
    private final OrderItemRepository items;
    private final InventoryService inventory;
    private final PaymentRepository payments;
    private final RefundRepository refunds;
    private final PaymentLinkLifecycleService paymentLinks;
    private final AuditService audit;
    private final JdbcTemplate jdbc;
    private final OrderSettlementService settlement;

    public OrderDeliveryService(OrderRepository orders, OrderItemRepository items,
            InventoryService inventory, PaymentRepository payments, RefundRepository refunds,
            PaymentLinkLifecycleService paymentLinks, AuditService audit, JdbcTemplate jdbc,
            OrderSettlementService settlement) {
        this.orders = orders;
        this.items = items;
        this.inventory = inventory;
        this.payments = payments;
        this.refunds = refunds;
        this.paymentLinks = paymentLinks;
        this.audit = audit;
        this.jdbc = jdbc;
        this.settlement = settlement;
    }

    @Transactional
    public OrderResponse act(Long id, String action, Request request) {
        boolean returnAction = "return-requested".equals(action) || "receive-return".equals(action);
        if (request == null || (!returnAction && (request.reason() == null || request.reason().isBlank()))
                || (request.reason() != null && request.reason().length() > 250)) {
            throw conflict("Cần lý do từ 1 đến 250 ký tự");
        }
        var order = orders.findLockedById(id).orElseThrow(() ->
                new BusinessException(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng"));
        if (!"HOME_DELIVERY".equals(order.getFulfillmentMethod())
                && !(List.of("received", "refund-returned").contains(action)
                    && "STORE_PICKUP".equals(order.getFulfillmentMethod()))) {
            throw conflict("Chỉ áp dụng cho đơn giao tận nhà");
        }
        String current = order.getStatus();
        String next = switch (action) {
            case "received" -> List.of("SHIPPING", "READY_FOR_PICKUP").contains(current) ? "RECEIVED" : null;
            case "delivery-failed" -> current.equals("SHIPPING") ? "DELIVERY_FAILED" : null;
            case "retry-delivery" -> current.equals("DELIVERY_FAILED") ? "SHIPPING" : null;
            case "return-requested" -> current.equals("DELIVERY_FAILED") ? "RETURN_PENDING" : null;
            case "receive-return" -> current.equals("RETURN_PENDING") ? "RETURNED" : null;
            case "cancel-returned" -> List.of("RETURNED", "REFUND_PENDING").contains(current)
                    ? "CANCELLED" : null;
            case "refund-returned" -> current.equals("REFUND_PENDING") ? "CANCELLED" : null;
            default -> null;
        };
        if (next == null) throw conflict("Trạng thái đơn đã thay đổi hoặc thao tác không hợp lệ");
        var lines = items.findByOrderId(id);
        String reason = request.reason() == null ? "" : request.reason().trim();
        if (returnAction && reason.isEmpty()) {
            reason = "receive-return".equals(action) ? "Admin xác nhận đã nhận lại toàn bộ hàng của đơn"
                    : "Admin yêu cầu nhận hàng trả về";
        }
        if ("delivery-failed".equals(action)) order.recordDeliveryFailure(reason);
        if ("receive-return".equals(action)) {
            Map<String, Integer> sellable = request.sellableQuantities() == null
                    ? lines.stream().collect(java.util.stream.Collectors.toMap(line -> line.getSku(), line -> line.getQuantity()))
                    : request.sellableQuantities();
            if (sellable.size() != lines.size()
                    || lines.stream().anyMatch(line -> !sellable.containsKey(line.getSku())
                    || sellable.get(line.getSku()) == null || sellable.get(line.getSku()) < 0
                    || sellable.get(line.getSku()) > line.getQuantity())) {
                throw conflict("Nhập số lượng còn bán được cho từng sản phẩm, từ 0 đến số lượng của đơn");
            }
            inventory.receiveReturned(lines, sellable);
            for (var line : lines) {
                audit.record("ORDER_RETURN_ITEM", "ORDER", id, line.getSku() + ": nhận về "
                        + line.getQuantity() + ", còn bán được " + sellable.get(line.getSku())
                        + ", hỏng " + (line.getQuantity() - sellable.get(line.getSku())));
            }
        }
        if ("cancel-returned".equals(action) || "receive-return".equals(action)) {
            next = "CANCELLED";
            // Stop accepting new checkouts before checking all recorded receipts/refunds.
            paymentLinks.cancelForOrder(id);
            for (var payment : payments.findByOrderId(id)) {
                if (!List.of("SUCCEEDED", "REVIEW_REQUIRED").contains(payment.getStatus())) continue;
                BigDecimal completedRefunds = refunds.findByPaymentId(payment.getId()).stream()
                        .filter(refund -> "SUCCEEDED".equals(refund.getStatus()))
                        .map(refund -> refund.getAmount()).reduce(BigDecimal.ZERO, BigDecimal::add);
                if (completedRefunds.compareTo(payment.getAmount()) < 0) next = "REFUND_PENDING";
            }
        }
        if ("refund-returned".equals(action)) {
            if (request.reference() == null || request.reference().isBlank()
                    || request.reference().length() > 200) {
                throw conflict("Cần mã giao dịch hoặc chứng từ của khoản tiền đã hoàn thực tế");
            }
            for (var received : payments.findByOrderId(id)) {
                var payment = payments.findLockedById(received.getId()).orElseThrow();
                if (!List.of("SUCCEEDED", "REVIEW_REQUIRED").contains(payment.getStatus())) continue;
                var existing = refunds.findByPaymentId(payment.getId());
                BigDecimal allocated = existing.stream().filter(r -> !"FAILED".equals(r.getStatus()))
                        .map(r -> r.getAmount()).reduce(BigDecimal.ZERO, BigDecimal::add);
                for (var refund : existing) {
                    if ("PENDING".equals(refund.getStatus())) {
                        refund.complete(request.reference().trim());
                        audit.record("REFUND_CONFIRMED", "REFUND", refund.getId(), reason + "; " + request.reference());
                    }
                }
                BigDecimal remaining = payment.getAmount().subtract(allocated);
                if (remaining.signum() > 0) {
                    var refund = refunds.save(new com.pickleball.payment.entity.Refund(payment, remaining, reason));
                    refund.complete(request.reference().trim());
                    audit.record("REFUND_CONFIRMED", "REFUND", refund.getId(), reason + "; " + request.reference());
                }
            }
            reason += "; Chứng từ hoàn tiền: " + request.reference().trim();
        }
        order.changeStatus(next);
        audit.record("ORDER_" + action.toUpperCase(java.util.Locale.ROOT).replace('-', '_'),
                "ORDER", id, reason);
        return OrderResponse.from(order, lines, null, settlement.paid(id));
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> history(Long id) {
        return jdbc.query("""
                select a.action, a.reason, a.created_at as createdAt, u.username
                from audit_logs a left join users u on u.id = a.actor_id
                where a.resource_type = 'ORDER' and a.resource_id = ?
                order by a.created_at, a.id
                """, (row, index) -> {
                    Map<String, Object> entry = new java.util.LinkedHashMap<>();
                    entry.put("action", row.getString("action"));
                    entry.put("reason", row.getString("reason"));
                    entry.put("createdAt", row.getTimestamp("createdAt").toLocalDateTime()
                            .atOffset(java.time.ZoneOffset.UTC).toString());
                    entry.put("username", row.getString("username"));
                    return entry;
                }, id);
    }

    @Transactional(readOnly = true)
    public BigDecimal refundDue(Long id) {
        return payments.findByOrderId(id).stream()
                .filter(payment -> List.of("SUCCEEDED", "REVIEW_REQUIRED").contains(payment.getStatus()))
                .map(payment -> payment.getAmount().subtract(refunds.findByPaymentId(payment.getId()).stream()
                        .filter(refund -> "SUCCEEDED".equals(refund.getStatus()))
                        .map(refund -> refund.getAmount()).reduce(BigDecimal.ZERO, BigDecimal::add)))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private BusinessException conflict(String message) {
        return new BusinessException(HttpStatus.CONFLICT, "INVALID_ORDER_DELIVERY_ACTION", message);
    }

    public record Request(@Size(max = 250) String reason,
                          Map<String, Integer> sellableQuantities, String reference) {}
}
