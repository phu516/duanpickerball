package com.pickleball.order.controller;

import com.pickleball.cart.controller.GuestCartController;
import com.pickleball.order.dto.OrderResponse;
import com.pickleball.order.service.OrderService;
import com.pickleball.order.service.OrderCheckoutService;
import com.pickleball.order.service.OrderCheckoutService.BookingProof;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/guest")
public class GuestOrderController {
    private final OrderService orders;
    private final OrderCheckoutService checkout;

    public GuestOrderController(OrderService orders, OrderCheckoutService checkout) {
        this.orders = orders; this.checkout = checkout;
    }

    @PostMapping("/order-checkout-context")
    public OrderCheckoutService.Context context(
            org.springframework.security.core.Authentication auth, @Valid @RequestBody ContextRequest request) {
        return checkout.context(auth, request.bookings());
    }

    @PostMapping("/order-checkout")
    @ResponseStatus(HttpStatus.CREATED)
    public OrderCheckoutService.Checkout checkout(
            @CookieValue(GuestCartController.COOKIE_NAME) String cookie,
            @Valid @RequestBody OrderService.CreateOrder request,
            @RequestHeader("Idempotency-Key") String requestKey,
            @RequestParam(defaultValue = "false") boolean mobileBank) {
        return checkout.checkout(cookie, request, requestKey, mobileBank);
    }

    public record ContextRequest(@jakarta.validation.constraints.Size(max = 50)
            java.util.List<@jakarta.validation.constraints.NotNull @Valid BookingProof> bookings) {}

    @PostMapping("/order-quotes")
    public OrderService.Quote quote(@CookieValue(GuestCartController.COOKIE_NAME) String cookie,
                                    @RequestBody QuoteRequest request) {
        return orders.quote(cookie, request.fulfillmentMethod());
    }

    @PostMapping("/orders")
    @ResponseStatus(HttpStatus.CREATED)
    public OrderResponse create(@CookieValue(GuestCartController.COOKIE_NAME) String cookie,
                                @Valid @RequestBody OrderService.CreateOrder request,
                                @RequestHeader(value = "Idempotency-Key", required = false) String requestKey) {
        return orders.create(cookie, request, requestKey);
    }

    @PostMapping("/onsite-instant-orders")
    @ResponseStatus(HttpStatus.CREATED)
    public OrderResponse createInstantOnsite(@Valid @RequestBody OrderService.InstantOnsiteOrder request) {
        return orders.createInstantOnsiteOrder(request);
    }

    @GetMapping("/orders/{code}")
    public OrderResponse detail(@PathVariable("code") String code,
                                @RequestHeader("X-Guest-Access-Token") String token,
                                jakarta.servlet.http.HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store");
        return orders.guestDetail(code, token);
    }


    @PostMapping("/orders/{code}/cancel")
    public OrderResponse cancel(@PathVariable("code") String code,
                                @RequestHeader("X-Guest-Access-Token") String token) {
        return orders.guestCancel(code, token);
    }

    public record QuoteRequest(String fulfillmentMethod) {}
}
