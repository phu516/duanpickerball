package com.pickleball.setting;

import com.pickleball.setting.service.BookingPolicyService;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import static org.junit.jupiter.api.Assertions.*;

class BookingPolicyServiceTest {
    @Test
    void batchedPolicyReadsKeepDefaultsAndSeeNewSettingsWithoutStaleCache() {
        var jdbc = new JdbcTemplate(new DriverManagerDataSource("jdbc:h2:mem:policy-" + java.util.UUID.randomUUID() + ";DB_CLOSE_DELAY=-1", "sa", ""));
        jdbc.execute("create table settings(setting_key varchar(100) primary key,setting_value varchar(100))");
        var service = new BookingPolicyService(jdbc, 30, 30, 60, 30, 30);
        jdbc.update("insert into settings values (?,?)", "booking.deposit_percent", "40");
        var first = service.getAll("booking.slot_minutes", "booking.minimum_minutes", "booking.deposit_percent");
        assertEquals(30, first.get("booking.slot_minutes"));
        assertEquals(60, first.get("booking.minimum_minutes"));
        assertEquals(40, first.get("booking.deposit_percent"));
        var snapshot = service.snapshot();
        assertEquals(30, snapshot.slotMinutes());
        assertEquals(60, snapshot.minimumMinutes());
        assertEquals(40, snapshot.depositPercent());
        assertEquals(30, snapshot.holdMinutes());
        assertEquals(30, snapshot.arrivalGraceMinutes());
        jdbc.update("update settings set setting_value=? where setting_key=?", "20", "booking.deposit_percent");
        assertEquals(20, service.getAll("booking.deposit_percent").get("booking.deposit_percent"));
        assertEquals(20, service.snapshot().depositPercent());
        assertThrows(IllegalArgumentException.class, () -> service.getAll("unsupported"));
        assertTrue(service.getAll().isEmpty());
    }
}
