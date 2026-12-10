package com.pickleball.report.controller;

import com.pickleball.report.service.AnalyticsService;
import java.time.LocalDate;
import java.time.ZoneId;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin/analytics")
public class AdminAnalyticsController {
    private final AnalyticsService analytics;

    public AdminAnalyticsController(AnalyticsService analytics) { this.analytics = analytics; }

    @GetMapping
    public AnalyticsService.Dashboard dashboard(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"));
        return analytics.dashboard(from == null ? today.minusDays(29) : from, to == null ? today : to);
    }
}
