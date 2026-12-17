package com.pickleball.inventory;

import com.pickleball.cart.service.CartService;
import com.pickleball.category.entity.Category;
import com.pickleball.category.repository.CategoryRepository;
import com.pickleball.common.exception.BusinessException;
import com.pickleball.order.service.OrderService;
import com.pickleball.product.entity.Product;
import com.pickleball.product.entity.ProductFulfillmentOption;
import com.pickleball.product.entity.ProductVariant;
import com.pickleball.product.repository.*;
import java.math.BigDecimal;
import java.util.UUID;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {"spring.config.import=", "spring.flyway.enabled=false",
        "spring.jpa.hibernate.ddl-auto=create-drop", "app.payment.provider=SANDBOX",
        "app.payment.sandbox-enabled=true"})
@ActiveProfiles("test")
@org.springframework.context.annotation.Import(OrderStockIntegrationTest.PaymentTestConfiguration.class)
class OrderStockIntegrationTest {
    @org.springframework.boot.test.context.TestConfiguration(proxyBeanMethods = false)
    static class PaymentTestConfiguration {
        @org.springframework.context.annotation.Bean
        com.pickleball.payment.provider.PaymentProvider testSandboxProvider() {
            return new com.pickleball.payment.provider.SandboxPaymentProvider();
        }
    }
    @org.springframework.test.context.bean.override.mockito.MockitoBean
    com.pickleball.audit.service.AuditService audit;
    @Autowired com.pickleball.order.service.OrderDeliveryService delivery;
    @Autowired com.pickleball.payment.service.PaymentService payments;
    @Autowired com.pickleball.payment.repository.PaymentRepository paymentRecords;
    @Autowired com.pickleball.order.repository.OrderRepository orderRecords;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired com.pickleball.inventory.service.InventoryService inventory;
    @Autowired com.pickleball.order.repository.OrderItemRepository orderItems;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactionManager;
    @Autowired CategoryRepository categories;
    @Autowired ProductRepository products;
    @Autowired ProductVariantRepository variants;
    @Autowired ProductFulfillmentRepository fulfillment;
    @Autowired CartService carts;
    @Autowired OrderService orders;

