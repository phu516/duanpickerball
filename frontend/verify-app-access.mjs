import assert from 'node:assert/strict';
import { build } from 'esbuild';
const compiled = await build({ entryPoints: ['src/app/App.jsx'], bundle: true, write: false, format: 'iife', globalName: 'Application', jsx: 'automatic', loader: { '.css': 'empty', '.webp': 'dataurl' }, plugins: [{ name: 'access-fixtures', setup(b) {
  b.onResolve({ filter: /^react$|^react\/jsx-runtime$|^lucide-react$|\/pages\/|MainLayout$|PlayerAuthContext$|\/elo\/EloPage$|^\.\/router$|apiClient$/ }, args => ({
    path: /\/pages\/|MainLayout$|\/elo\/EloPage$/.test(args.path) ? 'page'
      : /apiClient$|PlayerAuthContext$/.test(args.path) ? args.path.split('/').at(-1) : args.path,
    namespace: 'fixture',
  }));
  b.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({ loader: 'js', contents: ({
    react: `export const useState = init => [typeof init === 'function' ? init() : init, () => {}]; export const useEffect = fn => globalThis.access.effects.push(fn); export const useRef = current => ({ current }); export const lazy = () => () => null; export const Suspense = 'suspense';`,
    'lucide-react': `const icon = () => null; export { icon as ArrowDownRight, icon as ArrowRight, icon as CalendarDays, icon as CalendarRange, icon as Clock3, icon as ShoppingBag, icon as Ticket, icon as Trophy, icon as UsersRound };`,
    'react/jsx-runtime': `export const jsx = (type, props) => ({ type, props }); export const jsxs = jsx; export const Fragment = 'fragment';`,
    page: `export default function Page() { return null; }`,
    './router': `export const useRoute = () => globalThis.access.route; export const navigate = path => globalThis.access.redirects.push(path);`,
    PlayerAuthContext: `export const usePlayerAuth = () => ({ user: globalThis.access.user });`,
    apiClient: `export const api = () => Promise.resolve(null); export const apiUrl = p => p; export const cachedApi = () => Promise.resolve(null); export const getCached = () => null; export const prefetchApi = () => {};`,
  })[path] }));
} }] });
const App = new Function(compiled.outputFiles[0].text + '; return Application.default;')();
function render(route, user) {
  globalThis.access = { route, user, effects: [], redirects: [] };
  const tree = App();
  for (const effect of globalThis.access.effects) effect();
  return { tree, redirects: globalThis.access.redirects };
}
let outcome = render('/', null);
assert.equal(outcome.tree.props.children.type.name, 'HomePage');
assert.deepEqual(outcome.redirects, []);
assert.deepEqual(render('/', undefined).redirects, [], 'Home must not wait for session lookup');
assert.deepEqual(render('/products', null).redirects, []);
assert.deepEqual(render('/courts', null).redirects, ['/login?next=%2Fcourts']);
assert.deepEqual(render('/courts', { username: 'player' }).redirects, []);
assert.deepEqual(render('/admin', null).redirects, []);
console.log('PASS: public home/catalog, guest booking redirects to login, signed-in booking stays accessible.');
delete globalThis.access;
