package com.pickleball.booking.entity;

import com.pickleball.common.exception.BusinessException;
import jakarta.persistence.*;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.springframework.http.HttpStatus;

@Entity
@Table(name = "loan_accessories")
public class LoanAccessory {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(nullable = false) private String name;
    @Column(nullable = false) private String categoryName;
    @Column(nullable = false) private String brand;
    @Column(length = 2000) private String description;
    @Column(nullable = false, length = 12) private String emoji;
    @Column(nullable = false, unique = true, length = 80) private String sku;
    @Column(length = 500) private String imageUrl;
    @Column(nullable = false) private int totalStock;
    @Column(nullable = false) private int borrowedQty;
    @Column(nullable = false) private boolean active = true;
    @Column(nullable = false) private LocalDateTime createdAt;

    protected LoanAccessory() {}

    public LoanAccessory(String name, String categoryName, String brand, String description,
                         String emoji, String sku, String imageUrl, int totalStock) {
        this.name = name;
        this.categoryName = categoryName;
        this.brand = brand;
        this.description = description;
        this.emoji = emoji;
        this.sku = sku;
        this.imageUrl = imageUrl;
        this.totalStock = Math.max(0, totalStock);
        this.borrowedQty = 0;
        this.active = true;
        this.createdAt = LocalDateTime.now(ZoneOffset.UTC);
    }

    public Long getId() { return id; }
    public String getName() { return name; }
    public String getCategoryName() { return categoryName; }
    public String getBrand() { return brand; }
    public String getDescription() { return description; }
    public String getEmoji() { return emoji; }
    public String getSku() { return sku; }
    public String getImageUrl() { return imageUrl; }
    public int getTotalStock() { return totalStock; }
    public int getBorrowedQty() { return borrowedQty; }
    public boolean isActive() { return active; }
    public LocalDateTime getCreatedAt() { return createdAt; }

    public int available() {
        return Math.max(0, totalStock - borrowedQty);
    }

    public void updateDetails(String name, String categoryName, String brand, String description,
                              String emoji, String imageUrl, int totalStock) {
        if (totalStock < borrowedQty) {
            throw new BusinessException(HttpStatus.CONFLICT, "LOAN_STOCK_BELOW_BORROWED",
                    "Tổng số lượng kho (" + totalStock + ") không thể nhỏ hơn số lượng khách đang mượn (" + borrowedQty + ").");
        }
        this.name = name;
        this.categoryName = categoryName;
        this.brand = brand;
        this.description = description;
        this.emoji = emoji;
        this.imageUrl = imageUrl;
        this.totalStock = totalStock;
    }

    public void updateTotalStock(int totalStock) {
        if (totalStock < borrowedQty) {
            throw new BusinessException(HttpStatus.CONFLICT, "LOAN_STOCK_BELOW_BORROWED",
                    "Tổng số lượng kho (" + totalStock + ") không thể nhỏ hơn số lượng khách đang mượn (" + borrowedQty + ").");
        }
        this.totalStock = totalStock;
    }

    public void borrow(int quantity) {
        if (quantity <= 0) return;
        if (!active || available() < quantity) {
            throw new BusinessException(HttpStatus.CONFLICT, "OUT_OF_STOCK",
                    "Phụ kiện cho mượn không đủ số lượng sẵn sàng.");
        }
        this.borrowedQty += quantity;
    }

    public void returnBorrowed(int quantity) {
        if (quantity <= 0) return;
        this.borrowedQty = Math.max(0, this.borrowedQty - quantity);
    }
}
