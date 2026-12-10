package com.pickleball.report;

import com.pickleball.report.service.AnalyticsService;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import static org.junit.jupiter.api.Assertions.*;

class AnalyticsServiceTest {
    @Test
    void countsVietnamPlayDaysAndSeparatesPaidOnlineFromDirectOnsiteSales() {
        JdbcTemplate jdbc = new JdbcTemplate(new DriverManagerDataSource(
                "jdbc:h2:mem:analytics;MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", ""));
        jdbc.execute("create table bookings (status varchar(30), start_at timestamp, end_at timestamp)");
        jdbc.execute("create table orders (id bigint primary key, sales_channel varchar(16), status varchar(30), created_at timestamp, total_amount decimal(18,2))");
        jdbc.execute("create table order_items (order_id bigint, variant_id bigint, product_name varchar(100), quantity int, unit_price decimal(18,2))");
        jdbc.execute("create table product_variants (id bigint primary key, product_id bigint)");
        jdbc.execute("create table payments (id bigint primary key, order_id bigint, status varchar(30), paid_at timestamp, amount decimal(18,2))");
        jdbc.execute("create table refunds (payment_id bigint, status varchar(30), amount decimal(18,2))");
        jdbc.update("insert into bookings values ('COMPLETED', '2026-12-08 16:30:00', '2026-12-08 17:30:00')");
        jdbc.update("insert into bookings values ('CHECKED_IN', '2026-12-09 01:00:00', '2026-12-09 02:00:00')");
        jdbc.update("insert into bookings values ('CANCELLED', '2026-12-09 01:00:00', '2026-12-09 02:00:00')");
        jdbc.update("insert into product_variants values (1, 10), (2, 20)");
        jdbc.update("insert into orders values (1, 'ONLINE', 'COMPLETED', '2026-12-09 01:00:00', 200000), (2, 'ONSITE', 'COMPLETED', '2026-12-09 02:00:00', 90000), (3, 'ONLINE', 'NEW', '2026-12-09 02:00:00', 200000)");
        jdbc.update("insert into order_items values (1, 1, 'Vợt', 2, 100000), (2, 2, 'Nước', 3, 30000), (3, 1, 'Vợt', 2, 100000)");
        jdbc.update("insert into payments values (1, 1, 'SUCCEEDED', '2026-12-09 03:00:00', 200000)");

        var result = new AnalyticsService(jdbc).dashboard(LocalDate.parse("2026-12-08"), LocalDate.parse("2026-12-09"));
        assertEquals(1, result.playDays().get(0).bookings());
        assertEquals(2, result.playDays().get(1).bookings());
        assertEquals(1, result.playHours().get(23).bookings());
        assertEquals(1, result.playHours().get(0).bookings());
        assertEquals(1, result.playHours().get(8).bookings());
        assertEquals(1, result.onlineProducts().size());
        assertEquals(2, result.onlineProducts().get(0).quantity());
        assertEquals(1, result.onsiteProducts().size());
        assertEquals(3, result.onsiteProducts().get(0).quantity());
    }
}
