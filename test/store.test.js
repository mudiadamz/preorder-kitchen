// Two pages of the app over one phone, and a phone that is full.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openMemory, wayToInstall } from '../src/phone.js';
import { ChangedElsewhere, openStore } from '../src/store.js';
import { phoneStorage } from './phone-storage.js';

afterEach(() => {
  delete globalThis.indexedDB;
});

const order = (id) => ({ id, buyer: `Buyer ${id}` });

test('a page never writes over what another one wrote, and knows that it is behind', async () => {
  globalThis.indexedDB = phoneStorage();
  const first = await openStore();
  const second = await openStore();
  await first.write({ orders: [order('a')] });
  await first.write({ orders: [order('a'), order('b')] });
  assert.equal(await first.isBehind(), false);
  assert.equal(await second.isBehind(), true);
  await assert.rejects(second.write({ orders: [] }), ChangedElsewhere);
  await assert.rejects(second.write({ settings: { people: 2 } }), ChangedElsewhere); // no other store either: they belong together
  const kept = await first.read();
  assert.deepEqual([kept.orders, kept.settings], [[order('a'), order('b')], undefined]);
  assert.equal(await second.isBehind(), true);

  const again = await openStore();
  assert.equal(await again.isBehind(), false);
  await again.write({ orders: [order('c')] });
  assert.equal(await first.isBehind(), true);
});

test('a restore counts as a write, and what it set aside stays', async () => {
  globalThis.indexedDB = phoneStorage();
  const first = await openStore();
  const second = await openStore();
  const aside = { at: 5, stores: {} };
  await first.write({ orders: [order('a')], beforeRestore: aside });
  await first.write({ orders: [order('b')] });
  assert.deepEqual(await first.aside(), aside);
  await assert.rejects(second.write({ beforeRestore: undefined }), ChangedElsewhere);
  assert.deepEqual(await first.aside(), aside);
});

test('the writes of one page follow each other, whatever store they are for', async () => {
  globalThis.indexedDB = phoneStorage();
  const store = await openStore();
  await store.write({ orders: [order('a')] });
  await store.write({ settings: { people: 1 } });
  assert.equal(await store.isBehind(), false);
});

test('a full phone keeps what it had, says why, and takes the same write once there is room', async () => {
  const phone = phoneStorage();
  globalThis.indexedDB = phone;
  const store = await openStore();
  await store.write({ orders: [order('a')] });
  phone.isFull = true;
  await assert.rejects(store.write({ orders: [] }), { name: 'QuotaExceededError' });
  assert.deepEqual((await store.read()).orders, [order('a')]);
  assert.equal(await store.isBehind(), false);
  phone.isFull = false;
  await store.write({ orders: [order('b')] });
  assert.deepEqual((await store.read()).orders, [order('b')]);
});

test('a record that cannot be stored leaves everything as it was, and the next write works', async () => {
  globalThis.indexedDB = phoneStorage();
  const store = await openStore();
  await store.write({ orders: [order('a')] });
  await assert.rejects(store.write({ orders: [{ id: 'x', note: () => {} }] }), { name: 'DataCloneError' });
  assert.deepEqual((await store.read()).orders, [order('a')]);
  await store.write({ orders: [order('b')] });
  assert.equal(await store.isBehind(), false);
});

test('who is invited to install, and how', () => {
  const on = (userAgent, { standalone, isStandalone = false, maxTouchPoints = 5 } = {}) => {
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent, standalone, maxTouchPoints }, configurable: true });
    globalThis.matchMedia = () => ({ matches: isStandalone });
  };
  const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    on('Android');
    assert.deepEqual([wayToInstall(null), wayToInstall({})], [null, 'ask']);
    on('Android', { isStandalone: true });
    assert.equal(wayToInstall({}), null);
    on('iPhone');
    assert.equal(wayToInstall(null), 'steps');
    on('iPhone', { standalone: true });
    assert.equal(wayToInstall(null), null);
    on('Macintosh', { maxTouchPoints: 0 });
    assert.equal(wayToInstall(null), null);
  } finally {
    if (own) Object.defineProperty(globalThis, 'navigator', own);
    delete globalThis.matchMedia;
  }
});

test('she is invited once, also after a new visit, and a phone without storage does no harm', () => {
  const kept = new Map();
  const storage = () => ({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) });
  const memory = openMemory(storage);
  assert.equal(memory.isSeen(), false);
  memory.see();
  assert.equal(memory.isSeen(), true);
  assert.equal(openMemory(storage).isSeen(), true);
  const refused = openMemory(() => { throw new Error('refused'); });
  refused.see();
  assert.equal(refused.isSeen(), true);
});
