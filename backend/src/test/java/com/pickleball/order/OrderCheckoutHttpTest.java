package com.pickleball.order;

import com.pickleball.common.exception.GlobalExceptionHandler;
import com.pickleball.order.controller.GuestOrderController;
import com.pickleball.order.service.OrderCheckoutService;
import com.pickleball.order.service.OrderService;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class OrderCheckoutHttpTest {
    OrderCheckoutService checkout;
    MockMvc mvc;
    @BeforeEach void setup() {
        checkout = mock(OrderCheckoutService.class);
        var validator = new LocalValidatorFactoryBean(); validator.afterPropertiesSet();
        mvc = MockMvcBuilders.standaloneSetup(new GuestOrderController(mock(OrderService.class), checkout))
                .setControllerAdvice(new GlobalExceptionHandler()).setValidator(validator).build();
    }

    @Test void nullProofReturnsValidationErrorInsteadOfServer500() throws Exception {
        mvc.perform(post("/api/v1/guest/order-checkout-context").contentType(MediaType.APPLICATION_JSON)
                .content("{\"bookings\":[null]}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        verifyNoInteractions(checkout);
    }

    @Test void blankProofIsRejectedBeforeCallingContextService() throws Exception {
        mvc.perform(post("/api/v1/guest/order-checkout-context").contentType(MediaType.APPLICATION_JSON)
                .content("{\"bookings\":[{\"code\":\"PZTEST\",\"token\":\"\"}]}"))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(checkout);
    }

    @Test void emptyProofListReturnsContextSuccessfullyOverHttp() throws Exception {
        when(checkout.context(isNull(), eq(List.of()))).thenReturn(new OrderCheckoutService.Context("", "", "", List.of()));
        mvc.perform(post("/api/v1/guest/order-checkout-context").contentType(MediaType.APPLICATION_JSON)
                .content("{\"bookings\":[]}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.bookings").isEmpty());
    }
}
