package com.pickleball.booking.dto;

import jakarta.validation.constraints.NotNull;
import java.time.OffsetDateTime;

public record BookingRescheduleRequest(@NotNull OffsetDateTime startAt,
                                       @NotNull OffsetDateTime expectedStartAt) {}
