package com.pickleball.court.repository;

import com.pickleball.court.entity.CourtBlock;
import java.time.LocalDateTime;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CourtBlockRepository extends JpaRepository<CourtBlock, Long> {
    boolean existsByCourtIdAndActiveTrueAndStartAtLessThanAndEndAtGreaterThan(
            Long courtId, LocalDateTime end, LocalDateTime start);
    List<CourtBlock> findByCourtIdInAndActiveTrueAndStartAtLessThanAndEndAtGreaterThan(
            List<Long> courtIds, LocalDateTime to, LocalDateTime from);
    List<CourtBlock> findByCourtIdAndActiveTrueAndStartAtLessThanAndEndAtGreaterThan(
            Long courtId, LocalDateTime end, LocalDateTime start);
    List<CourtBlock> findByActiveTrueOrderByStartAtAsc();
    List<CourtBlock> findByCourtIdAndActiveTrue(Long courtId);
}
