package com.pickleball.booking.service;

import com.pickleball.audit.service.AuditService;
import com.pickleball.booking.entity.BookingItem;
import com.pickleball.booking.repository.BookingItemRepository;
import com.pickleball.booking.repository.BookingRepository;
import com.pickleball.booking.repository.LoanAccessoryRepository;
import com.pickleball.inventory.service.InventoryService;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BookingAutoCompletionService {
    private final BookingRepository bookings;
    private final BookingItemRepository bookingItems;
    private final LoanAccessoryRepository loanAccessories;
    private final InventoryService inventory;
    private final BookingOperationsQueries operations;
    private final AuditService audit;
    private final ApplicationEventPublisher publisher;

    public BookingAutoCompletionService(BookingRepository bookings, BookingItemRepository bookingItems,
            LoanAccessoryRepository loanAccessories,
            InventoryService inventory, BookingOperationsQueries operations,
            AuditService audit, ApplicationEventPublisher publisher) {
        this.bookings = bookings; this.bookingItems = bookingItems; this.loanAccessories = loanAccessories; this.inventory = inventory;
        this.operations = operations; this.audit = audit; this.publisher = publisher;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public boolean completeIfEligible(Long id) {
        var booking = bookings.findLockedById(id).orElse(null);
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        if (booking == null || !"CHECKED_IN".equals(booking.getStatus()) || booking.getEndAt().isAfter(now)) return false;
        if (operations.balance(id, booking.getTotalAmount()).remainingAmount().signum() > 0) return false;
        for (BookingItem item : bookingItems.findByBookingIdOrderByIdAsc(id)) {
            if (!"HELD".equals(item.getStatus())) continue;
            if ("LOAN".equals(item.getItemKind())) {
                if (item.getLoanAccessory() != null) {
                    loanAccessories.findLockedById(item.getLoanAccessory().getId())
                            .ifPresent(acc -> acc.returnBorrowed(item.getQuantity()));
                } else if (item.getVariant() != null) {
                    inventory.releaseReserved(item.getVariant().getId(), item.getQuantity());
                }
                item.markReturned();
            } else if (item.getVariant() != null) {
                inventory.fulfillReserved(item.getVariant().getId(), item.getQuantity(),
                        "Đồ dùng/nước uống phiếu sân " + booking.getBookingCode());
                item.fulfill();
            }
        }
        booking.completeBySchedule(now);
        String end = booking.getEndAt().atOffset(ZoneOffset.UTC).withOffsetSameInstant(ZoneOffset.ofHours(7))
                .format(java.time.format.DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy"));
        audit.record("BOOKING_AUTO_COMPLETED", "BOOKING", id, "Tự kết thúc theo lịch lúc " + end + "; đã thanh toán đủ tiền sân.");
        publisher.publishEvent(new BookingUpdates.LifecycleChanged(id));
        return true;
    }
}
