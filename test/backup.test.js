import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asideFor, backupIsDue, backupOf, comparison, fileNameOf, readBackup } from '../src/backup.js';
import { filled } from '../src/fills.js';
import { DATA_VERSION } from '../src/migrations.js';
import { newOrder } from '../src/orders.js';
import { clashingOrders, isComplete } from '../src/progress.js';
import { MON8, at, dateAt } from './helpers.js';

const example = () => filled('example', MON8);
const fileOf = (stores, change = () => {}) => {
  const file = JSON.parse(JSON.stringify(backupOf(stores, MON8)));
  change(file);
  return JSON.stringify(file);
};
const problemAfter = (change) => readBackup(fileOf(example(), change)).problem;
const own = (id, createdAt = MON8) => newOrder({ id, buyer: id, createdAt, pickDate: dateAt(2), pickMinute: 960 });

test('there and back it is exactly the same, and the kept schedule still holds', () => {
  for (const name of ['example', 'case-a']) {
    const stores = filled(name, MON8);
    stores.orders[0] = { ...stores.orders[0], buyer: '=1+1 "Ani" 🍪\n', payments: [{ at: MON8, amount: 450000, kind: 'pay', note: '' }] };
    stores.ingredients = [{ id: 'flour', name: 'Terigu', base: 'g', packSize: 1000, packPrice: 13000, stock: 300 }];
    const found = readBackup(JSON.stringify(backupOf(stores, MON8)));
    assert.equal(found.problem, undefined);
    assert.deepEqual(found.stores, { ...stores, settings: { ...stores.settings, lastBackupAt: MON8 } });
    assert.ok(isComplete(found.stores));
    assert.equal(clashingOrders(found.stores, MON8).size, 0);
  }
});

test('the file says what it is, and its name says the day', () => {
  const { app, version, exportedAt } = backupOf(example(), at(0, 8, 5));
  assert.deepEqual([app, version, exportedAt], ['preorder-kitchen', DATA_VERSION, '2026-12-28 08.05']);
  assert.equal(fileNameOf(MON8), 'dapur-po-2026-12-28.json');
  assert.equal(backupOf({ ...example(), beforeRestore: { secret: 1 } }, MON8).stores.beforeRestore, undefined);
});

test('another file, a damaged one and one from a newer app are told apart', () => {
  for (const text of ['', 'halo', 'null', '[]', '42', '{"app":"other"}']) assert.equal(readBackup(text).problem, 'notOurs', text);
  const whole = fileOf(example());
  for (const part of [0.1, 0.5, 0.99]) assert.equal(readBackup(whole.slice(0, whole.length * part)).problem, 'broken', String(part));
  assert.equal(problemAfter((file) => { file.version = DATA_VERSION + 1; }), 'newer');
  assert.equal(readBackup(`\uFEFF${whole}`).problem, undefined);
});

test('what the app cannot work with is refused', () => {
  const changes = {
    'no version': (file) => { delete file.version; },
    'no stores': (file) => { delete file.stores; },
    'a list is gone': ({ stores }) => { delete stores.buyers; },
    'no settings': ({ stores }) => { delete stores.settings; },
    'six days': ({ stores }) => { stores.settings.week.pop(); },
    'hours as text': ({ stores }) => { stores.settings.week[2].start = '08:00'; },
    'nobody works': ({ stores }) => { stores.settings.people = 0; },
    'a date that is none': ({ stores }) => { stores.settings.days['2026-02-30'] = { closed: true }; },
    'no menus': ({ stores }) => { stores.menus = []; stores.orders = []; },
    'an oven that is gone': ({ stores }) => { stores.tools = []; },
    'no time to bake': ({ stores }) => { stores.menus[0].bake = null; },
    'a package of what is gone': ({ stores }) => { stores.menus.at(-1).parts[0].menuId = 'gone'; },
    'an order of what is gone': ({ stores }) => { stores.orders[0].items[0].menuId = 'gone'; },
    'no amount': ({ stores }) => { stores.orders[0].items[0].units = 0; },
    'no date': ({ stores }) => { stores.orders[0].pickDate = 'Rabu'; },
    'an unknown status': ({ stores }) => { stores.orders[0].status = 'maybe'; },
    'a name that is no text': ({ stores }) => { stores.orders[0].buyer = { first: 'Rina' }; },
    'the same id twice': ({ stores }) => { stores.orders[1].id = stores.orders[0].id; },
    'an order that is nothing': ({ stores }) => { stores.orders[1] = null; },
  };
  for (const [name, change] of Object.entries(changes)) assert.equal(problemAfter(change), 'broken', name);
});

