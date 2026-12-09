package com.pickleball.cart.repository;

import com.pickleball.cart.entity.CartItem;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CartItemRepository extends JpaRepository<CartItem, Long> {
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"variant", "variant.product"})
    List<CartItem> findByCartIdOrderByIdAsc(Long cartId);
    Optional<CartItem> findByCartIdAndVariantId(Long cartId, Long variantId);
    Optional<CartItem> findByIdAndCartId(Long id, Long cartId);
    void deleteByCartId(Long cartId);
    @Modifying
    @Query("delete from CartItem c where c.variant.id in :variantIds")
    void deleteByVariantIdIn(@Param("variantIds") List<Long> variantIds);
}
