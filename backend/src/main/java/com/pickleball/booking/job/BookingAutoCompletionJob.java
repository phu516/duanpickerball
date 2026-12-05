package com.pickleball.booking.job;

import com.pickleball.booking.repository.BookingRepository;
import com.pickleball.booking.service.BookingAutoCompletionService;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "app.booking.auto-complete-enabled", havingValue = "true", matchIfMissing = true)
public class BookingAutoCompletionJob {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(BookingAutoCompletionJob.class);
    private final BookingRepository bookings;
    private final BookingAutoCompletionService completion;
    public BookingAutoCompletionJob(BookingRepository bookings, BookingAutoCompletionService completion) {
        this.bookings = bookings; this.completion = completion;
    }
    @Scheduled(fixedDelayString = "${app.booking.auto-complete-delay-ms:10000}")
    public void completePaidBookingsPastEnd() {
        for (Long id : bookings.findPaidBookingsPastEnd(LocalDateTime.now(ZoneOffset.UTC))) {
            try { completion.completeIfEligible(id); }
            catch (RuntimeException failure) { log.warn("auto_complete booking_id={} failed", id, failure); }
        }
    }
}
