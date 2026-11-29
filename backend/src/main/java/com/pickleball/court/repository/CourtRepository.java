package com.pickleball.court.repository;

import com.pickleball.court.entity.Court;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CourtRepository extends JpaRepository<Court, Long> {
    List<Court> findByStatusOrderByCodeAsc(String status);
    List<Court> findByStatusAndLockedFalseOrderByCodeAsc(String status);
    boolean existsByCode(String code);

    @Query(value = "select * from courts where id = :id for update", nativeQuery = true)
    Court lockById(@Param("id") Long id);
}
