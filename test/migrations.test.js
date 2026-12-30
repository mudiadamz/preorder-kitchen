// The file was saved by the app as it was at the end of Parts 3, and is never made again or edited: whatever the app
// becomes, a kitchen that was kept then has to open in it with the same orders, menus and money.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, mock, test } from 'node:test';
import { asideFor, backupOf, countsOf, readBackup } from '../src/backup.js';
import { exampleSettings, plainMenu } from '../src/examples.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { DATA_VERSION, STEPS, migrate, printOf } from '../src/migrations.js';
import { newOrder, paidOf, totalOf } from '../src/orders.js';
import { newPackage } from '../src/packages.js';
import { checkPlan } from '../src/plan-checker.js';
import { activeOrders } from '../src/planner.js';
import { begunLoads, clashingOrders, isComplete } from '../src/progress.js';
import { LISTS, OutOfReach, SINGLES, emptyStores, openStore } from '../src/store.js';
import { MON8 } from './helpers.js';
import { phoneStorage } from './phone-storage.js';

const PARTS_3 = readFileSync(new URL('fixtures/backup-parts-3.json', import.meta.url), 'utf8');
const oldFile = () => JSON.parse(PARTS_3);
const moneyOf = ({ orders }) => orders.map((order) => [order.buyer, order.status, totalOf(order), paidOf(order)]);

afterEach(() => {
  delete globalThis.indexedDB;
  mock.restoreAll();
});

// Two changes as they may come: a field that every order gets, and hours that move from the settings to each menu.
const addTag = (stores) => ({ ...stores, orders: stores.orders.map((order) => ({ ...order, tag: `no ${order.no}` })) });
const moveTidying = ({ settings: { tidyMinutes, ...settings }, ...stores }) => ({ ...stores, settings, menus: stores.menus.map((menu) => ({ ...menu, tidyMinutes })) });

function assertParts3(stores) {
  assert.deepEqual(countsOf(stores), { orders: 8, menus: 6 });
  assert.equal(stores.menus.length, 7); // one is hidden
  assert.deepEqual(moneyOf(stores), [
    ['Bu Wati', 'done', 210000, 210000],
    ['Rina', 'confirmed', 410000, 200000],
    ['Dewi', 'confirmed', 160000, 160000],
    ['Kak Sari', 'confirmed', 585000, 300000],
    ['Pak Budi', 'waiting', 315000, 0],
    ['Maya', 'waiting', 160000, 0],
    ['=1+1 "Ani" 🍪', 'confirmed', 45000, 0],
    ['Tono', 'cancelled', 300000, 0],
  ]);
}

