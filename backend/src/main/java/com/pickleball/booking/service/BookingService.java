package com.pickleball.booking.service;

import tools.jackson.databind.ObjectMapper;
import com.pickleball.audit.service.AuditService;
import com.pickleball.booking.dto.*;
import com.pickleball.booking.entity.*;
import com.pickleball.booking.repository.*;
import com.pickleball.common.exception.BusinessException;
import com.pickleball.common.idempotency.IdempotencyService;
import com.pickleball.common.security.GuestAccessService;
import com.pickleball.court.dto.BookingQuote;
import com.pickleball.court.entity.Court;
import com.pickleball.court.service.CourtService;
import com.pickleball.inventory.service.InventoryService;
import com.pickleball.product.entity.ProductVariant;
import com.pickleball.setting.service.BookingPolicyService;
import com.pickleball.payment.service.PaymentLinkLifecycleService;
import com.pickleball.payment.entity.Payment;
import com.pickleball.payment.repository.PaymentRepository;
import java.math.BigDecimal;
import java.time.*;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BookingService {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(BookingService.class);
    private final BookingRepository bookings;
    private final BookingCancellationRepository cancellations;
    private final BookingItemRepository bookingItems;
    private final LoanAccessoryRepository loanAccessories;
    private final CourtService courts;
    private final GuestAccessService guestAccess;
    private final ObjectMapper mapper;
    private final BookingPolicyService policies;
    private final AuditService audit;
    private final IdempotencyService idempotency;
    private final PaymentLinkLifecycleService paymentLinks;
    private final PaymentRepository payments;
    private final InventoryService inventory;
    private final org.springframework.context.ApplicationEventPublisher publisher;
    private final BookingOperationsQueries operations;

    public BookingService(BookingRepository bookings, BookingCancellationRepository cancellations,
                          BookingItemRepository bookingItems, LoanAccessoryRepository loanAccessories,
                          CourtService courts, GuestAccessService guestAccess, ObjectMapper mapper,
                          BookingPolicyService policies, AuditService audit,
                          IdempotencyService idempotency, PaymentLinkLifecycleService paymentLinks,
                          PaymentRepository payments,
                          InventoryService inventory,
                          org.springframework.context.ApplicationEventPublisher publisher, BookingOperationsQueries operations) {
        this.bookings = bookings;
        this.cancellations = cancellations;
        this.bookingItems = bookingItems;
        this.loanAccessories = loanAccessories;
        this.courts = courts;
        this.guestAccess = guestAccess;
        this.mapper = mapper;
        this.policies = policies;
        this.audit = audit;
        this.idempotency = idempotency;
        this.paymentLinks = paymentLinks;
        this.payments = payments;
        this.inventory = inventory;
        this.publisher = publisher;
        this.operations = operations;
    }

    @Transactional
    public BookingResponse create(BookingRequest request) {
        return create(request, null);
    }

    @Transactional
    public BookingResponse create(BookingRequest request, String requestKey) {
        return create(request, requestKey, null);
    }

    @Transactional
    public BookingResponse create(BookingRequest request, String requestKey, Long userId) {
        long started = System.nanoTime();
        var previous = idempotency.previous("BOOKING", requestKey, request);
        if (previous.isPresent()) {
            Booking old = byId(previous.get());
            return withItems(old, guestAccess.issue("BOOKING", old.getId(),
                    old.getEndAt().plusDays(30)));
        }
        long checkedRetry = System.nanoTime();
        Court court = courts.lock(request.courtId());
        long locked = System.nanoTime();
        var policy = policies.snapshot();
        long readPolicy = System.nanoTime();
        BookingQuote quote = courts.quote(court, request.startAt(), request.endAt(), policy);
        long quoted = System.nanoTime();
        String priceSnapshot = mapper.writeValueAsString(quote.segments());
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        String code = "PZ" + UUID.randomUUID().toString().replace("-", "")
                .substring(0, 12).toUpperCase();
        int holdMinutes = policy.holdMinutes();
        int minimumMinutes = policy.minimumMinutes();
        int arrivalGraceMinutes = policy.arrivalGraceMinutes();
        Booking booking = bookings.save(new Booking(code, court, request.name().trim(),
                request.phone().trim(), request.email(), request.note(),
                LocalDateTime.ofInstant(request.startAt().toInstant(), ZoneOffset.UTC),
                LocalDateTime.ofInstant(request.endAt().toInstant(), ZoneOffset.UTC),
                quote.totalAmount(), quote.depositRequired(), priceSnapshot,
                "hold=" + holdMinutes + "m;arrival=" + arrivalGraceMinutes + "m;minimum=" + minimumMinutes + "m", now.plusMinutes(holdMinutes),
                minimumMinutes, arrivalGraceMinutes));
        booking.assignOwner(userId);
        if (request.items() != null && !request.items().isEmpty()) {
            addItemsInternal(booking, request.items());
        }
        idempotency.remember("BOOKING", requestKey, request, "BOOKING", booking.getId());
        var result = withItems(booking, guestAccess.issue("BOOKING", booking.getId(),
                booking.getEndAt().plusDays(30)));
        long saved = System.nanoTime();
        log.info("booking_hold retry_check_ms={} lock_ms={} policy_ms={} quote_ms={} save_ms={} elapsed_ms={}",
                (checkedRetry - started) / 1_000_000, (locked - checkedRetry) / 1_000_000,
                (readPolicy - locked) / 1_000_000, (quoted - readPolicy) / 1_000_000,
                (saved - quoted) / 1_000_000, (saved - started) / 1_000_000);
        return result;
    }

    @Transactional
    public BookingResponse releaseUnpaidHold(String code, String token) {
        Booking candidate = byCode(code);
        guestAccess.require(token, "BOOKING", candidate.getId());
        Booking booking = lockById(candidate.getId());
        if ("HOLD".equals(booking.getStatus())) {
            if (paymentLinks.hasReceivedBookingPayment(booking.getId())) {
                throw conflict("PAYMENT_RECEIVED", "Giao dịch đã nhận tiền hoặc đang đối soát. Vui lòng liên hệ quản lý.");
            }
            releaseItems(booking);
            booking.expire();
            paymentLinks.cancelForBooking(booking.getId());
        }
        return withItems(booking, null);
    }

    @Transactional(readOnly = true)
    public BookingResponse getGuest(String code, String token) {
        Booking booking = byCode(code);
        guestAccess.require(token, "BOOKING", booking.getId());
        return withItems(booking, null);
    }

    @Transactional(readOnly = true)
    public List<CancellationResponse> adminCancellationRequests() {
        List<BookingCancellationRequest> requests = cancellations.findAll();
        Set<Long> approvedBookingIds = requests.stream()
                .filter(request -> request.getStatus().equals("APPROVED"))
                .map(request -> request.getBooking().getId())
                .collect(java.util.stream.Collectors.toSet());
        return Stream.concat(
                        requests.stream().map(CancellationResponse::from),
                        bookings.findCancelledBookings().stream()
                                .filter(booking -> !approvedBookingIds.contains(booking.getId()))
                                .map(CancellationResponse::fromAdminCancellation))
                .sorted(Comparator.comparing(CancellationResponse::createdAt).reversed())
                .toList();
    }

    @Transactional
    public CancellationResponse reviewCancellation(Long id, boolean approve, String reason) {
        BookingCancellationRequest request = cancellations.findById(id).orElseThrow(() ->
                new BusinessException(HttpStatus.NOT_FOUND, "CANCELLATION_NOT_FOUND", "Không tìm thấy yêu cầu hủy"));
        if (!request.getStatus().equals("PENDING"))
            throw conflict("ALREADY_REVIEWED", "Yêu cầu đã được xử lý");
        Booking booking = request.getBooking();
        if (approve) {
            courts.lock(booking.getCourt().getId());
            if (!List.of("HOLD", "CONFIRMED").contains(booking.getStatus()))
                throw conflict("BOOKING_NOT_CANCELLABLE", "Phiếu không còn ở trạng thái có thể hủy");
            releaseItems(booking);
            booking.cancel(reason);
            paymentLinks.cancelForBooking(booking.getId());
            audit.record("BOOKING_CANCELLATION_APPROVED", "BOOKING", booking.getId(), reason);
        }
        request.review(null, approve ? "APPROVED" : "REJECTED", reason);
        return CancellationResponse.from(request);
    }

    @Transactional(readOnly = true)
    public List<BookingResponse> adminList() {
        List<Booking> visible = bookings.findAllVisibleToAdmin();
        if (visible.isEmpty()) return List.of();
        List<Long> ids = visible.stream().map(Booking::getId).toList();
        Map<Long, List<BookingItem>> byBooking = bookingItems.findByBookingIdInOrderByIdAsc(ids).stream()
                .collect(Collectors.groupingBy(item -> item.getBooking().getId()));
        return visible.stream()
                .map(booking -> BookingResponse.from(booking, null, byBooking.getOrDefault(booking.getId(), List.of())))
                .toList();
    }

    @Transactional(readOnly = true)
    public BookingResponse adminDetail(Long id) { return withItems(byId(id), null); }

    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public BookingResponse reschedule(Long id, BookingRescheduleRequest request) {
        return changeSchedule(id, request, true).booking();
    }

    public record ScheduleQuote(BookingResponse booking, OffsetDateTime startAt, OffsetDateTime endAt,
                                java.math.BigDecimal additionalAmount, java.math.BigDecimal totalAmount,
                                java.math.BigDecimal paidAmount, java.math.BigDecimal remainingAmount) {}

    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public ScheduleQuote previewReschedule(Long id, BookingRescheduleRequest request) {
        return changeSchedule(id, request, false);
    }

    private ScheduleQuote changeSchedule(Long id, BookingRescheduleRequest request, boolean save) {
        Long courtId = bookings.findCourtId(id).orElseThrow(() -> new BusinessException(
                HttpStatus.NOT_FOUND, "BOOKING_NOT_FOUND", "Không tìm thấy phiếu"));
        Court court = courts.lock(courtId);
        Booking booking = lockById(id);
        if (!List.of("CONFIRMED", "ARRIVED", "CHECKED_IN").contains(booking.getStatus())) {
            throw conflict("RESCHEDULE_NOT_ALLOWED", "Chỉ đổi giờ cho phiếu chưa nhận sân hoặc đang chơi.");
        }
        LocalDateTime expected = LocalDateTime.ofInstant(request.expectedStartAt().toInstant(), ZoneOffset.UTC);
        LocalDateTime start = LocalDateTime.ofInstant(request.startAt().toInstant(), ZoneOffset.UTC);
        if (!booking.getStartAt().equals(expected) || (request.expectedEndAt() != null
                && !booking.getEndAt().equals(LocalDateTime.ofInstant(request.expectedEndAt().toInstant(), ZoneOffset.UTC)))) {
            throw conflict("BOOKING_SCHEDULE_CHANGED", "Lịch phiếu đã thay đổi. Vui lòng đóng và mở lại phiếu để kiểm tra lịch mới.");
        }
        boolean changedStart = !start.equals(booking.getStartAt());
        if ("CHECKED_IN".equals(booking.getStatus()) && changedStart) {
            throw conflict("RESCHEDULE_NOT_ALLOWED", "Phiếu đang chơi chỉ được gia hạn giờ kết thúc, giữ nguyên giờ bắt đầu.");
        }
        if (start.getSecond() != 0 || start.getNano() != 0
                || (changedStart && start.isBefore(LocalDateTime.now(ZoneOffset.UTC).truncatedTo(java.time.temporal.ChronoUnit.MINUTES)))) {
            throw conflict("INVALID_RESCHEDULE_TIME", "Chọn giờ bắt đầu từ phút hiện tại trở đi, chính xác đến phút.");
        }
        if (!start.atZone(ZoneOffset.UTC).withZoneSameInstant(CourtService.LOCAL_ZONE).toLocalDate()
                .equals(booking.getStartAt().atZone(ZoneOffset.UTC).withZoneSameInstant(CourtService.LOCAL_ZONE).toLocalDate())) {
            throw conflict("RESCHEDULE_DIFFERENT_DATE", "Chức năng đổi giờ giữ nguyên ngày chơi của phiếu.");
        }
        LocalDateTime oldStart = booking.getStartAt(), oldEnd = booking.getEndAt();
        LocalDateTime originalDurationEnd = start.plus(Duration.between(oldStart, oldEnd));
        LocalDateTime end = request.endAt() == null ? originalDurationEnd
                : LocalDateTime.ofInstant(request.endAt().toInstant(), ZoneOffset.UTC);
        if (request.endAt() != null && request.expectedEndAt() == null) {
            throw conflict("BOOKING_SCHEDULE_CHANGED", "Vui lòng tải lại phiếu trước khi đổi giờ kết thúc.");
        }
        if (end.getSecond() != 0 || end.getNano() != 0 || end.isBefore(originalDurationEnd)
                || !end.isAfter(start) || (!end.equals(oldEnd) && !end.isAfter(LocalDateTime.now(ZoneOffset.UTC)))) {
            throw conflict("INVALID_RESCHEDULE_END", "Giờ kết thúc mới phải giữ nguyên hoặc tăng thời lượng, chính xác đến phút và ở tương lai.");
        }
        courts.assertRescheduleAllowed(court, id, start, end);
        var segments = courts.extensionPrices(court, originalDurationEnd, end);
        var additional = segments.stream().map(BookingQuote.PriceSegment::amount)
                .reduce(java.math.BigDecimal.ZERO, java.math.BigDecimal::add);
        if (save && request.expectedAdditionalAmount() != null && additional.compareTo(request.expectedAdditionalAmount()) != 0) {
            throw conflict("BOOKING_PRICE_CHANGED", "Giá chơi thêm đã thay đổi. Vui lòng mở lại Đổi giờ để kiểm tra tiền mới.");
        }
        var total = booking.getTotalAmount().add(additional);
        var balance = operations.balance(id, total);
        if (!save) return new ScheduleQuote(BookingResponse.from(booking, null), start.atOffset(ZoneOffset.UTC),
                end.atOffset(ZoneOffset.UTC), additional, total, balance.paidAmount(), balance.remainingAmount());
        if (!changedStart && end.equals(oldEnd)) return new ScheduleQuote(BookingResponse.from(booking, null),
                start.atOffset(ZoneOffset.UTC), end.atOffset(ZoneOffset.UTC), additional, total, balance.paidAmount(), balance.remainingAmount());
        if (additional.signum() > 0) {
            var snapshot = mapper.createObjectNode();
            snapshot.set("previous", mapper.readTree(booking.getPriceSnapshot()));
            snapshot.set("extension", mapper.valueToTree(segments));
            booking.addExtensionCharge(additional, mapper.writeValueAsString(snapshot));
            paymentLinks.cancelForBooking(id);
        }
        booking.reschedule(start, end);
        var format = java.time.format.DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy");
        java.util.function.Function<LocalDateTime, String> display = time -> time.atZone(ZoneOffset.UTC)
                .withZoneSameInstant(CourtService.LOCAL_ZONE).format(format);
        audit.record("BOOKING_RESCHEDULED", "BOOKING", id, "Lịch cũ: " + display.apply(oldStart) + " – " + display.apply(oldEnd)
                + ". Lịch mới: " + display.apply(start) + " – " + display.apply(end) + ". Tiền phát sinh: " + additional
                + " VND. Tổng tiền sân: " + total + " VND. Giữ nguyên tiền cọc và các khoản đã thanh toán.");
        publisher.publishEvent(new BookingUpdates.LifecycleChanged(id));
        return new ScheduleQuote(withItems(booking, null), start.atOffset(ZoneOffset.UTC),
                end.atOffset(ZoneOffset.UTC), additional, total, balance.paidAmount(), balance.remainingAmount());
    }

    @Transactional
    public BookingResponse adminCancel(Long id, String reason) {
        Booking booking = byId(id);
        courts.lock(booking.getCourt().getId());
        if (!List.of("HOLD", "CONFIRMED", "ARRIVED").contains(booking.getStatus())) {
            throw conflict("BOOKING_NOT_CANCELLABLE", "Không thể hủy phiếu ở trạng thái này");
        }
        releaseItems(booking);
        booking.cancel(reason);
        paymentLinks.cancelForBooking(booking.getId());
        audit.record("BOOKING_CANCELLED", "BOOKING", id, reason);
        return withItems(booking, null);
    }

    @Transactional
    public BookingResponse arrive(Long id, BookingLifecycleRequest request, boolean allowNoShowCorrection) {
        Booking booking = lockById(id);
        if (List.of("ARRIVED", "CHECKED_IN", "COMPLETED").contains(booking.getStatus())) return withItems(booking, null);
        boolean restoring = "NO_SHOW".equals(booking.getStatus());
        if (!"CONFIRMED".equals(booking.getStatus()) && !(restoring && allowNoShowCorrection)) {
            throw conflict("INVALID_ARRIVAL", "Chỉ ghi nhận khách đến cho phiếu đã xác nhận; quản lý mới được sửa phiếu không đến.");
        }
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        LocalDateTime actual = actualTime(request, now);
        if (actual.isBefore(booking.getStartAt().minusDays(1)) || actual.isAfter(booking.getEndAt())) {
            throw conflict("INVALID_ARRIVAL_TIME", "Giờ khách đến phải nằm trong 24 giờ trước giờ đặt và không sau giờ kết thúc đã đặt.");
        }
        String reason = lifecycleReason(request, restoring || now.isAfter(booking.getStartAt()
                .plusMinutes(booking.getLateArrivalGraceMinutesSnapshot())) || actual.isBefore(now.minusMinutes(5)));
        booking.arrive(actual, now);
        lifecycleAudit(restoring ? "BOOKING_ARRIVAL_CORRECTED" : "BOOKING_ARRIVED", booking, actual, reason);
        return withItems(booking, null);
    }

    @Transactional
    public BookingResponse checkIn(Long id) { return checkIn(id, null); }

    @Transactional
    public BookingResponse restoreNoShow(Long id, BookingLifecycleRequest request) {
        Booking booking = lockById(id);
        if ("CONFIRMED".equals(booking.getStatus())) return BookingResponse.from(booking, null);
        if (!"NO_SHOW".equals(booking.getStatus())) throw conflict("INVALID_NO_SHOW_RESTORE", "Chỉ khôi phục phiếu đã đánh dấu không đến.");
        String reason = lifecycleReason(request, true);
        booking.restoreNoShow();
        audit.record("BOOKING_NO_SHOW_RESTORED", "BOOKING", id, reason);
        publisher.publishEvent(new BookingUpdates.LifecycleChanged(id));
        return withItems(booking, null);
    }

    @Transactional
    public BookingResponse checkIn(Long id, BookingLifecycleRequest request) {
        Booking booking = lockById(id);
        if (booking.getStatus().equals("CHECKED_IN")) return BookingResponse.from(booking, null);
        if (!List.of("CONFIRMED", "ARRIVED").contains(booking.getStatus())) {
            throw conflict("INVALID_CHECK_IN", "Chỉ nhận sân cho phiếu đã xác nhận và chưa nhận sân.");
        }
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        LocalDateTime actual = recordingTime(request, now);
        if (actual.isBefore(booking.getStartAt().minusMinutes(30))) {
            throw conflict("ARRIVAL_TOO_EARLY", "Chỉ có thể nhận sân từ 30 phút trước giờ bắt đầu");
        }
        if (actual.isAfter(booking.getEndAt()) || booking.getArrivedAt() != null && actual.isBefore(booking.getArrivedAt())) {
            throw conflict("INVALID_CHECK_IN_TIME", "Giờ nhận sân phải từ lúc khách đến đến giờ kết thúc đã đặt.");
        }
        String reason = lifecycleReason(request, now.truncatedTo(java.time.temporal.ChronoUnit.MINUTES)
                .isAfter(booking.getStartAt().truncatedTo(java.time.temporal.ChronoUnit.MINUTES)));
        booking.checkIn(actual, now);
        lifecycleAudit("BOOKING_CHECKED_IN", booking, actual, reason);
        return withItems(booking, null);
    }

    @Transactional
    public BookingResponse complete(Long id) { return complete(id, null); }

    @Transactional
    public BookingResponse complete(Long id, BookingLifecycleRequest request) {
        Booking booking = lockById(id);
        if (booking.getStatus().equals("COMPLETED")) return withItems(booking, null);
        if (!booking.getStatus().equals("CHECKED_IN")) {
            throw conflict("INVALID_COMPLETION", "Chỉ trả sân cho phiếu đã nhận sân.");
        }
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        LocalDateTime actual = recordingTime(request, now);
        LocalDateTime earliest = booking.getCheckedInAt() == null ? booking.getStartAt().minusMinutes(30) : booking.getCheckedInAt();
        if (actual.isBefore(earliest)) throw conflict("INVALID_COMPLETION_TIME", "Giờ trả sân không được trước giờ nhận sân.");
        String reason = lifecycleReason(request, false);
        BigDecimal remaining = operations.balance(id, booking.getTotalAmount()).remainingAmount();
        if (remaining.signum() > 0) {
            Payment payment = payments.save(new Payment(booking, null, "BALANCE", "CASH", "MANUAL", remaining));
            payment.succeed("booking-checkout-" + payment.getId());
            audit.record("PAYMENT_MANUAL", "PAYMENT", payment.getId(), "Thu tiền còn lại khi trả sân");
            paymentLinks.cancelForBooking(id);
        }
        fulfillItems(booking);
        booking.complete(actual, now);
        lifecycleAudit("BOOKING_COMPLETED", booking, actual, reason);
        return withItems(booking, null);
    }

    @Transactional
    public BookingResponse noShow(Long id) { return noShow(id, null); }

    @Transactional
    public BookingResponse noShow(Long id, BookingLifecycleRequest request) {
        Booking booking = lockById(id);
        if (!List.of("CONFIRMED", "ARRIVED").contains(booking.getStatus())
                || LocalDateTime.now(ZoneOffset.UTC).isBefore(booking.getStartAt()
                        .plusMinutes(booking.getLateArrivalGraceMinutesSnapshot()))) {
            throw conflict("NO_SHOW_TOO_EARLY", "Chưa đủ 30 phút sau giờ bắt đầu hoặc khách đã nhận sân");
        }
        releaseItems(booking);
        booking.markNoShow();
        String reason = lifecycleReason(request, false);
        audit.record("BOOKING_NO_SHOW", "BOOKING", id, reason.isBlank() ? "Quá hạn đến sân" : reason);
        publisher.publishEvent(new BookingUpdates.LifecycleChanged(id));
        return withItems(booking, null);
    }

    @Transactional
    public void confirmPaidDeposit(Long bookingId) {
        Booking booking = byId(bookingId);
        courts.lock(booking.getCourt().getId());
        if (!booking.getStatus().equals("HOLD")
                || !booking.getHoldExpiresAt().isAfter(LocalDateTime.now(ZoneOffset.UTC))) {
            throw conflict("HOLD_EXPIRED", "Giữ sân đã hết hạn; giao dịch cần đối soát/hoàn");
        }
        booking.confirm();
        publisher.publishEvent(new BookingUpdates.DepositConfirmed(bookingId));
    }

    @Transactional
    public int expireHolds() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        List<Booking> expired = bookings.findByStatusAndHoldExpiresAtBefore("HOLD", now);
        for (Booking booking : expired) {
            courts.lock(booking.getCourt().getId());
            if (booking.getStatus().equals("HOLD") && booking.getHoldExpiresAt().isBefore(now)) {
                releaseItems(booking);
                booking.expire();
                paymentLinks.cancelForBooking(booking.getId());
            }
        }
        return expired.size();
    }

    public Booking byCode(String code) {
        return bookings.findByBookingCode(code).orElseThrow(() -> new BusinessException(
                HttpStatus.NOT_FOUND, "BOOKING_NOT_FOUND", "Không tìm thấy phiếu"));
    }

    @Transactional
    public Booking lockByCode(String code) {
        return bookings.findLockedByBookingCode(code).orElseThrow(() -> new BusinessException(
                HttpStatus.NOT_FOUND, "BOOKING_NOT_FOUND", "Không tìm thấy phiếu"));
    }

    public Booking byId(Long id) {
        return bookings.findById(id).orElseThrow(() -> new BusinessException(
                HttpStatus.NOT_FOUND, "BOOKING_NOT_FOUND", "Không tìm thấy phiếu"));
    }

    @Transactional
    public Booking lockById(Long id) {
        return bookings.findLockedById(id).orElseThrow(() -> new BusinessException(
                HttpStatus.NOT_FOUND, "BOOKING_NOT_FOUND", "Không tìm thấy phiếu"));
    }

    @Transactional
    public BookingResponse addItemsForOwner(String code, Long userId, List<BookingRequest.AddonItem> items) {
        Booking candidate = byCode(code);
        if (candidate.getUserId() == null || !candidate.getUserId().equals(userId)) {
            throw new BusinessException(HttpStatus.NOT_FOUND, "BOOKING_NOT_FOUND", "Không tìm thấy phiếu đặt sân của bạn");
        }
        return addItemsToBooking(candidate.getId(), items);
    }

    @Transactional
    public BookingResponse addItemsForGuest(String code, String token, List<BookingRequest.AddonItem> items) {
        Booking candidate = byCode(code);
        guestAccess.require(token, "BOOKING", candidate.getId());
        return addItemsToBooking(candidate.getId(), items);
    }

    private BookingResponse addItemsToBooking(Long bookingId, List<BookingRequest.AddonItem> items) {
        if (items == null || items.isEmpty()) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "ITEMS_REQUIRED", "Vui lòng chọn ít nhất một thức uống hoặc vật dụng.");
        }
        Booking booking = lockById(bookingId);
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        boolean activeHold = "HOLD".equals(booking.getStatus()) && booking.getHoldExpiresAt().isAfter(now);
        boolean activePlayingOrConfirmed = List.of("CONFIRMED", "ARRIVED", "CHECKED_IN").contains(booking.getStatus())
                && booking.getEndAt().isAfter(now);
        if (!activeHold && !activePlayingOrConfirmed) {
            throw conflict("BOOKING_NOT_ACTIVE", "Chỉ gọi thêm thức uống cho phiếu đang giữ, sắp chơi hoặc đang chơi.");
        }
        List<String> added = addItemsInternal(booking, items);
        audit.record("BOOKING_ITEMS_ADDED", "BOOKING", booking.getId(), String.join(", ", added));
        publisher.publishEvent(new BookingUpdates.LifecycleChanged(booking.getId()));
        return withItems(booking, null);
    }

    @Transactional
    public BookingResponse returnBookingLoans(Long bookingId) {
        Booking booking = lockById(bookingId);
        List<String> returned = new java.util.ArrayList<>();
        for (BookingItem item : bookingItems.findByBookingIdOrderByIdAsc(booking.getId())) {
            if (!"HELD".equals(item.getStatus()) || !"LOAN".equals(item.getItemKind())) continue;
            releaseLoanStock(item);
            item.markReturned();
            returned.add(item.getProductName() + " × " + item.getQuantity());
        }
        if (!returned.isEmpty()) {
            audit.record("BOOKING_LOANS_RETURNED", "BOOKING", booking.getId(), String.join(", ", returned));
            publisher.publishEvent(new BookingUpdates.LifecycleChanged(booking.getId()));
        }
        return withItems(booking, null);
    }

    private List<String> addItemsInternal(Booking booking, List<BookingRequest.AddonItem> items) {
        record ItemKey(Long targetId, String kind) implements Comparable<ItemKey> {
            @Override public int compareTo(ItemKey other) {
                int c = targetId.compareTo(other.targetId);
                return c != 0 ? c : kind.compareTo(other.kind);
            }
        }
        Map<ItemKey, Integer> merged = new TreeMap<>();
        for (BookingRequest.AddonItem item : items) {
            if (item == null || item.quantity() <= 0) continue;
            String kind = "LOAN".equalsIgnoreCase(item.kind()) ? "LOAN" : "PURCHASE";
            Long targetId = "LOAN".equals(kind) ? item.loanAccessoryId() : item.variantId();
            if (targetId != null) {
                merged.merge(new ItemKey(targetId, kind), item.quantity(), Integer::sum);
            }
        }
        if (merged.isEmpty()) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "ITEMS_REQUIRED", "Vui lòng chọn ít nhất một thức uống hoặc vật dụng.");
        }
        List<BookingItem> existingHeld = bookingItems.findByBookingIdOrderByIdAsc(booking.getId()).stream()
                .filter(i -> "HELD".equals(i.getStatus())).toList();
        BigDecimal delta = BigDecimal.ZERO;
        List<String> summary = new java.util.ArrayList<>();
        for (Map.Entry<ItemKey, Integer> entry : merged.entrySet()) {
            String kind = entry.getKey().kind();
            int qty = entry.getValue();
            if ("LOAN".equals(kind)) {
                LoanAccessory accessory = loanAccessories.findLockedById(entry.getKey().targetId())
                        .orElseThrow(() -> new BusinessException(HttpStatus.NOT_FOUND, "LOAN_ACCESSORY_NOT_FOUND",
                                "Không tìm thấy phụ kiện cho mượn."));
                accessory.borrow(qty);
                BookingItem match = existingHeld.stream()
                        .filter(i -> "LOAN".equals(i.getItemKind())
                                && i.getLoanAccessory() != null
                                && i.getLoanAccessory().getId().equals(accessory.getId()))
                        .findFirst().orElse(null);
                if (match != null) {
                    match.addQuantity(qty);
                } else {
                    bookingItems.save(new BookingItem(booking, accessory, qty));
                }
                summary.add("[Mượn] " + accessory.getName() + " × " + qty);
            } else {
                ProductVariant variant = inventory.lockVariant(entry.getKey().targetId());
                inventory.reserveQuantity(variant, qty);
                BookingItem match = existingHeld.stream()
                        .filter(i -> "PURCHASE".equals(i.getItemKind())
                                && i.getVariant() != null
                                && i.getVariant().getId().equals(variant.getId())
                                && i.getUnitPrice().compareTo(variant.getPrice()) == 0)
                        .findFirst().orElse(null);
                if (match != null) {
                    match.addQuantity(qty);
                } else {
                    bookingItems.save(new BookingItem(booking, variant, qty, "PURCHASE"));
                }
                delta = delta.add(variant.getPrice().multiply(BigDecimal.valueOf(qty)));
                summary.add(variant.getProduct().getName() + " × " + qty);
            }
        }
        if (delta.signum() > 0) {
            booking.addItemsCharge(delta);
        }
        return summary;
    }

    private void fulfillItems(Booking booking) {
        for (BookingItem item : bookingItems.findByBookingIdOrderByIdAsc(booking.getId())) {
            if (!"HELD".equals(item.getStatus())) continue;
            if ("LOAN".equals(item.getItemKind())) {
                releaseLoanStock(item);
                item.markReturned();
            } else if (item.getVariant() != null) {
                inventory.fulfillReserved(item.getVariant().getId(), item.getQuantity(),
                        "Đồ dùng/nước uống phiếu sân " + booking.getBookingCode());
                item.fulfill();
            }
        }
    }

    private void releaseItems(Booking booking) {
        BigDecimal released = BigDecimal.ZERO;
        for (BookingItem item : bookingItems.findByBookingIdOrderByIdAsc(booking.getId())) {
            if (!"HELD".equals(item.getStatus())) continue;
            if ("LOAN".equals(item.getItemKind())) {
                releaseLoanStock(item);
            } else if (item.getVariant() != null) {
                inventory.releaseReserved(item.getVariant().getId(), item.getQuantity());
                released = released.add(item.getUnitPrice().multiply(BigDecimal.valueOf(item.getQuantity())));
            }
            item.release();
        }
        if (released.signum() > 0) booking.subtractItemsCharge(released);
    }

    private void releaseLoanStock(BookingItem item) {
        if (item.getLoanAccessory() != null) {
            loanAccessories.findLockedById(item.getLoanAccessory().getId())
                    .ifPresent(acc -> acc.returnBorrowed(item.getQuantity()));
        } else if (item.getVariant() != null) {
            inventory.releaseReserved(item.getVariant().getId(), item.getQuantity());
        }
    }

    private BookingResponse withItems(Booking booking, String token) {
        return BookingResponse.from(booking, token, bookingItems.findByBookingIdOrderByIdAsc(booking.getId()));
    }

    private BusinessException conflict(String code, String message) {
        return new BusinessException(HttpStatus.CONFLICT, code, message);
    }

    private LocalDateTime actualTime(BookingLifecycleRequest request, LocalDateTime now) {
        LocalDateTime actual = request == null || request.occurredAt() == null ? now
                : LocalDateTime.ofInstant(request.occurredAt().toInstant(), ZoneOffset.UTC);
        if (actual.isAfter(now)) throw conflict("INVALID_EVENT_TIME", "Giờ thực tế không được ở tương lai.");
        return actual;
    }

    private LocalDateTime recordingTime(BookingLifecycleRequest request, LocalDateTime now) {
        if (request != null && request.occurredAt() != null) {
            throw conflict("EVENT_TIME_READ_ONLY", "Giờ nhận và trả sân do hệ thống ghi nhận khi xác nhận, không được chỉnh sửa.");
        }
        return now;
    }

    private String lifecycleReason(BookingLifecycleRequest request, boolean required) {
        String reason = request == null || request.reason() == null ? "" : request.reason().trim();
        if (required && reason.isBlank()) throw conflict("REASON_REQUIRED", "Vui lòng nhập lý do nhận sân muộn hoặc xử lý phiếu.");
        if (reason.length() > 400) throw conflict("INVALID_REASON", "Lý do tối đa 400 ký tự.");
        return reason;
    }

    private void lifecycleAudit(String action, Booking booking, LocalDateTime actual, String reason) {
        String time = actual.atOffset(ZoneOffset.UTC).withOffsetSameInstant(ZoneOffset.ofHours(7))
                .format(java.time.format.DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy"));
        audit.record(action, "BOOKING", booking.getId(), "Giờ thực tế: " + time + (reason.isBlank() ? "" : ". " + reason));
        publisher.publishEvent(new BookingUpdates.LifecycleChanged(booking.getId()));
    }
}
