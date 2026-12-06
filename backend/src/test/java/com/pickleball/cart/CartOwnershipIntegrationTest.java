package com.pickleball.cart;

import com.pickleball.auth.entity.UserAccount;
import com.pickleball.auth.repository.UserAccountRepository;
import com.pickleball.cart.service.CartService;
import com.pickleball.category.entity.Category;
import com.pickleball.category.repository.CategoryRepository;
import com.pickleball.product.entity.Product;
import com.pickleball.product.entity.ProductVariant;
import com.pickleball.product.repository.ProductRepository;
import com.pickleball.product.repository.ProductVariantRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {"spring.config.import=", "spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"})
@ActiveProfiles("test")
class CartOwnershipIntegrationTest {
    @Autowired CartService carts;
    @Autowired UserAccountRepository users;
    @Autowired CategoryRepository categories;
    @Autowired ProductRepository products;
    @Autowired ProductVariantRepository variants;

    @Test
    void accountsKeepSeparateCartsAndLogoutCannotReadThePreviousOwnersCart() {
        String suffix = UUID.randomUUID().toString();
        String first = "first-" + suffix, second = "second-" + suffix;
        users.save(new UserAccount(first, "unused", "PLAYER"));
        users.save(new UserAccount(second, "unused", "PLAYER"));
        var category = categories.save(new Category("Test", suffix, 1));
        var product = products.save(new Product(category, "Vợt", "Test", "", ""));
        var variant = variants.save(new ProductVariant(product, suffix, "Mặc định", BigDecimal.TEN, 100));
        try {
            var legacy = carts.createOrRestore(null);
            carts.add(legacy.token(), variant.getId(), 24);
            login(first);
            var a = carts.createOrRestore(legacy.token());
            assertTrue(carts.list(a.token()).isEmpty());
            carts.add(a.token(), variant.getId(), 2);
            login(second);
            var b = carts.createOrRestore(a.token());
            assertTrue(carts.list(a.token()).isEmpty());
            carts.add(b.token(), variant.getId(), 1);
            SecurityContextHolder.clearContext();
            assertThrows(com.pickleball.common.exception.BusinessException.class, () -> carts.list(a.token()));
            assertThrows(com.pickleball.common.exception.BusinessException.class, () -> carts.list(b.token()));
            var guest = carts.createOrRestore(b.token());
            assertTrue(carts.list(guest.token()).isEmpty());
            login(first);
            var restored = carts.createOrRestore(guest.token());
            assertEquals(a.cart().getId(), restored.cart().getId());
            assertEquals(2, carts.list(restored.token()).getFirst().quantity());
            login(second);
            carts.createOrRestore(restored.token());
            assertEquals(1, carts.list(restored.token()).getFirst().quantity());
        } finally { SecurityContextHolder.clearContext(); }
    }

    private void login(String username) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                username, "", List.of(new SimpleGrantedAuthority("ROLE_PLAYER"))));
    }
}
