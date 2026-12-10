package com.pickleball.report;

import com.pickleball.report.service.AnalyticsService;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import static org.junit.jupiter.api.Assertions.*;

class AnalyticsServiceTest {
    @Test
    void countsCompletedHomeDeliveryAndProductsOnManuallyClosedBookings() {
        JdbcTemplate jdbc = new JdbcTemplate(new DriverManagerDataSource(
                "jdbc:h2:mem:analytics;MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", ""));
        jdbc.execute("create table bookings (id bigint primary key, status varchar(30), start_at timestamp, end_at timestamp, completed_at timestamp, completion_recorded_at timestamp)");
        jdbc.execute("create table booking_items (booking_id bigint, variant_id bigint, product_name varchar(100), quantity int, unit_price decimal(18,2), item_kind varchar(20), status varchar(20))");
        jdbc.execute("create table orders (id bigint primary key, sales_channel varchar(16), fulfillment_method varchar(30), status varchar(30), created_at timestamp, delivered_at timestamp, total_amount decimal(18,2))");
        jdbc.execute("create table order_items (order_id bigint, variant_id bigint, product_name varchar(100), quantity int, unit_price decimal(18,2))");
        jdbc.execute("create table product_variants (id bigint primary key, product_id bigint)");
        jdbc.update("insert into bookings values (1, 'COMPLETED', '2026-12-08 16:30:00', '2026-12-08 17:30:00', '2026-12-08 17:30:00', '2026-12-08 17:31:00')");
        jdbc.update("insert into bookings values (2, 'CHECKED_IN', '2026-12-09 01:00:00', '2026-12-09 02:00:00', null, null)");
        jdbc.update("insert into bookings values (3, 'CANCELLED', '2026-12-09 01:00:00', '2026-12-09 02:00:00', null, null)");
        jdbc.update("insert into bookings values (4, 'COMPLETED', '2026-12-09 01:00:00', '2026-12-09 02:00:00', null, '2026-12-09 02:01:00')");
        jdbc.update("insert into product_variants values (1, 10), (2, 20)");
        jdbc.update("insert into orders values (1, 'ONLINE', 'HOME_DELIVERY', 'COMPLETED', '2026-12-09 01:00:00', '2026-12-09 03:00:00', 200000), (2, 'ONSITE', 'STORE_PICKUP', 'COMPLETED', '2026-12-09 02:00:00', '2026-12-09 02:00:00', 90000), (3, 'ONLINE', 'HOME_DELIVERY', 'NEW', '2026-12-09 02:00:00', null, 200000), (4, 'ONLINE', 'STORE_PICKUP', 'COMPLETED', '2026-12-09 03:00:00', '2026-12-09 04:00:00', 200000)");
        jdbc.update("insert into order_items values (1, 1, 'Vợt', 2, 100000), (2, 2, 'Nước', 3, 30000), (3, 1, 'Vợt', 2, 100000), (4, 1, 'Vợt', 2, 100000)");
        jdbc.update("insert into booking_items values (1, 2, 'Nước', 2, 30000, 'PURCHASE', 'FULFILLED'), (1, 1, 'Vợt mượn', 1, 0, 'LOAN', 'RETURNED'), (4, 2, 'Nước', 4, 30000, 'PURCHASE', 'FULFILLED')");

        var result = new AnalyticsService(jdbc).dashboard(LocalDate.parse("2026-12-08"), LocalDate.parse("2026-12-09"));
        assertEquals(1, result.playDays().get(0).bookings());
        assertEquals(3, result.playDays().get(1).bookings());
        assertEquals(1, result.playHours().get(23).bookings());
        assertEquals(1, result.playHours().get(0).bookings());
        assertEquals(2, result.playHours().get(8).bookings());
        assertEquals(1, result.onlineProducts().size());
        assertEquals(2, result.onlineProducts().get(0).quantity());
        assertEquals(1, result.onsiteProducts().size());
        assertEquals(5, result.onsiteProducts().get(0).quantity());
        assertEquals(0, result.onsiteProducts().get(0).revenue().compareTo(new java.math.BigDecimal("150000.00")));
    }
}
