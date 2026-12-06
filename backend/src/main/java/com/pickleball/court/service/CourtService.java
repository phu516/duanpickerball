package com.pickleball.court.service;

import com.pickleball.booking.repository.BookingRepository;
import com.pickleball.common.exception.BusinessException;
import com.pickleball.court.dto.BookingQuote;
import com.pickleball.court.dto.CourtResponse;
import com.pickleball.court.entity.*;
import com.pickleball.court.repository.*;
import com.pickleball.setting.service.BookingPolicyService;
import com.pickleball.tournament.service.TournamentService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.*;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CourtService {
    public static final ZoneId LOCAL_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final CourtRepository courts;
    private final CourtPriceRuleRepository prices;
    private final CourtBlockRepository blocks;
    private final BookingRepository bookings;
    private final BookingPolicyService policies;
    private final TournamentService tournaments;
    private final BigDecimal depositOverrideAmount;

    public CourtService(CourtRepository courts, CourtPriceRuleRepository prices,
                        CourtBlockRepository blocks, BookingRepository bookings,
                        BookingPolicyService policies, TournamentService tournaments,
                        @Value("${app.booking.deposit-override-amount:0}") BigDecimal depositOverrideAmount) {
        this.courts = courts;
        this.prices = prices;
        this.blocks = blocks;
        this.bookings = bookings;
        this.policies = policies;
        this.tournaments = tournaments;
        this.depositOverrideAmount = depositOverrideAmount;
    }

    @Transactional(readOnly = true)
    public List<CourtResponse> publicCourts() {
        return mapCourts(courts.findByStatusAndLockedFalseOrderByCodeAsc("ACTIVE"));
    }

    @Transactional(readOnly = true)
    public List<CourtResponse> adminCourts() { return mapCourts(courts.findAll()); }

    @Transactional(readOnly = true)
    public CourtResponse get(Long id) {
        Court court = require(id);
        if (court.isLocked()) throw new BusinessException(HttpStatus.NOT_FOUND,
                "COURT_LOCKED", "Sân hiện đang khóa");
        return map(court);
    }

    @Transactional
    public Court lock(Long id) {
        Court court = courts.lockById(id);
        if (court == null) throw new BusinessException(HttpStatus.NOT_FOUND, "COURT_NOT_FOUND", "Không tìm thấy sân");
        return court;
    }

    @Transactional
    public void assertRescheduleAllowed(Court court, Long bookingId, LocalDateTime start, LocalDateTime end) {
        if (court.isLocked() || !"ACTIVE".equals(court.getStatus())) {
            throw new BusinessException(HttpStatus.CONFLICT, "COURT_CLOSED", "Sân đang khóa hoặc ngừng hoạt động.");
        }
        var localStart = start.atZone(ZoneOffset.UTC).withZoneSameInstant(LOCAL_ZONE);
        var localEnd = end.atZone(ZoneOffset.UTC).withZoneSameInstant(LOCAL_ZONE);
        if (!localStart.toLocalDate().equals(localEnd.toLocalDate())
                || localStart.toLocalTime().isBefore(LocalTime.of(6, 0))
                || localEnd.toLocalTime().isAfter(LocalTime.of(23, 0))) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "OUTSIDE_OPENING_HOURS", "Lịch mới phải nằm trong 06:00–23:00 cùng ngày.");
        }
        tournaments.assertBookingAllowed(localStart, localEnd);
        if (!bookings.findBlockingIdsForUpdate(court.getId(), start, end, LocalDateTime.now(ZoneOffset.UTC), bookingId).isEmpty()
                || blocks.existsByCourtIdAndActiveTrueAndStartAtLessThanAndEndAtGreaterThan(court.getId(), end, start)) {
            throw new BusinessException(HttpStatus.CONFLICT, "COURT_UNAVAILABLE", "Lịch mới trùng phiếu khác, lượt giữ sân hoặc lịch khóa sân.");
        }
    }

    @Transactional(readOnly = true)
    public BookingQuote quote(Long courtId, OffsetDateTime start, OffsetDateTime end) {
        return quote(require(courtId), start, end, policies.snapshot(), false);
    }

    // Extensions may start at any minute, including after the original start has passed.
    // Availability is checked separately against the full schedule, excluding this booking.
    public List<BookingQuote.PriceSegment> extensionPrices(Court court, LocalDateTime start, LocalDateTime end) {
        var rules = prices.findByCourtId(court.getId());
        List<BookingQuote.PriceSegment> segments = new ArrayList<>();
        var cursor = start.atZone(ZoneOffset.UTC).withZoneSameInstant(LOCAL_ZONE);
        var finish = end.atZone(ZoneOffset.UTC).withZoneSameInstant(LOCAL_ZONE);
        while (cursor.isBefore(finish)) {
            var date = cursor.toLocalDate();
            var time = cursor.toLocalTime();
            var matches = rules.stream().filter(rule -> rule.applies(date, time)).toList();
            if (matches.size() != 1) throw new BusinessException(HttpStatus.CONFLICT,
                    "PRICE_RULE_MISSING_OR_OVERLAP", "Khung giờ chơi thêm chưa có giá hợp lệ hoặc có giá trùng.");
            var rule = matches.getFirst();
            var segmentEnd = cursor.plusMinutes(1);
            while (segmentEnd.isBefore(finish)) {
                var nextDate = segmentEnd.toLocalDate();
                var nextTime = segmentEnd.toLocalTime();
                var nextRules = rules.stream().filter(candidate -> candidate.applies(nextDate, nextTime)).toList();
                if (nextRules.size() != 1 || nextRules.getFirst() != rule) break;
                segmentEnd = segmentEnd.plusMinutes(1);
            }
            long minutes = Duration.between(cursor, segmentEnd).toMinutes();
            var amount = rule.getHourlyPrice().multiply(BigDecimal.valueOf(minutes))
                    .divide(BigDecimal.valueOf(60), 2, RoundingMode.HALF_UP);
            segments.add(new BookingQuote.PriceSegment(cursor.toOffsetDateTime(), segmentEnd.toOffsetDateTime(),
                    rule.getHourlyPrice(), amount));
            cursor = segmentEnd;
        }
        return segments;
    }

    // Booking creation supplies its locked court and one server-side policy snapshot.
    @Transactional
    public BookingQuote quote(Court court, OffsetDateTime start, OffsetDateTime end,
                              BookingPolicyService.Snapshot policy) {
        return quote(court, start, end, policy, true);
    }

    private BookingQuote quote(Court court, OffsetDateTime start, OffsetDateTime end,
                              BookingPolicyService.Snapshot policy, boolean currentRead) {
        Long courtId = court.getId();
        int minimumMinutes = policy.minimumMinutes();
        int slotMinutes = policy.slotMinutes();
        int depositPercent = policy.depositPercent();
        if (court.isLocked()) {
            throw new BusinessException(HttpStatus.CONFLICT, "COURT_LOCKED", "Sân hiện đang khóa, vui lòng chọn sân khác");
        }
        if (!court.getStatus().equals("ACTIVE")) {
            throw new BusinessException(HttpStatus.CONFLICT, "COURT_CLOSED", "Sân chưa hoạt động");
        }
        Instant fromInstant = start.toInstant();
        Instant toInstant = end.toInstant();
        tournaments.assertBookingAllowed(start.toZonedDateTime(), end.toZonedDateTime());
        long minutes = Duration.between(fromInstant, toInstant).toMinutes();
        if (minutes < minimumMinutes || minutes % slotMinutes != 0) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "INVALID_DURATION",
                    "Thời lượng tối thiểu " + minimumMinutes + " phút và chọn theo bước " + slotMinutes + " phút");
        }
        if (!fromInstant.isAfter(Instant.now())) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "PAST_START", "Giờ bắt đầu phải ở tương lai");
        }
        ZonedDateTime localStart = fromInstant.atZone(LOCAL_ZONE);
        ZonedDateTime localEnd = toInstant.atZone(LOCAL_ZONE);
        if (!localStart.toLocalDate().equals(localEnd.toLocalDate())
                || localStart.getMinute() % slotMinutes != 0
                || localEnd.getMinute() % slotMinutes != 0
                || localStart.toLocalTime().isBefore(LocalTime.of(6, 0))
                || localEnd.toLocalTime().isAfter(LocalTime.of(23, 0))) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "OUTSIDE_OPENING_HOURS",
                    "Chọn giờ từ 06:00 đến 23:00 trong cùng ngày");
        }
        LocalDateTime fromUtc = LocalDateTime.ofInstant(fromInstant, ZoneOffset.UTC);
        LocalDateTime toUtc = LocalDateTime.ofInstant(toInstant, ZoneOffset.UTC);
        boolean booked = currentRead
                ? bookings.hasBlockingBookingCurrent(courtId, fromUtc, toUtc, LocalDateTime.now(ZoneOffset.UTC))
                : bookings.hasBlockingBooking(courtId, fromUtc, toUtc, LocalDateTime.now(ZoneOffset.UTC));
        if (booked
                || blocks.existsByCourtIdAndActiveTrueAndStartAtLessThanAndEndAtGreaterThan(courtId, toUtc, fromUtc)) {
            throw new BusinessException(HttpStatus.CONFLICT, "COURT_UNAVAILABLE", "Sân đã được đặt hoặc khóa trong khoảng giờ này");
        }

        List<CourtPriceRule> rules = prices.findByCourtId(courtId);
        List<BookingQuote.PriceSegment> segments = new ArrayList<>();
        BigDecimal total = BigDecimal.ZERO;
        for (ZonedDateTime slot = localStart; slot.isBefore(localEnd); slot = slot.plusMinutes(slotMinutes)) {
            LocalDate date = slot.toLocalDate();
            LocalTime time = slot.toLocalTime();
            List<CourtPriceRule> matches = rules.stream().filter(rule -> rule.applies(date, time)).toList();
            if (matches.size() != 1) {
                throw new BusinessException(HttpStatus.CONFLICT, "PRICE_RULE_MISSING_OR_OVERLAP",
                        "Khung giờ chưa có giá hợp lệ hoặc có quy tắc giá trùng");
            }
            BigDecimal hourly = matches.getFirst().getHourlyPrice();
            BigDecimal amount = hourly.multiply(BigDecimal.valueOf(slotMinutes))
                    .divide(BigDecimal.valueOf(60), 2, RoundingMode.HALF_UP);
            total = total.add(amount);
            segments.add(new BookingQuote.PriceSegment(slot.toOffsetDateTime(),
                    slot.plusMinutes(slotMinutes).toOffsetDateTime(), hourly, amount));
        }
        BigDecimal deposit = total.multiply(BigDecimal.valueOf(depositPercent))
                .divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP);
        if (depositOverrideAmount.signum() > 0) {
            deposit = depositOverrideAmount.min(total);
        }
        return new BookingQuote(courtId, start, end, total, deposit, total.subtract(deposit), "VND", segments);
    }

    @Transactional(readOnly = true)
    public List<AvailabilitySlot> availability(LocalDate date, Long courtId) {
        List<Court> selected = courtId == null ? courts.findByStatusOrderByCodeAsc("ACTIVE") : List.of(require(courtId));
        LocalDateTime from = date.atStartOfDay(LOCAL_ZONE).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
        LocalDateTime to = date.plusDays(1).atStartOfDay(LOCAL_ZONE).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
        List<AvailabilitySlot> result = new ArrayList<>();
        if (selected.isEmpty()) return result;
        var ids = selected.stream().map(Court::getId).toList();
        var tournamentInterval = tournaments.blockedInterval(date);
        var now = LocalDateTime.now(ZoneOffset.UTC);
        for (Court court : selected) {
            if (tournamentInterval != null) {
                result.add(new AvailabilitySlot(court.getId(),
                        tournamentInterval[0].withZoneSameInstant(ZoneOffset.UTC).toOffsetDateTime(),
                        tournamentInterval[1].withZoneSameInstant(ZoneOffset.UTC).toOffsetDateTime(), "BLOCKED"));
            }
            if (court.isLocked()) {
                result.add(new AvailabilitySlot(court.getId(), from.atOffset(ZoneOffset.UTC),
                        to.atOffset(ZoneOffset.UTC), "BLOCKED"));
            }
        }
        bookings.findByCourtIdInAndStartAtLessThanAndEndAtGreaterThan(ids, to, from)
                    .stream().filter(booking -> booking.blocks(now))
                    .forEach(booking -> result.add(new AvailabilitySlot(booking.getCourt().getId(),
                            booking.getStartAt().atOffset(ZoneOffset.UTC),
                            booking.getEndAt().atOffset(ZoneOffset.UTC), "HOLD".equals(booking.getStatus()) ? "HOLD" : "BOOKED")));
        blocks.findByCourtIdInAndActiveTrueAndStartAtLessThanAndEndAtGreaterThan(ids, to, from)
                    .forEach(block -> result.add(new AvailabilitySlot(block.getCourt().getId(),
                            block.getStartAt().atOffset(ZoneOffset.UTC),
                            block.getEndAt().atOffset(ZoneOffset.UTC), "BLOCKED")));
        return result;
    }

    @Transactional
    public CourtResponse addCourt(NewCourt request) {
        String code = request.code().trim().toUpperCase();
        if (courts.existsByCode(code)) throw new BusinessException(HttpStatus.CONFLICT,
                "COURT_CODE_EXISTS", "Mã sân đã tồn tại");
        Court court = courts.save(new Court(code, request.name(), request.surface(),
                request.indoor(), request.description()));
        return map(court);
    }

    @Transactional
    public CourtResponse updateCourt(Long id, UpdateCourt request) {
        Court court = lock(id);
        if (!request.status().equals("ACTIVE")) {
            boolean futureBooking = bookings.findByCourtIdAndStartAtLessThanAndEndAtGreaterThan(
                    id, LocalDateTime.now(ZoneOffset.UTC).plusYears(2), LocalDateTime.now(ZoneOffset.UTC))
                    .stream().anyMatch(booking -> booking.blocks(LocalDateTime.now(ZoneOffset.UTC)));
            if (futureBooking) throw new BusinessException(HttpStatus.CONFLICT,
                    "FUTURE_BOOKINGS_EXIST", "Sân còn phiếu tương lai; xử lý phiếu trước khi ngừng sân");
        }
        court.update(request.name(), request.surface(), request.indoor(),
                request.description(), request.status());
        return map(court);
    }

    @Transactional
    public CourtResponse lockCourt(Long id) {
        Court court = lock(id);
        if (court.isLocked()) return map(court);
        court.setLocked(true);
        return map(court);
    }

    @Transactional
    public CourtResponse unlockCourt(Long id) {
        Court court = lock(id);
        court.setLocked(false);
        // Clear any time-limited locks created by the retired maintenance workflow.
        blocks.findByCourtIdAndActiveTrue(id).forEach(CourtBlock::cancel);
        return map(court);
    }

    @Transactional
    public CourtPriceRule addPriceRule(Long courtId, NewPriceRule request) {
        Court court = lock(courtId);
        if (request.dayOfWeek() < 1 || request.dayOfWeek() > 7
                || !request.startTime().isBefore(request.endTime())
                || request.hourlyPrice().signum() <= 0) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "INVALID_PRICE_RULE", "Quy tắc giá không hợp lệ");
        }
        boolean overlaps = prices.findByCourtId(courtId).stream().anyMatch(rule ->
                rule.getDayOfWeek() == request.dayOfWeek()
                && rule.getStartTime().isBefore(request.endTime())
                && rule.getEndTime().isAfter(request.startTime())
                && (rule.getValidTo() == null || !rule.getValidTo().isBefore(request.validFrom()))
                && (request.validTo() == null || !request.validTo().isBefore(rule.getValidFrom())));
        if (overlaps) throw new BusinessException(HttpStatus.CONFLICT,
                "PRICE_RULE_OVERLAP", "Đã có giá trong ngày và khung giờ này");
        return prices.save(new CourtPriceRule(court, request.dayOfWeek(), request.startTime(),
                request.endTime(), request.hourlyPrice(), request.validFrom(), request.validTo()));
    }

    @Transactional(readOnly = true)
    public List<PriceRuleResponse> priceRules(Long courtId) {
        require(courtId);
        return prices.findByCourtId(courtId).stream()
                .sorted(Comparator.comparingInt(CourtPriceRule::getDayOfWeek)
                        .thenComparing(CourtPriceRule::getStartTime))
                .map(CourtService::priceRuleResponse).toList();
    }

    @Transactional(readOnly = true)
    public List<PriceRuleResponse> allPriceRules() {
        return prices.findAll().stream()
                .sorted(Comparator.comparing(CourtPriceRule::getCourtId)
                        .thenComparingInt(CourtPriceRule::getDayOfWeek)
                        .thenComparing(CourtPriceRule::getStartTime))
                .map(CourtService::priceRuleResponse).toList();
    }

    @Transactional
    public PriceRuleResponse changePriceRule(Long courtId, Long ruleId, PriceChange request) {
        Court court = lock(courtId);
        CourtPriceRule rule = prices.findById(ruleId).orElseThrow(() -> new BusinessException(
                HttpStatus.NOT_FOUND, "PRICE_RULE_NOT_FOUND", "Không tìm thấy quy tắc giá"));
        if (!rule.getCourtId().equals(courtId)) throw new BusinessException(HttpStatus.NOT_FOUND,
                "PRICE_RULE_NOT_FOUND", "Quy tắc giá không thuộc sân này");
        validatePriceChange(request);
        if (request.effectiveFrom().isBefore(rule.getValidFrom())) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "PRICE_CHANGE_BEFORE_RULE",
                    "Ngày áp dụng không được trước ngày bắt đầu của giá hiện tại");
        }
        if (rule.getValidTo() != null && request.effectiveFrom().isAfter(rule.getValidTo())) {
            throw new BusinessException(HttpStatus.CONFLICT, "PRICE_RULE_EXPIRED",
                    "Ngày áp dụng nằm ngoài thời hạn của quy tắc giá đã chọn");
        }
        return priceRuleResponse(applyPriceChange(court, rule, request.hourlyPrice(), request.effectiveFrom()));
    }

    @Transactional
    public List<PriceRuleResponse> bulkChangePriceRules(Long courtId, PriceChange request) {
        Court court = lock(courtId);
        validatePriceChange(request);
        LocalDate effectiveFrom = request.effectiveFrom();
        List<CourtPriceRule> targets = prices.findByCourtId(courtId).stream()
                .filter(rule -> !rule.getValidFrom().isAfter(effectiveFrom)
                        && (rule.getValidTo() == null || !rule.getValidTo().isBefore(effectiveFrom)))
                .toList();
        if (targets.isEmpty()) {
            throw new BusinessException(HttpStatus.CONFLICT, "PRICE_RULE_EXPIRED",
                    "Không có quy tắc giá nào còn hiệu lực tại ngày áp dụng đã chọn");
        }
        return targets.stream()
                .map(rule -> priceRuleResponse(applyPriceChange(court, rule, request.hourlyPrice(), effectiveFrom)))
                .toList();
    }

    @Transactional
    public List<PriceRuleResponse> setSlotPrice(Long courtId, SlotPriceChange request) {
        Court court = lock(courtId);
        if (request.hourlyPrice() == null || request.hourlyPrice().signum() <= 0
                || request.effectiveFrom() == null
                || request.startTime() == null || request.endTime() == null
                || !request.startTime().isBefore(request.endTime())) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "INVALID_PRICE_CHANGE",
                    "Khung giờ, giá và ngày áp dụng không hợp lệ");
        }
        if (!request.applyAllDays() && (request.dayOfWeek() < 1 || request.dayOfWeek() > 7)) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "INVALID_PRICE_CHANGE",
                    "Ngày trong tuần không hợp lệ");
        }
        int slotMinutes = policies.get("booking.slot_minutes");
        if (request.startTime().isBefore(LocalTime.of(6, 0))
                || request.endTime().isAfter(LocalTime.of(23, 0))
                || request.startTime().getMinute() % slotMinutes != 0
                || request.startTime().getSecond() != 0
                || request.endTime().getMinute() % slotMinutes != 0
                || request.endTime().getSecond() != 0) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "INVALID_PRICE_CHANGE",
                    "Khung giờ phải nằm trong 06:00–23:00 và theo bước " + slotMinutes + " phút");
        }

        List<Integer> targetDays = request.applyAllDays()
                ? List.of(1, 2, 3, 4, 5, 6, 7)
                : List.of(request.dayOfWeek());
        LocalDate effectiveFrom = request.effectiveFrom();

        for (int day : targetDays) {
            List<CourtPriceRule> overlapping = prices.findByCourtId(courtId).stream()
                    .filter(rule -> rule.getDayOfWeek() == day
                            && !rule.getValidFrom().isAfter(effectiveFrom)
                            && (rule.getValidTo() == null || !rule.getValidTo().isBefore(effectiveFrom))
                            && rule.getStartTime().isBefore(request.endTime())
                            && rule.getEndTime().isAfter(request.startTime()))
                    .sorted(Comparator.comparing(CourtPriceRule::getStartTime))
                    .toList();

            LocalDate targetValidTo = null;
            for (CourtPriceRule rule : overlapping) {
                LocalDate previousValidTo = rule.getValidTo();
                if (previousValidTo != null && (targetValidTo == null || previousValidTo.isBefore(targetValidTo))) {
                    targetValidTo = previousValidTo;
                }
                if (effectiveFrom.isAfter(rule.getValidFrom())) {
                    rule.closeOn(effectiveFrom.minusDays(1));
                    prices.save(rule);
                } else {
                    prices.delete(rule);
                }
                if (rule.getStartTime().isBefore(request.startTime())) {
                    prices.save(new CourtPriceRule(court, day, rule.getStartTime(), request.startTime(),
                            rule.getHourlyPrice(), effectiveFrom, previousValidTo));
                }
                if (rule.getEndTime().isAfter(request.endTime())) {
                    prices.save(new CourtPriceRule(court, day, request.endTime(), rule.getEndTime(),
                            rule.getHourlyPrice(), effectiveFrom, previousValidTo));
                }
            }
            prices.save(new CourtPriceRule(court, day, request.startTime(), request.endTime(),
                    request.hourlyPrice(), effectiveFrom, targetValidTo));
            mergeAdjacentRules(courtId, court, day, effectiveFrom);
        }

        return priceRules(courtId);
    }

    private void mergeAdjacentRules(Long courtId, Court court, int day, LocalDate effectiveFrom) {
        List<CourtPriceRule> active = prices.findByCourtId(courtId).stream()
                .filter(rule -> rule.getDayOfWeek() == day
                        && !rule.getValidFrom().isAfter(effectiveFrom)
                        && (rule.getValidTo() == null || !rule.getValidTo().isBefore(effectiveFrom)))
                .sorted(Comparator.comparing(CourtPriceRule::getStartTime))
                .toList();
        if (active.size() < 2) return;

        CourtPriceRule prev = active.getFirst();
        for (int i = 1; i < active.size(); i++) {
            CourtPriceRule curr = active.get(i);
            boolean samePeriod = prev.getValidFrom().equals(curr.getValidFrom())
                    && java.util.Objects.equals(prev.getValidTo(), curr.getValidTo());
            if (prev.getEndTime().equals(curr.getStartTime())
                    && prev.getHourlyPrice().compareTo(curr.getHourlyPrice()) == 0
                    && samePeriod) {
                LocalTime mergedStart = prev.getStartTime();
                LocalTime mergedEnd = curr.getEndTime();
                BigDecimal price = curr.getHourlyPrice();
                LocalDate validFrom = curr.getValidFrom();
                LocalDate validTo = curr.getValidTo();
                prices.delete(prev);
                prices.delete(curr);
                prev = prices.save(new CourtPriceRule(court, day, mergedStart, mergedEnd, price, validFrom, validTo));
            } else {
                prev = curr;
            }
        }
    }

    private static void validatePriceChange(PriceChange request) {
        if (request.hourlyPrice() == null || request.hourlyPrice().signum() <= 0
                || request.effectiveFrom() == null) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "INVALID_PRICE_CHANGE",
                    "Giá và ngày áp dụng không hợp lệ");
        }
    }

    private CourtPriceRule applyPriceChange(Court court, CourtPriceRule rule,
                                            BigDecimal hourlyPrice, LocalDate effectiveFrom) {
        if (effectiveFrom.equals(rule.getValidFrom())) {
            rule.changePrice(hourlyPrice);
            return prices.save(rule);
        }
        LocalDate previousValidTo = rule.getValidTo();
        rule.closeOn(effectiveFrom.minusDays(1));
        prices.save(rule);
        return prices.save(new CourtPriceRule(court, rule.getDayOfWeek(),
                rule.getStartTime(), rule.getEndTime(), hourlyPrice,
                effectiveFrom, previousValidTo));
    }

    private static PriceRuleResponse priceRuleResponse(CourtPriceRule rule) {
        return new PriceRuleResponse(rule.getId(), rule.getCourtId(), rule.getDayOfWeek(),
                rule.getStartTime(), rule.getEndTime(), rule.getHourlyPrice(),
                rule.getValidFrom(), rule.getValidTo());
    }

    private Court require(Long id) {
        return courts.findById(id).orElseThrow(() -> new BusinessException(
                HttpStatus.NOT_FOUND, "COURT_NOT_FOUND", "Không tìm thấy sân"));
    }

    private record PricingPolicy(int slot, int minimum, int deposit) {}

    private PricingPolicy pricingPolicy() {
        var values = policies.getAll("booking.slot_minutes", "booking.minimum_minutes", "booking.deposit_percent");
        return new PricingPolicy(values.get("booking.slot_minutes"),
                values.get("booking.minimum_minutes"), values.get("booking.deposit_percent"));
    }

    private List<CourtResponse> mapCourts(List<Court> selected) {
        if (selected.isEmpty()) return List.of();
        PricingPolicy policy = pricingPolicy();
        var rules = prices.findByCourtIdIn(selected.stream().map(Court::getId).toList()).stream()
                .collect(java.util.stream.Collectors.groupingBy(CourtPriceRule::getCourtId));
        return selected.stream().map(court -> map(court, policy,
                rules.getOrDefault(court.getId(), List.of()))).toList();
    }

    private CourtResponse map(Court court) {
        return map(court, pricingPolicy(), prices.findByCourtId(court.getId()));
    }

    private CourtResponse map(Court court, PricingPolicy policy, List<CourtPriceRule> allRules) {
        LocalDate today = LocalDate.now(LOCAL_ZONE);
        BigDecimal starting = allRules.stream()
                .filter(rule -> !rule.getValidFrom().isAfter(today)
                        && (rule.getValidTo() == null || !rule.getValidTo().isBefore(today)))
                .map(CourtPriceRule::getHourlyPrice)
                .min(BigDecimal::compareTo)
                .orElseGet(() -> allRules.stream()
                        .filter(rule -> rule.getValidTo() == null || !rule.getValidTo().isBefore(today))
                        .map(CourtPriceRule::getHourlyPrice)
                        .min(BigDecimal::compareTo)
                        .orElse(BigDecimal.ZERO));
        return new CourtResponse(court.getId(), court.getCode(), court.getName(), court.getSurface(),
                court.isIndoor(), court.getDescription(), court.getStatus(), starting, court.isLocked(),
                allRules.stream().map(rule -> new CourtResponse.PriceRule(rule.getDayOfWeek(),
                        rule.getStartTime(), rule.getEndTime(), rule.getHourlyPrice(),
                        rule.getValidFrom(), rule.getValidTo())).toList(),
                policy.slot(), policy.minimum(), policy.deposit(), depositOverrideAmount);
    }

    public record AvailabilitySlot(Long courtId, OffsetDateTime startAt,
                                   OffsetDateTime endAt, String status) {}
    public record NewCourt(String code, String name, String surface,
                           boolean indoor, String description) {}
    public record UpdateCourt(String name, String surface, boolean indoor,
                              String description, String status) {}
    public record NewPriceRule(int dayOfWeek, LocalTime startTime, LocalTime endTime,
                               BigDecimal hourlyPrice, LocalDate validFrom, LocalDate validTo) {}
    public record PriceChange(BigDecimal hourlyPrice, LocalDate effectiveFrom) {}
    public record SlotPriceChange(int dayOfWeek, LocalTime startTime, LocalTime endTime,
                                  BigDecimal hourlyPrice, LocalDate effectiveFrom, boolean applyAllDays) {}
    public record PriceRuleResponse(Long id, Long courtId, int dayOfWeek, LocalTime startTime,
                                    LocalTime endTime, BigDecimal hourlyPrice,
                                    LocalDate validFrom, LocalDate validTo) {}
}
