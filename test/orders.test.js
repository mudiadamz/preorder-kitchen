import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readRupiah, shortRupiah } from '../src/money.js';
import { listed, newOrder, nextNumber, paidOf, paymentsFor, phoneForLink, recapOf, toAskPickedUp, totalOf, waitingLong } from '../src/orders.js';
import { stateOf } from '../src/screens/labels.js';
import { inPlace, placed } from '../src/store.js';
import { downPaymentReminder } from '../src/texts.js';
import { orders as words } from '../src/words.js';
import { MON8, at, dateAt } from './helpers.js';

const item = (menuId, units, price = 75000) => ({ id: `${menuId}-item`, menuId, menuName: menuId, units, price, note: '' });
const made = (id, day, hour, items, more) => newOrder({ id, buyer: id, pickDate: dateAt(day), pickMinute: hour * 60, items, createdAt: MON8, ...more });

test('what an order is worth, and what is still owed', () => {
  const one = made('rina', 2, 16, [item('nastar', 12)], { discount: 50000, shippingFee: 15000 });
  assert.equal(totalOf(one), 865000);
  const paid = { ...one, payments: paymentsFor(one, 450000, MON8) };
  assert.equal(paidOf(paid), 450000);
  assert.equal(paymentsFor(paid, 450000, MON8), paid.payments);
  const corrected = paymentsFor(paid, 400000, MON8);
  assert.deepEqual([corrected.length, corrected[1].kind, paidOf({ ...one, payments: corrected })], [2, 'refund', 400000]);
});

test('short amounts leave nothing out, and can be read back', () => {
  for (const [amount, text] of [[450000, '450rb'], [12500, '12,5rb'], [1250000, '1,25jt'], [2000000, '2jt'], [999950, 'Rp999.950'], [1234500, 'Rp1.234.500'], [500, 'Rp500'], [0, 'Rp0']]) {
    assert.equal(shortRupiah(amount), text);
    assert.equal(readRupiah(text), amount);
  }
});

test('the recap counts agreed and waiting orders, and says what is not sure', () => {
  const list = [
    made('dewi', 2, 12, [item('nastar', 10)], { status: 'waiting', holdsSlot: false }),
    made('sari', 2, 16, [item('brownies', 6)]),
    made('rina', 2, 16, [item('nastar', 12)]),
    made('done', 2, 9, [item('nastar', 3)], { status: 'done' }),
    made('gone', 2, 9, [item('nastar', 5)], { status: 'cancelled' }),
  ];
  assert.deepEqual(recapOf(list).map((one) => [one.menuId, one.units, one.unsure]), [['nastar', 22, 10], ['brownies', 6, 0]]);
});

test('listed by date and hour; yesterday and what was cancelled stand apart', () => {
  const list = [
    made('late', 1, 17, [item('nastar', 1)]), made('early', 1, 9, [item('nastar', 1)]), made('today', 0, 7, [item('nastar', 1)]),
    made('gone', 1, 9, [], { status: 'cancelled' }), made('older', -3, 9, []), made('yesterday', -1, 9, []),
  ];
  const { days, past, cancelled } = listed(list, MON8);
  assert.deepEqual(days.map(({ orders }) => orders.map((one) => one.id)), [['today'], ['early', 'late']]);
  assert.deepEqual([past.map((one) => one.id), cancelled.map((one) => one.id)], [['yesterday', 'older'], ['gone']]);
  assert.deepEqual(toAskPickedUp(list, MON8).map((one) => one.id), ['older', 'yesterday']); // today's have a tick of their own
  assert.deepEqual(toAskPickedUp(list.map((one) => ({ ...one, askedPickedUp: true })), MON8), []);
});

test('held for a down payment for two days: asked about, and again two days after a reminder', () => {
  const dewi = made('dewi', 5, 12, [item('nastar', 1)], { status: 'waiting', waitingSince: MON8 });
  const names = (order, now) => waitingLong([order], now).map((one) => one.id);
  assert.deepEqual([names(dewi, at(2, 7, 59)), names(dewi, at(2, 8))], [[], ['dewi']]);
  assert.deepEqual(names({ ...dewi, waitingSince: at(2, 8) }, at(3, 8)), []);
  assert.deepEqual(names({ ...dewi, holdsSlot: false }, at(2, 8)), []);
});

test('phone numbers as people write them', () => {
  for (const text of ['0812-3456-7890', '+62 812 3456 7890', '62 81234567890', '812 3456 7890']) assert.equal(phoneForLink(text), '6281234567890');
  assert.equal(phoneForLink(''), '');
  assert.equal(phoneForLink('WA aja'), '');
});

test('a recap reads as one amount, whatever the name of the menu', () => {
  assert.equal(words.recap('Nastar', 22, 'toples'), 'Nastar 22 toples');
  assert.equal(words.recap('Hampers isi 2', 3, 'paket'), 'Hampers isi 2: 3 paket');
  assert.equal(words.recap('Kue ulang tahun', 2, 'kue'), 'Kue ulang tahun 2');
});

test('lists come back in the order they were kept, whatever their ids', () => {
  const menus = [{ id: 'z' }, { id: 'a' }, { id: 'm' }];
  const byId = placed(menus).sort((a, b) => (a.id < b.id ? -1 : 1));
  assert.deepEqual(inPlace(byId), menus);
  assert.deepEqual(inPlace([{ id: 'old' }, { id: 'older' }]), [{ id: 'old' }, { id: 'older' }]);
});

test('order numbers go on, and the reminder names the order and no price', () => {
  assert.equal(nextNumber([]), 1);
  assert.equal(nextNumber([{ no: 4 }, { no: 2 }, {}]), 5);
  const text = downPaymentReminder({ buyer: 'Dewi', what: '4 loyang Brownies', pickDate: dateAt(3) });
  assert.equal(text, 'Halo Kak Dewi, order 4 loyang Brownies buat Kamis 31 Des masih nunggu DP ya. Kalau udah transfer, kabarin aku ya Kak.');
});

test('whether it was picked up is asked from the next day on, the first to come first', () => {
  const list = [made('noon', 0, 12, []), made('morning', 0, 9, []), made('done', 0, 9, [], { status: 'done' }), made('tomorrow', 1, 9, [])];
  const names = (now) => toAskPickedUp(list, now).map((one) => one.id);
  assert.deepEqual([names(at(0, 23, 59)), names(at(1, 0))], [[], ['morning', 'noon']]);
});

test('what is brought to the buyer is not said to be picked up', () => {
  const brought = made('budi', 2, 13, [item('nastar', 5)], { delivery: true, status: 'done' });
  assert.equal(stateOf(brought), 'udah diantar, kurang 375rb');
  assert.equal(stateOf({ ...brought, delivery: false }), 'udah diambil, kurang 375rb');
  assert.equal(words.askPickedUp('Pak Budi', 'Rab 30 Des 13.00', true), 'Pak Budi, Rab 30 Des 13.00, udah diantar?');
});
