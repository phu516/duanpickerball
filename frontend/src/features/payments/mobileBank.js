export function mobileBankOs() {
  if (typeof window === 'undefined') return null;
  const agent = window.navigator.userAgent;
  if (/iPhone|iPod/i.test(agent)) return 'ios';
  if (/Android.*Mobile/i.test(agent) || window.navigator.userAgentData?.mobile && /Android/i.test(agent)) return 'android';
  return null;
}

export const mobileBankQuery = () => mobileBankOs() ? '?mobileBank=true' : '';
