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

@SpringBootTest(properties = {"spring.config.import=", "spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"})
@ActiveProfiles("test")
class OrderStockIntegrationTest {
    @org.springframework.test.context.bean.override.mockito.MockitoBean
    com.pickleball.audit.service.AuditService audit;
    @Autowired com.pickleball.order.service.OrderDeliveryService delivery;
    @Autowired com.pickleball.payment.service.PaymentService payments;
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
    void completionRequiresReceiptAndFullPaymentAndDeductsStockOnce() {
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
        orders.adminAction(order.id(), "confirm");
        orders.adminAction(order.id(), "ship");
        assertThrows(BusinessException.class, () -> orders.adminAction(order.id(), "complete"));
        var received = delivery.act(order.id(), "received",
                new com.pickleball.order.service.OrderDeliveryService.Request("Đã giao đủ cho khách", null, null));
        assertNotNull(received.tracking().receivedAt());
        assertEquals(5, variants.findById(variant.getId()).orElseThrow().getStockOnHand());
        assertThrows(BusinessException.class, () -> orders.adminAction(order.id(), "complete"));
        payments.manual(null, order.id(), "ORDER", BigDecimal.valueOf(100000), "CASH", null);
        assertThrows(BusinessException.class, () -> orders.adminAction(order.id(), "complete"));
        payments.manual(null, order.id(), "ORDER", BigDecimal.valueOf(100000), "CASH", null);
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
