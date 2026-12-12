import QRCode from 'qrcode';

export const paymentQrKey = payment => ['PAYOS', 'ZALOPAY'].includes(payment?.provider) && payment.status === 'PENDING' && payment.qrCode
  ? JSON.stringify([payment.paymentId, payment.qrCode]) : '';

export function createPaymentQrCache(render, limit = 16) {
  const entries = new Map();
  const keyFor = payment => paymentQrKey(payment)
    && (!payment.expiresAt || new Date(payment.expiresAt).getTime() > Date.now()) ? paymentQrKey(payment) : '';
  return {
    get(payment) { return entries.get(keyFor(payment))?.image || ''; },
    prepare(payment) {
      const key = keyFor(payment);
      if (!key) return Promise.resolve('');
      const existing = entries.get(key);
      if (existing) return existing.promise;
      if (entries.size >= limit) entries.delete(entries.keys().next().value);
      const entry = { image: '', promise: null };
      entry.promise = Promise.resolve().then(() => render(payment.qrCode)).then(image => {
        entry.image = image;
        return image;
      }).catch(error => {
        if (entries.get(key) === entry) entries.delete(key);
        throw error;
      });
      entries.set(key, entry);
      return entry.promise;
    },
  };
}

export const paymentQr = createPaymentQrCache(payload => QRCode.toDataURL(payload, {
  width: 280, margin: 2, errorCorrectionLevel: 'M',
}));
