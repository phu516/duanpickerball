package com.pickleball.payment.controller;

import com.pickleball.payment.service.PaymentService;
import com.pickleball.common.exception.BusinessException;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ConditionalOnProperty(name = "app.payment.zalopay.enabled", havingValue = "true")
public class ZaloPayWebhookController {
    private final PaymentService payments;
    public ZaloPayWebhookController(PaymentService payments) { this.payments = payments; }

    @PostMapping("/api/v1/webhooks/zalopay")
    public Map<String, Object> receive(@RequestBody Callback body) {
        if (body.type() == null || body.type() != 1)
            throw new BusinessException(HttpStatus.BAD_REQUEST, "ZALOPAY_CALLBACK_INVALID", "Loại callback không hợp lệ");
        payments.receiveZaloPayCallback(body.data(), body.mac());
        return Map.of("return_code", 1, "return_message", "Success");
    }

    public record Callback(String data, String mac, Integer type) {}
}
