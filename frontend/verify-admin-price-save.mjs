import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { localDate } from './src/shared/utils/format.js';
const result = await build({ entryPoints: ['src/features/auth/pages/CourtManagementPanel.jsx'], bundle: true, write: false,
  format: 'iife', globalName: 'Panel', jsx: 'automatic', loader: { '.css': 'empty' }, plugins: [{ name: 'fixtures', setup(b) {
    b.onResolve({ filter: /^(react|react\/jsx-runtime|react-dom|lucide-react)$|apiClient$/ }, args => ({ path: args.path.endsWith('apiClient') ? 'api' : args.path, namespace: 'fixture' }));
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({ loader: 'js', contents: ({
      react: `export const useState = initial => { const i = globalThis.fixture.index++; if (!(i in globalThis.fixture.state)) globalThis.fixture.state[i] = typeof initial === 'function' ? initial() : initial; return [globalThis.fixture.state[i], value => { globalThis.fixture.state[i] = typeof value === 'function' ? value(globalThis.fixture.state[i]) : value; }]; }; export const useMemo = fn => fn(); export const useRef = value => ({ current: value }); export const useEffect = () => {};`,
      'react/jsx-runtime': `export const jsx = (type, props) => ({ type, props }); export const jsxs = jsx; export const Fragment = 'fragment';`,
      'react-dom': `export const createPortal = node => node;`,
      'lucide-react': `export const X = () => null; export const CheckCircle2 = () => null;`,
      api: `export const getCached = () => []; export const prefetchApi = () => {}; export const cachedApi = async () => []; export const api = async (path, request) => { globalThis.fixture.requests.push({ path, request }); if (globalThis.fixture.failure) throw new Error('Không lưu được giá'); return []; };`,
    })[path] }));
  } }] });
const Panel = new Function(result.outputFiles[0].text + '; return Panel.default;')();
globalThis.document = { body: {} };
function find(node, predicate) {
  if (!node || typeof node !== 'object') return null;
  if (predicate(node)) return node;
  for (const child of Object.values(node)) { const match = find(child, predicate); if (match) return match; }
  return null;
}
async function scenario({ failure = false, effectiveFrom = localDate(new Date()) } = {}) {
  const court = { id: 2, name: 'Sân 2', code: 'S02' };
  globalThis.fixture = { index: 0, state: { 0: court, 12: { dayOfWeek: 5, rows: [{ startTime: '06:00', endTime: '23:00', hourlyPrice: '4000' }], effectiveFrom, applyAllDays: false, formError: '' } }, requests: [], failure };
  const tree = Panel({ courts: [court], onChanged: async () => {} });
  const form = find(tree, node => node.props?.className === 'court-price-modal-form');
  assert.ok(form);
  await form.props.onSubmit({ preventDefault() {} });
  return globalThis.fixture;
}
let outcome = await scenario();
assert.equal(outcome.requests.length, 1);
assert.equal(outcome.requests[0].request.body.hourlyPrice, 4000);
assert.equal(outcome.state[12], null, 'Successful save closes editor');
assert.equal(outcome.state[5], 'Đã cập nhật.');
assert.equal(outcome.state[13], false);
outcome = await scenario({ failure: true });
assert.equal(outcome.state[12].formError, 'Không lưu được giá', 'API failure must be shown in price modal');
assert.equal(outcome.state[13], false);
outcome = await scenario({ effectiveFrom: '2000-01-01' });
assert.equal(outcome.requests.length, 0);
assert.ok(outcome.state[12].formError.includes('hôm nay'));
console.log('PASS: save 4000 VND, API failure inside modal, invalid date and loading state.');
delete globalThis.fixture;
delete globalThis.document;
