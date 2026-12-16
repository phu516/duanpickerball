import test from 'node:test';
import assert from 'node:assert/strict';
import { mobileBankOs, mobileBankCheckoutOs, mobileBankQuery } from './mobileBank.js';

test('iPhone and Android use QR by default and support opt-in bank app checkout', () => {
  const original = globalThis.window;
  try {
    globalThis.window = { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0)' },
      matchMedia: () => ({ matches: true }) };
    assert.equal(mobileBankOs(), null);
    assert.equal(mobileBankQuery(), '');
    globalThis.window.navigator.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';
    assert.equal(mobileBankOs(), 'ios');
    assert.equal(mobileBankCheckoutOs(true), 'ios');
    assert.equal(mobileBankQuery(), '');
    globalThis.window.navigator.userAgent = 'Mozilla/5.0 (Linux; Android 15; Mobile)';
    assert.equal(mobileBankOs(), 'android');
    assert.equal(mobileBankCheckoutOs(true), 'android');
    assert.equal(mobileBankQuery(), '');
    globalThis.window.navigator.userAgent = 'Mozilla/5.0 (Linux; Android 15; Tablet)';
    assert.equal(mobileBankOs(), null);
    assert.equal(mobileBankCheckoutOs(true), null);
  } finally {
    if (original === undefined) delete globalThis.window;
    else globalThis.window = original;
  }
});
