export function mobileBankOs() {
  if (typeof window === 'undefined') return null;
  const agent = window.navigator.userAgent;
  if (/iPhone|iPod/i.test(agent)) return 'ios';
  if (/Android.*Mobile/i.test(agent) || window.navigator.userAgentData?.mobile && /Android/i.test(agent)) return 'android';
  return null;
}

export function mobileBankCheckoutOs(enabled = import.meta.env?.VITE_ZALOPAY_MOBILE_BANK === 'true') {
  return enabled ? mobileBankOs() : null;
}

export const mobileBankQuery = () => mobileBankCheckoutOs() ? '?mobileBank=true' : '';
