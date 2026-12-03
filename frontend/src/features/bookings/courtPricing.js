// Uses the same dated, weekday-specific rules and slot rounding as the backend.
export function courtQuote(court, date, from, to) {
  const minutes = time => {
    if (!/^\d{2}:\d{2}(?::\d{2})?$/.test(time || '')) return NaN;
    const [hour, minute] = time.split(':').map(Number);
    return hour * 60 + minute;
  };
  const start = minutes(from), end = minutes(to);
  const slot = Number(court.slotMinutes), minimum = Number(court.minimumMinutes);
  if (!date || !Array.isArray(court.priceRules) || !(slot > 0) || !(minimum > 0)
      || !Number.isFinite(start) || !Number.isFinite(end) || end - start < minimum
      || start % slot || end % slot || start < 360 || end > 1380) return null;
  const day = new Date(`${date}T12:00:00+07:00`).getUTCDay() || 7;
  const segments = [];
  let totalCents = 0;
  for (let time = start; time < end; time += slot) {
    const matches = court.priceRules.filter(rule => rule.dayOfWeek === day
      && rule.validFrom <= date && (!rule.validTo || date <= rule.validTo)
      && minutes(rule.startTime) <= time && time < minutes(rule.endTime));
    if (matches.length !== 1) return null;
    const hourlyPrice = Number(matches[0].hourlyPrice);
    if (!Number.isFinite(hourlyPrice) || hourlyPrice < 0) return null;
    const amountCents = Math.round(hourlyPrice * 100 * slot / 60);
    totalCents += amountCents;
    segments.push({ hourlyPrice, amount: amountCents / 100 });
  }
  const totalAmount = totalCents / 100;
  const depositPercent = Number(court.depositPercent);
  if (!Number.isFinite(depositPercent)) return null;
  const override = Number(court.depositOverrideAmount);
  return { segments, totalAmount, depositRequired: override > 0
    ? Math.min(override, totalAmount) : Math.round(totalAmount * depositPercent / 100) };
}

export function rateLabel(quote, money) {
  if (!quote) return 'Chưa có giá cho khung giờ này';
  const rates = [...new Set(quote.segments.map(segment => Number(segment.hourlyPrice)))];
  return rates.length === 1 ? `${money(rates[0])} / giờ`
    : `${money(Math.min(...rates))} – ${money(Math.max(...rates))} / giờ`;
}
