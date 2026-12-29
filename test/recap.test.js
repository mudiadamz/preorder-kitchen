import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exampleMenus, exampleOrders } from '../src/examples.js';
import { listed, newOrder } from '../src/orders.js';
import { findOrders, perItem } from '../src/recap.js';
import { dayRecap, itemsRecap } from '../src/texts.js';
import { orders as words, perItem as itemWords } from '../src/words.js';
import { MON8, dateAt } from './helpers.js';

const menus = exampleMenus();
const item = (menuId, units, more) => ({ id: `${menuId}-item`, menuId, menuName: menus.find((menu) => menu.id === menuId)?.name ?? menuId, units, price: 50000, note: '', ...more });
const made = (id, day, hour, items, more) => newOrder({ id, buyer: id, pickDate: dateAt(day), pickMinute: hour * 60, items, createdAt: MON8, ...more });
const itemsOf = (orders, known = menus) => perItem(listed(orders, MON8).days, known);
const short = (items) => items.map(({ menuId, units, days }) => [menuId, units, days.map((one) => one.units)]);

test('three example orders: what is in the hampers counts for its menus, and the hampers stand last', () => {
  const items = itemsOf(exampleOrders(menus, MON8));
  assert.deepEqual(short(items), [['nastar', 15, [12, 3]], ['brownies', 4, [4]], ['kastengel', 3, [3]], ['hampers', 3, [3]]]);
  assert.equal(`${words.recap(items[0].name, items[0].units, items[0].unit)}${itemWords.packages(items[0].packages)}`, 'Nastar 15 toples (3 di Hampers isi 2)');
  assert.deepEqual(items.map((one) => one.isPackage), [false, false, false, true]);
});

test('one order with a menu and a package of it is one line, and two packages are both named', () => {
  const big = { ...menus.find((menu) => menu.id === 'hampers'), id: 'big', name: 'Hampers besar', parts: [{ id: 'a', menuId: 'nastar', units: 2 }, { id: 'b', menuId: 'gone', units: 1 }] };
  const [nastar] = itemsOf([made('rina', 2, 16, [item('nastar', 5), item('hampers', 2), item('big', 1, { menuName: 'Hampers besar' })])], [...menus, big]);
  assert.deepEqual([nastar.units, nastar.days[0].orders.length, nastar.days[0].orders[0].units], [9, 1, 9]);
  assert.equal(itemWords.packages(nastar.packages), ' (2 di Hampers isi 2, 2 di Hampers besar)');
});

test('by item: only what is still to be handed over, and how much of it waits for a down payment', () => {
  const orders = [
    made('dewi', 2, 12, [item('nastar', 10)], { status: 'waiting', holdsSlot: false }),
    made('rina', 2, 16, [item('nastar', 12)]),
    made('ani', 3, 9, [item('hampers', 2)], { status: 'waiting' }),
    made('done', 2, 9, [item('nastar', 3)], { status: 'done' }),
    made('gone', 2, 9, [item('nastar', 5)], { status: 'cancelled' }),
    made('yesterday', -1, 9, [item('nastar', 7)]),
  ];
  const [nastar] = itemsOf(orders);
  assert.deepEqual([nastar.units, nastar.unsure, nastar.days.map((one) => [one.units, one.unsure])], [24, 12, [[22, 10], [2, 2]]]);
  assert.deepEqual(nastar.days[0].orders.map(({ order }) => order.id), ['dewi', 'rina']);
  assert.deepEqual(itemsOf(orders.slice(3)), []);
});

test('a menu that is no longer there keeps the name it had in the order', () => {
  const [one] = itemsOf([made('rina', 2, 16, [item('old', 4, { menuName: 'Bolu lama' })])]);
  assert.deepEqual([one.name, one.unit, one.units, one.isPackage], ['Bolu lama', '', 4, false]);
});

