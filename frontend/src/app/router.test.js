import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = (await readFile(new URL('./router.jsx', import.meta.url), 'utf8'))
  .replace("from 'react'", `from '${import.meta.resolve('react')}'`);
const { navigate, currentRoute } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

function browser(t, href) {
  const previous = { window: globalThis.window, location: globalThis.location };
  const location = new URL(href);
  const window = new EventTarget();
  const replacements = [];
  let scrolls = 0;
  window.history = { state: { test: true }, replaceState(state, title, url) {
    replacements.push({ state, url }); location.href = url;
  } };
  window.scrollTo = () => { scrolls++; };
  Object.assign(globalThis, { window, location });
  t.after(() => {
    for (const key of ['window', 'location']) {
      if (previous[key] === undefined) delete globalThis[key]; else globalThis[key] = previous[key];
    }
  });
  return { window, location, replacements, scrolls: () => scrolls };
}

test('login redirect replaces the current URL and immediately notifies the hash router', t => {
  const env = browser(t, 'https://example.test/#/login?next=%2Fcourts');
  let route;
  env.window.addEventListener('hashchange', () => { route = currentRoute(); });
  navigate('/courts', { replace: true });
  assert.equal(route, '/courts');
  assert.equal(env.replacements.length, 1);
  assert.deepEqual(env.replacements[0].state, { test: true });
  assert.equal(env.location.hash, '#/courts');
  assert.equal(env.scrolls(), 1);
});

test('normal navigation retains the existing hash navigation behavior', t => {
  const env = browser(t, 'https://example.test/#/');
  navigate('/products');
  assert.equal(env.location.hash, '#/products');
  assert.equal(env.replacements.length, 0);
});

test('resynchronizing a route preserves payment return links without a hash', t => {
  browser(t, 'https://example.test/?paymentType=booking&resourceCode=PZ123');
  assert.equal(currentRoute(), '/bookings/PZ123');
  globalThis.location.href = 'https://example.test/?paymentType=order&resourceCode=DH123';
  assert.equal(currentRoute(), '/orders/DH123');
  globalThis.location.hash = '/courts';
  assert.equal(currentRoute(), '/courts');
});
