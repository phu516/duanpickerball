package com.pickleball.booking.entity;

import com.pickleball.product.entity.ProductVariant;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "booking_items")
public class BookingItem {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "booking_id") private Booking booking;
    @ManyToOne(optional = true, fetch = FetchType.LAZY)
    @JoinColumn(name = "variant_id") private ProductVariant variant;
    @ManyToOne(optional = true, fetch = FetchType.LAZY)
    @JoinColumn(name = "loan_accessory_id") private LoanAccessory loanAccessory;
    @Column(nullable = false) private String productName;
    @Column(nullable = false) private String sku;
    @Column(nullable = false) private BigDecimal unitPrice;
    @Column(nullable = false) private int quantity;
    @Column(nullable = false) private String status;
    @Column(nullable = false) private String itemKind;
    @Column(nullable = false) private LocalDateTime createdAt;

    protected BookingItem() {}

    public BookingItem(Booking booking, ProductVariant variant, int quantity) {
        this(booking, variant, quantity, "PURCHASE");
    }

    public BookingItem(Booking booking, ProductVariant variant, int quantity, String itemKind) {
        this.booking = booking;
        this.variant = variant;
        this.loanAccessory = null;
        this.productName = variant.getProduct().getName();
        this.sku = variant.getSku();
        this.itemKind = "LOAN".equalsIgnoreCase(itemKind) ? "LOAN" : "PURCHASE";
        this.unitPrice = "LOAN".equals(this.itemKind) ? BigDecimal.ZERO : variant.getPrice();
        this.quantity = quantity;
        this.status = "HELD";
        this.createdAt = LocalDateTime.now(java.time.ZoneOffset.UTC);
    }

    public BookingItem(Booking booking, LoanAccessory loanAccessory, int quantity) {
        this.booking = booking;
        this.variant = null;
        this.loanAccessory = loanAccessory;
        this.productName = loanAccessory.getName();
        this.sku = loanAccessory.getSku();
        this.itemKind = "LOAN";
        this.unitPrice = BigDecimal.ZERO;
        this.quantity = quantity;
        this.status = "HELD";
        this.createdAt = LocalDateTime.now(java.time.ZoneOffset.UTC);
    }

    public Long getId() { return id; }
    public Booking getBooking() { return booking; }
    public ProductVariant getVariant() { return variant; }
    public LoanAccessory getLoanAccessory() { return loanAccessory; }
    public String getProductName() { return productName; }
    public String getSku() { return sku; }
    public BigDecimal getUnitPrice() { return unitPrice; }
    public int getQuantity() { return quantity; }
    public String getStatus() { return status; }
    public String getItemKind() { return itemKind; }

    public void addQuantity(int extra) { this.quantity += extra; }
    public void fulfill() { this.status = "FULFILLED"; }
    public void markReturned() { this.status = "RETURNED"; }
    public void release() { this.status = "RELEASED"; }
    public void clearLoanAccessory() { this.loanAccessory = null; }
}
