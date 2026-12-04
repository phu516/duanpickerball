package com.pickleball.booking;

import com.pickleball.booking.dto.BookingRequest;
import com.pickleball.booking.dto.BookingResponse;
import com.pickleball.booking.entity.Booking;
import com.pickleball.booking.repository.BookingRepository;
import com.pickleball.booking.service.BookingService;
import com.pickleball.common.exception.BusinessException;
import com.pickleball.court.entity.Court;
import com.pickleball.court.entity.CourtPriceRule;
import com.pickleball.court.repository.CourtPriceRuleRepository;
import com.pickleball.court.repository.CourtRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.concurrent.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {"spring.config.import=", "spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop",
        "app.booking.deposit-override-amount=0"})
@ActiveProfiles("test")
class BookingServiceIntegrationTest {
    @Autowired BookingService bookings;
    @Autowired BookingRepository bookingRecords;
    @Autowired CourtRepository courts;
    @Autowired CourtPriceRuleRepository prices;
    @Autowired com.pickleball.court.repository.CourtBlockRepository blocks;
    @org.springframework.test.context.bean.override.mockito.MockitoBean
    com.pickleball.setting.service.BookingPolicyService policies;
    @org.springframework.test.context.bean.override.mockito.MockitoBean
    com.pickleball.tournament.service.TournamentService tournaments;
    @org.springframework.test.context.bean.override.mockito.MockitoBean
    com.pickleball.audit.service.AuditService audit;
    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean
    com.pickleball.booking.service.BookingUpdates updates;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactionManager;
    private Court court;
    private OffsetDateTime start;

    @BeforeEach
    void setUp() {
        org.mockito.Mockito.when(policies.snapshot()).thenReturn(
                new com.pickleball.setting.service.BookingPolicyService.Snapshot(30, 60, 30, 30, 30));
        court = courts.save(new Court("T" + UUID.randomUUID().toString().substring(0, 8),
                "Sân kiểm thử", "Acrylic", true, ""));
        for (int day = 1; day <= 7; day++) prices.save(new CourtPriceRule(court, day,
                LocalTime.of(6, 0), LocalTime.of(23, 0), BigDecimal.valueOf(120_000),
                LocalDate.now().minusDays(1), null));
        start = LocalDate.now().plusDays(2).atTime(17, 0).atOffset(ZoneOffset.ofHours(7));
    }

    @Test
    void creationUsesOnePolicySnapshotForPriceDepositAndHold() {
        org.mockito.Mockito.when(policies.snapshot()).thenReturn(
                new com.pickleball.setting.service.BookingPolicyService.Snapshot(30, 60, 40, 17, 12));
        OffsetDateTime before = OffsetDateTime.now(ZoneOffset.UTC).plusMinutes(17);
        BookingResponse hold = bookings.create(request(court.getId(), start, start.plusHours(1)));
        assertEquals(0, BigDecimal.valueOf(120000).compareTo(hold.totalAmount()));
        assertEquals(0, BigDecimal.valueOf(48000).compareTo(hold.depositRequired()));
        assertEquals(12, hold.lateArrivalGraceMinutes());
        assertFalse(hold.holdExpiresAt().isBefore(before));
        assertFalse(hold.holdExpiresAt().isAfter(OffsetDateTime.now(ZoneOffset.UTC).plusMinutes(17)));
        org.mockito.Mockito.verify(policies, org.mockito.Mockito.times(1)).snapshot();
        org.mockito.Mockito.verify(policies, org.mockito.Mockito.never()).get(org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void laterBookingsReadChangedPoliciesInsteadOfAStaleSnapshot() {
        BookingResponse first = bookings.create(request(court.getId(), start, start.plusHours(1)));
        org.mockito.Mockito.when(policies.snapshot()).thenReturn(
                new com.pickleball.setting.service.BookingPolicyService.Snapshot(30, 60, 50, 15, 20));
        BookingResponse next = bookings.create(request(court.getId(), start.plusHours(1), start.plusHours(2)));
        assertEquals(0, BigDecimal.valueOf(36000).compareTo(first.depositRequired()));
        assertEquals(0, BigDecimal.valueOf(60000).compareTo(next.depositRequired()));
        assertEquals(20, next.lateArrivalGraceMinutes());
    }

    @Test
    void confirmedCheckedInAndNoShowBookingsBlockOverlappingSlots() {
        int day = 0;
        for (String status : java.util.List.of("CONFIRMED", "CHECKED_IN", "NO_SHOW")) {
            OffsetDateTime from = start.plusDays(day++);
            Booking existing = confirmedBookingAt(from.withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime());
            if (status.equals("CHECKED_IN")) existing.checkIn();
            if (status.equals("NO_SHOW")) existing.markNoShow();
            bookingRecords.saveAndFlush(existing);
            BusinessException error = assertThrows(BusinessException.class,
                    () -> bookings.create(request(court.getId(), from.plusMinutes(30), from.plusMinutes(90))));
            assertEquals("COURT_UNAVAILABLE", error.code(), status);
        }
    }

    @Test
    void expiredHoldsCancelledAndCompletedBookingsDoNotBlockNewHolds() {
        int day = 0;
        for (String status : java.util.List.of("HOLD", "CANCELLED", "COMPLETED")) {
            OffsetDateTime from = start.plusDays(day++);
            Booking old = confirmedBookingAt(from.withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime());
            if (status.equals("HOLD")) {
                org.springframework.test.util.ReflectionTestUtils.setField(old, "status", "HOLD");
                org.springframework.test.util.ReflectionTestUtils.setField(old, "holdExpiresAt", LocalDateTime.now(ZoneOffset.UTC).minusMinutes(5));
            } else if (status.equals("CANCELLED")) old.cancel("Test");
            else old.complete();
            bookingRecords.saveAndFlush(old);
            assertEquals("HOLD", bookings.create(request(court.getId(), from, from.plusHours(1))).status(), status);
        }
    }

    @Test
    void activeCourtBlockPreventsBookingAndCancellingItFreesTheSlot() {
        LocalDateTime from = start.withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime();
        var block = blocks.saveAndFlush(new com.pickleball.court.entity.CourtBlock(court, from, from.plusHours(1), "Test", null));
        BusinessException error = assertThrows(BusinessException.class,
                () -> bookings.create(request(court.getId(), start, start.plusHours(1))));
        assertEquals("COURT_UNAVAILABLE", error.code());
        block.cancel();
        blocks.saveAndFlush(block);
        assertEquals("HOLD", bookings.create(request(court.getId(), start, start.plusHours(1))).status());
    }

    @Test
    void depositNotificationIsSentOnlyAfterCommit() {
        BookingResponse hold = bookings.create(request(court.getId(), start, start.plusHours(1)));
        new org.springframework.transaction.support.TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            bookings.confirmPaidDeposit(hold.id());
            org.mockito.Mockito.verify(updates, org.mockito.Mockito.never()).confirmed(org.mockito.ArgumentMatchers.any());
        });
        org.mockito.Mockito.verify(updates).confirmed(new com.pickleball.booking.service.BookingUpdates.DepositConfirmed(hold.id()));
    }

