package com.pickleball.payment.provider;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pickleball.common.exception.BusinessException;
import com.pickleball.payment.entity.Payment;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.HashMap;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "app.payment.zalopay.enabled", havingValue = "true")
public class ZaloPayPaymentProvider implements PaymentProvider {
    private static final ZoneId VIETNAM = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyMMdd");
    private static final Pattern SAFE_LINK = Pattern.compile("(?i)^(https://|[a-z][a-z0-9+.-]*://).+");
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
    private final ObjectMapper json;
    private final String appId;
    private final String key1;
    private final String key2;
    private final String apiBase;
    private final String callbackUrl;
    private final String bankCodes;

    public ZaloPayPaymentProvider(ObjectMapper json,
            @Value("${app.payment.zalopay.app-id:}") String appId,
            @Value("${app.payment.zalopay.key1:}") String key1,
            @Value("${app.payment.zalopay.key2:}") String key2,
            @Value("${app.payment.zalopay.api-base:https://sb-openapi.zalopay.vn}") String apiBase,
            @Value("${app.payment.zalopay.callback-url:}") String callbackUrl,
            @Value("${app.payment.zalopay.bank-codes:MSB,BIDV}") String bankCodes) {
        if (appId.isBlank() || key1.isBlank() || key2.isBlank() || callbackUrl.isBlank())
            throw new IllegalStateException("Thiếu cấu hình merchant ZaloPay");
        if (!List.of("https://sb-openapi.zalopay.vn", "https://openapi.zalopay.vn").contains(apiBase))
            throw new IllegalStateException("ZaloPay API base không hợp lệ");
        if (!callbackUrl.startsWith("https://"))
            throw new IllegalStateException("ZaloPay callback phải dùng HTTPS");
        this.json = json;
        this.appId = appId;
        this.key1 = key1;
        this.key2 = key2;
        this.apiBase = apiBase;
        this.callbackUrl = callbackUrl;
        this.bankCodes = bankCodes;
    }

    @Override public String code() { return "ZALOPAY"; }

    @Override
    public PaymentCheckout createCheckout(Payment payment, LocalDateTime expiresAt, String returnUrl) {
        String transaction = LocalDateTime.now(VIETNAM).format(DATE) + "_PZ" + payment.getId();
        String user = "picklezone";
        long amount = payment.getAmount().longValueExact();
        long time = System.currentTimeMillis();
        String items = "[]";
        String embed;
        try {
            embed = json.writeValueAsString(Map.of("preferred_payment_method", List.of("vietqr"),
                    "redirecturl", returnUrl));
        } catch (Exception exception) { throw new IllegalStateException(exception); }
        String input = String.join("|", appId, transaction, user, Long.toString(amount),
                Long.toString(time), embed, items);
        long seconds = Math.max(300, expiresAt.toEpochSecond(ZoneOffset.UTC)
                - LocalDateTime.now(ZoneOffset.UTC).toEpochSecond(ZoneOffset.UTC));
        Map<String, Object> request = new HashMap<>();
        request.put("app_id", Integer.parseInt(appId)); request.put("app_user", user);
        request.put("app_trans_id", transaction); request.put("app_time", time);
        request.put("amount", amount); request.put("description", "PickleZone PZ" + payment.getId());
        request.put("callback_url", callbackUrl); request.put("expire_duration_seconds", seconds);
        request.put("item", items); request.put("embed_data", embed);
        request.put("bank_code", ""); request.put("mac", sign(key1, input));
        JsonNode result = post("/v2/create", request);
        if (result.path("return_code").asInt() != 1 || result.path("order_token").asText().isBlank()
                || result.path("qr_code").asText().isBlank() || result.path("order_url").asText().isBlank())
            throw unavailable("Không tạo được giao dịch ZaloPay. Vui lòng thử lại.");
        return new PaymentCheckout(null, transaction, result.path("order_url").asText(null),
                result.path("qr_code").asText(null), null, null,
                "PZ" + payment.getId(), result.path("order_token").asText());
    }

