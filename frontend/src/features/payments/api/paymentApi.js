import { api } from '../../../shared/api/apiClient';
import { mobileBankQuery } from '../mobileBank';

export const paymentApi = {
  bookingCheckout: (code, token) => api(`/guest/bookings/${encodeURIComponent(code)}/checkout${mobileBankQuery()}`, { method: 'POST', token }),
  booking: (code, token, purpose) => api(`/guest/bookings/${code}/payments${mobileBankQuery()}`, {
    method: 'POST', token, body: { purpose },
  }),
  order: (code, token) => api(`/guest/orders/${code}/payments${mobileBankQuery()}`, { method: 'POST', token }),
  bankLinks: (payment, token, os) => api(`/guest/${payment.bookingCode ? 'booking' : 'order'}/${encodeURIComponent(payment.bookingCode || payment.orderCode)}/payments/${payment.paymentId}/bank-links?os=${os}`, { token }),
  bookingDetail: (code, token, id) => api(`/guest/bookings/${code}/payments/${id}`, { token }),
  orderDetail: (code, token, id) => api(`/guest/orders/${code}/payments/${id}`, { token }),
  bookingList: (code, token) => api(`/guest/bookings/${code}/payments`, { token }),
  orderList: (code, token) => api(`/guest/orders/${code}/payments`, { token }),
  sandboxComplete: (id, token) => api(`/dev/payments/${id}/complete`, {
    method: 'POST', token, body: { success: true },
  }),
};
