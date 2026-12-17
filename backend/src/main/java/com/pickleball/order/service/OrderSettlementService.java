package com.pickleball.order.service;

import com.pickleball.payment.repository.PaymentRepository;
import com.pickleball.payment.repository.RefundRepository;
import java.math.BigDecimal;
import org.springframework.stereotype.Service;

@Service
public class OrderSettlementService {
    private final PaymentRepository payments;
    private final RefundRepository refunds;

    public OrderSettlementService(PaymentRepository payments, RefundRepository refunds) {
        this.payments = payments;
        this.refunds = refunds;
    }

    public BigDecimal paid(Long orderId) {
        return payments.findByOrderId(orderId).stream()
                .filter(payment -> "SUCCEEDED".equals(payment.getStatus()))
                .map(payment -> payment.getAmount().subtract(refunds.findByPaymentId(payment.getId()).stream()
                        .filter(refund -> !"FAILED".equals(refund.getStatus()))
                        .map(refund -> refund.getAmount()).reduce(BigDecimal.ZERO, BigDecimal::add)))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
