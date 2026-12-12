import { api } from '../../../shared/api/apiClient';
import { notifyProductsChanged } from '../../products/api/productApi';
import { mobileBankQuery } from '../../payments/mobileBank';

export const orderApi = {
  context: bookings => api('/guest/order-checkout-context', { method: 'POST', body: { bookings } }),
  checkout: async (request, requestKey) => {
    const result = await api(`/guest/order-checkout${mobileBankQuery()}`, { method: 'POST', body: request, requestKey });
    notifyProductsChanged();
    return result;
  },
  quote: fulfillmentMethod => api('/guest/order-quotes', { method: 'POST', body: { fulfillmentMethod } }),
  create: async (request, requestKey) => {
    const result = await api('/guest/orders', { method: 'POST', body: request, requestKey });
    notifyProductsChanged();
    return result;
  },
  instantOnsite: async request => {
    const result = await api('/guest/onsite-instant-orders', { method: 'POST', body: request });
    notifyProductsChanged();
    return result;
  },
  detail: (code, token) => api(`/guest/orders/${code}`, { token }),
  cancel: async (code, token) => {
    const result = await api(`/guest/orders/${code}/cancel`, { method: 'POST', token });
    notifyProductsChanged();
    return result;
  },
};
