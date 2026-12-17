export const noticeLabels = { bookings: 'Phiếu sân', orders: 'Đơn hàng', loans: 'Phiếu mượn' };
export const noticeKey = item => `${item.kind}:${item.id}:${item.version}`;
export function noticeCounts(items) {
  return Object.fromEntries(Object.keys(noticeLabels).map(kind => [kind, new Set(items.filter(item => item.kind === kind).map(item => item.groupId)).size]));
}
export function newlyArrived(previous, incoming) {
  const old = new Set(previous.map(noticeKey));
  return incoming.filter(item => !old.has(noticeKey(item)));
}
