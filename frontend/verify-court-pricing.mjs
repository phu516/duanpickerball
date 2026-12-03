import assert from 'node:assert/strict';
import { courtQuote } from './src/features/bookings/courtPricing.js';
const rules = Array.from({ length: 7 }, (_, index) => [
  { dayOfWeek: index + 1, startTime: '06:00:00', endTime: '16:00:00', hourlyPrice: 120000, validFrom: '2026-01-01' },
  { dayOfWeek: index + 1, startTime: '16:00:00', endTime: '23:00:00', hourlyPrice: 150000, validFrom: '2026-01-01' },
]).flat();
const court = { priceRules: rules, slotMinutes: 30, minimumMinutes: 60, depositPercent: 30, depositOverrideAmount: 0 };
const quote = (from, to, changes = {}, date = '2026-12-04') => courtQuote({ ...court, ...changes }, date, from, to);
assert.equal(quote('22:00', '23:00').totalAmount, 150000);
assert.equal(quote('22:00', '23:00').depositRequired, 45000);
assert.equal(quote('14:00', '16:00').totalAmount, 240000);
assert.equal(quote('16:00', '18:00').totalAmount, 300000);
assert.equal(quote('21:00', '23:00').depositRequired, 90000);
assert.equal(quote('15:00', '17:00').totalAmount, 270000);
assert.equal(quote('16:00', '18:00', { depositPercent: 50 }).depositRequired, 150000);
assert.equal(quote('16:00', '18:00', { depositOverrideAmount: 2000 }).depositRequired, 2000);
assert.equal(quote('16:00', '18:00', { depositOverrideAmount: 999999 }).depositRequired, 300000);
const mondayOnly = { priceRules: rules.filter(rule => rule.dayOfWeek === 1) };
assert.equal(quote('16:00', '18:00', mondayOnly, '2026-12-07').totalAmount, 300000);
assert.equal(quote('16:00', '18:00', mondayOnly), null);
assert.equal(quote('16:00', '18:00', { priceRules: rules.map(rule => ({ ...rule, validFrom: '2026-12-05' })) }), null);
assert.equal(quote('16:00', '18:00', { priceRules: rules.map(rule => ({ ...rule, validTo: '2026-12-03' })) }), null);
assert.equal(quote('16:00', '18:00', { priceRules: [...rules, rules[9]] }), null);
assert.equal(quote('16:00', '16:30'), null);
assert.equal(quote('16:15', '18:15'), null);
assert.equal(quote('16:00', '18:00', { priceRules: undefined }), null);
console.log('PASS: morning/evening prices, boundaries, weekdays, effective dates, overlap detection and deposit policy.');
