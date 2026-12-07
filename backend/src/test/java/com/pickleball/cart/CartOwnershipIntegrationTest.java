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
        var category = categories.save(new Category("Test " + suffix, suffix, 1));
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

    @Test
    void simultaneousFirstOpensCreateOneAccountCartAndRestoreItWithoutCookie() throws Exception {
        String username = "open-" + UUID.randomUUID();
        users.save(new UserAccount(username, "unused", "PLAYER"));
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        var ready = new java.util.concurrent.CountDownLatch(2);
        var go = new java.util.concurrent.CountDownLatch(1);
        try {
            java.util.concurrent.Callable<Long> open = () -> {
                login(username);
                try {
                    ready.countDown();
                    assertTrue(go.await(5, java.util.concurrent.TimeUnit.SECONDS));
                    return carts.createOrRestore(null).cart().getId();
                } finally { SecurityContextHolder.clearContext(); }
            };
            var first = pool.submit(open);
            var second = pool.submit(open);
            assertTrue(ready.await(5, java.util.concurrent.TimeUnit.SECONDS));
            go.countDown();
            Long cartId = first.get(15, java.util.concurrent.TimeUnit.SECONDS);
            assertEquals(cartId, second.get(15, java.util.concurrent.TimeUnit.SECONDS));
            login(username);
            assertEquals(cartId, carts.createOrRestore(null).cart().getId());
        } finally {
            SecurityContextHolder.clearContext();
            pool.shutdownNow();
        }
    }

    @Test
    void addChangeAndRemovePreserveQuantitiesAndInvalidIdsReturnBusinessErrors() {
        String suffix = UUID.randomUUID().toString();
        var category = categories.save(new Category("Test " + suffix, suffix, 1));
        var product = products.save(new Product(category, "Vợt", "Test", "", ""));
        var variant = variants.save(new ProductVariant(product, suffix, "Mặc định", BigDecimal.TEN, 50));
        var cart = carts.createOrRestore(null);
        var missingSku = assertThrows(com.pickleball.common.exception.BusinessException.class,
                () -> carts.add(cart.token(), Long.MAX_VALUE, 1));
        assertEquals("VARIANT_NOT_FOUND", missingSku.code());
        assertEquals(15, carts.add(cart.token(), variant.getId(), 15).getFirst().quantity());
        var added = carts.add(cart.token(), variant.getId(), 15);
        assertEquals(30, added.getFirst().quantity());
        var overflow = assertThrows(com.pickleball.common.exception.BusinessException.class,
                () -> carts.add(cart.token(), variant.getId(), Integer.MAX_VALUE));
        assertEquals("INSUFFICIENT_STOCK", overflow.code());
        assertEquals(30, carts.list(cart.token()).getFirst().quantity());
        var missingLine = assertThrows(com.pickleball.common.exception.BusinessException.class,
                () -> carts.change(cart.token(), Long.MAX_VALUE, 1));
        assertEquals("CART_ITEM_NOT_FOUND", missingLine.code());
        assertEquals(13, carts.change(cart.token(), added.getFirst().itemId(), 13).getFirst().quantity());
        assertTrue(carts.remove(cart.token(), added.getFirst().itemId()).isEmpty());
    }

    @Test
    void simultaneousAddsToTheSameSkuDoNotCreateDuplicateRows() throws Exception {
        String suffix = UUID.randomUUID().toString();
        var category = categories.save(new Category("Test " + suffix, suffix, 1));
        var product = products.save(new Product(category, "Vợt", "Test", "", ""));
        var variant = variants.save(new ProductVariant(product, suffix, "Mặc định", BigDecimal.TEN, 100));
        var cart = carts.createOrRestore(null);
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        var ready = new java.util.concurrent.CountDownLatch(2);
        var go = new java.util.concurrent.CountDownLatch(1);
        try {
            java.util.concurrent.Callable<Void> add = () -> {
                ready.countDown(); go.await();
                carts.add(cart.token(), variant.getId(), 1);
                return null;
            };
            var first = pool.submit(add);
            var second = pool.submit(add);
            assertTrue(ready.await(5, java.util.concurrent.TimeUnit.SECONDS));
            go.countDown();
            first.get(10, java.util.concurrent.TimeUnit.SECONDS);
            second.get(10, java.util.concurrent.TimeUnit.SECONDS);
            assertEquals(1, carts.list(cart.token()).size());
            assertEquals(2, carts.list(cart.token()).getFirst().quantity());
        } finally { pool.shutdownNow(); }
    }
}
