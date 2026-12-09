package com.pickleball.booking.controller;

import com.pickleball.booking.dto.BookingResponse;
import com.pickleball.booking.entity.Booking;
import com.pickleball.booking.entity.BookingItem;
import com.pickleball.booking.repository.BookingItemRepository;
import com.pickleball.booking.service.BookingService;
import com.pickleball.inventory.service.InventoryService;
import com.pickleball.product.dto.ProductResponse;
import com.pickleball.product.entity.ProductVariant;
import com.pickleball.product.repository.ProductVariantRepository;
import com.pickleball.product.service.ProductService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin/loan-accessories")
public class AdminLoanController {
    private final ProductVariantRepository variants;
    private final BookingItemRepository bookingItems;
    private final BookingService bookings;
    private final InventoryService inventory;
    private final ProductService products;

    public AdminLoanController(ProductVariantRepository variants, BookingItemRepository bookingItems,
                               BookingService bookings, InventoryService inventory, ProductService products) {
        this.variants = variants;
        this.bookingItems = bookingItems;
        this.bookings = bookings;
        this.inventory = inventory;
        this.products = products;
    }

    public record AccessoryView(Long productId, Long variantId, Long categoryId, String name, String category,
                                String brand, String description, String emoji, String sku, String imageUrl,
                                BigDecimal price, int totalStock, int borrowedQty, int availableQty) {}
    public record LoanItemView(Long id, Long variantId, String productName, String sku, int quantity, String status) {}
    public record ActiveLoanView(Long bookingId, String bookingCode, String courtName, String guestName,
                                 String guestPhone, String bookingStatus, OffsetDateTime startAt, OffsetDateTime endAt,
                                 List<LoanItemView> items) {}
    public record Summary(List<AccessoryView> accessories, List<ActiveLoanView> activeLoans) {}
    public record StockUpdateRequest(@Min(0) int totalStock) {}
    public record CreateAccessoryRequest(@NotNull Long categoryId, @NotBlank String name, @NotBlank String brand,
                                         String description, @NotBlank String emoji, @Size(max = 500) String imageUrl,
                                         @NotBlank String sku, @NotNull @DecimalMin("0.01") BigDecimal price,
                                         @Min(0) int totalStock) {}
    public record UpdateAccessoryRequest(@NotNull Long categoryId, @NotBlank String name, @NotBlank String brand,
                                         String description, @NotBlank String emoji, @Size(max = 500) String imageUrl,
                                         @NotNull @DecimalMin("0.01") BigDecimal price, @Min(0) int totalStock) {}

    @GetMapping
    @Transactional(readOnly = true)
    public Summary summary() {
        List<BookingItem> heldLoans = bookingItems.findByItemKindAndStatusOrderByIdDesc("LOAN", "HELD");
        Map<Long, Integer> borrowedByVariant = heldLoans.stream()
                .collect(Collectors.groupingBy(item -> item.getVariant().getId(),
                        Collectors.summingInt(BookingItem::getQuantity)));

        List<AccessoryView> accessories = variants.findAllByOrderByIdAsc().stream()
                .filter(v -> v.isActive() && v.getProduct().isActive() && isGearCategory(v))
                .map(v -> new AccessoryView(
                        v.getProduct().getId(), v.getId(), v.getProduct().getCategory().getId(),
                        v.getProduct().getName(), v.getProduct().getCategory().getName(),
                        v.getProduct().getBrand(), v.getProduct().getDescription(), v.getProduct().getEmoji(),
                        v.getSku(), v.getProduct().getImageUrl(), v.getPrice(),
                        v.getStockOnHand(), borrowedByVariant.getOrDefault(v.getId(), 0), v.available()))
                .toList();

        Map<Long, List<BookingItem>> byBooking = new LinkedHashMap<>();
        for (BookingItem item : heldLoans) {
            byBooking.computeIfAbsent(item.getBooking().getId(), k -> new ArrayList<>()).add(item);
        }
        List<ActiveLoanView> activeLoans = byBooking.values().stream().map(items -> {
            Booking b = items.getFirst().getBooking();
            return new ActiveLoanView(
                    b.getId(), b.getBookingCode(), b.getCourt().getName(), b.getGuestName(), b.getGuestPhone(),
                    b.getStatus(), b.getStartAt().atOffset(ZoneOffset.UTC), b.getEndAt().atOffset(ZoneOffset.UTC),
                    items.stream().map(i -> new LoanItemView(i.getId(), i.getVariant().getId(),
                            i.getProductName(), i.getSku(), i.getQuantity(), i.getStatus())).toList());
        }).toList();

        return new Summary(accessories, activeLoans);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ProductResponse create(@Valid @RequestBody CreateAccessoryRequest request) {
        return products.create(new ProductService.ProductRequest(
                request.categoryId(), request.name().trim(), request.brand().trim(),
                request.description(), request.emoji(), request.imageUrl(),
                request.sku().trim(), request.price(), request.totalStock(),
                List.of("STORE_PICKUP", "COURT_DELIVERY")));
    }

    @PatchMapping("/{productId}")
    @Transactional
    public ProductResponse update(@PathVariable Long productId, @Valid @RequestBody UpdateAccessoryRequest request) {
        ProductResponse updated = products.update(productId, new ProductService.ProductUpdate(
                request.categoryId(), request.name().trim(), request.brand().trim(),
                request.description(), request.emoji(), request.imageUrl(), true));
        Long variantId = updated.variantId();
        ProductVariant variant = inventory.lockVariant(variantId);
        products.updateVariant(variantId, new ProductService.VariantUpdate(variant.getLabel(), request.price(), true));
        int delta = request.totalStock() - variant.getStockOnHand();
        if (delta != 0) {
            inventory.adjust(variantId, delta, "Cập nhật phụ kiện cho mượn tại sân", null);
        }
        return products.get(productId);
    }

    @DeleteMapping("/{productId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long productId) {
        products.delete(productId);
    }

    @PostMapping("/bookings/{bookingId}/return")
    public BookingResponse returnLoans(@PathVariable Long bookingId) {
        return bookings.returnBookingLoans(bookingId);
    }

    @PatchMapping("/{variantId}/stock")
    @Transactional
    public InventoryService.InventoryView updateStock(@PathVariable Long variantId,
                                                      @Valid @RequestBody StockUpdateRequest request) {
        ProductVariant variant = inventory.lockVariant(variantId);
        int delta = request.totalStock() - variant.getStockOnHand();
        return inventory.adjust(variantId, delta, "Cập nhật số lượng phụ kiện cho mượn tại sân", null);
    }

    private static boolean isGearCategory(ProductVariant v) {
        String slug = v.getProduct().getCategory().getSlug().toLowerCase();
        String name = v.getProduct().getCategory().getName().toLowerCase();
        return slug.contains("vot") || slug.contains("phu-kien")
                || name.contains("vợt") || name.contains("bóng") || name.contains("banh") || name.contains("phụ kiện");
    }
}
