package com.pickleball.booking.controller;

import com.pickleball.booking.dto.*;
import com.pickleball.booking.service.BookingService;
import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/guest/bookings")
public class GuestBookingController {
    private final BookingService bookings;
    private final com.pickleball.auth.repository.UserAccountRepository users;

    public GuestBookingController(BookingService bookings, com.pickleball.auth.repository.UserAccountRepository users) { this.bookings = bookings; this.users = users; }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public BookingResponse create(@Valid @RequestBody BookingRequest request,
            @RequestHeader(value = "Idempotency-Key", required = false) String requestKey,
            HttpServletResponse response, org.springframework.security.core.Authentication authentication) {
        long started = System.nanoTime();
        Long userId = authentication == null ? null : users.findByUsername(authentication.getName()).map(com.pickleball.auth.entity.UserAccount::getId).orElse(null);
        BookingResponse result = bookings.create(request, requestKey, userId);
        response.setHeader("Server-Timing", "booking;dur=" + (System.nanoTime() - started) / 1_000_000);
        return result;
    }

    @PostMapping("/{code}/release")
    public BookingResponse release(@PathVariable("code") String code,
            @RequestHeader("X-Guest-Access-Token") String token) {
        return bookings.releaseUnpaidHold(code, token);
    }

    @GetMapping("/{code}")
    public BookingResponse detail(@PathVariable("code") String code,
                                  @RequestHeader("X-Guest-Access-Token") String token) {
        return bookings.getGuest(code, token);
    }

    @PostMapping("/{code}/items")
    public BookingResponse addItems(@PathVariable("code") String code,
                                    @RequestHeader("X-Guest-Access-Token") String token,
                                    @Valid @RequestBody CustomerBookingController.AddItemsRequest request) {
        return bookings.addItemsForGuest(code, token, request.items());
    }

}
