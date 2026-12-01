package com.pickleball.court;

import com.pickleball.booking.repository.BookingRepository;
import com.pickleball.court.dto.CourtResponse;
import com.pickleball.court.entity.Court;
import com.pickleball.court.entity.CourtPriceRule;
import com.pickleball.court.repository.CourtBlockRepository;
import com.pickleball.court.repository.CourtPriceRuleRepository;
import com.pickleball.court.repository.CourtRepository;
import com.pickleball.court.service.CourtService;
import com.pickleball.setting.service.BookingPolicyService;
import com.pickleball.tournament.service.TournamentService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CourtServiceTest {
    @Mock CourtRepository courts;
    @Mock CourtPriceRuleRepository prices;
    @Mock CourtBlockRepository blocks;
    @Mock BookingRepository bookings;
    @Mock BookingPolicyService policies;
    @Mock TournamentService tournaments;

    private CourtService courtService;
    private Court court;

    @BeforeEach
    void setUp() {
        courtService = new CourtService(courts, prices, blocks, bookings, policies, tournaments, BigDecimal.ZERO);
        court = new Court("S02", "Sân 2", "Acrylic", true, "");
    }

    @Test
    void startingPriceIgnoresExpiredAndFutureRules() {
        LocalDate today = LocalDate.now(CourtService.LOCAL_ZONE);
        CourtPriceRule expired = new CourtPriceRule(court, 1, LocalTime.of(6, 0), LocalTime.of(23, 0),
                BigDecimal.valueOf(12_000), today.minusDays(10), today.minusDays(1));
        CourtPriceRule active = new CourtPriceRule(court, 1, LocalTime.of(6, 0), LocalTime.of(23, 0),
                BigDecimal.valueOf(120_000), today, null);
        CourtPriceRule future = new CourtPriceRule(court, 2, LocalTime.of(6, 0), LocalTime.of(23, 0),
                BigDecimal.valueOf(15_000), today.plusDays(2), null);

        when(courts.findById(2L)).thenReturn(Optional.of(court));
        when(prices.findByCourtId(court.getId())).thenReturn(List.of(expired, active, future));

        CourtResponse response = courtService.get(2L);
        assertEquals(0, BigDecimal.valueOf(120_000).compareTo(response.startingPrice()));
    }

    @Test
    void bulkChangePriceRulesUpdatesAllActiveRulesForDate() {
        LocalDate today = LocalDate.now(CourtService.LOCAL_ZONE);
        LocalDate yesterday = today.minusDays(1);
        List<CourtPriceRule> existing = new ArrayList<>();
        for (int day = 1; day <= 7; day++) {
            existing.add(new CourtPriceRule(court, day, LocalTime.of(6, 0), LocalTime.of(23, 0),
                    BigDecimal.valueOf(day >= 6 ? 150_000 : 120_000), yesterday, null));
        }

        when(courts.lockById(2L)).thenReturn(court);
        when(prices.findByCourtId(2L)).thenReturn(existing);
        when(prices.save(any(CourtPriceRule.class))).thenAnswer(invocation -> invocation.getArgument(0));

        List<CourtService.PriceRuleResponse> updated = courtService.bulkChangePriceRules(
                2L, new CourtService.PriceChange(BigDecimal.valueOf(12_000), today));

        assertEquals(7, updated.size());
        assertTrue(updated.stream().allMatch(r -> BigDecimal.valueOf(12_000).compareTo(r.hourlyPrice()) == 0));
        assertTrue(existing.stream().allMatch(r -> today.minusDays(1).equals(r.getValidTo())));
    }
}
