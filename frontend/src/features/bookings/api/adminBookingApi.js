import { api } from '../../../shared/api/apiClient';

export const adminBookingApi = {
  list: () => api('/admin/bookings'),
  reschedule: (id, body) => api(`/admin/bookings/${id}/reschedule`, { method: 'POST', body }),
  cancel: (id, reason) => api(`/admin/bookings/${id}/cancel`, { method: 'POST', body: { reason } }),
  restore: (id, body) => api(`/admin/bookings/${id}/restore`, { method: 'POST', body }),
  checkIn: (id, body) => api(`/admin/bookings/${id}/check-in`, { method: 'POST', body }),
  noShow: (id, body) => api(`/admin/bookings/${id}/no-show`, { method: 'POST', body }),
  complete: (id, body) => api(`/admin/bookings/${id}/complete`, { method: 'POST', body }),
};
