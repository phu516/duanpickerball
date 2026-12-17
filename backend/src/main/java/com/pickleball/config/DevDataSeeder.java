package com.pickleball.config;

import com.pickleball.auth.entity.UserAccount;
import com.pickleball.auth.repository.UserAccountRepository;
import com.pickleball.booking.entity.Booking;
import com.pickleball.booking.repository.BookingRepository;
import com.pickleball.category.entity.Category;
import com.pickleball.category.repository.CategoryRepository;
import com.pickleball.court.entity.Court;
import com.pickleball.court.entity.CourtPriceRule;
import com.pickleball.court.repository.CourtPriceRuleRepository;
import com.pickleball.court.repository.CourtRepository;
import com.pickleball.product.entity.Product;
import com.pickleball.product.entity.ProductImage;
import com.pickleball.product.entity.ProductFulfillmentOption;
import com.pickleball.product.entity.ProductVariant;
import com.pickleball.product.repository.ProductFulfillmentRepository;
import com.pickleball.product.repository.ProductRepository;
import com.pickleball.product.repository.ProductImageRepository;
import com.pickleball.product.repository.ProductVariantRepository;
import net.datafaker.Faker;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

@Component
@Profile({"dev", "mysql-seed"})
public class DevDataSeeder implements CommandLineRunner {
    private final UserAccountRepository users;
    private final BookingRepository bookings;
    private final CategoryRepository categories;
    private final ProductRepository products;
    private final ProductImageRepository images;
    private final ProductVariantRepository variants;
    private final ProductFulfillmentRepository fulfillment;
    private final CourtRepository courts;
    private final CourtPriceRuleRepository prices;
    private final PasswordEncoder encoder;
    private final boolean enabled;
    private final String adminUsername;
    private final String adminPassword;
    private final String staffUsername;
    private final String staffPassword;

    public DevDataSeeder(UserAccountRepository users, BookingRepository bookings,
                         CategoryRepository categories,
                         ProductRepository products, ProductVariantRepository variants, ProductImageRepository images,
                         ProductFulfillmentRepository fulfillment, CourtRepository courts,
                         CourtPriceRuleRepository prices, PasswordEncoder encoder,
                         @Value("${app.seed.enabled:false}") boolean enabled,
                         @Value("${app.dev-admin.username:admin}") String adminUsername,
                         @Value("${app.dev-admin.password:}") String adminPassword,
                         @Value("${app.dev-staff.username:staff}") String staffUsername,
                         @Value("${app.dev-staff.password:}") String staffPassword) {
        this.users=users; this.bookings=bookings; this.categories=categories; this.products=products;
        this.variants=variants; this.images=images; this.fulfillment=fulfillment; this.courts=courts;
        this.prices=prices; this.encoder=encoder; this.enabled=enabled;
        this.adminUsername=adminUsername; this.adminPassword=adminPassword;
        this.staffUsername=staffUsername; this.staffPassword=staffPassword;
    }

    @Override public void run(String... args) {
        if (!enabled) return;
        if (!adminPassword.isBlank() && users.findByUsername(adminUsername).isEmpty())
            users.save(new UserAccount(adminUsername, encoder.encode(adminPassword), "ADMIN"));
        if (!staffPassword.isBlank() && users.findByUsername(staffUsername).isEmpty())
            users.save(new UserAccount(staffUsername, encoder.encode(staffPassword), "STAFF"));
        if (categories.count() == 0) seedCategories();
        seedProductCatalog();
        if (courts.count() == 0) seedCourts();
        seedFakerBookings();
    }

    private void seedCategories() {
        categories.saveAll(List.of(
                new Category("Vợt pickleball", "vot", 1),
                new Category("Trang phục", "trang-phuc", 2),
                new Category("Bóng và phụ kiện", "phu-kien", 3),
                new Category("Nước uống", "nuoc-uong", 4)));
    }

