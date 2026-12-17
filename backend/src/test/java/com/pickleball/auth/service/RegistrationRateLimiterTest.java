package com.pickleball.auth.service;

import com.pickleball.common.exception.RateLimitException;
import org.junit.jupiter.api.Test;
import java.util.concurrent.atomic.AtomicLong;
import static org.junit.jupiter.api.Assertions.*;

class RegistrationRateLimiterTest {
    @Test void ipLimitExpiresWithoutBeingExtendedByBlockedRetries() {
        var clock=new AtomicLong(1000);
        var limiter=new RegistrationRateLimiter(clock::get);
        for(int i=0;i<5;i++) limiter.check("shared-ip","email"+i);
        assertEquals(60,assertThrows(RateLimitException.class,()->limiter.check("shared-ip","sixth")).retryAfterSeconds());
        clock.addAndGet(59999);
        assertEquals(1,assertThrows(RateLimitException.class,()->limiter.check("shared-ip","sixth")).retryAfterSeconds());
        clock.incrementAndGet();
        assertDoesNotThrow(()->limiter.check("shared-ip","sixth"));
    }
    @Test void emailLimitIsIndependentOfIpAndDoesNotConsumeAnotherIpsQuota() {
        var clock=new AtomicLong(1000);
        var limiter=new RegistrationRateLimiter(clock::get);
        for(int i=0;i<3;i++) limiter.check("ip"+i,"same-email");
        assertEquals(600,assertThrows(RateLimitException.class,()->limiter.check("new-ip","same-email")).retryAfterSeconds());
        for(int i=0;i<5;i++) limiter.check("new-ip","other"+i);
        clock.addAndGet(600000);
        assertDoesNotThrow(()->limiter.check("new-ip","same-email"));
    }
    @Test void responseIncludesExactRetryAfterHeader() throws Exception {
        var mock=org.mockito.Mockito.mock(PlayerAccountService.class);
        org.mockito.Mockito.doThrow(new RateLimitException(45)).when(mock).register(
                org.mockito.ArgumentMatchers.any(),org.mockito.ArgumentMatchers.any(),org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(),org.mockito.ArgumentMatchers.any(),org.mockito.ArgumentMatchers.any());
        var controller=new com.pickleball.auth.controller.PlayerAuthController(mock,null,null);
        var mvc=org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new com.pickleball.common.exception.GlobalExceptionHandler()).build();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/auth/register")
                        .contentType("application/json").content("{}"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isTooManyRequests())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Retry-After","45"));
    }

    @Test void invalidOrExistingAccountsDoNotConsumeRegistrationQuota() {
        var users=org.mockito.Mockito.mock(com.pickleball.auth.repository.UserAccountRepository.class);
        var jdbc=org.mockito.Mockito.mock(org.springframework.jdbc.core.JdbcTemplate.class);
        var encoder=org.mockito.Mockito.mock(org.springframework.security.crypto.password.PasswordEncoder.class);
        @SuppressWarnings("unchecked")
        org.springframework.beans.factory.ObjectProvider<org.springframework.mail.javamail.JavaMailSender> provider=org.mockito.Mockito.mock(org.springframework.beans.factory.ObjectProvider.class);
        var mail=org.mockito.Mockito.mock(org.springframework.mail.javamail.JavaMailSender.class);
        org.mockito.Mockito.when(provider.getIfAvailable()).thenReturn(mail);
        org.mockito.Mockito.when(provider.getObject()).thenReturn(mail);
        org.mockito.Mockito.when(encoder.encode(org.mockito.ArgumentMatchers.any())).thenReturn("test-hash");
        org.mockito.Mockito.when(users.existsByUsername("duplicate")).thenReturn(true);
        org.mockito.Mockito.when(users.saveAndFlush(org.mockito.ArgumentMatchers.any())).thenAnswer(call->call.getArgument(0));
        var service=new PlayerAccountService(users,jdbc,encoder,provider,
                org.mockito.Mockito.mock(org.springframework.security.core.session.SessionRegistry.class),
                "noreply@example.com","smtp.example.com","s".repeat(32),"");
        for(int i=0;i<10;i++) {
            assertEquals("INVALID_ACCOUNT",assertThrows(com.pickleball.common.exception.BusinessException.class,
                    ()->service.register("!","Khách mới","0900000001","a@example.com","valid-password","same-ip")).code());
            assertEquals("USERNAME_EXISTS",assertThrows(com.pickleball.common.exception.BusinessException.class,
                    ()->service.register("duplicate","Khách mới","0900000001","a@example.com","valid-password","same-ip")).code());
        }
        for(int i=0;i<5;i++) service.register("guest"+i,"Khách mới","0900000001","guest"+i+"@example.com","valid-password","same-ip");
        assertThrows(RateLimitException.class,()->service.register("sixth","Khách mới","0900000001","sixth@example.com","valid-password","same-ip"));
    }
}
