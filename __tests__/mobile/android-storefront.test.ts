import assert from 'node:assert/strict';
import test from 'node:test';
import { androidContext } from '../../lib/android-storefront';

test('the installed store keeps its own tab context across shopping and checkout', () => {
  const base = 'https://www.neejee.com';
  const location = { href: base };
  const tab = new Map<string, string>();
  const storage = { setItem: (key: string, value: string) => tab.set(key, value), getItem: (key: string) => tab.get(key) };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location } });
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage });
  try {
    assert.equal(androidContext(), null);
    location.href = base + '/?source=neejee-android';
    assert.equal(androidContext(), 'storefront');
    location.href = base + '/products/saree';
    assert.equal(androidContext(), 'storefront');
    location.href = base + '/checkout';
    assert.equal(androidContext(), 'storefront');
    tab.clear();
    location.href = base + '/checkout?njContext=checkout-browser';
    assert.equal(androidContext(), 'checkout-browser');
    location.href = base + '/payment?order=test';
    assert.equal(androidContext(), 'checkout-browser');
    tab.clear();
    location.href = base + '/?source=pwa';
    assert.equal(androidContext(), null);
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'sessionStorage');
  }
});