    private void seedProductCatalog() {
        List<Category> availableCategories = categories.findByActiveTrueOrderBySortOrderAsc();
        List<SeedProduct> catalog = List.of(
                new SeedProduct("vot", "Vợt JOOLA Essentials · Đen", "Mặt vợt fiberglass, lõi 12mm. Dành cho những buổi làm quen và luyện tập.", "PZ-001", "🏓", 1_950_000, 24, "/shop/essentials-black.jpg"),
                new SeedProduct("vot", "Vợt JOOLA Essentials Dash · Xanh ngọc", "Thiết kế Dash với cán và viền xanh ngọc, phù hợp người mới chơi.", "PZ-002", "🏓", 1_250_000, 30, "/shop/dash-teal.jpg"),
                new SeedProduct("vot", "Bộ vợt JOOLA Essentials", "Bộ gồm 2 vợt, 2 bóng Primo và túi đeo. Sẵn sàng ra sân cùng bạn bè.", "PZ-003", "🏓", 890_000, 18, "/shop/essentials-set.jpg"),
                new SeedProduct("trang-phuc", "Áo JOOLA Court Short Sleeve · Trắng", "Áo thể thao tay ngắn màu trắng, phom raglan linh hoạt khi vận động.", "PZ-004", "👕", 350_000, 40, "/shop/court-shirt-front.jpg"),
                new SeedProduct("trang-phuc", "Quần JOOLA Woven 7 inch · Trắng", "Quần thể thao trắng, chất vải nhẹ. Gọn gàng cho buổi tập và ngày thi đấu.", "PZ-005", "👕", 300_000, 36, "/shop/court-shorts.jpg"),
                new SeedProduct("phu-kien", "Bóng JOOLA Primo · Bộ 4 quả", "Bộ 4 bóng pickleball màu vàng. Dễ quan sát và tiện mang theo ra sân.", "PZ-006", "🎾", 180_000, 60, "/shop/primo-four.jpg"),
                new SeedProduct("phu-kien", "Quấn cán JOOLA Premium · Bộ 4", "Bộ 4 cuộn quấn cán màu xám, giúp làm mới bề mặt cầm vợt.", "PZ-007", "🎾", 80_000, 48, "/shop/overgrip.jpg"),
                new SeedProduct("nuoc-uong", "Nước khoáng La Vie 500ml", "Chai nước khoáng 500ml, tiện dùng trong buổi chơi tại sân.", "PZ-008", "🥤", 15_000, 100, "/shop/lavie.png"),
                new SeedProduct("nuoc-uong", "Pocari Sweat 500ml", "Nước uống bổ sung ion dạng chai 500ml. Phục vụ tại sân.", "PZ-009", "🥤", 25_000, 80, "/shop/pocari.avif"),
                new SeedProduct("nuoc-uong", "Trà Lipton chanh mật ong 350ml", "Trà xanh vị chanh mật ong, chai 350ml. Một lựa chọn giải khát tại sân.", "PZ-010", "🥤", 20_000, 60, "/shop/lipton.webp"));
        Map<String, Category> categoryBySlug = availableCategories.stream()
                .collect(java.util.stream.Collectors.toMap(Category::getSlug, category -> category));
        for (long index = products.count(); index < catalog.size(); index++) {
            SeedProduct seed = catalog.get((int) index);
            Category category = categoryBySlug.get(seed.categorySlug());
            if (category == null) continue;
            Product product = new Product(category, seed.name(), seed.sku().equals("PZ-008") ? "La Vie" : seed.sku().equals("PZ-009") ? "Pocari Sweat" : seed.sku().equals("PZ-010") ? "Lipton" : "JOOLA", seed.description(), seed.emoji());
            product.setImageUrl(seed.imagePath());
            product = products.save(product);
            variants.save(new ProductVariant(product, seed.sku(), "Mặc định",
                    BigDecimal.valueOf(seed.price()), seed.stock()));
            String extraPhoto = switch (seed.sku()) {
                case "PZ-001" -> "/shop/essentials-back.jpg";
                case "PZ-004" -> "/shop/court-shirt.jpg";
                case "PZ-005" -> "/shop/court-shorts-back.jpg";
                default -> null;
            };
            if (extraPhoto != null) images.save(new ProductImage(product, null, extraPhoto));
            if ("nuoc-uong".equals(seed.categorySlug())) {
                fulfillment.save(new ProductFulfillmentOption(product, "STORE_PICKUP"));
                fulfillment.save(new ProductFulfillmentOption(product, "COURT_DELIVERY"));
            } else {
                fulfillment.save(new ProductFulfillmentOption(product, "HOME_DELIVERY"));
            }
        }
    }

    private record SeedProduct(String categorySlug, String name, String description, String sku,
                               String emoji, int price, int stock, String imagePath) {}

    private void seedCourts() {
        for (int number=1; number<=6; number++) {
            Court court = courts.save(new Court(String.format("S%02d",number),
                    "Sân " + number,"Acrylic",number<=2,"Sân pickleball tiêu chuẩn"));
            for (int day=1; day<=7; day++)
                prices.save(new CourtPriceRule(court,day,LocalTime.of(6,0),LocalTime.of(23,0),
                        BigDecimal.valueOf(day >= 6 ? 150000 : 120000),LocalDate.now().minusDays(1),null));
        }
    }

    private void seedFakerBookings() {
        Faker faker = new Faker(new Locale("vi"));
        List<Court> all = courts.findAll();
        if (all.isEmpty()) return;
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        long existingFakerBookings = bookings.countByBookingCodeStartingWith("FAKER");
        for (long index = existingFakerBookings; index < 6; index++) {
            Court court = all.get((int) (index % all.size()));
            LocalDate playDate = LocalDate.now().plusDays(10 + index);
            int startHour = faker.number().numberBetween(7, 21);
            LocalDateTime start = playDate.atTime(startHour, 0).minusHours(7);
            BigDecimal total = BigDecimal.valueOf(faker.number().numberBetween(180_000, 501_000));
            String code = "FAKER" + faker.number().digits(10);
            bookings.save(new Booking(code, court, faker.name().fullName(),
                    "09" + faker.number().digits(8), faker.internet().emailAddress(), faker.lorem().sentence(),
                    start, start.plusHours(2), total,
                    total.multiply(BigDecimal.valueOf(0.3)),
                    "Faker-generated test price", "hold=30m;arrival=30m;minimum=120m",
                    now.plusMinutes(30), 120, 30));
        }
    }
}