    @Test
    void rolledBackDepositDoesNotNotifyAdmin() {
        BookingResponse hold = bookings.create(request(court.getId(), start, start.plusHours(1)));
        new org.springframework.transaction.support.TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            bookings.confirmPaidDeposit(hold.id());
            status.setRollbackOnly();
        });
        org.mockito.Mockito.verify(updates, org.mockito.Mockito.never()).confirmed(org.mockito.ArgumentMatchers.any());
        assertEquals("HOLD", bookings.getGuest(hold.bookingCode(), hold.guestAccessToken()).status());
    }

    @Test
    void lastHourCanBeBookedButHalfHourIsRejected() {
        OffsetDateTime lateStart = start.withHour(22).withMinute(0);
        BookingResponse lastHour = bookings.create(request(court.getId(), lateStart, lateStart.plusHours(1)));
        assertEquals("HOLD", lastHour.status());
        assertEquals(0, BigDecimal.valueOf(120_000).compareTo(lastHour.totalAmount()));
        BusinessException tooShort = assertThrows(BusinessException.class,
                () -> bookings.create(request(court.getId(), start, start.plusMinutes(30))));
        assertEquals("INVALID_DURATION", tooShort.code());
    }

    @Test
    void oneGuestCanHoldSeveralIndependentCourtsAndAdjacentSlots() {
        BookingResponse first = bookings.create(request(court.getId(), start, start.plusHours(2)));
        BookingResponse adjacent = bookings.create(request(court.getId(), start.plusHours(2), start.plusHours(4)));
        assertNotEquals(first.bookingCode(), adjacent.bookingCode());
        assertEquals(BigDecimal.valueOf(240_000).setScale(2), first.totalAmount());
        BusinessException conflict = assertThrows(BusinessException.class,
                () -> bookings.create(request(court.getId(), start.plusHours(1), start.plusHours(3))));
        assertEquals("COURT_UNAVAILABLE", conflict.code());
        BookingResponse cancelled = bookings.adminCancel(first.id(), "Kiểm thử hủy phiếu");
        assertEquals("CANCELLED", cancelled.status());
        assertEquals("HOLD", bookings.getGuest(adjacent.bookingCode(), adjacent.guestAccessToken()).status());
    }

    @Test
    void onlyOneConcurrentRequestCanHoldSameCourtAndTime() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        Callable<Boolean> attempt = () -> {
            ready.countDown();
            go.await();
            try { bookings.create(request(court.getId(), start, start.plusHours(2))); return true; }
            catch (BusinessException exception) {
                assertEquals("COURT_UNAVAILABLE", exception.code());
                return false;
            }
        };
        try {
            Future<Boolean> a = pool.submit(attempt);
            Future<Boolean> b = pool.submit(attempt);
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            go.countDown();
            assertNotEquals(a.get(10, TimeUnit.SECONDS), b.get(10, TimeUnit.SECONDS));
        } finally { pool.shutdownNow(); }
    }

    @Test
    void retryWithSameRequestKeyReturnsSameBooking() {
        BookingRequest request = request(court.getId(), start, start.plusHours(2));
        String key = UUID.randomUUID().toString();
        BookingResponse first = bookings.create(request, key);
        BookingResponse retry = bookings.create(request, key);
        assertEquals(first.id(), retry.id());
        assertNotEquals(first.guestAccessToken(), retry.guestAccessToken());
    }

    @Test
    void checkInIsAllowedOnlyFromThirtyMinutesBeforeStart() {
        Booking tooEarly = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(31));
        BusinessException error = assertThrows(BusinessException.class,
                () -> bookings.checkIn(tooEarly.getId()));
        assertEquals("ARRIVAL_TOO_EARLY", error.code());

        Booking earlyArrival = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(29));
        assertEquals("CHECKED_IN", bookings.checkIn(earlyArrival.getId()).status());
    }

    @Test
    void retryingCheckInReturnsTheAlreadySavedResult() {
        Booking booking = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(5));
        assertEquals("CHECKED_IN", bookings.checkIn(booking.getId()).status());
        assertEquals("CHECKED_IN", bookings.checkIn(booking.getId()).status());
        assertEquals("CHECKED_IN", bookings.adminDetail(booking.getId()).status());
    }

    @Test
    void concurrentCheckInsBothReturnTheSameSavedStatus() throws Exception {
        Booking booking = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(5));
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        Callable<String> attempt = () -> {
            ready.countDown();
            go.await();
            return bookings.checkIn(booking.getId()).status();
        };
        try {
            Future<String> first = pool.submit(attempt);
            Future<String> second = pool.submit(attempt);
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            go.countDown();
            assertEquals("CHECKED_IN", first.get(10, TimeUnit.SECONDS));
            assertEquals("CHECKED_IN", second.get(10, TimeUnit.SECONDS));
        } finally { pool.shutdownNow(); }
    }

    @Test
    void checkInStillRejectsLateArrivalAndUnpaidBookings() {
        Booking late = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(31));
        BusinessException lateError = assertThrows(BusinessException.class, () -> bookings.checkIn(late.getId()));
        assertEquals("ARRIVAL_TOO_LATE", lateError.code());
        BookingResponse unpaid = bookings.create(request(court.getId(), start, start.plusHours(1)));
        BusinessException unpaidError = assertThrows(BusinessException.class, () -> bookings.checkIn(unpaid.id()));
        assertEquals("INVALID_CHECK_IN", unpaidError.code());
    }

    @Test
    void retryDoesNotReopenACompletedBooking() {
        Booking completed = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).minusHours(3));
        completed.complete();
        bookingRecords.saveAndFlush(completed);
        BusinessException error = assertThrows(BusinessException.class, () -> bookings.checkIn(completed.getId()));
        assertEquals("INVALID_CHECK_IN", error.code());
        assertEquals("COMPLETED", bookings.adminDetail(completed.getId()).status());
    }

    @Test
    void releasingUnpaidHoldFreesCourtAndRequiresBookingToken() {
        BookingResponse hold = bookings.create(request(court.getId(), start, start.plusHours(2)));
        assertThrows(BusinessException.class, () -> bookings.releaseUnpaidHold(hold.bookingCode(), "invalid-token"));
        assertEquals("HOLD", bookings.getGuest(hold.bookingCode(), hold.guestAccessToken()).status());
        assertEquals("EXPIRED", bookings.releaseUnpaidHold(hold.bookingCode(), hold.guestAccessToken()).status());
        assertEquals("EXPIRED", bookings.releaseUnpaidHold(hold.bookingCode(), hold.guestAccessToken()).status());
        assertEquals("HOLD", bookings.create(request(court.getId(), start, start.plusHours(2))).status());
    }

    @Test
    void releasingHoldDoesNotCancelConfirmedBooking() {
        BookingResponse hold = bookings.create(request(court.getId(), start, start.plusHours(2)));
        bookings.confirmPaidDeposit(hold.id());
        assertEquals("CONFIRMED", bookings.releaseUnpaidHold(hold.bookingCode(), hold.guestAccessToken()).status());
    }

    private Booking confirmedBookingAt(LocalDateTime startAt) {
        Booking booking = new Booking("PZ" + UUID.randomUUID().toString().replace("-", "").substring(0, 12),
                court, "Khách thử", "0901234567", null, null, startAt, startAt.plusHours(2),
                BigDecimal.valueOf(240_000), BigDecimal.valueOf(2_000), "{}", "{}",
                LocalDateTime.now(ZoneOffset.UTC).plusMinutes(30), 120, 30);
        booking.confirm();
        return bookingRecords.saveAndFlush(booking);
    }

    private BookingRequest request(Long courtId, OffsetDateTime from, OffsetDateTime to) {
        return new BookingRequest(courtId, "Khách thử", "0901234567", null, null, from, to);
    }
}
