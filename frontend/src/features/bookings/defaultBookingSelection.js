// Booking hours follow the court's Vietnam time zone, independent of browser locale.
export function defaultBookingSelection(now = Date.now(), requestedDate) {
  const instant = new Date(now).getTime();
  const vietnam = new Date(instant + 7 * 60 * 60 * 1000);
  const today = vietnam.toISOString().slice(0, 10);
  let date = requestedDate && requestedDate > today ? requestedDate : today;
  const opening = 6 * 60;
  const duration = 120;
  const closing = 23 * 60;
  // Strictly later than now, including seconds at an exact half-hour boundary.
  let start = date === today
    ? Math.max(opening, (Math.floor((vietnam.getUTCHours() * 60 + vietnam.getUTCMinutes()) / 30) + 1) * 30)
    : opening;
  if (start + duration > closing) {
    date = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    start = opening;
  }
  const time = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return { date, from: time(start), to: time(start + duration) };
}
