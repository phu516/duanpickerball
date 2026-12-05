import { api } from '../../../shared/api/apiClient';

export const orderApi = {
  context: bookings => api('/guest/order-checkout-context', { method: 'POST', body: { bookings } }),
  checkout: (request, requestKey) => api('/guest/order-checkout', { method: 'POST', body: request, requestKey }),
  quote: fulfillmentMethod => api('/guest/order-quotes', { method: 'POST', body: { fulfillmentMethod } }),
  create: (request, requestKey) => api('/guest/orders', { method: 'POST', body: request, requestKey }),
  detail: (code, token) => api(`/guest/orders/${code}`, { token }),
  cancel: (code, token) => api(`/guest/orders/${code}/cancel`, { method: 'POST', token }),
};
