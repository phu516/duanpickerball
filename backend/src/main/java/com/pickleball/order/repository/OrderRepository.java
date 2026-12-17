package com.pickleball.order.repository;

import com.pickleball.order.entity.StoreOrder;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OrderRepository extends JpaRepository<StoreOrder, Long> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select o from StoreOrder o where o.id = :id")
    Optional<StoreOrder> findLockedById(@org.springframework.data.repository.query.Param("id") Long id);
    Optional<StoreOrder> findByOrderCode(String orderCode);
    @EntityGraph(attributePaths = {"booking", "booking.court"})
    List<StoreOrder> findAllByOrderByIdDesc();
    List<StoreOrder> findByAssignedStaffUsernameAndFulfillmentMethod(String username, String method);
    List<StoreOrder> findByStatusAndCreatedAtBefore(String status, LocalDateTime before);
}
