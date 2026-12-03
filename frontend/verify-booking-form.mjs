import assert from 'node:assert/strict';
import { build } from 'esbuild';
const effects = [];
const created = [];
const stored = [];
const routes = [];
globalThis.__bookingCreated = created;
globalThis.__bookingRoutes = routes;
globalThis.sessionStorage = { setItem: (...args) => stored.push(args) };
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
    builder.onResolve({ filter: /app\/router$/ }, () => ({ path: 'router', namespace: 'fixture' }));
    builder.onResolve({ filter: /apiClient$/ }, () => { throw new Error('Booking form must not fetch admin pricing/settings'); });
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({ contents: ({
      jsx: `export const jsx = (type, props) => ({ type: typeof type === 'string' ? type : 'component', props }); export const jsxs = jsx;`,
      hooks: `export const useState = init => [typeof init === 'function' ? init() : init, () => {}]; export const useMemo = fn => fn(); export const useRef = value => ({ current: value }); export const useEffect = fn => globalThis.__bookingEffects.push(fn);`,
      auth: `export const usePlayerAuth = () => ({ user: { fullName: 'Player', phone: '0901234567' } });`,
      api: `export const guestBookingApi = { availability: async () => [], quote: () => new Promise(() => {}), create: async request => { globalThis.__bookingCreated.push(request); return { bookingCode: 'TEST1', guestAccessToken: 'test-token' }; } };`,
      router: `export const navigate = path => globalThis.__bookingRoutes.push(path);`,
      date: `export default function DateTimePicker() { return null; }`,
    })[path], loader: 'js' }));
  } }],
});
const Component = new Function(result.outputFiles[0].text + '; return BookingForm.default;')();
const court = { id: 1, name: 'Sân 1', slotMinutes: 30, minimumMinutes: 120, depositPercent: 30,
  priceRules: Array.from({ length: 7 }, (_, index) => ({ dayOfWeek: index + 1, startTime: '06:00:00', endTime: '23:00:00', hourlyPrice: 120000, validFrom: '2026-01-01' })) };
const tree = Component({ court, initialDate: '2099-01-01', initialFrom: '17:00', initialTo: '19:00', calendar: { date: '2099-01-01', slots: [] } });
const text = JSON.stringify(tree);
assert.ok(text.includes('Tổng tiền sân'));
assert.ok(text.includes('240.000'));
assert.ok(text.includes('72.000'));
for (const effect of effects) effect();
await new Promise(resolve => setImmediate(resolve));
function find(node, predicate) {
  if (!node || typeof node !== 'object') return null;
  if (predicate(node)) return node;
  for (const child of Object.values(node)) {
    const match = find(child, predicate);
    if (match) return match;
  }
  return null;
}
const button = find(tree, node => node.type === 'button' && node.props.className === 'btn primary');
assert.equal(Boolean(button.props.disabled), false, 'Payment button must work before quote arrives');
const form = find(tree, node => node.type === 'form');
await form.props.onSubmit({ preventDefault() {} });
assert.equal(created.length, 1);
assert.equal(created[0].courtId, 1);
assert.ok(!('totalAmount' in created[0]), 'Server must determine final price');
assert.deepEqual(routes, ['/booking-payments/TEST1']);
assert.deepEqual(stored, [['picklezone.booking.TEST1', 'test-token']]);
const occupiedTree = Component({ court, initialDate: '2099-01-01', initialFrom: '17:00', initialTo: '19:00', calendar: { date: '2099-01-01', slots: [{ courtId: 1, startAt: '2099-01-01T17:00:00+07:00', endAt: '2099-01-01T19:00:00+07:00' }] } });
assert.equal(find(occupiedTree, node => node.type === 'button' && node.props.className === 'btn primary').props.disabled, true);
await find(occupiedTree, node => node.type === 'form').props.onSubmit({ preventDefault() {} });
assert.equal(created.length, 1, 'Occupied court must not be submitted');
console.log('PASS: prices render, pending quote allows submission and payment navigation, occupied court stays blocked.');
delete globalThis.__bookingEffects;
delete globalThis.__bookingCreated;
delete globalThis.__bookingRoutes;
delete globalThis.sessionStorage;
