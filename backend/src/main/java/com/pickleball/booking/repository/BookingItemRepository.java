package com.pickleball.booking.repository;

import com.pickleball.booking.entity.BookingItem;
import java.util.List;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BookingItemRepository extends JpaRepository<BookingItem, Long> {
    @EntityGraph(attributePaths = {"variant", "loanAccessory"})
    List<BookingItem> findByBookingIdOrderByIdAsc(Long bookingId);

    @EntityGraph(attributePaths = {"variant", "loanAccessory"})
    List<BookingItem> findByBookingIdInOrderByIdAsc(List<Long> bookingIds);

    @EntityGraph(attributePaths = {"booking", "booking.court", "loanAccessory"})
    List<BookingItem> findByItemKindAndStatusOrderByIdDesc(String itemKind, String status);

    boolean existsByVariantIdIn(List<Long> variantIds);

    boolean existsByLoanAccessoryIdAndStatus(Long loanAccessoryId, String status);

    List<BookingItem> findByLoanAccessoryId(Long loanAccessoryId);
}
