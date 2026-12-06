import { api } from '../../../shared/api/apiClient';

async function cartRequest(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    return await api(path, { ...options, signal: controller.signal });
  } catch (failure) {
    if (controller.signal.aborted) throw new Error('Giỏ hàng phản hồi quá lâu. Vui lòng tải lại giỏ để kiểm tra kết quả.');
    throw failure;
  } finally { clearTimeout(timer); }
}

export const cartApi = {
  read: () => cartRequest('/guest/cart'),
  open: () => cartRequest('/guest/cart', { method: 'POST' }),
  add: (variantId, quantity = 1) => cartRequest('/guest/cart/items', {
    method: 'POST', body: { variantId, quantity },
  }),
  change: (itemId, quantity) => cartRequest(`/guest/cart/items/${itemId}`, {
    method: 'PATCH', body: { quantity },
  }),
  remove: itemId => cartRequest(`/guest/cart/items/${itemId}`, { method: 'DELETE' }),
};
