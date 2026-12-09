package com.pickleball.inventory.repository;

import com.pickleball.inventory.entity.InventoryMovement;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InventoryMovementRepository extends JpaRepository<InventoryMovement, Long> {
    List<InventoryMovement> findByOrderByCreatedAtDesc();
    @Modifying
    @Query("delete from InventoryMovement i where i.variant.id in :variantIds")
    void deleteByVariantIdIn(@Param("variantIds") List<Long> variantIds);
}
