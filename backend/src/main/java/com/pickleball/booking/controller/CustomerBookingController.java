package com.pickleball.booking.controller;

import com.pickleball.auth.repository.UserAccountRepository;
import com.pickleball.booking.service.CustomerBookingService;
import com.pickleball.common.exception.BusinessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/me/bookings")
public class CustomerBookingController {
    private final CustomerBookingService bookings;
    private final UserAccountRepository users;

    public CustomerBookingController(CustomerBookingService bookings, UserAccountRepository users) {
        this.bookings = bookings;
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

    private Long owner(Authentication authentication) {
        if (authentication == null) throw new BusinessException(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED", "Cần đăng nhập");
        return users.findByUsername(authentication.getName()).orElseThrow(() ->
                new BusinessException(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED", "Cần đăng nhập")).getId();
    }
}
