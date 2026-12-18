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
    @Autowired com.pickleball.booking.service.CustomerBookingService customerBookings;
    @Autowired BookingRepository bookingRecords;
    @Autowired CourtRepository courts;
    @Autowired CourtPriceRuleRepository prices;
    @Autowired com.pickleball.court.repository.CourtBlockRepository blocks;
    @Autowired com.pickleball.payment.service.PaymentService paymentService;
    @Autowired com.pickleball.booking.service.BookingOperationsQueries operationQueries;
    @Autowired com.pickleball.booking.service.BookingAutoCompletionService autoCompletion;
    @Autowired com.pickleball.payment.repository.PaymentRepository paymentRecords;
    @Autowired com.pickleball.payment.repository.RefundRepository refundRecords;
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
    void checkInIsAllowedOnlyFromFifteenMinutesBeforeStart() {
        Booking tooEarly = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(16));
        BusinessException error = assertThrows(BusinessException.class,
                () -> bookings.checkIn(tooEarly.getId()));
        assertEquals("ARRIVAL_TOO_EARLY", error.code());
        assertEquals("CONFIRMED", bookingRecords.findById(tooEarly.getId()).orElseThrow().getStatus());

        Booking earlyArrival = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(15));
        assertEquals("CHECKED_IN", bookings.checkIn(earlyArrival.getId()).status());
    }

    @Test
    void retryingCheckInReturnsTheAlreadySavedResult() {
        Booking booking = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(1));
        assertEquals("CHECKED_IN", bookings.checkIn(booking.getId()).status());
        assertEquals("CHECKED_IN", bookings.checkIn(booking.getId()).status());
        assertEquals("CHECKED_IN", bookings.adminDetail(booking.getId()).status());
    }

    @Test
    void concurrentCheckInsBothReturnTheSameSavedStatus() throws Exception {
        Booking booking = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(1));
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
        assertEquals("REASON_REQUIRED", lateError.code());
        assertEquals("CHECKED_IN", bookings.checkIn(late.getId(),
                new com.pickleball.booking.dto.BookingLifecycleRequest(null, "Nhân viên quên xác nhận khách đến")).status());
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

    @Test
    void arrivalAnHourEarlyWaitsForCourtAndKeepsTheReservedSlotAndPrice() {
        Booking booking = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).plusHours(1));
        var arrived = bookings.arrive(booking.getId(), null, false);
        assertEquals("ARRIVED", arrived.status());
        assertNotNull(arrived.arrivedAt());
        assertNull(arrived.checkedInAt());
        assertEquals(booking.getStartAt().atOffset(ZoneOffset.UTC).truncatedTo(java.time.temporal.ChronoUnit.MILLIS), arrived.startAt().truncatedTo(java.time.temporal.ChronoUnit.MILLIS));
        assertEquals(0, booking.getTotalAmount().compareTo(arrived.totalAmount()));
        assertTrue(bookingRecords.hasBlockingBooking(court.getId(), booking.getStartAt(), booking.getEndAt(), LocalDateTime.now(ZoneOffset.UTC)));
        assertEquals("ARRIVAL_TOO_EARLY", assertThrows(BusinessException.class, () -> bookings.checkIn(booking.getId())).code());
        assertThrows(BusinessException.class, () -> bookings.noShow(booking.getId()));
        assertEquals("ARRIVED", bookings.arrive(booking.getId(), null, false).status());
        org.mockito.Mockito.verify(audit, org.mockito.Mockito.times(1)).record(
                org.mockito.ArgumentMatchers.eq("BOOKING_ARRIVED"), org.mockito.ArgumentMatchers.eq("BOOKING"),
                org.mockito.ArgumentMatchers.eq(booking.getId()), org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void historicalArrivalIsPreservedButCheckInTimeCannotBeEdited() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        Booking booking = confirmedBookingAt(now.minusHours(1));
        var request = new com.pickleball.booking.dto.BookingLifecycleRequest(now.minusMinutes(55).atOffset(ZoneOffset.UTC), "Nhân viên quên ghi nhận");
        assertEquals("REASON_REQUIRED", assertThrows(BusinessException.class, () -> bookings.arrive(booking.getId(), null, false)).code());
        var arrived = bookings.arrive(booking.getId(), request, false);
        assertTrue(arrived.arrivedAt().isBefore(arrived.arrivalRecordedAt()));
        assertEquals("EVENT_TIME_READ_ONLY", assertThrows(BusinessException.class, () -> bookings.checkIn(booking.getId(),
                new com.pickleball.booking.dto.BookingLifecycleRequest(now.minusMinutes(50).atOffset(ZoneOffset.UTC), "Không được sửa giờ"))).code());
        var received = bookings.checkIn(booking.getId(), new com.pickleball.booking.dto.BookingLifecycleRequest(null, "Nhân viên quên bấm"));
        assertEquals("CHECKED_IN", received.status());
        assertEquals(received.checkedInAt(), received.checkInRecordedAt());
        assertFalse(received.checkedInAt().isBefore(received.arrivedAt()));
    }

    @Test
    void onlyAdminCorrectionCanRestoreNoShowAndItKeepsFeesForReview() {
        Booking booking = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(45));
        booking.markNoShow();
        bookingRecords.saveAndFlush(booking);
        var request = new com.pickleball.booking.dto.BookingLifecycleRequest(
                LocalDateTime.now(ZoneOffset.UTC).minusMinutes(40).atOffset(ZoneOffset.UTC), "Khách đã đến, nhân viên đánh dấu nhầm");
        assertThrows(BusinessException.class, () -> bookings.arrive(booking.getId(), request, false));
        assertEquals("REASON_REQUIRED", assertThrows(BusinessException.class, () -> bookings.arrive(booking.getId(), null, true)).code());
        var corrected = bookings.arrive(booking.getId(), request, true);
        assertEquals("ARRIVED", corrected.status());
        assertTrue(corrected.noShowReviewRequired());
        Booking stored = bookingRecords.findById(booking.getId()).orElseThrow();
        assertNotNull(org.springframework.test.util.ReflectionTestUtils.getField(stored, "noShowAt"));
        assertEquals(0, booking.getDepositRequired().compareTo((BigDecimal) org.springframework.test.util.ReflectionTestUtils.getField(stored, "noShowFee")));
    }

    @Test
    void earlyReturnNeedsNoReasonFreesTheSlotAndDoesNotReduceTheBill() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        Booking booking = confirmedBookingAt(now.minusMinutes(10));
        booking.checkIn(now.minusMinutes(5), now);
        bookingRecords.saveAndFlush(booking);
        var deposit = new com.pickleball.payment.entity.Payment(booking, null, "DEPOSIT", "CASH", "MANUAL", BigDecimal.valueOf(60_000));
        deposit.succeed("test-return-deposit");
        paymentRecords.saveAndFlush(deposit);
        var completed = bookings.complete(booking.getId());
        assertEquals("COMPLETED", completed.status());
        assertTrue(completed.completedAt().isBefore(completed.endAt()));
        assertEquals(booking.getEndAt().atOffset(ZoneOffset.UTC).truncatedTo(java.time.temporal.ChronoUnit.MILLIS), completed.endAt().truncatedTo(java.time.temporal.ChronoUnit.MILLIS));
        assertEquals(0, booking.getTotalAmount().compareTo(completed.totalAmount()));
        assertEquals(0, booking.getDepositRequired().compareTo(completed.depositRequired()));
        assertFalse(bookingRecords.hasBlockingBooking(court.getId(), booking.getStartAt(), booking.getEndAt(), now));
        assertEquals(completed.completedAt().truncatedTo(java.time.temporal.ChronoUnit.MILLIS), bookings.complete(booking.getId()).completedAt().truncatedTo(java.time.temporal.ChronoUnit.MILLIS));
        var received = paymentRecords.findByBookingId(booking.getId()).stream()
                .filter(payment -> "SUCCEEDED".equals(payment.getStatus())).toList();
        assertEquals(2, received.size());
        var checkoutPayment = received.stream().filter(payment -> "BALANCE".equals(payment.getPurpose())).findFirst().orElseThrow();
        assertEquals("CASH", checkoutPayment.getMethod());
        assertEquals(0, BigDecimal.valueOf(180_000).compareTo(checkoutPayment.getAmount()));
        assertEquals(0, operationQueries.balance(booking.getId(), booking.getTotalAmount()).remainingAmount().signum());
        org.mockito.Mockito.verify(audit, org.mockito.Mockito.times(1)).record(
                org.mockito.ArgumentMatchers.eq("BOOKING_COMPLETED"), org.mockito.ArgumentMatchers.eq("BOOKING"),
                org.mockito.ArgumentMatchers.eq(booking.getId()), org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void futureEventsAndReturningBeforeReceivingCourtAreRejected() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        Booking booking = confirmedBookingAt(now.minusMinutes(10));
        var future = new com.pickleball.booking.dto.BookingLifecycleRequest(now.plusHours(1).atOffset(ZoneOffset.UTC), "Test");
        assertEquals("INVALID_EVENT_TIME", assertThrows(BusinessException.class, () -> bookings.arrive(booking.getId(), future, false)).code());
        assertEquals("INVALID_COMPLETION", assertThrows(BusinessException.class, () -> bookings.complete(booking.getId())).code());
        bookings.checkIn(booking.getId(), new com.pickleball.booking.dto.BookingLifecycleRequest(null, "Khách đến trễ"));
        var beforeReceiving = new com.pickleball.booking.dto.BookingLifecycleRequest(now.minusMinutes(5).atOffset(ZoneOffset.UTC), "Test");
        assertEquals("EVENT_TIME_READ_ONLY", assertThrows(BusinessException.class, () -> bookings.complete(booking.getId(), beforeReceiving)).code());
    }

    @Test
    void returningCourtDoesNotMarkMoneyAsPaidAndBalanceCanBeCollectedAfterwards() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        Booking booking = confirmedBookingAt(now.minusMinutes(10));
        booking.checkIn(now.minusMinutes(5), now);
        bookingRecords.saveAndFlush(booking);
        bookings.complete(booking.getId(), new com.pickleball.booking.dto.BookingLifecycleRequest(null, "Khách trả sân sớm"));
        var beforePayment = operationQueries.balance(booking.getId(), booking.getTotalAmount());
        assertEquals(0, BigDecimal.ZERO.compareTo(beforePayment.paidAmount()));
        assertEquals(0, booking.getTotalAmount().compareTo(beforePayment.remainingAmount()));
        var received = paymentService.manual(booking.getId(), null, "BALANCE", BigDecimal.valueOf(1000), "CASH", "Test");
        assertEquals("SUCCEEDED", received.status());
        assertEquals("COMPLETED", bookings.adminDetail(booking.getId()).status());
        assertEquals(0, booking.getTotalAmount().subtract(BigDecimal.valueOf(1000)).compareTo(
                operationQueries.balance(booking.getId(), booking.getTotalAmount()).remainingAmount()));
    }

    @Test
    void rescheduleToQuarterHourKeepsDurationMoneyStatusAndHistory() {
        Booking original = confirmedBookingAt(localStart(8, 0));
        var moved = bookings.reschedule(original.getId(), moveRequest(original, 7, 45));
        assertEquals(localStart(7, 45), moved.startAt().withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime());
        assertEquals(localStart(9, 45), moved.endAt().withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime());
        assertEquals("CONFIRMED", moved.status());
        assertEquals(original.getId(), moved.id());
        assertEquals(original.getBookingCode(), moved.bookingCode());
        assertEquals(0, original.getTotalAmount().compareTo(moved.totalAmount()));
        assertEquals(0, original.getDepositRequired().compareTo(moved.depositRequired()));
        org.mockito.Mockito.verify(audit).record(org.mockito.ArgumentMatchers.eq("BOOKING_RESCHEDULED"),
                org.mockito.ArgumentMatchers.eq("BOOKING"), org.mockito.ArgumentMatchers.eq(original.getId()),
                org.mockito.ArgumentMatchers.argThat(text -> text.contains("08:00") && text.contains("07:45") && text.contains("09:45")));
        assertFalse(bookingRecords.hasBlockingBooking(court.getId(), localStart(9, 45), localStart(10, 0), LocalDateTime.now(ZoneOffset.UTC)));
        assertTrue(bookingRecords.hasBlockingBooking(court.getId(), localStart(7, 45), localStart(8, 0), LocalDateTime.now(ZoneOffset.UTC)));
    }

    @Test
    void extensionPreviewDoesNotSaveAndPlayingExtensionPreservesPaidMoney() {
        Booking original = confirmedBookingAt(localStart(8, 0));
        original.checkIn(original.getStartAt(), original.getStartAt());
        bookingRecords.saveAndFlush(original);
        paymentService.manual(original.getId(), null, "BALANCE", BigDecimal.valueOf(240000), "CASH", "Đã thu");
        var request = extensionRequest(original, 11, 0);
        var quote = bookings.previewReschedule(original.getId(), request);
        assertEquals(0, BigDecimal.valueOf(120000).compareTo(quote.additionalAmount()));
        assertEquals(0, BigDecimal.valueOf(360000).compareTo(quote.totalAmount()));
        assertEquals(0, BigDecimal.valueOf(240000).compareTo(quote.paidAmount()));
        assertEquals(0, BigDecimal.valueOf(120000).compareTo(quote.remainingAmount()));
        assertEquals(localStart(10, 0), bookingRecords.findById(original.getId()).orElseThrow().getEndAt());
        var saved = bookings.reschedule(original.getId(), request);
        assertEquals("CHECKED_IN", saved.status());
        assertEquals(original.getStartAt().atOffset(ZoneOffset.UTC), saved.startAt());
        assertEquals(0, BigDecimal.valueOf(360000).compareTo(saved.totalAmount()));
        assertEquals(0, original.getDepositRequired().compareTo(saved.depositRequired()));
        assertEquals(0, BigDecimal.valueOf(120000).compareTo(operationQueries.balance(original.getId(), saved.totalAmount()).remainingAmount()));
        assertEquals("BOOKING_SCHEDULE_CHANGED", assertThrows(BusinessException.class,
                () -> bookings.reschedule(original.getId(), request)).code());
    }

    @Test
    void extensionUsesEachPriceBandAndChargesOnlyExtraMinutes() {
        prices.deleteAll(prices.findByCourtId(court.getId()));
        int day = start.getDayOfWeek().getValue();
        prices.save(new CourtPriceRule(court, day, LocalTime.of(6, 0), LocalTime.of(10, 30),
                BigDecimal.valueOf(120000), start.toLocalDate(), null));
        prices.save(new CourtPriceRule(court, day, LocalTime.of(10, 30), LocalTime.of(23, 0),
                BigDecimal.valueOf(180000), start.toLocalDate(), null));
        Booking original = confirmedBookingAt(localStart(8, 0));
        var saved = bookings.reschedule(original.getId(), extensionRequest(original, 11, 0));
        assertEquals(0, BigDecimal.valueOf(390000).compareTo(saved.totalAmount()));
        var next = bookings.reschedule(original.getId(), new com.pickleball.booking.dto.BookingRescheduleRequest(
                saved.startAt(), saved.startAt(), localStart(11, 15).atOffset(ZoneOffset.UTC), saved.endAt()));
        assertEquals(0, BigDecimal.valueOf(435000).compareTo(next.totalAmount()));
    }

    @Test
    void extensionRejectsOverlapShorteningClosingHoursMissingPricesAndChangedPrices() {
        Booking original = confirmedBookingAt(localStart(8, 0));
        Booking next = confirmedBookingAt(localStart(10, 30));
        assertEquals("COURT_UNAVAILABLE", assertThrows(BusinessException.class,
                () -> bookings.reschedule(original.getId(), extensionRequest(original, 11, 0))).code());
        bookingRecords.deleteById(next.getId());
        assertEquals("INVALID_RESCHEDULE_END", assertThrows(BusinessException.class,
                () -> bookings.reschedule(original.getId(), extensionRequest(original, 9, 0))).code());
        assertEquals("OUTSIDE_OPENING_HOURS", assertThrows(BusinessException.class,
                () -> bookings.reschedule(original.getId(), extensionRequest(original, 23, 1))).code());
        var changedPrice = new com.pickleball.booking.dto.BookingRescheduleRequest(original.getStartAt().atOffset(ZoneOffset.UTC),
                original.getStartAt().atOffset(ZoneOffset.UTC), localStart(11, 0).atOffset(ZoneOffset.UTC),
                original.getEndAt().atOffset(ZoneOffset.UTC), BigDecimal.ONE);
        assertEquals("BOOKING_PRICE_CHANGED", assertThrows(BusinessException.class,
                () -> bookings.reschedule(original.getId(), changedPrice)).code());
        prices.deleteAll(prices.findByCourtId(court.getId()));
        assertEquals("PRICE_RULE_MISSING_OR_OVERLAP", assertThrows(BusinessException.class,
                () -> bookings.reschedule(original.getId(), extensionRequest(original, 11, 0))).code());
        assertEquals(0, BigDecimal.valueOf(240000).compareTo(bookings.adminDetail(original.getId()).totalAmount()));
    }

    @Test
    void playingBookingCanExtendAfterStartHasPassed() {
        var localNow = java.time.ZonedDateTime.now(com.pickleball.court.service.CourtService.LOCAL_ZONE);
        // Use a past playing start with a future end, on today's date, within opening hours.
        org.junit.jupiter.api.Assumptions.assumeTrue(localNow.getHour() >= 7 && localNow.getHour() < 21);
        Booking original = confirmedBookingAt(localNow.minusHours(1).withSecond(0).withNano(0)
                .withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime());
        original.checkIn(); bookingRecords.saveAndFlush(original);
        var from = original.getStartAt().atOffset(ZoneOffset.UTC);
        var to = original.getEndAt().atOffset(ZoneOffset.UTC);
        var saved = bookings.reschedule(original.getId(), new com.pickleball.booking.dto.BookingRescheduleRequest(from, from, to.plusMinutes(30), to));
        assertEquals("CHECKED_IN", saved.status());
        assertEquals(0, BigDecimal.valueOf(300000).compareTo(saved.totalAmount()));
    }

    private com.pickleball.booking.dto.BookingRescheduleRequest extensionRequest(Booking booking, int hour, int minute) {
        return new com.pickleball.booking.dto.BookingRescheduleRequest(booking.getStartAt().atOffset(ZoneOffset.UTC),
                booking.getStartAt().atOffset(ZoneOffset.UTC), localStart(hour, minute).atOffset(ZoneOffset.UTC),
                booking.getEndAt().atOffset(ZoneOffset.UTC));
    }

    @Test
    void simultaneousExtensionsCannotChargeTheSameExtraHourTwice() throws Exception {
        Booking original = confirmedBookingAt(localStart(8, 0));
        var request = extensionRequest(original, 11, 0);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2), go = new CountDownLatch(1);
        try {
            java.util.concurrent.Callable<Boolean> extend = () -> {
                ready.countDown(); go.await();
                try { bookings.reschedule(original.getId(), request); return true; }
                catch (BusinessException failure) {
                    assertEquals("BOOKING_SCHEDULE_CHANGED", failure.code()); return false;
                }
            };
            Future<Boolean> first = pool.submit(extend), second = pool.submit(extend);
            assertTrue(ready.await(5, TimeUnit.SECONDS)); go.countDown();
            assertNotEquals(first.get(10, TimeUnit.SECONDS), second.get(10, TimeUnit.SECONDS));
            assertEquals(0, BigDecimal.valueOf(360000).compareTo(bookings.adminDetail(original.getId()).totalAmount()));
        } finally { pool.shutdownNow(); }
    }

    @Test
    void arrivedCustomerCanMoveScheduleWithoutReceivingTheCourt() {
        Booking original = confirmedBookingAt(localStart(8, 0));
        original.arrive(localStart(7, 0), LocalDateTime.now(ZoneOffset.UTC));
        bookingRecords.saveAndFlush(original);
        var moved = bookings.reschedule(original.getId(), moveRequest(original, 7, 43));
        assertEquals("ARRIVED", moved.status());
        assertNotNull(moved.arrivedAt()); assertNull(moved.checkedInAt());
        assertEquals(localStart(9, 43), moved.endAt().withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime());
    }

    @Test
    void touchingPreviousBookingAndSelfOverlapDoNotBlockReschedule() {
        Booking previous = confirmedBookingAt(localStart(6, 0));
        previous.reschedule(localStart(6, 0), localStart(7, 45)); bookingRecords.saveAndFlush(previous);
        Booking original = confirmedBookingAt(localStart(8, 0));
        assertEquals(localStart(7, 45), bookings.reschedule(original.getId(), moveRequest(original, 7, 45))
                .startAt().withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime());
    }

    @Test
    void overlappingPreviousBookingsRejectChangeAndKeepOriginalSchedule() {
        Booking original = confirmedBookingAt(localStart(8, 0));
        for (int[] time : new int[][]{{6, 0}, {7, 0}, {6, 30}}) {
            Booking previous = confirmedBookingAt(localStart(time[0], time[1]));
            previous.reschedule(previous.getStartAt(), localStart(8, 0)); bookingRecords.saveAndFlush(previous);
            assertEquals("COURT_UNAVAILABLE", assertThrows(BusinessException.class,
                    () -> bookings.reschedule(original.getId(), moveRequest(original, 7, 45))).code());
            assertEquals(localStart(8, 0), bookingRecords.findById(original.getId()).orElseThrow().getStartAt());
            bookingRecords.deleteById(previous.getId());
        }
    }

    @Test
    void activeHoldsAndBlocksAreRespectedButExpiredHoldsAreIgnored() {
        Booking original = confirmedBookingAt(localStart(8, 0));
        Booking hold = confirmedBookingAt(localStart(6, 0));
        org.springframework.test.util.ReflectionTestUtils.setField(hold, "status", "HOLD");
        bookingRecords.saveAndFlush(hold);
        assertEquals("COURT_UNAVAILABLE", assertThrows(BusinessException.class,
                () -> bookings.reschedule(original.getId(), moveRequest(original, 7, 45))).code());
        org.springframework.test.util.ReflectionTestUtils.setField(hold, "holdExpiresAt", LocalDateTime.now(ZoneOffset.UTC).minusMinutes(1));
        bookingRecords.saveAndFlush(hold);
        var block = blocks.saveAndFlush(new com.pickleball.court.entity.CourtBlock(court, localStart(7, 30), localStart(8, 0), "Test", null));
        assertEquals("COURT_UNAVAILABLE", assertThrows(BusinessException.class,
                () -> bookings.reschedule(original.getId(), moveRequest(original, 7, 45))).code());
        block.cancel(); blocks.saveAndFlush(block);
        assertEquals("CONFIRMED", bookings.reschedule(original.getId(), moveRequest(original, 7, 45)).status());
    }

    @Test
    void checkedInAndClosedBookingsCannotMove() {
        for (String status : java.util.List.of("HOLD", "CHECKED_IN", "COMPLETED", "CANCELLED", "NO_SHOW", "EXPIRED")) {
            Booking original = confirmedBookingAt(localStart(8, 0));
            org.springframework.test.util.ReflectionTestUtils.setField(original, "status", status); bookingRecords.saveAndFlush(original);
            assertEquals("RESCHEDULE_NOT_ALLOWED", assertThrows(BusinessException.class,
                    () -> bookings.reschedule(original.getId(), moveRequest(original, 7, 45))).code(), status);
        }
    }

    @Test
    void outsideOpeningHoursPastDatesSecondsAndStaleSchedulesAreRejected() {
        Booking original = confirmedBookingAt(localStart(8, 0));
        for (int[] time : new int[][]{{5, 59}, {21, 1}}) assertEquals("OUTSIDE_OPENING_HOURS",
                assertThrows(BusinessException.class, () -> bookings.reschedule(original.getId(), moveRequest(original, time[0], time[1]))).code());
        var expected = original.getStartAt().atOffset(ZoneOffset.UTC);
        for (var invalid : java.util.List.of(expected.minusDays(5), expected.plusSeconds(1))) {
            assertEquals("INVALID_RESCHEDULE_TIME", assertThrows(BusinessException.class, () -> bookings.reschedule(original.getId(),
                    new com.pickleball.booking.dto.BookingRescheduleRequest(invalid, expected))).code());
        }
        assertEquals("RESCHEDULE_DIFFERENT_DATE", assertThrows(BusinessException.class, () -> bookings.reschedule(original.getId(),
                new com.pickleball.booking.dto.BookingRescheduleRequest(expected.plusDays(1), expected))).code());
        bookings.reschedule(original.getId(), moveRequest(original, 7, 45));
        assertEquals("BOOKING_SCHEDULE_CHANGED", assertThrows(BusinessException.class,
                () -> bookings.reschedule(original.getId(), moveRequest(original, 7, 30))).code());
    }

    @Test
    void lockedCourtAndTournamentRestrictionsPreventRescheduling() {
        Booking original = confirmedBookingAt(localStart(8, 0));
        court.setLocked(true); courts.saveAndFlush(court);
        assertEquals("COURT_CLOSED", assertThrows(BusinessException.class,
                () -> bookings.reschedule(original.getId(), moveRequest(original, 7, 45))).code());
        court.setLocked(false); courts.saveAndFlush(court);
        org.mockito.Mockito.doThrow(new BusinessException(org.springframework.http.HttpStatus.CONFLICT, "TOURNAMENT_BLOCKED", "Test"))
                .when(tournaments).assertBookingAllowed(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
        assertEquals("TOURNAMENT_BLOCKED", assertThrows(BusinessException.class,
                () -> bookings.reschedule(original.getId(), moveRequest(original, 7, 45))).code());
    }

    @Test
    void simultaneousReschedulesCannotOccupySameInterval() throws Exception {
        Booking first = confirmedBookingAt(localStart(8, 0));
        Booking second = confirmedBookingAt(localStart(14, 0));
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2), go = new CountDownLatch(1);
        try {
            java.util.function.Function<Booking, Callable<Boolean>> attempt = booking -> () -> {
                ready.countDown(); go.await();
                try { bookings.reschedule(booking.getId(), moveRequest(booking, 11, 0)); return true; }
                catch (BusinessException failure) { assertEquals("COURT_UNAVAILABLE", failure.code()); return false; }
            };
            Future<Boolean> a = pool.submit(attempt.apply(first)), b = pool.submit(attempt.apply(second));
            assertTrue(ready.await(5, TimeUnit.SECONDS)); go.countDown();
            assertNotEquals(a.get(10, TimeUnit.SECONDS), b.get(10, TimeUnit.SECONDS));
        } finally { pool.shutdownNow(); }
    }

    @Test
    void onlineBookingAndRescheduleCannotBothTakeSameFreeSlot() throws Exception {
        Booking original = confirmedBookingAt(localStart(8, 0));
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2), go = new CountDownLatch(1);
        Callable<Boolean> move = () -> {
            ready.countDown(); go.await();
            try { bookings.reschedule(original.getId(), moveRequest(original, 11, 0)); return true; }
            catch (BusinessException failure) { assertEquals("COURT_UNAVAILABLE", failure.code()); return false; }
        };
        Callable<Boolean> create = () -> {
            ready.countDown(); go.await();
            try { bookings.create(request(court.getId(), start.withHour(11).withMinute(0), start.withHour(13).withMinute(0))); return true; }
            catch (BusinessException failure) { assertEquals("COURT_UNAVAILABLE", failure.code()); return false; }
        };
        try {
            Future<Boolean> a = pool.submit(move), b = pool.submit(create);
            assertTrue(ready.await(5, TimeUnit.SECONDS)); go.countDown();
            assertNotEquals(a.get(10, TimeUnit.SECONDS), b.get(10, TimeUnit.SECONDS));
        } finally { pool.shutdownNow(); }
    }

    @Test
    void checkInDoesNotRequireAnArrivalStepAndLegacyArrivalsStillWork() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        Booking fresh = confirmedBookingAt(now.plusMinutes(1));
        assertNull(fresh.getArrivedAt());
        var playing = bookings.checkIn(fresh.getId());
        assertEquals("CHECKED_IN", playing.status()); assertNotNull(playing.checkedInAt());
        Booking legacy = confirmedBookingAt(now.plusMinutes(1));
        legacy.arrive(now.minusMinutes(10), now.minusMinutes(10)); bookingRecords.saveAndFlush(legacy);
        var received = bookings.checkIn(legacy.getId());
        assertEquals("CHECKED_IN", received.status());
        assertEquals(now.minusMinutes(10).truncatedTo(java.time.temporal.ChronoUnit.MILLIS), received.arrivedAt().toLocalDateTime().truncatedTo(java.time.temporal.ChronoUnit.MILLIS));
    }

    @Test
    void legacyWaitingBookingCanBeMarkedNoShowWithoutLosingArrivalHistory() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        Booking legacy = confirmedBookingAt(now.minusMinutes(40));
        legacy.arrive(now.minusMinutes(50), now.minusMinutes(50)); bookingRecords.saveAndFlush(legacy);
        var missed = bookings.noShow(legacy.getId(), new com.pickleball.booking.dto.BookingLifecycleRequest(null, "Chưa nhận sân"));
        assertEquals("NO_SHOW", missed.status()); assertNotNull(missed.arrivedAt());
    }

    @Test
    void restoringNoShowReturnsToConfirmedAndPreservesFeesForReview() {
        Booking missed = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(40));
        missed.markNoShow(); bookingRecords.saveAndFlush(missed);
        assertEquals("REASON_REQUIRED", assertThrows(BusinessException.class, () -> bookings.restoreNoShow(missed.getId(), null)).code());
        var restored = bookings.restoreNoShow(missed.getId(), new com.pickleball.booking.dto.BookingLifecycleRequest(null, "Đánh dấu nhầm"));
        assertEquals("CONFIRMED", restored.status()); assertNull(restored.checkedInAt());
        assertTrue(restored.noShowReviewRequired());
        Booking stored = bookingRecords.findById(missed.getId()).orElseThrow();
        assertNotNull(org.springframework.test.util.ReflectionTestUtils.getField(stored, "noShowAt"));
        assertEquals(0, missed.getDepositRequired().compareTo((BigDecimal) org.springframework.test.util.ReflectionTestUtils.getField(stored, "noShowFee")));
        org.mockito.Mockito.verify(audit).record("BOOKING_NO_SHOW_RESTORED", "BOOKING", missed.getId(), "Đánh dấu nhầm");
        assertEquals("CHECKED_IN", bookings.checkIn(missed.getId(), new com.pickleball.booking.dto.BookingLifecycleRequest(null, "Nhận sân muộn")).status());
    }

    @Test
    void checkInDuringScheduledMinuteDoesNotRequireAReasonButOneMinuteLateDoes() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        Booking onTime = confirmedBookingAt(now.truncatedTo(java.time.temporal.ChronoUnit.MINUTES));
        assertEquals("CHECKED_IN", bookings.checkIn(onTime.getId()).status());
        Booking late = confirmedBookingAt(now.minusMinutes(2));
        assertEquals("REASON_REQUIRED", assertThrows(BusinessException.class, () -> bookings.checkIn(late.getId())).code());
        var received = bookings.checkIn(late.getId(), new com.pickleball.booking.dto.BookingLifecycleRequest(null, "Khách đến trễ"));
        assertEquals(received.checkedInAt(), received.checkInRecordedAt());
    }

    @Test
    void completionTimeIsServerOwnedAndEarlyCompletionDoesNotNeedReason() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        Booking playing = confirmedBookingAt(now.minusMinutes(10));
        playing.checkIn(now.minusMinutes(5), now.minusMinutes(5)); bookingRecords.saveAndFlush(playing);
        for (LocalDateTime edited : java.util.List.of(now.minusMinutes(3), now.plusMinutes(3)))
            assertEquals("EVENT_TIME_READ_ONLY", assertThrows(BusinessException.class, () -> bookings.complete(playing.getId(),
                    new com.pickleball.booking.dto.BookingLifecycleRequest(edited.atOffset(ZoneOffset.UTC), null))).code());
        LocalDateTime before = LocalDateTime.now(ZoneOffset.UTC);
        var completed = bookings.complete(playing.getId());
        assertEquals("COMPLETED", completed.status());
        assertFalse(completed.completedAt().toLocalDateTime().isBefore(before));
        assertEquals(completed.completedAt(), completed.completionRecordedAt());
        assertEquals(0, playing.getTotalAmount().compareTo(completed.totalAmount()));
    }

    @Test
    void paidBookingAutomaticallyEndsAtScheduleWithoutInventingActualReturnTime() {
        Booking playing = expiredPlaying();
        paymentService.manual(playing.getId(), null, "BALANCE", playing.getTotalAmount(), "CASH", "Test paid");
        assertTrue(bookingRecords.findPaidBookingsPastEnd(LocalDateTime.now(ZoneOffset.UTC)).contains(playing.getId()));
        int paymentsBefore = paymentRecords.findByBookingId(playing.getId()).size();
        assertTrue(autoCompletion.completeIfEligible(playing.getId()));
        BookingResponse completed = bookings.adminDetail(playing.getId());
        assertEquals("COMPLETED", completed.status()); assertNull(completed.completedAt()); assertNotNull(completed.completionRecordedAt());
        assertEquals(playing.getEndAt(), completed.endAt().toLocalDateTime());
        assertEquals(0, operationQueries.balance(playing.getId(), playing.getTotalAmount()).remainingAmount().signum());
        assertEquals(paymentsBefore, paymentRecords.findByBookingId(playing.getId()).size());
        assertFalse(autoCompletion.completeIfEligible(playing.getId()));
        org.mockito.Mockito.verify(audit, org.mockito.Mockito.times(1)).record(org.mockito.ArgumentMatchers.eq("BOOKING_AUTO_COMPLETED"),
                org.mockito.ArgumentMatchers.eq("BOOKING"), org.mockito.ArgumentMatchers.eq(playing.getId()), org.mockito.ArgumentMatchers.contains("Tự kết thúc theo lịch"));
        assertFalse(bookingRecords.hasBlockingBooking(court.getId(), playing.getEndAt(), playing.getEndAt().plusHours(1), LocalDateTime.now(ZoneOffset.UTC)));
    }

    @Test
    void unpaidAndPartPaidExpiredBookingsDoNotAutomaticallyComplete() {
        Booking playing = expiredPlaying();
        assertFalse(autoCompletion.completeIfEligible(playing.getId()));
        paymentService.manual(playing.getId(), null, "BALANCE", BigDecimal.valueOf(1000), "CASH", "Test partial");
        assertFalse(autoCompletion.completeIfEligible(playing.getId()));
        assertEquals("CHECKED_IN", bookings.adminDetail(playing.getId()).status());
        assertFalse(bookingRecords.findPaidBookingsPastEnd(LocalDateTime.now(ZoneOffset.UTC)).contains(playing.getId()));
    }

    @Test
    void refundsAreSubtractedBeforeConsideringBookingFullyPaid() {
        Booking playing = expiredPlaying();
        paymentService.manual(playing.getId(), null, "BALANCE", playing.getTotalAmount(), "CASH", "Test paid");
        var refund = new com.pickleball.payment.entity.Refund(paymentRecords.findByBookingId(playing.getId()).getFirst(), BigDecimal.ONE, "Test refund");
        refund.complete("test-only"); refundRecords.saveAndFlush(refund);
        assertFalse(autoCompletion.completeIfEligible(playing.getId()));
        assertFalse(bookingRecords.findPaidBookingsPastEnd(LocalDateTime.now(ZoneOffset.UTC)).contains(playing.getId()));
    }

    @Test
    void paidBookingsBeforeEndOrWithoutCheckInStayOpen() {
        Booking futureEnd = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(10));
        futureEnd.checkIn(futureEnd.getStartAt(), futureEnd.getStartAt()); bookingRecords.saveAndFlush(futureEnd);
        paymentService.manual(futureEnd.getId(), null, "BALANCE", futureEnd.getTotalAmount(), "CASH", "Test paid");
        assertFalse(autoCompletion.completeIfEligible(futureEnd.getId()));
        var manuallyReturned = bookings.complete(futureEnd.getId());
        assertNotNull(manuallyReturned.completedAt());
        var savedReturnTime = bookings.adminDetail(futureEnd.getId()).completedAt();
        assertFalse(autoCompletion.completeIfEligible(futureEnd.getId()));
        assertEquals(savedReturnTime, bookings.adminDetail(futureEnd.getId()).completedAt());
        Booking unreceived = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).minusHours(3));
        paymentService.manual(unreceived.getId(), null, "BALANCE", unreceived.getTotalAmount(), "CASH", "Test paid");
        assertFalse(autoCompletion.completeIfEligible(unreceived.getId()));
        assertEquals("CONFIRMED", bookings.adminDetail(unreceived.getId()).status());
    }

    @Test
    void simultaneousAutoCompletionAndManualReturnProduceOnlyOneCompletion() throws Exception {
        Booking playing = expiredPlaying();
        paymentService.manual(playing.getId(), null, "BALANCE", playing.getTotalAmount(), "CASH", "Test paid");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2), go = new CountDownLatch(1);
        try {
            Future<?> auto = pool.submit(() -> { ready.countDown(); go.await(); return autoCompletion.completeIfEligible(playing.getId()); });
            Future<?> manual = pool.submit(() -> { ready.countDown(); go.await(); return bookings.complete(playing.getId()); });
            assertTrue(ready.await(5, TimeUnit.SECONDS)); go.countDown(); auto.get(10, TimeUnit.SECONDS); manual.get(10, TimeUnit.SECONDS);
            assertEquals("COMPLETED", bookings.adminDetail(playing.getId()).status());
            var events = org.mockito.Mockito.mockingDetails(audit).getInvocations().stream().filter(invocation ->
                    java.util.List.of("BOOKING_AUTO_COMPLETED", "BOOKING_COMPLETED").contains(invocation.getArgument(0))
                            && playing.getId().equals(invocation.getArgument(2))).count();
            assertEquals(1, events);
        } finally { pool.shutdownNow(); }
    }

    @Test
    void customerHistoryIsPaginatedAndDoesNotClaimGuestOrOtherCustomersBookings() {
        long owner = 8900001L;
        LocalDateTime from = LocalDateTime.now(ZoneOffset.UTC).plusDays(5).withNano(0);
        for (int i = 0; i < 13; i++) {
            Booking booking = confirmedBookingAt(from.plusDays(i));
            booking.assignOwner(owner);
            bookingRecords.saveAndFlush(booking);
        }
        Booking other = confirmedBookingAt(from.plusDays(30));
        other.assignOwner(owner + 100);
        bookingRecords.saveAndFlush(other);
        Booking guest = confirmedBookingAt(from.plusDays(31));
        var first = customerBookings.history(owner, "all", 0);
        assertEquals(13, first.totalElements());
        assertEquals(2, first.totalPages());
        assertEquals(12, first.items().size());
        assertEquals(from.plusDays(12).atOffset(ZoneOffset.UTC), first.items().getFirst().booking().startAt());
        assertTrue(first.items().stream().allMatch(item -> item.booking().guestAccessToken() == null));
        assertEquals(1, customerBookings.history(owner, "all", 1).items().size());
        assertEquals("BOOKING_NOT_FOUND", assertThrows(BusinessException.class,
                () -> customerBookings.ticket(owner, other.getBookingCode())).code());
        assertEquals("BOOKING_NOT_FOUND", assertThrows(BusinessException.class,
                () -> customerBookings.ticket(owner, guest.getBookingCode())).code());
        assertEquals("INVALID_BOOKING_FILTER", assertThrows(BusinessException.class,
                () -> customerBookings.history(owner, "all", -1)).code());
    }

    @Test
    void customerTicketShowsNetPaymentsAndExpiredHoldsCannotAppearUpcoming() {
        long owner = 8900002L;
        Booking booking = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).plusDays(3));
        booking.assignOwner(owner);
        bookingRecords.saveAndFlush(booking);
        var payment = new com.pickleball.payment.entity.Payment(booking, null, "DEPOSIT", "CASH", "MANUAL", BigDecimal.valueOf(60000));
        payment.succeed("test-customer-ticket");
        paymentRecords.saveAndFlush(payment);
        var pending = new com.pickleball.payment.entity.Payment(booking, null, "BALANCE", "CASH", "MANUAL", BigDecimal.valueOf(180000));
        paymentRecords.saveAndFlush(pending);
        var ticket = customerBookings.ticket(owner, booking.getBookingCode());
        assertEquals(0, BigDecimal.valueOf(60000).compareTo(ticket.balance().paidAmount()));
        assertEquals(0, BigDecimal.valueOf(180000).compareTo(ticket.balance().remainingAmount()));
        var refund = new com.pickleball.payment.entity.Refund(payment, BigDecimal.valueOf(10000), "Test refund");
        refund.complete("customer-history-refund");
        refundRecords.saveAndFlush(refund);
        ticket = customerBookings.ticket(owner, booking.getBookingCode());
        assertEquals(0, BigDecimal.valueOf(50000).compareTo(ticket.balance().paidAmount()));
        assertEquals(0, BigDecimal.valueOf(10000).compareTo(ticket.balance().refundedAmount()));
        assertEquals(0, BigDecimal.valueOf(190000).compareTo(ticket.balance().remainingAmount()));
        Booking expired = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).plusDays(4));
        expired.assignOwner(owner);
        org.springframework.test.util.ReflectionTestUtils.setField(expired, "status", "HOLD");
        org.springframework.test.util.ReflectionTestUtils.setField(expired, "holdExpiresAt", LocalDateTime.now(ZoneOffset.UTC).minusMinutes(1));
        bookingRecords.saveAndFlush(expired);
        assertEquals("EXPIRED", customerBookings.ticket(owner, expired.getBookingCode()).status());
        assertEquals(1, customerBookings.history(owner, "upcoming", 0).totalElements());
        assertEquals(1, customerBookings.history(owner, "cancelled", 0).totalElements());
        booking.complete();
        bookingRecords.saveAndFlush(booking);
        assertEquals(1, customerBookings.history(owner, "completed", 0).totalElements());
    }

    private Booking expiredPlaying() {
        Booking playing = confirmedBookingAt(LocalDateTime.now(ZoneOffset.UTC).minusHours(3).withNano(0));
        playing.checkIn(playing.getStartAt(), playing.getStartAt());
        return bookingRecords.saveAndFlush(playing);
    }

    private LocalDateTime localStart(int hour, int minute) {
        return start.withHour(hour).withMinute(minute).withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime();
    }

    private com.pickleball.booking.dto.BookingRescheduleRequest moveRequest(Booking booking, int hour, int minute) {
        return new com.pickleball.booking.dto.BookingRescheduleRequest(localStart(hour, minute).atOffset(ZoneOffset.UTC), booking.getStartAt().atOffset(ZoneOffset.UTC));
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
