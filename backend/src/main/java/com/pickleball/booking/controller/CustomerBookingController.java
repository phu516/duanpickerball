package com.pickleball.booking.controller;

import com.pickleball.auth.repository.UserAccountRepository;
import com.pickleball.booking.dto.BookingRequest.AddonItem;
import com.pickleball.booking.service.BookingService;
import com.pickleball.booking.service.CustomerBookingService;
import com.pickleball.common.exception.BusinessException;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/me/bookings")
public class CustomerBookingController {
    private final CustomerBookingService bookings;
    private final BookingService bookingService;
    private final UserAccountRepository users;

    public CustomerBookingController(CustomerBookingService bookings, BookingService bookingService, UserAccountRepository users) {
        this.bookings = bookings;
        this.bookingService = bookingService;
        this.users = users;
    }

    @GetMapping
    public ResponseEntity<CustomerBookingService.History> history(Authentication authentication,
            @RequestParam(defaultValue = "all") String group, @RequestParam(defaultValue = "0") int page) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(bookings.history(owner(authentication), group, page));
    }

    @GetMapping("/{code}")
    public ResponseEntity<CustomerBookingService.Ticket> ticket(Authentication authentication, @PathVariable String code) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(bookings.ticket(owner(authentication), code));
    }

    @PostMapping("/{code}/items")
    public ResponseEntity<CustomerBookingService.Ticket> addItems(Authentication authentication,
            @PathVariable String code, @Valid @RequestBody AddItemsRequest request) {
        Long userId = owner(authentication);
        bookingService.addItemsForOwner(code, userId, request.items());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(bookings.ticket(userId, code));
    }

    public record AddItemsRequest(List<@Valid AddonItem> items) {}

    private Long owner(Authentication authentication) {
        if (authentication == null) throw new BusinessException(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED", "Cần đăng nhập");
        return users.findByUsername(authentication.getName()).orElseThrow(() ->
                new BusinessException(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED", "Cần đăng nhập")).getId();
    }
}
