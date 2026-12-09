import { api, cachedApi, getCached, invalidateCache } from '../../../shared/api/apiClient';

const cacheDurationMs = 60_000;

function invalidateProducts() {
  invalidateCache('/products');
}

function listProducts() {
  return cachedApi('/products', { ttlMs: cacheDurationMs });
}

export function cachedProduct(id) {
  return getCached(`/products/${id}`) || getCached('/products')?.find(item => String(item.id) === String(id));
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
    invalidateProducts();
    return result;
  },
  update: async (id, request) => {
    const result = await api(`/admin/products/${id}`, { method: 'PATCH', body: request });
    invalidateProducts();
    return result;
  },
  updateVariant: async (id, request) => {
    const result = await api(`/admin/product-variants/${id}`, { method: 'PATCH', body: request });
    invalidateProducts();
    return result;
  },
  setActive: async (id, active) => {
    const result = await api(`/admin/products/${id}/status`, { method: 'PATCH', body: { active } });
    invalidateProducts();
    return result;
  },
  remove: async id => {
    await api(`/admin/products/${id}`, { method: 'DELETE' });
    invalidateProducts();
  },
  updateImage: async (id, imageUrl) => {
    const result = await api(`/admin/products/${id}/image`, {
      method: 'PUT', body: { imageUrl },
    });
    invalidateProducts();
    return result;
  },
  updateVariantImage: async (id, imageUrl) => {
    const result = await api(`/admin/product-variants/${id}/image`, {
      method: 'PUT', body: { imageUrl },
    });
    invalidateProducts();
    return result;
  },
};
