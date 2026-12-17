package com.pickleball.order.controller;

import com.pickleball.order.dto.OrderResponse;
import com.pickleball.order.service.OrderDeliveryService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin/orders")
public class AdminOrderDeliveryController {
    private final OrderDeliveryService delivery;

    public AdminOrderDeliveryController(OrderDeliveryService delivery) {
        this.delivery = delivery;
    }

    @PostMapping("/{id}/{action:received|delivery-failed|retry-delivery|return-requested|receive-return|cancel-returned|refund-returned}")
    public OrderResponse action(@PathVariable Long id, @PathVariable String action,
                               @Valid @RequestBody OrderDeliveryService.Request request) {
        return delivery.act(id, action, request);
    }

    @GetMapping("/{id}/delivery-history")
    public List<Map<String, Object>> history(@PathVariable Long id) {
        return delivery.history(id);
    }

    @GetMapping("/{id}/refund-due")
    public Map<String, java.math.BigDecimal> refundDue(@PathVariable Long id) {
        return Map.of("amount", delivery.refundDue(id));
    }
}
