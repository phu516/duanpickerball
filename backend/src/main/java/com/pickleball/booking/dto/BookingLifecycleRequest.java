package com.pickleball.booking.dto;

import java.time.OffsetDateTime;
import jakarta.validation.constraints.Size;

public record BookingLifecycleRequest(OffsetDateTime occurredAt, @Size(max = 400) String reason) {}