    @Test
    void onlyOneCustomerCanReserveLastSku() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        Category category = categories.save(new Category("Danh mục " + suffix, "test-" + suffix, 1));
        Product product = products.save(new Product(category, "Vợt thử", "PickleZone", "Kiểm thử kho", "🏓"));
        ProductVariant variant = variants.save(new ProductVariant(product, "TEST-" + suffix,
                "Mặc định", BigDecimal.valueOf(100_000), 1));
        fulfillment.save(new ProductFulfillmentOption(product, "STORE_PICKUP"));
        String firstCart = carts.createOrRestore(null).token();
        String secondCart = carts.createOrRestore(null).token();
        carts.add(firstCart, variant.getId(), 1);
        carts.add(secondCart, variant.getId(), 1);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        try {
            Future<Boolean> a = pool.submit(() -> place(firstCart, ready, go));
            Future<Boolean> b = pool.submit(() -> place(secondCart, ready, go));
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            go.countDown();
            assertNotEquals(a.get(10, TimeUnit.SECONDS), b.get(10, TimeUnit.SECONDS));
            ProductVariant after = variants.findById(variant.getId()).orElseThrow();
            assertEquals(1, after.getStockReserved());
            assertEquals(0, after.available());
        } finally { pool.shutdownNow(); }
    }

    @Test
    void retryWithSameRequestKeyDoesNotCreateSecondOrder() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        Category category = categories.save(new Category("Danh mục " + suffix, "test-" + suffix, 1));
        Product product = products.save(new Product(category, "Vợt thử", "PickleZone", "Kiểm thử", "🏓"));
        ProductVariant variant = variants.save(new ProductVariant(product, "TEST-" + suffix,
                "Mặc định", BigDecimal.valueOf(100_000), 3));
        fulfillment.save(new ProductFulfillmentOption(product, "STORE_PICKUP"));
        String cart = carts.createOrRestore(null).token();
        carts.add(cart, variant.getId(), 1);
        String key = UUID.randomUUID().toString();
        var request = new OrderService.CreateOrder("Khách thử", "0901234567", null,
                "STORE_PICKUP", null, null, null);
        var first = orders.create(cart, request, key);
        var retry = orders.create(cart, request, key);
        assertEquals(first.id(), retry.id());
        assertEquals(1, variants.findById(variant.getId()).orElseThrow().getStockReserved());
    }

    @Test
    void returnedGoodsReleaseOnlySellableStockAndCannotBeReceivedTwice() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        Category category = categories.save(new Category("Trả hàng " + suffix, "return-" + suffix, 1));
        Product product = products.save(new Product(category, "Vợt trả về", "PickleZone", "Kiểm thử", "🏓"));
        ProductVariant variant = variants.save(new ProductVariant(product, "RETURN-" + suffix,
                "Mặc định", BigDecimal.valueOf(100_000), 5));
        fulfillment.save(new ProductFulfillmentOption(product, "STORE_PICKUP"));
        String cart = carts.createOrRestore(null).token();
        carts.add(cart, variant.getId(), 3);
        var order = orders.create(cart, new OrderService.CreateOrder("Khách thử", "0901234567", null,
                "STORE_PICKUP", null, null, null));
        var tx = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        tx.executeWithoutResult(status -> inventory.receiveReturned(orderItems.findByOrderId(order.id()),
                java.util.Map.of(variant.getSku(), 2)));
        ProductVariant returned = variants.findById(variant.getId()).orElseThrow();
        assertEquals(4, returned.getStockOnHand());
        assertEquals(0, returned.getStockReserved());
        assertEquals(4, returned.available());
        assertThrows(BusinessException.class, () -> tx.executeWithoutResult(status ->
                inventory.receiveReturned(orderItems.findByOrderId(order.id()), java.util.Map.of(variant.getSku(), 2))));
        assertEquals(4, variants.findById(variant.getId()).orElseThrow().getStockOnHand());
    }

    @Test
    void dispatchRequiresPrepaymentAndCompletionRequiresReceiptAndDeductsStockOnce() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        Category category = categories.save(new Category("Giao hàng " + suffix, "delivery-" + suffix, 1));
        Product product = products.save(new Product(category, "Vợt giao hàng", "PickleZone", "Kiểm thử", "🏓"));
        ProductVariant variant = variants.save(new ProductVariant(product, "DELIVERY-" + suffix,
                "Mặc định", BigDecimal.valueOf(100_000), 5));
        fulfillment.save(new ProductFulfillmentOption(product, "HOME_DELIVERY"));
        String cart = carts.createOrRestore(null).token();
        carts.add(cart, variant.getId(), 2);
        var order = orders.create(cart, new OrderService.CreateOrder("Khách thử", "0901234567", null,
                "HOME_DELIVERY", "Địa chỉ thử", null, null));
        assertEquals("NEW", orders.guestDetail(order.orderCode(), order.guestAccessToken()).status());
        assertThrows(BusinessException.class, () -> orders.adminAction(order.id(), "confirm"));
        var savedOrder = orderRecords.findById(order.id()).orElseThrow();
        var firstPayment = new com.pickleball.payment.entity.Payment(null, savedOrder, "ORDER", "ONLINE", "SANDBOX",
                BigDecimal.valueOf(100000));
        firstPayment.succeed("QR-FIRST");
        paymentRecords.save(firstPayment);
        assertThrows(BusinessException.class, () -> orders.adminAction(order.id(), "confirm"));
        org.springframework.test.util.ReflectionTestUtils.setField(savedOrder, "createdAt",
                java.time.LocalDateTime.now(java.time.ZoneOffset.UTC).minusHours(2));
        savedOrder = orderRecords.save(savedOrder);
        var remainingQr = payments.createOrderPayment(order.orderCode(), order.guestAccessToken());
        assertEquals(0, remainingQr.amount().compareTo(BigDecimal.valueOf(100000)));
        assertTrue(remainingQr.expiresAt().isAfter(java.time.OffsetDateTime.now(java.time.ZoneOffset.UTC)));
        var secondPayment = new com.pickleball.payment.entity.Payment(null, savedOrder, "ORDER", "ONLINE", "SANDBOX",
                BigDecimal.valueOf(100000));
        secondPayment.succeed("QR-SECOND");
        paymentRecords.save(secondPayment);
        org.springframework.test.util.ReflectionTestUtils.setField(savedOrder, "createdAt",
                java.time.LocalDateTime.now(java.time.ZoneOffset.UTC).minusHours(2));
        orderRecords.save(savedOrder);
        orders.expireNewOrders();
        assertEquals("NEW", orders.adminDetail(order.id()).status());
        assertThrows(BusinessException.class, () -> orders.guestCancel(order.orderCode(), order.guestAccessToken()));
        orders.adminAction(order.id(), "confirm");
        orders.adminAction(order.id(), "ship");
        assertThrows(BusinessException.class, () -> orders.adminAction(order.id(), "complete"));
        var received = delivery.act(order.id(), "received",
                new com.pickleball.order.service.OrderDeliveryService.Request("Đã giao đủ cho khách", null, null));
        assertNotNull(received.tracking().receivedAt());
        assertEquals(5, variants.findById(variant.getId()).orElseThrow().getStockOnHand());
        var completed = orders.adminAction(order.id(), "complete");
        assertEquals("COMPLETED", completed.status());
        assertNotNull(completed.tracking().completedAt());
        assertEquals(0, completed.paidAmount().compareTo(BigDecimal.valueOf(200000)));
        assertEquals(3, variants.findById(variant.getId()).orElseThrow().getStockOnHand());
        assertEquals(0, variants.findById(variant.getId()).orElseThrow().getStockReserved());
        assertThrows(BusinessException.class, () -> orders.adminAction(order.id(), "complete"));
        assertEquals(3, variants.findById(variant.getId()).orElseThrow().getStockOnHand());
        assertEquals("COMPLETED", orders.guestDetail(order.orderCode(), order.guestAccessToken()).status());
    }

    @Test
    void unpaidExpiredOrderCannotGetAnotherQrAndReleasesItsStock() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        Category category = categories.save(new Category("Hết hạn " + suffix, "expired-" + suffix, 1));
        Product product = products.save(new Product(category, "Vợt thử", "PickleZone", "Kiểm thử", "🏓"));
        ProductVariant variant = variants.save(new ProductVariant(product, "EXPIRED-" + suffix,
                "Mặc định", BigDecimal.valueOf(100_000), 2));
        fulfillment.save(new ProductFulfillmentOption(product, "HOME_DELIVERY"));
        String cart = carts.createOrRestore(null).token();
        carts.add(cart, variant.getId(), 1);
        var order = orders.create(cart, new OrderService.CreateOrder("Khách thử", "0901234567", null,
                "HOME_DELIVERY", "Địa chỉ thử", null, null));
        var saved = orderRecords.findById(order.id()).orElseThrow();
        org.springframework.test.util.ReflectionTestUtils.setField(saved, "createdAt",
                java.time.LocalDateTime.now(java.time.ZoneOffset.UTC).minusHours(2));
        orderRecords.save(saved);
        var error = assertThrows(BusinessException.class, () -> payments.createOrderPayment(order.orderCode(), order.guestAccessToken()));
        assertEquals("ORDER_PAYMENT_EXPIRED", error.code());
        orders.expireNewOrders();
        assertEquals("CANCELLED", orders.adminDetail(order.id()).status());
        assertEquals(0, variants.findById(variant.getId()).orElseThrow().getStockReserved());
        assertEquals(2, variants.findById(variant.getId()).orElseThrow().getStockOnHand());
    }

    @Test
    void legacyRefundPendingOrdersMigrateToCancelledAndKeepReceivedPayments() throws Exception {
        var order = new com.pickleball.order.entity.StoreOrder("OLD" + UUID.randomUUID(),
                null, "Khách cũ", "0901234567", null, "HOME_DELIVERY", "Địa chỉ",
                BigDecimal.valueOf(100000), BigDecimal.ZERO);
        order.changeStatus("REFUND_PENDING");
        order = orderRecords.save(order);
        var payment = new com.pickleball.payment.entity.Payment(null, order, "ORDER", "ONLINE",
                "SANDBOX", BigDecimal.valueOf(100000));
        payment.succeed("OLD-QR-RECEIPT");
        payment = paymentRecords.save(payment);
        assertEquals("CANCELLED", orders.adminDetail(order.getId()).status());
        var migration = new org.springframework.core.io.ClassPathResource(
                "db/migration/V38__close_legacy_refund_pending_orders.sql");
        jdbc.execute(migration.getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
        assertEquals("CANCELLED", orderRecords.findById(order.getId()).orElseThrow().getStatus());
        var receipt = paymentRecords.findById(payment.getId()).orElseThrow();
        assertEquals("SUCCEEDED", receipt.getStatus());
        assertEquals(0, receipt.getAmount().compareTo(BigDecimal.valueOf(100000)));
    }

    @Test
    void legacyReceivedOrderCanCompleteWithoutAnotherPaymentAndDeductsStockOnce() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        Category category = categories.save(new Category("Đơn cũ " + suffix, "legacy-received-" + suffix, 1));
        Product product = products.save(new Product(category, "Vợt thử", "PickleZone", "Kiểm thử", "🏓"));
        ProductVariant variant = variants.save(new ProductVariant(product, "LEGACY-" + suffix,
                "Mặc định", BigDecimal.valueOf(100_000), 3));
        fulfillment.save(new ProductFulfillmentOption(product, "HOME_DELIVERY"));
        String cart = carts.createOrRestore(null).token();
        carts.add(cart, variant.getId(), 1);
        var order = orders.create(cart, new OrderService.CreateOrder("Khách cũ", "0901234567", null,
                "HOME_DELIVERY", "Địa chỉ thử", null, null));
        var legacy = orderRecords.findById(order.id()).orElseThrow();
        legacy.changeStatus("RECEIVED");
        orderRecords.save(legacy);
        var completed = orders.adminAction(order.id(), "complete");
        assertEquals("COMPLETED", completed.status());
        assertEquals(0, completed.paidAmount().signum());
        assertEquals(2, variants.findById(variant.getId()).orElseThrow().getStockOnHand());
        assertEquals(0, variants.findById(variant.getId()).orElseThrow().getStockReserved());
        assertThrows(BusinessException.class, () -> orders.adminAction(order.id(), "complete"));
        assertEquals(2, variants.findById(variant.getId()).orElseThrow().getStockOnHand());
    }

    private boolean place(String cart, CountDownLatch ready, CountDownLatch go) throws Exception {
        ready.countDown();
        go.await();
        try {
            orders.create(cart, new OrderService.CreateOrder("Khách thử", "0901234567", null,
                    "STORE_PICKUP", null, null, null));
            return true;
        } catch (BusinessException exception) {
            assertEquals("INSUFFICIENT_STOCK", exception.code());
            return false;
        }
    }
}
