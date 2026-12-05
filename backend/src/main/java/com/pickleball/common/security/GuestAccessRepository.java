package com.pickleball.common.security;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GuestAccessRepository extends JpaRepository<GuestAccessToken, Long> {
    @org.springframework.data.jpa.repository.Query("select a.resourceId from GuestAccessToken a where a.tokenHash in :hashes and a.resourceType = :type and a.revokedAt is null and a.expiresAt > :now")
    java.util.List<Long> permittedResourceIds(@org.springframework.data.repository.query.Param("hashes") java.util.List<String> hashes,
            @org.springframework.data.repository.query.Param("type") String type,
            @org.springframework.data.repository.query.Param("now") java.time.LocalDateTime now);
    Optional<GuestAccessToken> findByTokenHash(String tokenHash);
}
