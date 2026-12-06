package com.pickleball.cart.repository;

import com.pickleball.cart.entity.Cart;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CartRepository extends JpaRepository<Cart, Long> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select c from Cart c where c.id = :id")
    Optional<Cart> lockById(@org.springframework.data.repository.query.Param("id") Long id);
    Optional<Cart> findByUserId(Long userId);
    Optional<Cart> findByAccessHash(String accessHash);
}
