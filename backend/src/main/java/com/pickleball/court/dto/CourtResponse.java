package com.pickleball.court.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

public record CourtResponse(Long id, String code, String name, String surface,
                            boolean indoor, String description, String status,
                            BigDecimal startingPrice, boolean locked,
                            List<PriceRule> priceRules, int slotMinutes, int minimumMinutes,
                            int depositPercent, BigDecimal depositOverrideAmount) {
    public record PriceRule(int dayOfWeek, LocalTime startTime, LocalTime endTime,
                            BigDecimal hourlyPrice, LocalDate validFrom, LocalDate validTo) {}
}