test('the backup of Parts 3 opens with the same orders, menus and money', () => {
  const { stores, problem } = readBackup(PARTS_3);
  assert.equal(problem, undefined);
  assertParts3(stores);
  const [nastar] = stores.menus;
  assert.deepEqual(nastar.variants.map(({ name, price, factor }) => [name, price, factor]), [['500 g', 80000, 1], ['250 g', 45000, 0.5]]);
  const box = stores.menus.find((menu) => menu.kind === 'package');
  assert.deepEqual(box.goods.map(({ name, units }) => [name, units]), [['Kotak hampers', 1], ['Pita', 2]]);
  assert.equal(box.parts.length, 2);
  assert.deepEqual(stores.tools.map(({ kind, trays }) => [kind, trays]), [['oven', 2], ['steamer', 2]]);
  assert.deepEqual(Object.keys(stores.settings.days), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.equal(stores.settings.week[6].open, false);
});

test('its schedule still stands, with the work that had begun', () => {
  const { stores } = readBackup(PARTS_3);
  const now = stores.plan.madeAt;
  const begun = begunLoads(stores.plan, stores.orders, now);
  assert.equal(begun.length, 3);
  assert.equal(clashingOrders(stores, now).size, 0);
  const plan = { ...stores.plan, failed: [], usedReady: [] };
  assert.deepEqual(checkPlan({ data: openKitchen(stores).data, orders: activeOrders(stores.orders, now), now, plan, begun }), []);
  // Another way to count what a schedule was made with would only have it made again; today there is none.
  if (DATA_VERSION === 1) assert.ok(isComplete(stores));
});

// Fails when a field was added without a step: add the step, do not touch the file.
test('old data has every field that new data starts with', () => {
  const { stores } = readBackup(PARTS_3);
  const lacks = (records, fresh) => records.flatMap((record) => Object.keys(fresh).filter((name) => !(name in record)));
  const isBox = (menu) => menu.kind === 'package';
  const settings = exampleSettings();
  assert.deepEqual(lacks([stores.settings], settings), []);
  assert.deepEqual(lacks(stores.settings.week, settings.week[0]), []);
  assert.deepEqual(lacks(stores.menus.filter((menu) => !isBox(menu)), plainMenu), []);
  assert.deepEqual(lacks(stores.menus.filter(isBox), newPackage(stores.menus, () => 'new')), []);
  assert.deepEqual(lacks(stores.orders, newOrder({})), []);
  const file = oldFile();
  assert.deepEqual([...LISTS, ...SINGLES].filter((name) => !(name in migrate(file.stores, file.version))), []);
});

test('data goes only through the steps it has not gone through, in their order', () => {
  const steps = ['b', 'c', 'd'].map((letter) => (stores) => ({ ...stores, settings: { path: stores.settings.path + letter } }));
  const pathFrom = (version) => migrate({ settings: { path: '' } }, version, steps).settings.path;
  assert.deepEqual([0, 1, 2, 3, 4].map(pathFrom), ['bcd', 'bcd', 'cd', 'd', '']);
  assert.deepEqual(migrate(emptyStores(), 1, steps), emptyStores());
});

test('an old file is brought up to date before it is looked at, and one that breaks a step is refused', () => {
  const { stores } = readBackup(PARTS_3, [...STEPS, addTag]);
  assertParts3(stores);
  assert.deepEqual(stores.orders.map((order) => order.tag), stores.orders.map((order) => `no ${order.no}`));
  const steps = [...STEPS, (all) => ({ ...all, orders: all.orders.map((order) => ({ ...order, note: order.note.trim() })) })];
  assert.equal(readBackup(PARTS_3, steps).problem, undefined);
  const file = oldFile();
  file.stores.orders[0].note = null;
  assert.equal(readBackup(JSON.stringify(file), steps).problem, 'broken');
  delete file.stores;
  assert.equal(readBackup(JSON.stringify(file), steps).problem, 'broken');
  assert.equal(readBackup(JSON.stringify({ ...oldFile(), version: DATA_VERSION + 2 }), steps).problem, 'newer');
});

/** A phone on which the app of today kept these stores. */
async function phoneWith(stores, aside) {
  globalThis.indexedDB = phoneStorage();
  const store = await openStore();
  await store.write({ ...stores, beforeRestore: aside });
  return store;
}

test('a phone with old data opens in a newer app: all of it is there, in her order, and only once changed', async () => {
  const { stores } = readBackup(PARTS_3);
  await phoneWith(stores);
  const steps = [...STEPS, addTag, moveTidying];
  for (let visit = 0; visit < 2; visit++) {
    const store = await openStore({ steps });
    assert.ok(store.kept);
    const now = await store.read();
    assertParts3(now);
    assert.deepEqual(now.menus.map((menu) => menu.id), stores.menus.map((menu) => menu.id));
    assert.equal(now.orders[1].tag, 'no 2');
    assert.ok(now.menus.every((menu) => menu.tidyMinutes === 30) && !('tidyMinutes' in now.settings));
    assert.deepEqual(now.plan, stores.plan);
  }
});

// Not a backup: the records themselves, as the first version that was online left them on a phone. Never made again either.
test('the phone of a seller who tried the first online version opens as she left it, and she can go on', async () => {
  const { version, stores } = JSON.parse(readFileSync(new URL('fixtures/phone-parts-3.json', import.meta.url), 'utf8'));
  const phone = phoneStorage();
  phone.databases.set('preorder-kitchen', { version, stores: new Map(Object.entries(stores).map(([name, { keyPath, records }]) => [name, { keyPath, records: new Map(records) }])) });
  globalThis.indexedDB = phone;
  const store = await openStore();
  assert.ok(store.kept);
  const now = await store.read();
  const mine = now.orders.find((order) => !order.isExample);
  assert.deepEqual([now.orders.length, mine.buyer, mine.pickDate, mine.items[0].units, totalOf(mine)], [4, 'Ibu Tester', '2026-12-31', 3, 225000]);
  assert.equal(now.menus.find((menu) => menu.name === 'Brownies').price, 77000);
  assert.equal(clashingOrders(now, MON8).size, 0);
  assert.equal(await store.isBehind(), false); // that version did not count its writes yet
  await store.write({ orders: [...now.orders, { ...mine, id: 'next', buyer: 'Rina' }] });
  assert.deepEqual((await (await openStore()).read()).orders, [...now.orders, { ...mine, id: 'next', buyer: 'Rina' }]);
});

test('data that was set aside goes along, and trying another file still does not cost her the first', async () => {
  const mine = filled('example', MON8);
  const { stores: file } = readBackup(PARTS_3);
  await phoneWith(file, asideFor(file, mine, undefined, MON8));
  const steps = [...STEPS, addTag];
  const store = await openStore({ steps });
  const aside = await store.aside();
  assert.equal(aside.at, MON8);
  assert.deepEqual(aside.stores.orders, addTag(mine).orders);
  const now = await store.read();
  assert.equal(aside.print, printOf(now));
  assert.deepEqual(asideFor(filled('case-a', MON8), now, aside, MON8 + 60).stores, aside.stores);

  // She wrote something down after the restore: then it is that data which is kept next.
  await phoneWith({ ...file, orders: file.orders.slice(1) }, asideFor(file, mine, undefined, MON8));
  const used = await openStore({ steps });
  assert.notEqual((await used.aside()).print, printOf(await used.read()));
});

test('a step that fails leaves the phone as it was, and does not show an empty kitchen', async () => {
  const { stores } = readBackup(PARTS_3);
  await phoneWith(stores);
  const told = mock.method(console, 'error', () => {});
  const breaks = [
    () => { throw new Error('a mistake of ours'); },
    (all) => ({ ...all, orders: all.orders.map((order, index) => (index === 5 ? { ...order, note: () => {} } : order)) }), // cannot be stored
  ];
  for (const step of breaks) await assert.rejects(openStore({ steps: [...STEPS, step] }), OutOfReach);
  assert.equal(told.mock.callCount(), 2);
  assert.deepEqual(await (await openStore()).read(), stores);
});

test('data of a newer app, or held by another page, is out of reach and not gone; a phone that refuses works from memory', async () => {
  await phoneWith(readBackup(PARTS_3).stores);
  await openStore({ steps: [...STEPS, addTag] });
  await assert.rejects(openStore(), OutOfReach);

  globalThis.indexedDB = phoneStorage({ isBlocked: true });
  await assert.rejects(openStore(), OutOfReach);

  delete globalThis.indexedDB;
  assert.equal((await openStore()).kept, false);
});

test('a phone on which nothing was kept yet goes through no step', async () => {
  globalThis.indexedDB = phoneStorage();
  await openStore();
  const store = await openStore({ steps: [...STEPS, moveTidying] });
  assert.deepEqual(await store.read(), emptyStores());
});

test('a backup made now opens again the same, whatever the version', () => {
  const { stores } = readBackup(PARTS_3);
  const again = readBackup(JSON.stringify(backupOf(stores, stores.settings.lastBackupAt)));
  assert.deepEqual(again.stores, stores);
});