test('dough that waited too long goes along in the file; a damaged one does not come in', () => {
  const stores = example();
  const { tool, finish, ...load } = stores.plan.loads.find((one) => one.tool);
  const dough = { ...load, tool: null, finish: [], unfinished: true, id: 'dough' };
  const planWith = (oldDough) => readBackup(fileOf({ ...stores, plan: { ...stores.plan, oldDough } })).stores.plan;
  assert.deepEqual(planWith([dough]).oldDough, [dough]);
  for (const bad of ['x', [{}], [{ ...dough, prep: [] }]]) assert.equal(planWith(bad)?.oldDough, undefined, JSON.stringify(bad));
});

test('a damaged schedule does not cost her the orders: it is made again', () => {
  for (const plan of [null, 'x', { loads: [{}] }, { loads: 3 }]) {
    const found = readBackup(fileOf(example(), ({ stores }) => { stores.plan = plan; }));
    assert.equal(found.stores.orders.length, 3);
    assert.equal(found.stores.plan, undefined);
  }
});

test('before anything is replaced: what the file has, what the phone has, and what would be gone', () => {
  const file = example();
  const phone = { ...file, orders: [...file.orders.slice(1), own('new')], menus: file.menus.map((menu, index) => ({ ...menu, hidden: index === 0 })) };
  assert.deepEqual(comparison(file, phone), { found: { orders: 3, menus: 7 }, current: { orders: 3, menus: 6 }, missing: 1 });
  assert.equal(comparison(phone, phone).missing, 0);
});

test('trying one file after another keeps what was on the phone at first', () => {
  const phone = { ...example(), orders: [own('mine')] };
  const [first, second] = [example(), filled('case-a', MON8)];
  const once = asideFor(first, phone, undefined, MON8);
  assert.equal(once.stores, phone);
  // The app itself marks orders, plans again and notes a backup: she changed nothing.
  const marked = { ...first, plan: undefined, settings: { ...first.settings, lastBackupAt: MON8 }, orders: first.orders.map((order) => ({ ...order, slack: 1, askedPickedUp: true })) };
  const twice = asideFor(second, marked, once, at(0, 9));
  assert.deepEqual([twice.stores, twice.at], [phone, MON8]);
  assert.equal(asideFor(first, second, twice, at(0, 10)).stores, phone);
  // One order written down since: that is the data to keep now.
  const used = { ...second, orders: [...second.orders, own('later')] };
  assert.equal(asideFor(first, used, twice, at(0, 10)).stores, used);
  // After it was put back there is no print, so the next restore sets the present data aside.
  assert.equal(asideFor(second, phone, { at: MON8, stores: first }, at(0, 11)).stores, phone);
});

test('asked for a backup after ten new orders or a week, on a browser that forgets from the first', () => {
  const orders = (count, createdAt) => Array.from({ length: count }, (_, index) => own(`o${index}`, createdAt));
  const due = (list, now, lastBackupAt, fragile) => backupIsDue({ orders: list, settings: { lastBackupAt } }, now, { fragile });
  assert.equal(due(example().orders, at(30, 8), undefined, true), false); // examples need no backup
  assert.deepEqual([due(orders(9), MON8), due(orders(10), MON8)], [false, true]);
  assert.deepEqual([due(orders(1), at(7, 7, 59)), due(orders(1), at(7, 8))], [false, true]);
  assert.equal(due(orders(1), MON8, undefined, true), true);
  assert.deepEqual([due(orders(10), at(1, 8), at(0, 9)), due(orders(10, at(0, 10)), at(1, 8), at(0, 9))], [false, true]);
  assert.deepEqual([due(orders(1), at(7, 8), at(0, 9), true), due(orders(1), at(7, 9), at(0, 9))], [false, true]);
});
