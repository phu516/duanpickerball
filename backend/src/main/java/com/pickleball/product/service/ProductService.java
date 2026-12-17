package com.pickleball.product.service;

import com.pickleball.booking.repository.BookingItemRepository;
import com.pickleball.cart.repository.CartItemRepository;
import com.pickleball.category.entity.Category;
import com.pickleball.category.repository.CategoryRepository;
import com.pickleball.common.exception.BusinessException;
import com.pickleball.inventory.repository.InventoryMovementRepository;
import com.pickleball.order.repository.OrderItemRepository;
import com.pickleball.product.dto.ProductResponse;
import com.pickleball.product.entity.*;
import com.pickleball.product.repository.*;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProductService {
    private final ProductRepository products;
    private final ProductVariantRepository variants;
    private final ProductFulfillmentRepository fulfillment;
    private final ProductImageRepository images;
    private final CategoryRepository categories;
    private final OrderItemRepository orderItems;
    private final CartItemRepository cartItems;
    private final InventoryMovementRepository inventoryMovements;
    private final BookingItemRepository bookingItems;

    public ProductService(ProductRepository products, ProductVariantRepository variants,
                          ProductFulfillmentRepository fulfillment, ProductImageRepository images,
                          CategoryRepository categories, OrderItemRepository orderItems,
                          CartItemRepository cartItems, InventoryMovementRepository inventoryMovements,
                          BookingItemRepository bookingItems) {
        this.products = products;
        this.variants = variants;
        this.fulfillment = fulfillment;
        this.images = images;
        this.categories = categories;
        this.orderItems = orderItems;
        this.cartItems = cartItems;
        this.inventoryMovements = inventoryMovements;
        this.bookingItems = bookingItems;
    }

    @Transactional(readOnly = true)
    public List<ProductResponse> list(String keyword, Long categoryId, boolean includeInactive) {
        List<Product> selected = products.findAll().stream()
                .filter(product -> includeInactive || product.isActive())
                .filter(product -> categoryId == null || product.getCategory().getId().equals(categoryId))
                .filter(product -> keyword == null || product.getName().toLowerCase()
                        .contains(keyword.trim().toLowerCase()))
                .toList();
        if (selected.isEmpty()) return List.of();

        List<Long> ids = selected.stream().map(Product::getId).toList();
        Map<Long, List<ProductVariant>> variantsByProduct = variants.findByProductIdInOrderByIdAsc(ids)
                .stream().collect(Collectors.groupingBy(v -> v.getProduct().getId()));
        Map<Long, List<ProductImage>> imagesByProduct = images.findForProducts(ids)
                .stream().collect(Collectors.groupingBy(i -> i.getProduct().getId()));
        Map<Long, List<ProductFulfillmentOption>> fulfillmentByProduct = fulfillment.findByProductIdIn(ids)
                .stream().collect(Collectors.groupingBy(f -> f.getProduct().getId()));
        return selected.stream().map(product -> map(product,
                variantsByProduct.getOrDefault(product.getId(), List.of()),
                imagesByProduct.getOrDefault(product.getId(), List.of()),
                fulfillmentByProduct.getOrDefault(product.getId(), List.of()))).toList();
    }

    @Transactional(readOnly = true)
    public ProductResponse get(Long id) { return map(requireProduct(id)); }

    @Transactional
    public ProductResponse create(ProductRequest request) {
        Category category = requireCategory(request.categoryId());
        Product product = products.save(new Product(category, request.name(), request.brand(),
                request.description(), request.emoji()));
        product.setImageUrl(request.imageUrl());
        variants.save(new ProductVariant(product, request.sku(), "Mặc định",
                request.price(), request.stock()));
        for (String method : request.fulfillmentOptions()) {
            fulfillment.save(new ProductFulfillmentOption(product, method));
        }
        return map(product);
    }

    @Transactional
    public ProductResponse update(Long id, ProductUpdate request) {
        Product product = requireProduct(id);
        product.update(requireCategory(request.categoryId()), request.name(), request.brand(),
                request.description(), request.emoji(), request.active());
        product.setImageUrl(request.imageUrl());
        return map(product);
    }

    @Transactional
    public ProductResponse updateStatus(Long id, boolean active) {
        Product product = requireProduct(id);
        product.setActive(active);
        variants.findByProductIdOrderByIdAsc(id).forEach(v -> v.update(v.getLabel(), v.getPrice(), active));
        return map(product);
    }

    @Transactional
    public void delete(Long id) {
        Product product = requireProduct(id);
        List<Long> variantIds = variants.findByProductIdOrderByIdAsc(id).stream()
                .map(ProductVariant::getId).toList();
        if (!variantIds.isEmpty()) {
            if (orderItems.existsByVariantIdIn(variantIds)) {
                throw new BusinessException(HttpStatus.CONFLICT, "PRODUCT_HAS_ORDERS",
                        "Không thể xóa sản phẩm đã có đơn hàng. Hãy chọn Ngừng bán thay thế.");
            }
            if (bookingItems.existsByVariantIdIn(variantIds)) {
                throw new BusinessException(HttpStatus.CONFLICT, "PRODUCT_HAS_BOOKINGS",
                        "Không thể xóa sản phẩm đã được đặt kèm trên phiếu sân. Hãy chọn Ngừng bán thay thế.");
            }
            cartItems.deleteByVariantIdIn(variantIds);
            inventoryMovements.deleteByVariantIdIn(variantIds);
        }
        images.deleteByProductId(id);
        fulfillment.deleteByProductId(id);
        variants.deleteByProductId(id);
        products.delete(product);
    }

    @Transactional
    public ProductResponse updateFulfillment(Long id, List<String> methods) {
        Product product = requireProduct(id);
        fulfillment.deleteByProductId(id);
        for (String method : methods) fulfillment.save(new ProductFulfillmentOption(product, method));
        return map(product);
    }

    @Transactional
    public ProductResponse addVariant(Long productId, VariantRequest request) {
        Product product = requireProduct(productId);
        variants.save(new ProductVariant(product, request.sku(), request.label(),
                request.price(), request.stock()));
        return map(product);
    }

    @Transactional
    public ProductResponse updateVariant(Long id, VariantUpdate request) {
        ProductVariant variant = variants.findById(id).orElseThrow(() -> new BusinessException(
                HttpStatus.NOT_FOUND, "VARIANT_NOT_FOUND", "Không tìm thấy SKU"));
        variant.update(request.label(), request.price(), request.active());
        return map(variant.getProduct());
    }

    @Transactional
    public ProductResponse updateVariantImage(Long id, String imageUrl) {
        ProductVariant variant = variants.findById(id).orElseThrow(() -> new BusinessException(
                HttpStatus.NOT_FOUND, "VARIANT_NOT_FOUND", "Không tìm thấy SKU"));
        List<ProductImage> existing = images.findByProductIdOrderByPrimaryImageDescSortOrderAscIdAsc(
                variant.getProduct().getId()).stream()
                .filter(image -> image.getVariant() != null && image.getVariant().getId().equals(id)).toList();
        if (imageUrl == null || imageUrl.isBlank()) {
            images.deleteAll(existing);
        } else if (existing.isEmpty()) {
            images.save(new ProductImage(variant.getProduct(), variant, imageUrl.trim()));
        } else {
            existing.getFirst().setUrl(imageUrl.trim());
            if (existing.size() > 1) images.deleteAll(existing.subList(1, existing.size()));
        }
        return map(variant.getProduct());
    }

    @Transactional
    public ProductResponse updateImage(Long id, String imageUrl) {
        Product product = requireProduct(id);
        product.setImageUrl(imageUrl == null || imageUrl.isBlank() ? null : imageUrl.trim());
        return map(product);
    }

    @Transactional
    public ProductResponse updateGallery(Long id, List<String> urls) {
        return updateGallery(id, urls, null);
    }

    @Transactional
    public ProductResponse updateGallery(Long id, List<String> urls, String mainImageUrl) {
        Product product = requireProduct(id);
        List<String> selected = urls.stream().map(String::trim).filter(url -> !url.isBlank()).distinct().toList();
        var validated = new java.util.ArrayList<>(selected);
        if (mainImageUrl != null && !mainImageUrl.isBlank()) validated.add(mainImageUrl.trim());
        for (String url : validated) {
            if (!(url.startsWith("https://") || url.startsWith("http://") || url.startsWith("/shop/")))
                throw new BusinessException(HttpStatus.BAD_REQUEST, "INVALID_IMAGE_URL", "Ảnh phải dùng URL http/https hoặc đường dẫn /shop/.");
        }
        if (mainImageUrl != null) product.setImageUrl(mainImageUrl.isBlank() ? null : mainImageUrl.trim());
        images.deleteAll(images.findByProductIdOrderByPrimaryImageDescSortOrderAscIdAsc(id).stream()
                .filter(image -> image.getVariant() == null).toList());
        images.saveAll(selected.stream().map(url -> new ProductImage(product, null, url)).toList());
        images.flush();
        return map(product);
    }

    private ProductResponse map(Product product) {
        return map(product, variants.findByProductIdOrderByIdAsc(product.getId()),
                images.findByProductIdOrderByPrimaryImageDescSortOrderAscIdAsc(product.getId()),
                fulfillment.findByProductId(product.getId()));
    }

    private ProductResponse map(Product product, List<ProductVariant> allVariants,
                                List<ProductImage> productImages,
                                List<ProductFulfillmentOption> productFulfillment) {
        ProductVariant variant = allVariants.stream()
                .findFirst().orElseThrow(() -> new BusinessException(HttpStatus.CONFLICT,
                        "NO_VARIANT", "Sản phẩm chưa có SKU"));
        return new ProductResponse(product.getId(), variant.getId(), product.getName(),
                product.getBrand(), product.getCategory().getName(), product.getDescription(),
                product.getImageUrl(), product.getEmoji(), variant.getPrice(), variant.available(),
                variant.getSku(), product.isActive(), productFulfillment.stream()
                .map(ProductFulfillmentOption::getMethod).toList(),
                allVariants.stream().map(v -> new ProductResponse.Variant(v.getId(),
                        v.getSku(), v.getLabel(), v.getPrice(), v.available(), v.isActive(),
                        productImages.stream().filter(image -> image.getVariant() != null
                                && image.getVariant().getId().equals(v.getId()))
                                .map(ProductImage::getUrl).findFirst().orElse(product.getImageUrl()))).toList(),
                productImages.stream().filter(image -> image.getVariant() == null)
                        .map(ProductImage::getUrl).distinct().toList());
    }

    private Product requireProduct(Long id) {
        return products.findById(id).orElseThrow(() -> new BusinessException(HttpStatus.NOT_FOUND,
                "PRODUCT_NOT_FOUND", "Không tìm thấy sản phẩm"));
    }

    private Category requireCategory(Long id) {
        return categories.findById(id).orElseThrow(() -> new BusinessException(HttpStatus.NOT_FOUND,
                "CATEGORY_NOT_FOUND", "Không tìm thấy danh mục"));
    }

    public record ProductRequest(@NotNull Long categoryId, @NotBlank String name,
                                 @NotBlank String brand, String description, @NotBlank String emoji,
                                 @Size(max = 500) String imageUrl,
                                 @NotBlank String sku, @NotNull @DecimalMin("0.01") BigDecimal price,
                                 @Min(0) int stock, @NotEmpty List<String> fulfillmentOptions) {}

    public record ProductUpdate(@NotNull Long categoryId, @NotBlank String name,
                                @NotBlank String brand, String description,
                                @NotBlank String emoji, @Size(max = 500) String imageUrl,
                                boolean active) {}
    public record VariantRequest(@NotBlank String sku, @NotBlank String label,
                                 @NotNull @DecimalMin("0.01") BigDecimal price, @Min(0) int stock) {}
    public record VariantUpdate(@NotBlank String label,
                                @NotNull @DecimalMin("0.01") BigDecimal price, boolean active) {}
}
