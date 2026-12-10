package com.pickleball.booking.repository;

import com.pickleball.booking.entity.LoanAccessory;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface LoanAccessoryRepository extends JpaRepository<LoanAccessory, Long> {
    List<LoanAccessory> findByActiveTrueOrderByIdAsc();

    boolean existsBySkuIgnoreCase(String sku);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select la from LoanAccessory la where la.id = :id")
    Optional<LoanAccessory> findLockedById(@Param("id") Long id);
}
