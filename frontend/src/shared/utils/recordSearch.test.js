import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesRecordSearch } from './recordSearch.js';

const booking = { bookingCode: 'PZ-ABC123', guestName: 'Nguyễn Đăng Phú', guestPhone: '0901 234 567', courtName: 'Sân 2' };
test('search supports Vietnamese without accents, case and multiple terms across fields', () => {
  assert.equal(matchesRecordSearch(booking, '  NGUYEN   dang phu  '), true);
  assert.equal(matchesRecordSearch(booking, 'phu san 2'), true);
  assert.equal(matchesRecordSearch(booking, 'pz-abc'), true);
  assert.equal(matchesRecordSearch(booking, 'khach khac'), false);
});
test('search handles formatted phone numbers and order codes', () => {
  assert.equal(matchesRecordSearch(booking, '0901234567'), true);
  assert.equal(matchesRecordSearch(booking, '0901-234-567'), true);
  assert.equal(matchesRecordSearch(booking, '999999'), false);
  assert.equal(matchesRecordSearch({ orderCode: 'DH-XYZ789' }, 'dh-xyz'), true);
});
test('empty search retains records and missing optional fields are safe', () => {
  assert.equal(matchesRecordSearch({}, '   '), true);
  assert.equal(matchesRecordSearch({ guestName: null }, 'null'), false);
  assert.equal(matchesRecordSearch({}, 'undefined'), false);
});
