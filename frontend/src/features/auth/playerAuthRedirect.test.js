import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithEsbuild } from 'vite';

async function renderPage(t, user, mode = 'login') {
  const previousLocation = globalThis.location;
  const previousStorage = globalThis.sessionStorage;
  globalThis.location = { hash: '#/login' };
  globalThis.sessionStorage = { getItem: () => null };
  t.after(() => {
    if (previousLocation === undefined) delete globalThis.location; else globalThis.location = previousLocation;
    if (previousStorage === undefined) delete globalThis.sessionStorage; else globalThis.sessionStorage = previousStorage;
  });
  let source = await readFile(new URL('./pages/PlayerAuthPage.jsx', import.meta.url), 'utf8');
  source = source.replace("import './PlayerAuthPage.css';", '')
    .replace("import { usePlayerAuth } from '../PlayerAuthContext';", `const usePlayerAuth = () => ({user: ${user === undefined ? 'undefined' : JSON.stringify(user)}, login: async () => {}});`)
    .replace("import { navigate } from '../../../app/router';", 'const navigate = () => {};')
    .replace("from '../registrationValidation'", `from '${new URL('./registrationValidation.js', import.meta.url)}'`)
    .replace("from 'react'", `from '${import.meta.resolve('react')}'`)
    .replace("from 'lucide-react'", `from '${import.meta.resolve('lucide-react')}'`)
    .replace("from '../../../shared/api/apiClient'", `from '${new URL('../../shared/api/apiClient.js', import.meta.url)}'`);
  const result = await transformWithEsbuild(source, 'PlayerAuthPage.jsx', { loader: 'jsx', jsx: 'automatic' });
  const code = result.code.replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
  const { default: Page } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  return renderToStaticMarkup(React.createElement(Page, { mode }));
}

test('session restoration shows a loading state instead of the login form', async t => {
  const html = await renderPage(t, undefined);
  assert.match(html, /Đang kiểm tra đăng nhập/);
  assert.doesNotMatch(html, /<form/);
});

test('an authenticated player sees a redirect state without another login form', async t => {
  const html = await renderPage(t, { fullName: 'Khách thử' });
  assert.match(html, /Đang chuyển trang/);
  assert.doesNotMatch(html, /<form|Bạn đang đăng nhập với tài khoản/);
});

test('a logged-out player can still log in', async t => {
  const html = await renderPage(t, null);
  assert.match(html, /<form/);
  assert.match(html, /Đăng nhập người chơi/);
});

test('the session redirect does not hide registration', async t => {
  const html = await renderPage(t, { fullName: 'Khách thử' }, 'register');
  assert.match(html, /Tạo tài khoản người chơi/);
  assert.match(html, /<form/);
});
