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
        when(policies.getAll("booking.slot_minutes", "booking.minimum_minutes", "booking.deposit_percent"))
                .thenReturn(java.util.Map.of("booking.slot_minutes", 30, "booking.minimum_minutes", 120, "booking.deposit_percent", 30));

        CourtResponse response = courtService.get(2L);
        assertEquals(0, BigDecimal.valueOf(120_000).compareTo(response.startingPrice()));
        assertEquals(3, response.priceRules().size());
        assertEquals(today.plusDays(2), response.priceRules().get(2).validFrom());
        assertEquals(30, response.slotMinutes());
        assertEquals(120, response.minimumMinutes());
        assertEquals(30, response.depositPercent());
        assertEquals(BigDecimal.ZERO, response.depositOverrideAmount());
    }

    @Test
    void listingCourtsLoadsAllPricesInOneQueryAndKeepsEachCourtsRatesSeparate() {
        Court other = new Court("S03", "Sân 3", "Acrylic", true, "");
        org.springframework.test.util.ReflectionTestUtils.setField(court, "id", 2L);
        org.springframework.test.util.ReflectionTestUtils.setField(other, "id", 3L);
        LocalDate today = LocalDate.now(CourtService.LOCAL_ZONE);
        when(courts.findByStatusAndLockedFalseOrderByCodeAsc("ACTIVE")).thenReturn(List.of(court, other));
        when(policies.getAll("booking.slot_minutes", "booking.minimum_minutes", "booking.deposit_percent"))
                .thenReturn(java.util.Map.of("booking.slot_minutes", 30, "booking.minimum_minutes", 60, "booking.deposit_percent", 30));
        when(prices.findByCourtIdIn(List.of(2L, 3L))).thenReturn(List.of(
                new CourtPriceRule(court, 5, LocalTime.of(16, 0), LocalTime.of(23, 0), BigDecimal.valueOf(8000), today, null),
                new CourtPriceRule(other, 5, LocalTime.of(16, 0), LocalTime.of(23, 0), BigDecimal.valueOf(120000), today, null)));
        var result = courtService.publicCourts();
        assertEquals(BigDecimal.valueOf(8000), result.get(0).startingPrice());
        assertEquals(BigDecimal.valueOf(120000), result.get(1).startingPrice());
        assertEquals(1, result.get(0).priceRules().size());
        assertEquals(1, result.get(1).priceRules().size());
        verify(prices).findByCourtIdIn(List.of(2L, 3L));
        verify(prices, never()).findByCourtId(any());
        verify(policies, never()).get(any());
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

    @Test
    void setSlotPriceSplitsFullDayRuleWithoutGapsAndMergesSamePrice() {
        LocalDate today = LocalDate.now(CourtService.LOCAL_ZONE);
        LocalDate yesterday = today.minusDays(1);
        List<CourtPriceRule> store = new ArrayList<>();
        store.add(new CourtPriceRule(court, 1, LocalTime.of(6, 0), LocalTime.of(23, 0),
                BigDecimal.valueOf(100_000), yesterday, null));

        when(courts.lockById(2L)).thenReturn(court);
        when(courts.findById(2L)).thenReturn(Optional.of(court));
        when(policies.get("booking.slot_minutes")).thenReturn(30);
        when(prices.findByCourtId(2L)).thenAnswer(inv -> new ArrayList<>(store));
        when(prices.save(any(CourtPriceRule.class))).thenAnswer(inv -> {
            CourtPriceRule rule = inv.getArgument(0);
            if (!store.contains(rule)) store.add(rule);
            return rule;
        });
        doAnswer(inv -> {
            store.remove((CourtPriceRule) inv.getArgument(0));
            return null;
        }).when(prices).delete(any(CourtPriceRule.class));

        // 1) Set 08:00-16:00 = 120k, effective today -> splits into 06:00-08:00 (100k), 08:00-16:00 (120k), 16:00-23:00 (100k)
        courtService.setSlotPrice(2L, new CourtService.SlotPriceChange(
                1, LocalTime.of(8, 0), LocalTime.of(16, 0), BigDecimal.valueOf(120_000), today, false));
        List<CourtPriceRule> activeAfterFirst = store.stream()
                .filter(r -> r.getValidTo() == null)
                .sorted(java.util.Comparator.comparing(CourtPriceRule::getStartTime))
                .toList();
        assertEquals(3, activeAfterFirst.size());
        assertEquals(LocalTime.of(6, 0), activeAfterFirst.get(0).getStartTime());
        assertEquals(LocalTime.of(8, 0), activeAfterFirst.get(0).getEndTime());
        assertEquals(0, BigDecimal.valueOf(100_000).compareTo(activeAfterFirst.get(0).getHourlyPrice()));
        assertEquals(LocalTime.of(8, 0), activeAfterFirst.get(1).getStartTime());
        assertEquals(LocalTime.of(16, 0), activeAfterFirst.get(1).getEndTime());
        assertEquals(0, BigDecimal.valueOf(120_000).compareTo(activeAfterFirst.get(1).getHourlyPrice()));
        assertEquals(LocalTime.of(16, 0), activeAfterFirst.get(2).getStartTime());
        assertEquals(LocalTime.of(23, 0), activeAfterFirst.get(2).getEndTime());
        assertEquals(0, BigDecimal.valueOf(100_000).compareTo(activeAfterFirst.get(2).getHourlyPrice()));

        // 2) Set 16:00-17:00 = 140k, effective today -> 16:00-17:00 (140k) + 17:00-23:00 (100k)
        courtService.setSlotPrice(2L, new CourtService.SlotPriceChange(
                1, LocalTime.of(16, 0), LocalTime.of(17, 0), BigDecimal.valueOf(140_000), today, false));
        List<CourtPriceRule> activeAfterSecond = store.stream()
                .filter(r -> r.getValidTo() == null)
                .sorted(java.util.Comparator.comparing(CourtPriceRule::getStartTime))
                .toList();
        assertEquals(4, activeAfterSecond.size());
        assertEquals(LocalTime.of(16, 0), activeAfterSecond.get(2).getStartTime());
        assertEquals(LocalTime.of(17, 0), activeAfterSecond.get(2).getEndTime());
        assertEquals(0, BigDecimal.valueOf(140_000).compareTo(activeAfterSecond.get(2).getHourlyPrice()));

        // 3) Set 16:00-17:00 back to 100k -> merges with 17:00-23:00 (100k) into 16:00-23:00 (100k)
        courtService.setSlotPrice(2L, new CourtService.SlotPriceChange(
                1, LocalTime.of(16, 0), LocalTime.of(17, 0), BigDecimal.valueOf(100_000), today, false));
        List<CourtPriceRule> activeAfterMerge = store.stream()
                .filter(r -> r.getValidTo() == null)
                .sorted(java.util.Comparator.comparing(CourtPriceRule::getStartTime))
                .toList();
        assertEquals(3, activeAfterMerge.size());
        assertEquals(LocalTime.of(16, 0), activeAfterMerge.get(2).getStartTime());
        assertEquals(LocalTime.of(23, 0), activeAfterMerge.get(2).getEndTime());
    }
}
