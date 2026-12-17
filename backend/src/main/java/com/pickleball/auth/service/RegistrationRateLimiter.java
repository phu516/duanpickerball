package com.pickleball.auth.service;

import com.pickleball.common.exception.RateLimitException;
import java.util.HashMap;
import java.util.Map;
import java.util.function.LongSupplier;

/** Independent registration limits; OTP and password recovery keep their own policies. */
class RegistrationRateLimiter {
    private final Map<String, Window> windows = new HashMap<>();
    private final LongSupplier clock;
    RegistrationRateLimiter() { this(System::currentTimeMillis); }
    RegistrationRateLimiter(LongSupplier clock) { this.clock = clock; }

    synchronized void check(String address, String email) {
        long now = clock.getAsLong();
        windows.entrySet().removeIf(entry -> entry.getValue().expiresAt <= now);
        String ipKey="ip:"+address, emailKey="email:"+email;
        Window ip=windows.get(ipKey), account=windows.get(emailKey);
        long retryUntil=Math.max(ip != null && ip.count>=5 ? ip.expiresAt : 0,
                account != null && account.count>=3 ? account.expiresAt : 0);
        if(retryUntil>now) throw new RateLimitException((retryUntil-now+999)/1000);
        if(windows.size()>=10000 && (ip==null || account==null)) throw new RateLimitException(60);
        windows.put(ipKey,new Window(ip==null?now+60000:ip.expiresAt,ip==null?1:ip.count+1));
        windows.put(emailKey,new Window(account==null?now+600000:account.expiresAt,account==null?1:account.count+1));
    }
    private record Window(long expiresAt,int count) {}
}
