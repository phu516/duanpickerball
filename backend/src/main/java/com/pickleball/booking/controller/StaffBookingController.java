package com.pickleball.booking.controller;

import com.pickleball.booking.dto.BookingLifecycleRequest;
import com.pickleball.booking.dto.BookingResponse;
import com.pickleball.booking.service.BookingService;
import com.pickleball.booking.service.BookingOperationsQueries;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/staff/bookings")
public class StaffBookingController {
    private final BookingService bookings;
    private final BookingOperationsQueries operations;
    public StaffBookingController(BookingService bookings, BookingOperationsQueries operations) {
        this.bookings = bookings;
        this.operations = operations;
    }
    @GetMapping
    public List<BookingResponse> list() { return bookings.adminList(); }
    @PostMapping("/{id}/arrive")
    public BookingResponse arrive(@PathVariable Long id, @Valid @RequestBody(required = false) BookingLifecycleRequest request) {
        return bookings.arrive(id, request, false);
    }
    @PostMapping("/{id}/check-in")
    public BookingResponse checkIn(@PathVariable Long id, @Valid @RequestBody(required = false) BookingLifecycleRequest request) {
        return bookings.checkIn(id, request);
    }
    @PostMapping("/{id}/complete")
    public BookingResponse complete(@PathVariable Long id, @Valid @RequestBody(required = false) BookingLifecycleRequest request) {
        return bookings.complete(id, request);
    }
    @GetMapping("/{id}/balance")
    public BookingOperationsQueries.Balance balance(@PathVariable Long id) {
        return operations.balance(id, bookings.adminDetail(id).totalAmount());
    }
    @PostMapping("/{id}/reschedule")
    public BookingResponse reschedule(@PathVariable Long id, @Valid @RequestBody com.pickleball.booking.dto.BookingRescheduleRequest request) {
        return bookings.reschedule(id, request);
    }

    @PostMapping("/{id}/reschedule-preview")
    public BookingService.ScheduleQuote previewReschedule(@PathVariable Long id,
            @Valid @RequestBody com.pickleball.booking.dto.BookingRescheduleRequest request) {
        return bookings.previewReschedule(id, request);
    }
    @GetMapping("/{id}/history")
    public List<BookingOperationsQueries.Entry> history(@PathVariable Long id) {
        bookings.adminDetail(id);
        return operations.history(id);
    }
}
