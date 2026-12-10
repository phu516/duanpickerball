package com.pickleball.booking.controller;

import com.pickleball.booking.entity.LoanAccessory;
import com.pickleball.booking.repository.LoanAccessoryRepository;
import java.util.List;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/public/loan-accessories")
public class PublicLoanController {
    private final LoanAccessoryRepository loanAccessories;

    public PublicLoanController(LoanAccessoryRepository loanAccessories) {
        this.loanAccessories = loanAccessories;
    }

    public record PublicAccessoryView(Long id, String name, String category, String brand, String description,
                                      String emoji, String sku, String imageUrl,
                                      int totalStock, int borrowedQty, int availableQty) {}

    @GetMapping
    @Transactional(readOnly = true)
    public List<PublicAccessoryView> list() {
        return loanAccessories.findByActiveTrueOrderByIdAsc().stream()
                .filter(a -> a.available() > 0)
                .map(PublicLoanController::toView)
                .toList();
    }

    private static PublicAccessoryView toView(LoanAccessory a) {
        return new PublicAccessoryView(a.getId(), a.getName(), a.getCategoryName(), a.getBrand(), a.getDescription(),
                a.getEmoji(), a.getSku(), a.getImageUrl(), a.getTotalStock(), a.getBorrowedQty(), a.available());
    }
}
