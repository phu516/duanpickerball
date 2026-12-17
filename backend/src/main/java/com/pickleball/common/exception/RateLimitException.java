package com.pickleball.common.exception;

import org.springframework.http.HttpStatus;

public class RateLimitException extends BusinessException {
    private final long retryAfterSeconds;
    public RateLimitException(long seconds) {
        super(HttpStatus.TOO_MANY_REQUESTS,"RATE_LIMITED","Bạn đã thao tác nhiều lần. Vui lòng thử lại sau " + seconds + " giây.");
        retryAfterSeconds = seconds;
    }
    public long retryAfterSeconds() { return retryAfterSeconds; }
}
