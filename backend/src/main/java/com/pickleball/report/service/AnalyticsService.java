package com.pickleball.report.service;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AnalyticsService {
    private static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final JdbcTemplate jdbc;

    public AnalyticsService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Transactional(readOnly = true)
    public Dashboard dashboard(LocalDate from, LocalDate to) {
        if (from == null || to == null || to.isBefore(from) || ChronoUnit.DAYS.between(from, to) > 365)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Khoảng ngày phải từ 1 đến 366 ngày");
        LocalDateTime startUtc = from.atStartOfDay(ZONE).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
        LocalDateTime endUtc = to.plusDays(1).atStartOfDay(ZONE).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();

        Map<LocalDate, Long> dayCounts = new LinkedHashMap<>();
        for (LocalDate day = from; !day.isAfter(to); day = day.plusDays(1)) dayCounts.put(day, 0L);
        long[] hours = new long[24];
        jdbc.query("select start_at, end_at from bookings where status in ('ARRIVED','CHECKED_IN','COMPLETED') "
                        + "and start_at < ? and end_at > ?", rs -> {
            LocalDateTime start = rs.getTimestamp(1).toLocalDateTime().atOffset(ZoneOffset.UTC).atZoneSameInstant(ZONE).toLocalDateTime();
            LocalDateTime end = rs.getTimestamp(2).toLocalDateTime().atOffset(ZoneOffset.UTC).atZoneSameInstant(ZONE).toLocalDateTime();
            LocalDateTime clippedStart = start.isBefore(from.atStartOfDay()) ? from.atStartOfDay() : start;
            LocalDateTime clippedEnd = end.isAfter(to.plusDays(1).atStartOfDay()) ? to.plusDays(1).atStartOfDay() : end;
            if (!clippedStart.isBefore(clippedEnd)) return;
            LocalDateTime hour = clippedStart.truncatedTo(ChronoUnit.HOURS);
            Set<LocalDate> countedDays = new HashSet<>();
            while (hour.isBefore(clippedEnd)) {
                LocalDateTime hourEnd = hour.plusHours(1);
                if (hourEnd.isAfter(clippedStart)) {
                    hours[hour.getHour()]++;
                    countedDays.add(hour.toLocalDate());
                }
                hour = hourEnd;
            }
            countedDays.forEach(day -> dayCounts.computeIfPresent(day, (key, value) -> value + 1));
        }, Timestamp.valueOf(endUtc), Timestamp.valueOf(startUtc));

        List<DayPoint> days = dayCounts.entrySet().stream().map(e -> new DayPoint(e.getKey(), e.getValue())).toList();
        List<HourPoint> playHours = new ArrayList<>();
        for (int hour = 0; hour < 24; hour++) playHours.add(new HourPoint(hour, hours[hour]));
        long[] weekdayTotals = new long[7];
        long[] weekdayOccurrences = new long[7];
        dayCounts.forEach((day, count) -> {
            int index = day.getDayOfWeek().getValue() - 1;
            weekdayTotals[index] += count;
            weekdayOccurrences[index]++;
        });
        List<WeekdayPoint> weekdays = new ArrayList<>();
        for (int i = 0; i < 7; i++) weekdays.add(new WeekdayPoint(i + 1, weekdayTotals[i], weekdayOccurrences[i],
                weekdayOccurrences[i] == 0 ? 0 : (double) weekdayTotals[i] / weekdayOccurrences[i]));
        return new Dashboard(from, to, "Asia/Ho_Chi_Minh", days, weekdays, playHours,
                homeDeliveryProducts(startUtc, endUtc), onsiteProducts(startUtc, endUtc));
    }

    private List<ProductPoint> homeDeliveryProducts(LocalDateTime startUtc, LocalDateTime endUtc) {
        String sql = "select pv.product_id, max(oi.product_name) product_name, sum(oi.quantity) quantity, "
                + "sum(oi.unit_price * oi.quantity) revenue from orders o "
                + "join order_items oi on oi.order_id = o.id "
                + "join product_variants pv on pv.id = oi.variant_id "
                + "where o.sales_channel = 'ONLINE' and o.fulfillment_method = 'HOME_DELIVERY' "
                + "and o.status = 'COMPLETED' and o.delivered_at >= ? and o.delivered_at < ? "
                + " group by pv.product_id order by quantity desc, revenue desc, pv.product_id limit 20";
        return jdbc.query(sql, (rs, row) -> new ProductPoint(rs.getLong("product_id"), rs.getString("product_name"),
                rs.getLong("quantity"), rs.getBigDecimal("revenue")),
                Timestamp.valueOf(startUtc), Timestamp.valueOf(endUtc));
    }

    private List<ProductPoint> onsiteProducts(LocalDateTime startUtc, LocalDateTime endUtc) {
        String sql = "select sales.product_id, max(sales.product_name) product_name, sum(sales.quantity) quantity, "
                + "sum(sales.revenue) revenue from ("
                + "select pv.product_id, bi.product_name, bi.quantity, bi.unit_price * bi.quantity revenue "
                + "from bookings b join booking_items bi on bi.booking_id = b.id "
                + "join product_variants pv on pv.id = bi.variant_id "
                + "where b.status = 'COMPLETED' and b.completed_at is not null "
                + "and b.completion_recorded_at >= ? and b.completion_recorded_at < ? "
                + "and bi.item_kind = 'PURCHASE' and bi.status = 'FULFILLED' "
                + "union all "
                + "select pv.product_id, oi.product_name, oi.quantity, oi.unit_price * oi.quantity revenue "
                + "from orders o join order_items oi on oi.order_id = o.id "
                + "join product_variants pv on pv.id = oi.variant_id "
                + "where o.sales_channel = 'ONSITE' and o.status = 'COMPLETED' "
                + "and o.created_at >= ? and o.created_at < ?"
                + ") sales group by sales.product_id order by quantity desc, revenue desc, sales.product_id limit 20";
        return jdbc.query(sql, (rs, row) -> new ProductPoint(rs.getLong("product_id"), rs.getString("product_name"),
                rs.getLong("quantity"), rs.getBigDecimal("revenue")),
                Timestamp.valueOf(startUtc), Timestamp.valueOf(endUtc),
                Timestamp.valueOf(startUtc), Timestamp.valueOf(endUtc));
    }

    public record Dashboard(LocalDate from, LocalDate to, String timeZone, List<DayPoint> playDays,
                            List<WeekdayPoint> weekdays, List<HourPoint> playHours,
                            List<ProductPoint> onlineProducts, List<ProductPoint> onsiteProducts) {}
    public record DayPoint(LocalDate date, long bookings) {}
    public record WeekdayPoint(int weekday, long bookings, long days, double average) {}
    public record HourPoint(int hour, long bookings) {}
    public record ProductPoint(long productId, String productName, long quantity, BigDecimal revenue) {}
}
