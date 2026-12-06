package com.pickleball.booking.dto;

import jakarta.validation.constraints.NotNull;
import java.time.OffsetDateTime;

public record BookingRescheduleRequest(@NotNull OffsetDateTime startAt,
                                       @NotNull OffsetDateTime expectedStartAt,
                                       OffsetDateTime endAt,
                                       OffsetDateTime expectedEndAt,
                                       java.math.BigDecimal expectedAdditionalAmount) {
    public BookingRescheduleRequest(OffsetDateTime startAt, OffsetDateTime expectedStartAt,
                                    OffsetDateTime endAt, OffsetDateTime expectedEndAt) {
        this(startAt, expectedStartAt, endAt, expectedEndAt, null);
    }
    public BookingRescheduleRequest(OffsetDateTime startAt, OffsetDateTime expectedStartAt) {
        this(startAt, expectedStartAt, null, null, null);
    }
}
