const ready = new Map();

// This endpoint only reads checkout information. Never reuse this retry for creating orders/payments.
export async function loadCheckoutContext(load, proofs) {
  try { return await load(proofs); }
  catch (error) {
    if (error.code !== 'NETWORK_ERROR' && ![500, 502, 503, 504].includes(error.status)) throw error;
    return load(proofs);
  }
}

export function rememberOrderCheckout(checkout) {
  ready.set(checkout.order.orderCode, checkout);
  if (ready.size > 8) ready.delete(ready.keys().next().value);
}
export function getOrderCheckout(code) { return ready.get(code); }
export function clearOrderCheckout(code) { ready.delete(code); }

export function bookingProofs(storage) {
  const proofs = [];
  for (let index = storage.length - 1; index >= 0 && proofs.length < 50; index--) {
    const key = storage.key(index);
    if (/^picklezone\.booking\.PZ[A-Z0-9]+$/.test(key)) {
      const token = storage.getItem(key);
      if (token) proofs.push({ code: key.slice('picklezone.booking.'.length), token });
    }
  }
  return proofs;
}

export function checkoutRequest(form, mode, storage) {
  const method = mode === 'home' ? 'HOME_DELIVERY' : form.bookingCode && form.bookingCode !== 'PICKUP' ? 'COURT_DELIVERY' : 'STORE_PICKUP';
  return { name: form.name.trim(), phone: form.phone.trim(), email: form.email || null,
    fulfillmentMethod: method, deliveryAddress: mode === 'home' ? form.deliveryAddress.trim() : null,
    bookingCode: method === 'COURT_DELIVERY' ? form.bookingCode : null,
    bookingToken: method === 'COURT_DELIVERY' ? storage.getItem(`picklezone.booking.${form.bookingCode}`) : null };
}
