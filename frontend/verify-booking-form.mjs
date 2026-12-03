import assert from 'node:assert/strict';
import { build } from 'esbuild';
const effects = [];
globalThis.__bookingEffects = effects;
const result = await build({
  entryPoints: ['src/features/bookings/pages/BookingFormPage.jsx'], bundle: true,
  write: false, format: 'iife', globalName: 'BookingForm', jsx: 'automatic',
  loader: { '.css': 'empty' },
  plugins: [{ name: 'booking-runtime-fixtures', setup(builder) {
    builder.onResolve({ filter: /^react\/jsx-runtime$/ }, () => ({ path: 'jsx', namespace: 'fixture' }));
    builder.onResolve({ filter: /^react$/ }, () => ({ path: 'hooks', namespace: 'fixture' }));
    builder.onResolve({ filter: /PlayerAuthContext$/ }, () => ({ path: 'auth', namespace: 'fixture' }));
    builder.onResolve({ filter: /guestBookingApi$/ }, () => ({ path: 'api', namespace: 'fixture' }));
    builder.onResolve({ filter: /DateTimePicker$/ }, () => ({ path: 'date', namespace: 'fixture' }));
    builder.onResolve({ filter: /apiClient$/ }, () => { throw new Error('Booking form must not fetch admin pricing/settings'); });
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({ contents: ({
      jsx: `export const jsx = (type, props) => ({ type: typeof type === 'string' ? type : 'component', props }); export const jsxs = jsx;`,
      hooks: `export const useState = init => [typeof init === 'function' ? init() : init, () => {}]; export const useMemo = fn => fn(); export const useRef = value => ({ current: value }); export const useEffect = fn => globalThis.__bookingEffects.push(fn);`,
      auth: `export const usePlayerAuth = () => ({ user: { fullName: 'Player', phone: '0901234567' } });`,
      api: `export const guestBookingApi = { availability: async () => [], quote: async () => ({ totalAmount: 240000, depositRequired: 72000, segments: [{ hourlyPrice: 120000 }] }) };`,
      date: `export default function DateTimePicker() { return null; }`,
    })[path], loader: 'js' }));
  } }],
});
const Component = new Function(result.outputFiles[0].text + '; return BookingForm.default;')();
const tree = Component({ court: { id: 1, name: 'Sân 1', startingPrice: 120000 }, initialDate: '2099-01-01', calendar: { date: '2099-01-01', slots: [] } });
const text = JSON.stringify(tree);
assert.ok(text.includes('Tổng tiền sân'));
assert.ok(text.includes('240.000'));
assert.ok(text.includes('72.000'));
for (const effect of effects) effect();
await new Promise(resolve => setImmediate(resolve));
console.log('PASS: booking form renders prices immediately and mount effects run without exceptions.');
delete globalThis.__bookingEffects;
