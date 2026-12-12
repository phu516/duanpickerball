package com.pickleball.payment.repository;

import com.pickleball.payment.entity.Payment;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PaymentRepository extends JpaRepository<Payment, Long> {
    List<Payment> findByBookingId(Long bookingId);
    List<Payment> findByOrderId(Long orderId);
    @Query(value = "select * from payments where provider = 'PAYOS' and provider_order_code = :orderCode for update", nativeQuery = true)
    Optional<Payment> findLockedPayosOrder(@Param("orderCode") Long orderCode);
    @Query(value = "select * from payments where provider = 'ZALOPAY' and provider_payment_link_id = :transaction for update", nativeQuery = true)
    Optional<Payment> findLockedZaloPayTransaction(@Param("transaction") String transaction);
    @Query(value = "select * from payments where id = :id for update", nativeQuery = true)
    Optional<Payment> findLockedById(@Param("id") Long id);
}