const many = [
  made('Bu Sari', 2, 16, [item('brownies', 6)], { no: 1, phone: '+62 812-3456-7890', payments: [{ at: MON8, amount: 300000, kind: 'pay', note: '' }] }),
  made('Rina', 2, 16, [item('nastar', 12)], { no: 2, phone: '0857 1111 2222', note: 'Tanpa kacang' }),
  made('Dewi', 3, 12, [item('putri-salju', 10, { note: 'pita merah' })], { no: 12, status: 'waiting' }),
  made('José', 3, 12, [item('hampers', 1)], { no: 13, status: 'cancelled' }),
];
const ids = (asked) => findOrders(many, { menus, ...asked }).map((order) => order.id);

test('found by name, menu, note and short name, in any order of the words', () => {
  assert.deepEqual(ids({ query: 'sari' }), ['Bu Sari']);
  assert.deepEqual(ids({ query: '  NASTAR rina ' }), ['Rina']);
  assert.deepEqual(ids({ query: 'kacang' }), ['Rina']);
  assert.deepEqual(ids({ query: 'merah' }), ['Dewi']);
  assert.deepEqual(ids({ query: 'putsal' }), ['Dewi']);
  assert.deepEqual(ids({ query: 'jose' }), ['José']);
  assert.deepEqual(ids({ query: 'rina brownies' }), []);
  assert.deepEqual(ids({ query: 'a.*(' }), []);
  assert.equal(ids({ query: '   ' }).length, 4);
});

test('found by number: the whole order number, or a piece of the phone number however it is written', () => {
  assert.deepEqual(ids({ query: '12' }), ['Dewi']);
  assert.deepEqual(ids({ query: '#12' }), ['Dewi']);
  assert.deepEqual(ids({ query: 'order 1' }), ['Bu Sari']);
  for (const query of ['0812', '+62 812 3456', '62812', '7890', '3456-7890']) assert.deepEqual(ids({ query }), ['Bu Sari'], query);
  assert.deepEqual(ids({ query: '0857 1111' }), ['Rina']);
});

test('filters: still to pay, waiting for a down payment, clashing; together with a word', () => {
  assert.deepEqual(ids({ filter: 'unpaid' }), ['Rina', 'Dewi']);
  assert.deepEqual(ids({ filter: 'waiting' }), ['Dewi']);
  assert.deepEqual(ids({ filter: 'clash', clashes: new Set(['Rina']) }), ['Rina']);
  assert.deepEqual(ids({ filter: 'unpaid', query: 'nastar' }), ['Rina']);
  const free = made('free', 2, 9, [item('nastar', 1, { price: 0 })]);
  assert.deepEqual(findOrders([free, { ...many[1], status: 'done' }], { filter: 'unpaid' }).map((order) => order.id), ['Rina']);
});

test('the texts to copy or send', () => {
  assert.equal(dayRecap({ date: 'Rab 30 Des', items: ['Nastar 22 toples', 'Brownies 6 loyang'], count: 3 }), 'Rekap Rab 30 Des: Nastar 22 toples, Brownies 6 loyang (3 order)');
  assert.match(dayRecap({ date: 'Rab 30 Des', items: ['Nastar 22 toples'], count: 2, unsure: 'Nastar 10' }), /\(2 order\)\nBelum pasti: Nastar 10$/);
  const items = [
    { title: 'Nastar 15 toples (3 di Hampers isi 2)', unsure: 3, days: [{ date: 'Rab 30 Des', units: 12 }, { date: 'Jum 1 Jan', units: 3 }] },
    { title: 'Brownies 4 loyang', unsure: 0, days: [{ date: 'Kam 31 Des', units: 4 }] },
  ];
  assert.equal(itemsRecap({ first: 'Rab 30 Des', last: 'Jum 1 Jan', items }), [
    '*Rekap order, Rab 30 Des sampai Jum 1 Jan*',
    'Nastar 15 toples (3 di Hampers isi 2)',
    '- Rab 30 Des: 12',
    '- Jum 1 Jan: 3',
    '- belum pasti: 3',
    'Brownies 4 loyang',
    '- Kam 31 Des: 4',
  ].join('\n'));
  assert.match(itemsRecap({ first: 'Rab 30 Des', last: 'Rab 30 Des', items }), /^\*Rekap order, Rab 30 Des\*\n/);
});
