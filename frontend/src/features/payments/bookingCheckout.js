import { guestBookingApi } from '../bookings/api/guestBookingApi';
import { paymentApi } from './api/paymentApi';
import { createBookingCheckoutLoader } from './bookingPaymentFlow';
import { paymentQr } from './paymentQr';
import { mobileBankOs } from './mobileBank';

export const bookingCheckout = createBookingCheckoutLoader({
  checkout: paymentApi.bookingCheckout,
  getBooking: guestBookingApi.detail,
  listPayments: paymentApi.bookingList,
  createPayment: (code, token) => paymentApi.booking(code, token, 'DEPOSIT'),
  getPayment: paymentApi.bookingDetail,
  warmQr: payment => mobileBankOs() ? Promise.resolve('') : paymentQr.prepare(payment),
});
