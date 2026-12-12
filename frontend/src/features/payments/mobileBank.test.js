import test from 'node:test';
import assert from 'node:assert/strict';
import { mobileBankOs, mobileBankQuery } from './mobileBank.js';

test('bank app checkout is requested only on iPhone or Android phones', () => {
  const original = globalThis.window;
  try {
    globalThis.window = { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0)' },
      matchMedia: () => ({ matches: true }) };
    assert.equal(mobileBankOs(), null);
    assert.equal(mobileBankQuery(), '');
    globalThis.window.navigator.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';
    assert.equal(mobileBankOs(), 'ios');
    assert.equal(mobileBankQuery(), '?mobileBank=true');
    globalThis.window.navigator.userAgent = 'Mozilla/5.0 (Linux; Android 15; Mobile)';
    assert.equal(mobileBankOs(), 'android');
    globalThis.window.navigator.userAgent = 'Mozilla/5.0 (Linux; Android 15; Tablet)';
    assert.equal(mobileBankOs(), null);
  } finally {
    if (original === undefined) delete globalThis.window;
    else globalThis.window = original;
  }
});
