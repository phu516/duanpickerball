package com.pickleball.auth.repository;

import com.pickleball.auth.entity.UserAccount;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserAccountRepository extends JpaRepository<UserAccount, Long> {
    // TiDB rejects Hibernate's generated "for update of <alias>" clause.
    // Keep the row lock, using the same portable SQL as our other locking queries.
    @org.springframework.data.jpa.repository.Query(value = "select * from users where username = :username for update", nativeQuery = true)
    Optional<UserAccount> lockByUsername(@org.springframework.data.repository.query.Param("username") String username);
    Optional<UserAccount> findByUsername(String username);
    Optional<UserAccount> findByEmailIgnoreCase(String email);
    boolean existsByUsername(String username);
    boolean existsByEmailIgnoreCase(String email);
}
