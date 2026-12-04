package com.pickleball.payment.dto;

import com.pickleball.booking.dto.BookingResponse;

public record BookingCheckoutResponse(BookingResponse booking, PaymentResponse payment) {}
