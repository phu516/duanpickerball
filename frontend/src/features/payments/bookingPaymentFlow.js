import { bookingPaymentSuccessKey } from '../../shared/utils/format.js';

export const isConfirmedBooking = booking => ['CONFIRMED', 'ARRIVED', 'CHECKED_IN', 'COMPLETED', 'NO_SHOW'].includes(booking?.status);
const shownKey = code => `${bookingPaymentSuccessKey(code)}.shown`;

export function queuePaymentSuccess(code, payment, storage) {
  if (payment?.status !== 'SUCCEEDED' || storage.getItem(shownKey(code)) === String(payment.paymentId)) return;
  storage.setItem(bookingPaymentSuccessKey(code), String(payment.paymentId));
}

export function consumePaymentSuccess(code, payment, booking, storage) {
  if (!isConfirmedBooking(booking) || payment?.status !== 'SUCCEEDED') return false;
  const id = String(payment.paymentId);
  if (storage.getItem(bookingPaymentSuccessKey(code)) !== id) return false;
  storage.removeItem(bookingPaymentSuccessKey(code));
  if (storage.getItem(shownKey(code)) === id) return false;
  storage.setItem(shownKey(code), id);
  return true;
}

export function createBookingCheckoutLoader({ checkout, getBooking, listPayments, createPayment, getPayment, warmQr = () => {}, now = Date.now }) {
  const seeds = new Map();
  const inflight = new Map();
  const keyFor = (code, token) => JSON.stringify([code, token]);
  const isLive = expiry => new Date(expiry).getTime() > now();
  return {
    remember(booking, token) {
      if (seeds.size >= 16) seeds.delete(seeds.keys().next().value);
      seeds.set(keyFor(booking.bookingCode, token), { booking, at: now() });
    },
    load(code, token, { cancelled = false } = {}) {
      const key = JSON.stringify([code, token, cancelled]);
      if (inflight.has(key)) return inflight.get(key);
      const seedKey = keyFor(code, token);
      const seed = seeds.get(seedKey);
      seeds.delete(seedKey);
      const request = (async () => {
        if (checkout && !cancelled) {
          try {
            const result = await checkout(code, token);
            Promise.resolve(warmQr(result.payment)).catch(() => {});
            return result;
          } catch (error) {
            // Keep working while the frontend and backend deploy separately.
            // Never replay business/authentication failures as another charge.
            if (error.status !== 404 || error.code) throw error;
          }
        }
        const [booking, payments] = await Promise.all([
          seed && now() - seed.at < 30_000 ? seed.booking : getBooking(code, token),
          cancelled ? [] : listPayments(code, token),
        ]);
        if (cancelled || booking.status !== 'HOLD' || !isLive(booking.holdExpiresAt)) return { booking, payment: null };
        const deposits = payments.filter(item => item.purpose === 'DEPOSIT');
        // Never create another charge when a deposit has been received or needs review.
        let payment = deposits.find(item => item.status === 'REVIEW_REQUIRED')
          ?? deposits.find(item => item.status === 'SUCCEEDED')
          ?? deposits.find(item => item.status === 'PENDING' && (!item.expiresAt || isLive(item.expiresAt)));
        if (!payment) payment = await createPayment(code, token);
        else if (payment.status === 'PENDING' && payment.provider === 'PAYOS' && !payment.qrCode) {
          payment = await getPayment(code, token, payment.paymentId);
        }
        // Start rendering before React mounts the panel; do not delay checkout for it.
        Promise.resolve(warmQr(payment)).catch(() => {});
        return { booking, payment };
      })();
      inflight.set(key, request);
      request.finally(() => { if (inflight.get(key) === request) inflight.delete(key); }).catch(() => {});
      return request;
    },
  };
}
