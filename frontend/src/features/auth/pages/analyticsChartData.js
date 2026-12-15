export function chartScale(values, fractional = false) {
  const max = Math.max(0, ...values.map(Number).filter(Number.isFinite));
  const rough = (max || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const multiple = [1, 2, 2.5, 5, 10].find(value => value * power >= rough);
  const step = fractional ? multiple * power : Math.max(1, Math.ceil(multiple * power));
  const top = Math.max(step, Math.ceil(max / step) * step);
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, index) => Number((index * step).toPrecision(12))) };
}

export const chartNumber = value => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value);
export const shortNumber = value => new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
