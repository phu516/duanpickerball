package com.pickleball.booking.controller;

import com.pickleball.booking.dto.BookingResponse;
import com.pickleball.booking.entity.Booking;
import com.pickleball.booking.entity.BookingItem;
import com.pickleball.booking.entity.LoanAccessory;
import com.pickleball.booking.repository.BookingItemRepository;
import com.pickleball.booking.repository.LoanAccessoryRepository;
import com.pickleball.booking.service.BookingService;
import com.pickleball.common.exception.BusinessException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin/loan-accessories")
public class AdminLoanController {
    private final LoanAccessoryRepository loanAccessories;
    private final BookingItemRepository bookingItems;
    private final BookingService bookings;

    public AdminLoanController(LoanAccessoryRepository loanAccessories,
                               BookingItemRepository bookingItems,
                               BookingService bookings) {
        this.loanAccessories = loanAccessories;
        this.bookingItems = bookingItems;
        this.bookings = bookings;
    }

    public record AccessoryView(Long id, String name, String category, String brand, String description,
                                String emoji, String sku, String imageUrl,
                                int totalStock, int borrowedQty, int availableQty) {}
    public record LoanItemView(Long id, Long loanAccessoryId, String productName, String sku, int quantity, String status) {}
    public record ActiveLoanView(Long bookingId, String bookingCode, String courtName, String guestName,
                                 String guestPhone, String bookingStatus, OffsetDateTime startAt, OffsetDateTime endAt,
                                 List<LoanItemView> items) {}
    public record Summary(List<AccessoryView> accessories, List<ActiveLoanView> activeLoans) {}
    public record StockUpdateRequest(@Min(0) int totalStock) {}
    public record CreateAccessoryRequest(@NotBlank String categoryName, @NotBlank String name, @NotBlank String brand,
                                         String description, @NotBlank String emoji, @Size(max = 500) String imageUrl,
                                         @NotBlank String sku, @Min(0) int totalStock) {}
    public record UpdateAccessoryRequest(@NotBlank String categoryName, @NotBlank String name, @NotBlank String brand,
                                         String description, @NotBlank String emoji, @Size(max = 500) String imageUrl,
                                         @Min(0) int totalStock) {}

    @GetMapping
    @Transactional(readOnly = true)
    public Summary summary() {
        List<AccessoryView> accessories = loanAccessories.findByActiveTrueOrderByIdAsc().stream()
                .map(AdminLoanController::toView)
                .toList();

        List<BookingItem> heldLoans = bookingItems.findByItemKindAndStatusOrderByIdDesc("LOAN", "HELD");
        Map<Long, List<BookingItem>> byBooking = new LinkedHashMap<>();
        for (BookingItem item : heldLoans) {
            byBooking.computeIfAbsent(item.getBooking().getId(), k -> new ArrayList<>()).add(item);
        }
        List<ActiveLoanView> activeLoans = byBooking.values().stream().map(items -> {
            Booking b = items.getFirst().getBooking();
            return new ActiveLoanView(
                    b.getId(), b.getBookingCode(), b.getCourt().getName(), b.getGuestName(), b.getGuestPhone(),
                    b.getStatus(), b.getStartAt().atOffset(ZoneOffset.UTC), b.getEndAt().atOffset(ZoneOffset.UTC),
                    items.stream().map(i -> new LoanItemView(
                            i.getId(),
                            i.getLoanAccessory() != null ? i.getLoanAccessory().getId() : null,
                            i.getProductName(), i.getSku(), i.getQuantity(), i.getStatus())).toList());
        }).toList();

        return new Summary(accessories, activeLoans);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public AccessoryView create(@Valid @RequestBody CreateAccessoryRequest request) {
        String sku = request.sku().trim();
        if (loanAccessories.existsBySkuIgnoreCase(sku)) {
            throw new BusinessException(HttpStatus.CONFLICT, "SKU_EXISTS", "Mã SKU phụ kiện cho mượn đã tồn tại.");
        }
        LoanAccessory created = loanAccessories.save(new LoanAccessory(
                request.name().trim(),
                request.categoryName().trim(),
                request.brand().trim(),
                request.description(),
                request.emoji().trim(),
                sku,
                request.imageUrl() != null && !request.imageUrl().isBlank() ? request.imageUrl().trim() : null,
                request.totalStock()
        ));
        return toView(created);
    }

    @PatchMapping("/{id}")
    @Transactional
    public AccessoryView update(@PathVariable Long id, @Valid @RequestBody UpdateAccessoryRequest request) {
        LoanAccessory accessory = loanAccessories.findLockedById(id)
                .orElseThrow(() -> new BusinessException(HttpStatus.NOT_FOUND, "LOAN_ACCESSORY_NOT_FOUND",
                        "Không tìm thấy phụ kiện cho mượn."));
        accessory.updateDetails(
                request.name().trim(),
                request.categoryName().trim(),
                request.brand().trim(),
                request.description(),
                request.emoji().trim(),
                request.imageUrl() != null && !request.imageUrl().isBlank() ? request.imageUrl().trim() : null,
                request.totalStock()
        );
        return toView(accessory);
    }

    @PatchMapping("/{id}/stock")
    @Transactional
    public AccessoryView updateStock(@PathVariable Long id, @Valid @RequestBody StockUpdateRequest request) {
        LoanAccessory accessory = loanAccessories.findLockedById(id)
                .orElseThrow(() -> new BusinessException(HttpStatus.NOT_FOUND, "LOAN_ACCESSORY_NOT_FOUND",
                        "Không tìm thấy phụ kiện cho mượn."));
        accessory.updateTotalStock(request.totalStock());
        return toView(accessory);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@PathVariable Long id) {
        LoanAccessory accessory = loanAccessories.findLockedById(id)
                .orElseThrow(() -> new BusinessException(HttpStatus.NOT_FOUND, "LOAN_ACCESSORY_NOT_FOUND",
                        "Không tìm thấy phụ kiện cho mượn."));
        if (accessory.getBorrowedQty() > 0 || bookingItems.existsByLoanAccessoryIdAndStatus(id, "HELD")) {
            throw new BusinessException(HttpStatus.CONFLICT, "LOAN_ACCESSORY_IN_USE",
                    "Không thể xóa phụ kiện đang có khách mượn.");
        }
        for (BookingItem item : bookingItems.findByLoanAccessoryId(id)) {
            item.clearLoanAccessory();
        }
        loanAccessories.delete(accessory);
    }

    @PostMapping("/bookings/{bookingId}/return")
    public BookingResponse returnLoans(@PathVariable Long bookingId) {
        return bookings.returnBookingLoans(bookingId);
    }

    private static AccessoryView toView(LoanAccessory a) {
        return new AccessoryView(a.getId(), a.getName(), a.getCategoryName(), a.getBrand(), a.getDescription(),
                a.getEmoji(), a.getSku(), a.getImageUrl(), a.getTotalStock(), a.getBorrowedQty(), a.available());
    }
}
