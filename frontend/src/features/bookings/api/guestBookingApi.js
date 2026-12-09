import { api } from '../../../shared/api/apiClient';
import { notifyProductsChanged } from '../../products/api/productApi';

export const guestBookingApi = {
  availability: (date, courtId) => api(`/court-availability?date=${date}${courtId ? `&courtId=${courtId}` : ''}`),
  quote: selection => api('/booking-quotes', { method: 'POST', body: selection }),
  create: async (form, requestKey) => {
    const result = await api('/guest/bookings', { method: 'POST', body: form, requestKey });
    if (form?.items?.length) notifyProductsChanged();
    return result;
  },
  detail: (code, token) => api(`/guest/bookings/${encodeURIComponent(code)}`, { token }),
  release: async (code, token) => {
    const result = await api(`/guest/bookings/${encodeURIComponent(code)}/release`, { method: 'POST', token });
    notifyProductsChanged();
    return result;
  },
  addMyItems: async (code, items) => {
    const result = await api(`/me/bookings/${encodeURIComponent(code)}/items`, { method: 'POST', body: { items } });
    notifyProductsChanged();
    return result;
  },
  addGuestItems: async (code, token, items) => {
    const result = await api(`/guest/bookings/${encodeURIComponent(code)}/items`, { method: 'POST', token, body: { items } });
    notifyProductsChanged();
    return result;
  },
};