    public List<BankLink> bankLinks(Payment payment, String os) {
        if (!List.of("ios", "android").contains(os) || payment.getProviderOrderToken() == null)
            throw new BusinessException(HttpStatus.BAD_REQUEST, "BANK_LINK_UNAVAILABLE", "Chưa có liên kết ngân hàng");
        JsonNode result = post("/zps/api/v2/get_bank_deep_link", Map.of(
                "app_id", appId, "bank_codes", bankCodes, "os_type", os,
                "order_token", payment.getProviderOrderToken(),
                "mac", sign(key1, String.join("|", appId, bankCodes, os, payment.getProviderOrderToken()))));
        if (result.path("return_code").asInt() != 1) throw unavailable("Chưa tải được danh sách ngân hàng.");
        JsonNode data = result.path("data");
        List<BankLink> links = new ArrayList<>();
        if (data.isArray()) data.forEach(bank -> addBank(links, bank));
        else if (data.isObject()) addBank(links, data);
        return links;
    }

    private void addBank(List<BankLink> links, JsonNode bank) {
        String url = bank.path("deep_link").asText("");
        if (bank.path("is_auto_fill").asBoolean(false) && SAFE_LINK.matcher(url).matches()
                && !url.toLowerCase().startsWith("javascript:"))
            links.add(new BankLink(bank.path("bank_code").asText(),
                    bank.path("short_name").asText(bank.path("bank_code").asText()), url));
    }

    public QueryResult query(Payment payment) {
        String transaction = payment.getProviderPaymentLinkId();
        JsonNode result = post("/v2/query", Map.of("app_id", Integer.parseInt(appId),
                "app_trans_id", transaction, "mac", sign(key1, appId + "|" + transaction + "|" + key1)));
        return new QueryResult(result.path("return_code").asInt(),
                result.path("amount").asLong(), result.path("zp_trans_id").asText(null));
    }

    public JsonNode verifyCallback(String data, String mac) {
        if (data == null || mac == null || !MessageDigest.isEqual(
                sign(key2, data).getBytes(StandardCharsets.US_ASCII), mac.getBytes(StandardCharsets.US_ASCII)))
            throw new BusinessException(HttpStatus.BAD_REQUEST, "ZALOPAY_SIGNATURE_INVALID", "Chữ ký ZaloPay không hợp lệ");
        try {
            JsonNode payload = json.readTree(data);
            if (payload.path("app_id").asInt() != Integer.parseInt(appId)) throw new IllegalArgumentException();
            return payload;
        } catch (Exception exception) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "ZALOPAY_CALLBACK_INVALID", "Callback ZaloPay không hợp lệ");
        }
    }

    @Override
    public void cancelCheckout(Payment payment) {
        if (payment.getProviderPaymentLinkId() == null) return;
        String transaction = payment.getProviderPaymentLinkId();
        try {
            post("/v2/cancel", Map.of("app_id", Integer.parseInt(appId), "app_trans_id", transaction,
                    "mac", sign(key1, appId + "|" + transaction + "|" + key1)));
        } catch (RuntimeException ignored) {
            // A late callback/query is still reconciled by PaymentService.
        }
    }

    private JsonNode post(String path, Map<String, ?> body) {
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(apiBase + path))
                    .timeout(Duration.ofSeconds(8)).header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build();
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) throw unavailable("Cổng ZaloPay đang gián đoạn.");
            return json.readTree(response.body());
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw unavailable("Cổng ZaloPay đang gián đoạn.");
        } catch (Exception exception) {
            if (exception instanceof BusinessException business) throw business;
            throw unavailable("Cổng ZaloPay đang gián đoạn.");
        }
    }

    private static String sign(String key, String content) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(content.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) { throw new IllegalStateException(exception); }
    }

    private static BusinessException unavailable(String message) {
        return new BusinessException(HttpStatus.BAD_GATEWAY, "ZALOPAY_UNAVAILABLE", message);
    }

    public record BankLink(String code, String name, String url) {}
    public record QueryResult(int returnCode, long amount, String reference) {}
}
