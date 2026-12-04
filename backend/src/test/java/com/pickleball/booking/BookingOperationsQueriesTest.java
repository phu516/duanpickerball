package com.pickleball.booking;

import com.pickleball.booking.service.BookingOperationsQueries;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.core.io.ClassPathResource;

import static org.junit.jupiter.api.Assertions.*;

class BookingOperationsQueriesTest {
    @Test
    void remainingBalanceUsesOnlyReceivedMoneyAndCompletedRefunds() {
        var jdbc = new JdbcTemplate(new DriverManagerDataSource("jdbc:h2:mem:operations-" + java.util.UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", ""));
        jdbc.execute("create table payments(id bigint primary key,booking_id bigint,amount decimal(12,2),status varchar(30))");
        jdbc.execute("create table refunds(payment_id bigint,amount decimal(12,2),status varchar(30))");
        jdbc.update("insert into payments values (1,7,30,'SUCCEEDED'),(2,7,100,'PENDING'),(3,7,10,'FAILED'),(4,8,100,'SUCCEEDED')");
        jdbc.update("insert into refunds values (1,5,'SUCCEEDED'),(1,10,'PENDING')");
        var balance = new BookingOperationsQueries(jdbc).balance(7L, BigDecimal.valueOf(100));
        assertEquals(0, BigDecimal.valueOf(25).compareTo(balance.paidAmount()));
        assertEquals(0, BigDecimal.valueOf(5).compareTo(balance.refundedAmount()));
        assertEquals(0, BigDecimal.valueOf(75).compareTo(balance.remainingAmount()));
    }

    @Test
    void historyListsOnlyThisBookingWithActorAndRecordingTime() {
        var jdbc = new JdbcTemplate(new DriverManagerDataSource("jdbc:h2:mem:history-" + java.util.UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", ""));
        jdbc.execute("create table users(id bigint primary key,username varchar(50))");
        jdbc.execute("create table audit_logs(id bigint primary key,actor_id bigint,action varchar(60),resource_type varchar(30),resource_id bigint,reason varchar(500),created_at timestamp)");
        jdbc.update("insert into users values (1,'staff')");
        jdbc.update("insert into audit_logs values (1,1,'BOOKING_ARRIVED','BOOKING',7,'Đến sớm',timestamp '2026-12-04 12:00:00'),"
                + "(2,1,'BOOKING_CHECKED_IN','BOOKING',7,'Nhận sân',timestamp '2026-12-04 13:00:00'),"
                + "(3,1,'BOOKING_COMPLETED','BOOKING',8,'Phiếu khác',timestamp '2026-12-04 14:00:00')");
        var history = new BookingOperationsQueries(jdbc).history(7L);
        assertEquals(2, history.size());
        assertEquals("BOOKING_CHECKED_IN", history.get(0).action());
        assertEquals("staff", history.get(0).actor());
        assertNotNull(history.get(0).recordedAt());
    }

    @Test
    void migrationPreservesOldBookingsAndDefaultsToNoFeeReview() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:lifecycle-schema-" + java.util.UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        var jdbc = new JdbcTemplate(source);
        jdbc.execute("create table bookings(id bigint primary key)");
        jdbc.update("insert into bookings values (1)");
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V25__booking_arrival_and_early_checkout.sql")).execute(source);
        assertEquals(1, jdbc.queryForObject("select count(*) from bookings", Integer.class));
        assertFalse(jdbc.queryForObject("select no_show_review_required from bookings where id=1", Boolean.class));
        assertNull(jdbc.queryForObject("select arrived_at from bookings where id=1", java.sql.Timestamp.class));
    }
}
