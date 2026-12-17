package com.pickleball.product;

import com.pickleball.common.exception.BusinessException;
import com.pickleball.product.entity.*;
import com.pickleball.product.repository.*;
import com.pickleball.product.service.ProductService;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ProductGalleryTest {
    @Test void invalidSchemeDoesNotRemoveExistingGallery() {
        var products = mock(ProductRepository.class);
        var images = mock(ProductImageRepository.class);
        when(products.findById(1L)).thenReturn(java.util.Optional.of(mock(Product.class)));
        var service = new ProductService(products, mock(ProductVariantRepository.class),
                mock(ProductFulfillmentRepository.class), images, null, null, null, null, null);
        assertThrows(BusinessException.class, () -> service.updateGallery(1L, List.of("javascript:alert(1)")));
        verifyNoInteractions(images);
    }

    @Test void galleryUpdateKeepsVariantPhotoAndDeduplicatesUrls() {
        var products = mock(ProductRepository.class);
        var images = mock(ProductImageRepository.class);
        var variants = mock(ProductVariantRepository.class);
        var fulfillment = mock(ProductFulfillmentRepository.class);
        var product = mock(Product.class);
        var category = mock(com.pickleball.category.entity.Category.class);
        var variant = mock(ProductVariant.class);
        when(product.getId()).thenReturn(1L);
        when(product.getCategory()).thenReturn(category);
        when(variant.getId()).thenReturn(11L);
        when(products.findById(1L)).thenReturn(java.util.Optional.of(product));
        when(variants.findByProductIdOrderByIdAsc(1L)).thenReturn(List.of(variant));
        var general = new ProductImage(product, null, "/shop/old.jpg");
        var specific = new ProductImage(product, variant, "/shop/blue.jpg");
        when(images.findByProductIdOrderByPrimaryImageDescSortOrderAscIdAsc(1L)).thenReturn(List.of(general, specific));
        var service = new ProductService(products, variants, fulfillment, images, null, null, null, null, null);
        service.updateGallery(1L, List.of(" /shop/front.jpg ", "/shop/front.jpg", ""));
        verify(images).deleteAll(List.of(general));
        @SuppressWarnings("unchecked")
        var saved = org.mockito.ArgumentCaptor.forClass(Iterable.class);
        verify(images).saveAll(saved.capture());
        var list = (List<ProductImage>) saved.getValue();
        assertEquals(1, list.size());
        assertEquals("/shop/front.jpg", list.getFirst().getUrl());
        assertNull(list.getFirst().getVariant());
    }
}
