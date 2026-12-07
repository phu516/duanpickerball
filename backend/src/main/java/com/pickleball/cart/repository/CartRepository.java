package com.pickleball.cart.repository;

import com.pickleball.cart.entity.Cart;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CartRepository extends JpaRepository<Cart, Long> {
    // UPDATE acquires the cart row lock until this transaction commits.
    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query("update Cart c set c.updatedAt = :updatedAt where c.id = :id")
    int acquireWriteLock(@org.springframework.data.repository.query.Param("id") Long id,
                         @org.springframework.data.repository.query.Param("updatedAt") java.time.LocalDateTime updatedAt);
    Optional<Cart> findByUserId(Long userId);
    Optional<Cart> findByAccessHash(String accessHash);
}
