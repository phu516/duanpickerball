package com.pickleball.booking.repository;

import com.pickleball.booking.entity.Booking;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface BookingRepository extends JpaRepository<Booking, Long> {
    @Query(value = "select b from Booking b join fetch b.court where b.userId = :userId "
            + "and (:group = 'all' "
            + "or (:group = 'upcoming' and b.endAt > :now and (b.status in ('CONFIRMED','ARRIVED','CHECKED_IN') or (b.status = 'HOLD' and b.holdExpiresAt > :now))) "
            + "or (:group = 'completed' and b.status = 'COMPLETED') "
            + "or (:group = 'cancelled' and (b.status in ('CANCELLED','EXPIRED','NO_SHOW') or (b.status = 'HOLD' and b.holdExpiresAt <= :now)))) "
            + "order by b.startAt desc, b.id desc",
            countQuery = "select count(b) from Booking b where b.userId = :userId "
            + "and (:group = 'all' "
            + "or (:group = 'upcoming' and b.endAt > :now and (b.status in ('CONFIRMED','ARRIVED','CHECKED_IN') or (b.status = 'HOLD' and b.holdExpiresAt > :now))) "
            + "or (:group = 'completed' and b.status = 'COMPLETED') "
            + "or (:group = 'cancelled' and (b.status in ('CANCELLED','EXPIRED','NO_SHOW') or (b.status = 'HOLD' and b.holdExpiresAt <= :now))))")
    org.springframework.data.domain.Page<Booking> findCustomerHistory(@Param("userId") Long userId,
            @Param("group") String group, @Param("now") LocalDateTime now, org.springframework.data.domain.Pageable pageable);

    @Query("select b from Booking b join fetch b.court where b.bookingCode = :code and b.userId = :userId")
    Optional<Booking> findOwnedByCode(@Param("code") String code, @Param("userId") Long userId);

    @Query(value = "select b.id from bookings b where b.status='CHECKED_IN' and b.end_at<=:now "
            + "and (select coalesce(sum(p.amount),0) from payments p where p.booking_id=b.id and p.status='SUCCEEDED') "
            + "- (select coalesce(sum(r.amount),0) from refunds r join payments p on p.id=r.payment_id where p.booking_id=b.id and r.status='SUCCEEDED') >= b.total_amount "
            + "order by b.end_at,b.id limit 100", nativeQuery = true)
    List<Long> findPaidBookingsPastEnd(@Param("now") LocalDateTime now);
    @Query("select b from Booking b join fetch b.court where b.id in :ids and b.status = 'CHECKED_IN' and b.endAt > :now order by b.startAt, b.id")
    List<Booking> findPlayingByIds(@Param("ids") List<Long> ids, @Param("now") LocalDateTime now);
    @Query("select b from Booking b join fetch b.court where b.userId = :userId and b.status = 'CHECKED_IN' and b.endAt > :now order by b.startAt, b.id")
    List<Booking> findPlayingByOwner(@Param("userId") Long userId, @Param("now") LocalDateTime now);
    @Query("select b.id from Booking b where b.court.id = :courtId and b.startAt < :end and b.endAt > :start "
            + "and (b.status in ('CONFIRMED','ARRIVED','CHECKED_IN','NO_SHOW') or (b.status = 'HOLD' and b.holdExpiresAt > :now))")
    List<Long> findBlockingIds(@Param("courtId") Long courtId, @Param("start") LocalDateTime start,
            @Param("end") LocalDateTime end, @Param("now") LocalDateTime now,
            org.springframework.data.domain.Pageable limit);

    default boolean hasBlockingBooking(Long courtId, LocalDateTime start, LocalDateTime end, LocalDateTime now) {
        return !findBlockingIds(courtId, start, end, now,
                org.springframework.data.domain.PageRequest.of(0, 1)).isEmpty();
    }

    default boolean hasBlockingBookingCurrent(Long courtId, LocalDateTime start, LocalDateTime end, LocalDateTime now) {
        return !findBlockingIdsForUpdate(courtId, start, end, now, -1L).isEmpty();
    }

    // Current locking read also sees reservations committed while waiting for the court lock
    // on MySQL REPEATABLE READ. Both creation and rescheduling serialize on that court.
    @Query(value = "select id from bookings where court_id=:courtId and id<>:excludeId and start_at<:end and end_at>:start "
            + "and (status in ('CONFIRMED','ARRIVED','CHECKED_IN','NO_SHOW') or (status='HOLD' and hold_expires_at>:now)) limit 1 for update", nativeQuery = true)
    List<Long> findBlockingIdsForUpdate(@Param("courtId") Long courtId, @Param("start") LocalDateTime start,
            @Param("end") LocalDateTime end, @Param("now") LocalDateTime now, @Param("excludeId") Long excludeId);

    @Query("select b.court.id from Booking b where b.id=:id")
    Optional<Long> findCourtId(@Param("id") Long id);

    @Query(value = "select * from bookings where booking_code = :code for update", nativeQuery = true)
    Optional<Booking> findLockedByBookingCode(@Param("code") String code);

    @Query(value = "select * from bookings where id = :id for update", nativeQuery = true)
    Optional<Booking> findLockedById(@Param("id") Long id);

    List<Booking> findAllByOrderByCreatedAtDescIdDesc();
    @Query("select b from Booking b where exists (select p.id from Payment p where p.booking = b and p.purpose = 'DEPOSIT' and p.status = 'SUCCEEDED') order by b.createdAt desc, b.id desc")
    List<Booking> findAllWithSuccessfulDeposit();
    @Query("select b from Booking b where b.status = 'CANCELLED' or exists (select p.id from Payment p where p.booking = b and p.purpose = 'DEPOSIT' and p.status = 'SUCCEEDED') order by b.createdAt desc, b.id desc")
    List<Booking> findAllVisibleToAdmin();
    @Query("select b from Booking b join fetch b.court where b.status = 'CANCELLED' order by b.cancelledAt desc")
    List<Booking> findCancelledBookings();
    Optional<Booking> findByBookingCode(String code);
    long countByBookingCodeStartingWith(String prefix);
    List<Booking> findByCourtIdInAndStartAtLessThanAndEndAtGreaterThan(
            List<Long> courtIds, LocalDateTime to, LocalDateTime from);
    List<Booking> findByCourtIdAndStartAtLessThanAndEndAtGreaterThan(
            Long courtId, LocalDateTime end, LocalDateTime start);
    List<Booking> findByStatusAndHoldExpiresAtBefore(String status, LocalDateTime now);
    List<Booking> findByStartAtBetween(LocalDateTime start, LocalDateTime end);
}
