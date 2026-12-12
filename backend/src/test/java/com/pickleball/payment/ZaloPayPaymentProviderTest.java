package com.pickleball.payment;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pickleball.common.exception.BusinessException;
import com.pickleball.payment.provider.ZaloPayPaymentProvider;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ZaloPayPaymentProviderTest {
    @Test
    void callbackMustHaveValidMerchantSignatureAndAppId() throws Exception {
        var provider = new ZaloPayPaymentProvider(new ObjectMapper(), "123", "key-one", "key-two",
                "https://sb-openapi.zalopay.vn", "https://example.com/api/v1/webhooks/zalopay", "MSB,BIDV");
        String data = "{\"app_id\":123,\"app_trans_id\":\"261212_PZ1\",\"amount\":36000,\"zp_trans_id\":987}";
        String signature = sign("key-two", data);
        assertEquals("261212_PZ1", provider.verifyCallback(data, signature).path("app_trans_id").asText());
        assertThrows(BusinessException.class, () -> provider.verifyCallback(data.replace("36000", "1"), signature));
        assertThrows(BusinessException.class, () -> provider.verifyCallback(data.replace("123", "999"),
                sign("key-two", data.replace("123", "999"))));
    }

    private static String sign(String key, String data) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
    }
}
