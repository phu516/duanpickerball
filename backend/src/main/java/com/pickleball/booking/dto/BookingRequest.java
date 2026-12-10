package com.pickleball.booking.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.OffsetDateTime;
import java.util.List;

public record BookingRequest(@NotNull Long courtId,
                             @NotBlank String name,
                             @NotBlank @Pattern(regexp = "[0-9+() .-]{9,16}") String phone,
                             @Email String email,
                             @Size(max = 500) String note,
                             @NotNull OffsetDateTime startAt,
                             @NotNull OffsetDateTime endAt,
                             List<@Valid AddonItem> items) {
    public BookingRequest(Long courtId, String name, String phone, String email, String note,
                          OffsetDateTime startAt, OffsetDateTime endAt) {
        this(courtId, name, phone, email, note, startAt, endAt, null);
    }

    public record AddonItem(Long variantId, Long loanAccessoryId, @Min(1) int quantity, String kind) {
        public AddonItem(Long variantId, int quantity, String kind) {
            this(variantId, null, quantity, kind);
        }

        public AddonItem(Long variantId, int quantity) {
            this(variantId, null, quantity, "PURCHASE");
        }
    }
}
