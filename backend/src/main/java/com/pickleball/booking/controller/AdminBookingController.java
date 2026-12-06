package com.pickleball.booking.controller;

import com.pickleball.booking.dto.BookingResponse;
import com.pickleball.booking.dto.BookingRequest;
import com.pickleball.booking.dto.BookingLifecycleRequest;
import com.pickleball.booking.service.BookingOperationsQueries;
import com.pickleball.booking.service.BookingService;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin/bookings")
public class AdminBookingController {
    private final BookingService bookings;
    private final com.pickleball.booking.service.BookingUpdates updates;
    private final BookingOperationsQueries operations;

    public AdminBookingController(BookingService bookings, com.pickleball.booking.service.BookingUpdates updates, BookingOperationsQueries operations) {
        this.bookings = bookings;
        this.updates = updates;
        this.operations = operations;
    }

    @GetMapping(value = "/events", produces = "text/event-stream")
    public org.springframework.web.servlet.mvc.method.annotation.SseEmitter events() { return updates.subscribe(); }

    @GetMapping
    public List<BookingResponse> list() { return bookings.adminList(); }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public BookingResponse createForGuest(@Valid @RequestBody BookingRequest request) {
        return bookings.create(request);
    }

    @GetMapping("/{id}")
    public BookingResponse detail(@PathVariable("id") Long id) { return bookings.adminDetail(id); }

    @PostMapping("/{id}/cancel")
    public BookingResponse cancel(@PathVariable("id") Long id,
                                  @RequestBody Reason request) {
        return bookings.adminCancel(id, request.reason());
    }

    @PostMapping("/{id}/check-in")
    public BookingResponse checkIn(@PathVariable("id") Long id, @Valid @RequestBody(required = false) BookingLifecycleRequest request) { return bookings.checkIn(id, request); }

    @PostMapping("/{id}/reschedule")
    public BookingResponse reschedule(@PathVariable Long id, @Valid @RequestBody com.pickleball.booking.dto.BookingRescheduleRequest request) {
        return bookings.reschedule(id, request);
    }

    @PostMapping("/{id}/reschedule-preview")
    public BookingService.ScheduleQuote previewReschedule(@PathVariable Long id,
            @Valid @RequestBody com.pickleball.booking.dto.BookingRescheduleRequest request) {
        return bookings.previewReschedule(id, request);
    }

    @PostMapping("/{id}/arrive")
    public BookingResponse arrive(@PathVariable("id") Long id, @Valid @RequestBody(required = false) BookingLifecycleRequest request) { return bookings.arrive(id, request, true); }

    @PostMapping("/{id}/complete")
    public BookingResponse complete(@PathVariable("id") Long id, @Valid @RequestBody(required = false) BookingLifecycleRequest request) { return bookings.complete(id, request); }

    @PostMapping("/{id}/no-show")
    public BookingResponse noShow(@PathVariable("id") Long id, @Valid @RequestBody(required = false) BookingLifecycleRequest request) { return bookings.noShow(id, request); }

    @PostMapping("/{id}/restore")
    public BookingResponse restore(@PathVariable Long id, @Valid @RequestBody BookingLifecycleRequest request) {
        return bookings.restoreNoShow(id, request);
    }

    @GetMapping("/{id}/balance")
    public BookingOperationsQueries.Balance balance(@PathVariable("id") Long id) {
        return operations.balance(id, bookings.adminDetail(id).totalAmount());
    }

    @GetMapping("/{id}/history")
    public List<BookingOperationsQueries.Entry> history(@PathVariable("id") Long id) {
        bookings.adminDetail(id);
        return operations.history(id);
    }

    public record Reason(@NotBlank String reason) {}
}
