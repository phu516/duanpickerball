package com.pickleball.cart.service;

import com.pickleball.cart.entity.*;
import com.pickleball.cart.repository.*;
import com.pickleball.common.exception.BusinessException;
import com.pickleball.product.entity.ProductVariant;
import com.pickleball.product.entity.ProductImage;
import com.pickleball.product.repository.ProductImageRepository;
import com.pickleball.product.repository.ProductVariantRepository;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CartService {
    private final CartRepository carts;
    private final CartItemRepository items;
    private final ProductVariantRepository variants;
    private final ProductImageRepository images;
    private final SecureRandom random = new SecureRandom();
    private final com.pickleball.auth.repository.UserAccountRepository users;

    public CartService(CartRepository carts, CartItemRepository items,
                       ProductVariantRepository variants, ProductImageRepository images,
                       com.pickleball.auth.repository.UserAccountRepository users) {
        this.carts = carts;
        this.items = items;
        this.variants = variants;
        this.images = images;
        this.users = users;
    }

    @Transactional
    public CreatedCart createOrRestore(String cookie) {
        String username = playerUsername();
        if (username != null) {
            Long userId = users.lockByUsername(username).orElseThrow(this::missingCart).getId();
            Cart cart = carts.findByUserId(userId).orElse(null);
            Long cartId = cart == null ? null : cart.getId();
            if (cart != null && cookie != null && carts.findByAccessHash(hash(cookie))
                    .map(existing -> existing.getId().equals(cartId)).orElse(false)) {
                return new CreatedCart(cart, cookie, false);
            }
            String token = newToken();
            if (cart == null) { cart = new Cart(hash(token)); cart.assignUser(userId); }
            else cart.rotateAccess(hash(token));
            return new CreatedCart(carts.save(cart), token, true);
        }
        if (cookie != null) {
            Optional<Cart> existing = carts.findByAccessHash(hash(cookie));
            if (existing.isPresent() && existing.get().getUserId() == null) return new CreatedCart(existing.get(), cookie, false);
        }
        String token = newToken();
        return new CreatedCart(carts.save(new Cart(hash(token))), token, true);
    }

    private String newToken() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    @Transactional(readOnly = true)
    public List<CartLine> list(String cookie) {
        return list(requireCart(cookie));
    }

    private List<CartLine> list(Cart cart) {
        var lines = items.findByCartIdOrderByIdAsc(cart.getId());
        if (lines.isEmpty()) return List.of();
        var productIds = lines.stream().map(item -> item.getVariant().getProduct().getId()).distinct().toList();
        var productImages = images.findForProducts(productIds).stream()
                .filter(image -> image.getVariant() != null)
                .collect(java.util.stream.Collectors.toMap(image -> image.getVariant().getId(),
                        ProductImage::getUrl, (first, next) -> first));
        return lines.stream().map(item -> map(item, productImages)).toList();
    }

    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public List<CartLine> add(String cookie, Long variantId, int quantity) {
        if (quantity < 1) throw badQuantity();
        Cart cart = lockCart(cookie);
        ProductVariant variant = variants.findById(variantId).orElseThrow(() ->
                new BusinessException(HttpStatus.NOT_FOUND, "VARIANT_NOT_FOUND", "Không tìm thấy SKU"));
        if (!variant.isActive() || !variant.getProduct().isActive())
            throw new BusinessException(HttpStatus.CONFLICT, "PRODUCT_UNAVAILABLE", "Sản phẩm chưa mở bán");
        CartItem item = items.findByCartIdAndVariantId(cart.getId(), variantId)
                .orElseGet(() -> new CartItem(cart, variant, 0));
        if (quantity > variant.available() - item.getQuantity()) throw insufficient();
        item.setQuantity(item.getQuantity() + quantity);
        items.save(item);
        cart.touch();
        return list(cart);
    }

    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public List<CartLine> change(String cookie, Long itemId, int quantity) {
        if (quantity < 1) throw badQuantity();
        Cart cart = lockCart(cookie);
        CartItem item = ownedItem(cart, itemId);
        if (quantity > item.getVariant().available()) throw insufficient();
        item.setQuantity(quantity);
        cart.touch();
        return list(cart);
    }

    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public List<CartLine> remove(String cookie, Long itemId) {
        Cart cart = lockCart(cookie);
        items.delete(ownedItem(cart, itemId));
        cart.touch();
        return list(cart);
    }

    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public void clear(String cookie) {
        Cart cart = lockCart(cookie);
        items.deleteByCartId(cart.getId());
        cart.touch();
    }

    public Cart requireCart(String cookie) {
        String username = playerUsername();
        if (username != null) {
            Long userId = users.findByUsername(username).orElseThrow(this::missingCart).getId();
            return carts.findByUserId(userId).orElseThrow(this::missingCart);
        }
        if (cookie == null || cookie.isBlank()) throw missingCart();
        return carts.findByAccessHash(hash(cookie)).filter(cart -> cart.getUserId() == null).orElseThrow(this::missingCart);
    }

    private String playerUsername() {
        var authentication = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) return null;
        return authentication.getAuthorities().stream().anyMatch(role -> "ROLE_PLAYER".equalsIgnoreCase(role.getAuthority()))
                ? authentication.getName() : null;
    }

    public List<CartItem> entities(Cart cart) { return items.findByCartIdOrderByIdAsc(cart.getId()); }

    private Cart lockCart(String cookie) {
        Cart cart = requireCart(cookie);
        if (carts.acquireWriteLock(cart.getId(), java.time.LocalDateTime.now(java.time.ZoneOffset.UTC)) != 1) {
            throw missingCart();
        }
        return cart;
    }

    private CartItem ownedItem(Cart cart, Long id) {
        return items.findByIdAndCartId(id, cart.getId()).orElseThrow(() ->
                new BusinessException(HttpStatus.NOT_FOUND, "CART_ITEM_NOT_FOUND", "Không tìm thấy dòng giỏ hàng"));
    }

    private CartLine map(CartItem item, Map<Long, String> productImages) {
        ProductVariant variant = item.getVariant();
        String imageUrl = productImages.getOrDefault(variant.getId(), variant.getProduct().getImageUrl());
        return new CartLine(item.getId(), variant.getId(), variant.getProduct().getName(),
                variant.getLabel(), variant.getSku(), imageUrl, variant.available(),
                variant.getPrice(), item.getQuantity(),
                variant.getPrice().multiply(BigDecimal.valueOf(item.getQuantity())));
    }

    private String hash(String input) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception exception) { throw new IllegalStateException(exception); }
    }

    private BusinessException missingCart() {
        return new BusinessException(HttpStatus.UNAUTHORIZED, "CART_ACCESS_DENIED", "Chưa có quyền truy cập giỏ hàng");
    }

    private BusinessException badQuantity() {
        return new BusinessException(HttpStatus.BAD_REQUEST, "INVALID_QUANTITY", "Số lượng phải lớn hơn 0");
    }

    private BusinessException insufficient() {
        return new BusinessException(HttpStatus.CONFLICT, "INSUFFICIENT_STOCK", "Số lượng vượt tồn có thể bán");
    }

    public record CreatedCart(Cart cart, String token, boolean newCookie) {}
    public record CartLine(Long itemId, Long variantId, String productName,
                           String variantLabel, String sku, String imageUrl, int available,
                           BigDecimal unitPrice, int quantity, BigDecimal lineTotal) {}
}
