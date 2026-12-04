package com.pickleball.booking.service;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class BookingOperationsQueries {
    private final JdbcTemplate jdbc;
    public BookingOperationsQueries(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record Balance(BigDecimal totalAmount, BigDecimal paidAmount, BigDecimal refundedAmount, BigDecimal remainingAmount) {}
    public record Entry(String action, String reason, OffsetDateTime recordedAt, String actor) {}

    public Balance balance(Long id, BigDecimal total) {
        BigDecimal received = jdbc.queryForObject("select coalesce(sum(amount),0) from payments where booking_id=? and status='SUCCEEDED'", BigDecimal.class, id);
        BigDecimal refunded = jdbc.queryForObject("select coalesce(sum(r.amount),0) from refunds r join payments p on p.id=r.payment_id where p.booking_id=? and r.status='SUCCEEDED'", BigDecimal.class, id);
        BigDecimal paid = received.subtract(refunded).max(BigDecimal.ZERO);
        return new Balance(total, paid, refunded, total.subtract(paid).max(BigDecimal.ZERO));
    }

    public List<Entry> history(Long id) {
        return jdbc.query("select a.action,a.reason,a.created_at,u.username from audit_logs a left join users u on u.id=a.actor_id "
                + "where a.resource_type='BOOKING' and a.resource_id=? order by a.created_at desc,a.id desc",
                (rs, row) -> new Entry(rs.getString(1), rs.getString(2),
                        rs.getObject(3, LocalDateTime.class).atOffset(ZoneOffset.UTC), rs.getString(4)), id);
    }
}
