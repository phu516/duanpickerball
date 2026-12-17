package com.pickleball.court.controller;

import com.pickleball.court.dto.*;
import com.pickleball.court.entity.*;
import com.pickleball.court.service.CourtPriceUpdates;
import com.pickleball.court.service.CourtService;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/v1")
public class CourtController {
    private final CourtService courts;
    private final CourtPriceUpdates priceUpdates;

    public CourtController(CourtService courts, CourtPriceUpdates priceUpdates) {
        this.courts = courts;
        this.priceUpdates = priceUpdates;
    }

    @GetMapping("/courts")
    public ResponseEntity<List<CourtResponse>> list() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(courts.publicCourts());
    }

    @GetMapping(value = "/courts/price-events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public ResponseEntity<SseEmitter> priceEvents() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .header("X-Accel-Buffering", "no")
                .body(priceUpdates.subscribe());
    }

    @GetMapping("/courts/{id}")
    public CourtResponse detail(@PathVariable("id") Long id) { return courts.get(id); }

    @GetMapping("/court-availability")
    public List<CourtService.AvailabilitySlot> availability(@RequestParam("date") LocalDate date,
            @RequestParam(value = "courtId", required = false) Long courtId) {
        return courts.availability(date, courtId);
    }

    @PostMapping("/booking-quotes")
    public BookingQuote quote(@RequestBody QuoteRequest request) {
        return courts.quote(request.courtId(), request.startAt(), request.endAt());
    }

    @GetMapping("/admin/courts")
    public List<CourtResponse> adminList() { return courts.adminCourts(); }

    @PostMapping("/admin/courts")
    @ResponseStatus(HttpStatus.CREATED)
    public CourtResponse addCourt(@RequestBody CourtService.NewCourt request) {
        return courts.addCourt(request);
    }

    @PatchMapping("/admin/courts/{id}")
    public CourtResponse updateCourt(@PathVariable("id") Long id,
                                      @RequestBody CourtService.UpdateCourt request) {
        return courts.updateCourt(id, request);
    }

    @PostMapping("/admin/courts/{id}/lock")
    public CourtResponse lock(@PathVariable("id") Long id) { return courts.lockCourt(id); }

    @PostMapping("/admin/courts/{id}/unlock")
    public CourtResponse unlock(@PathVariable("id") Long id) { return courts.unlockCourt(id); }

    @GetMapping("/admin/courts/price-rules")
    public List<CourtService.PriceRuleResponse> allRules() { return courts.allPriceRules(); }

    @GetMapping("/admin/courts/{id}/price-rules")
    public List<CourtService.PriceRuleResponse> rules(@PathVariable("id") Long id) { return courts.priceRules(id); }

    @PostMapping("/admin/courts/{id}/price-rules/{ruleId}/change")
    public CourtService.PriceRuleResponse changePrice(@PathVariable("id") Long id,
            @PathVariable("ruleId") Long ruleId, @RequestBody CourtService.PriceChange request) {
        var updated = courts.changePriceRule(id, ruleId, request);
        priceUpdates.changed();
        return updated;
    }

    @PostMapping("/admin/courts/{id}/price-rules/bulk-change")
    public List<CourtService.PriceRuleResponse> bulkChangePrice(@PathVariable("id") Long id,
            @RequestBody CourtService.PriceChange request) {
        var updated = courts.bulkChangePriceRules(id, request);
        priceUpdates.changed();
        return updated;
    }

    @PostMapping("/admin/courts/{id}/price-rules/slot-price")
    public List<CourtService.PriceRuleResponse> setSlotPrice(@PathVariable("id") Long id,
            @RequestBody CourtService.SlotPriceChange request) {
        var updated = courts.setSlotPrice(id, request);
        priceUpdates.changed();
        return updated;
    }

    @PostMapping("/admin/courts/{id}/price-rules")
    @ResponseStatus(HttpStatus.CREATED)
    public CourtPriceRule addRule(@PathVariable("id") Long id,
                                  @RequestBody CourtService.NewPriceRule request) {
        var created = courts.addPriceRule(id, request);
        priceUpdates.changed();
        return created;
    }

    public record QuoteRequest(Long courtId, java.time.OffsetDateTime startAt,
                               java.time.OffsetDateTime endAt) {}
}
