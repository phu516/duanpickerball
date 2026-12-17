const normalize = value => String(value ?? '').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();

export function matchesRecordSearch(record, query) {
  const keyword = normalize(query);
  if (!keyword) return true;
  // Phone numbers may be pasted with spaces, a country prefix or punctuation.
  if (/^[+\d\s().-]+$/.test(keyword)) {
    const digits = keyword.replace(/\D/g, '');
    if (digits && String(record.guestPhone ?? '').replace(/\D/g, '').includes(digits)) return true;
  }
  const content = normalize([record.bookingCode, record.orderCode, record.guestName,
    record.guestPhone, record.courtName].filter(Boolean).join(' '));
  return keyword.split(/\s+/).every(term => content.includes(term));
}
