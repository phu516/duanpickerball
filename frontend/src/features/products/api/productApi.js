import { api, cachedApi, getCached, invalidateCache } from '../../../shared/api/apiClient';

const cacheDurationMs = 60_000;
const productChannel = typeof BroadcastChannel === 'function'
  ? new BroadcastChannel('picklezone-products') : null;

function invalidateProducts() {
  invalidateCache('/products');
}

export function notifyProductsChanged() {
  invalidateProducts();
  productChannel?.postMessage({ type: 'changed', at: Date.now() });
}

export function subscribeProductsChanged(listener) {
  if (!productChannel) return () => {};
  const handler = () => listener();
  productChannel.addEventListener('message', handler);
  return () => productChannel.removeEventListener('message', handler);
}

function listProducts() {
  return cachedApi('/products', { ttlMs: cacheDurationMs });
}

export function cachedProduct(id) {
  return getCached(`/products/${id}`) || getCached('/products')?.find(item => String(item.id) === String(id));
}

export function isOnsiteOnlyProduct(product) {
  const opts = product?.fulfillmentOptions || [];
  return !opts.includes('HOME_DELIVERY') && (opts.includes('STORE_PICKUP') || opts.includes('COURT_DELIVERY'));
}

function productDetail(id) {
  return cachedApi(`/products/${id}`, { force: true });
}

export const productApi = {
  list: listProducts,
  detail: productDetail,
  categories: () => api('/categories'),
  create: async request => {
    const result = await api('/admin/products', { method: 'POST', body: request });
    notifyProductsChanged();
    return result;
  },
  update: async (id, request) => {
    const result = await api(`/admin/products/${id}`, { method: 'PATCH', body: request });
    notifyProductsChanged();
    return result;
  },
  updateVariant: async (id, request) => {
    const result = await api(`/admin/product-variants/${id}`, { method: 'PATCH', body: request });
    notifyProductsChanged();
    return result;
  },
  setActive: async (id, active) => {
    const result = await api(`/admin/products/${id}/status`, { method: 'PATCH', body: { active } });
    notifyProductsChanged();
    return result;
  },
  updateFulfillment: async (id, methods) => {
    const result = await api(`/admin/products/${id}/fulfillment-options`, { method: 'PUT', body: methods });
    notifyProductsChanged();
    return result;
  },
  remove: async id => {
    await api(`/admin/products/${id}`, { method: 'DELETE' });
    notifyProductsChanged();
  },
  updateImage: async (id, imageUrl) => {
    const result = await api(`/admin/products/${id}/image`, {
      method: 'PUT', body: { imageUrl },
    });
    notifyProductsChanged();
    return result;
  },
  updateGallery: async (id, images, imageUrl) => {
    const result = await api(`/admin/products/${id}/gallery`, { method: 'PUT', body: { images, imageUrl } });
    notifyProductsChanged();
    return result;
  },
  updateVariantImage: async (id, imageUrl) => {
    const result = await api(`/admin/product-variants/${id}/image`, {
      method: 'PUT', body: { imageUrl },
    });
    notifyProductsChanged();
    return result;
  },
};
