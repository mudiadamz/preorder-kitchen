import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, finish, rearrange } from '../src/answer.js';
import { dayOf } from '../src/dates.js';
import { exampleKitchen, exampleOrders, plainMenu } from '../src/examples.js';
import { openKitchen } from '../src/kitchen.js';
import { createDesk } from '../src/planner-worker.js';
import { planRecord, stateFor } from '../src/progress.js';
import { findingRoom, menusToOffer, mostLookedFor, roomQuestions } from '../src/room.js';
import { roomStatus } from '../src/texts.js';
import { tick } from '../src/ticks.js';
import { room as words } from '../src/words.js';
import { MON8, WED16, at, dateAt, kitchen, order } from './helpers.js';

const day = (ahead) => dayOf(at(ahead, 0));
let made = 0;
function planned(orders, { where = kitchen(), now = MON8 } = {}) {
  const data = { ...where.data, plan: null, orders: orders.map((one) => ({ status: 'confirmed', slack: 1.15, ...one })) };
  data.plan = planRecord(data, rearrange(openKitchen(data), stateFor(data, now)).plan.loads, now, () => `load-${++made}`);
  return data;
}
/** The kitchen that the app starts with: every menu in it an example. */
const starting = () => openKitchen(exampleKitchen());
const example = () => planned(exampleOrders(exampleKitchen().menus, MON8), { where: starting() });

function roomOn(data, ahead, now = MON8) {
  const { orders, problem } = roomQuestions(data, day(ahead), now);
  const found = [];
  const steps = findingRoom(openKitchen(data), stateFor(data, now), orders);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return { orders, problem, reason: value, found, list: found.map(({ index, units }) => [orders[index].items[0].menuId, units]) };
    if (value) found.push(value);
  }
}

test('the three example orders: Wednesday and Thursday, as the plan has them', () => {
  // The plan says 22 Kastengel, a count from before the planner was finished: 23 fit, as the first screen says too.
  const data = example();
  assert.deepEqual(roomOn(data, 2).list, [['nastar', 14], ['kastengel', 23], ['brownies', 16]]);
  assert.deepEqual(roomOn(data, 3).list, [['nastar', 18], ['kastengel', 29], ['brownies', 17]]);
});

test('every amount is one that the first screen calls MUAT', () => {
  const data = example();
  for (const ahead of [1, 2, 3, 6]) {
    const { orders, found } = roomOn(data, ahead);
    for (const { index, units } of found.filter((one) => one.units)) {
      const asked = { ...orders[index], items: [{ ...orders[index].items[0], units }] };
      assert.equal(answer(openKitchen(data), stateFor(data, MON8), asked).say, 'fits', `${units} ${asked.items[0].menuId}, day ${ahead}`);
    }
  }
});

test('what is offered: ordered most first, also in a package; no example that nobody ordered, nothing hidden', () => {
  const ids = (data) => menusToOffer(data).map(({ id }) => id);
  const { menus } = kitchen().data;
  assert.deepEqual(ids({ menus, orders: [] }), ['lapis'], 'her own menu only');
  const mine = (id) => ({ ...plainMenu, id, name: id });
  const orders = [order([['brownies', 40]], WED16), order([['a', 1]], WED16), order([['a', 1], ['hampers', 2]], WED16), order([['b', 9]], WED16, { status: 'cancelled' })];
  const own = [...menus.filter(({ id }) => id !== 'lapis'), mine('b'), mine('a')];
  assert.deepEqual(ids({ menus: own, orders }), ['a', 'nastar', 'kastengel', 'brownies', 'b']);
  assert.deepEqual(ids({ menus: own.map((menu) => (menu.id === 'a' ? { ...menu, hidden: true } : menu)), orders }), ['nastar', 'kastengel', 'brownies', 'b']);
  assert.equal(ids({ menus: [...own, mine('c'), mine('d')], orders }).length, 5);
  // Example orders say nothing any more once there is one of her own.
  assert.deepEqual(ids({ menus: own, orders: [...exampleOrders(menus, MON8), order([['a', 1]], WED16)] }), ['a', 'b']);
});

test('a menu with sizes is asked for the size that is ordered most, else the first', () => {
  const variants = [{ id: 'big', name: '500 g', shortNames: [], price: 0, factor: 1 }, { id: 'small', name: '250 g', shortNames: [], price: 0, factor: 0.5 }];
  const where = kitchen({ variants: { nastar: variants } });
  const choice = (orders) => roomQuestions({ ...where.data, orders }, day(2), MON8).orders.find(({ items }) => items[0].menuId === 'nastar').items[0];
  assert.equal(choice([order([['nastar', 1]], WED16)]).variantName, '500 g');
  assert.equal(choice([order([['nastar', 1, 'big'], ['nastar', 3, 'small']], WED16)]).variantId, 'small');
  const hidden = kitchen({ variants: { nastar: [variants[0], { ...variants[1], hidden: true }] } });
  assert.equal(roomQuestions({ ...hidden.data, orders: [order([['nastar', 3, 'small']], WED16)] }, day(2), MON8).orders[0].items[0].variantId, 'big');
});

test('full, or too late: nothing to offer, and why', () => {
  const full = planned([order([['nastar', 27]], WED16)], { where: starting() });
  const none = roomOn(full, 2);
  assert.deepEqual(none.list, [['nastar', 0]]);
  assert.ok(!['time', 'closed'].includes(none.reason), none.reason);
  const late = roomOn(planned([order([['nastar', 1]], at(4, 16))], { now: at(2, 14) }), 2, at(2, 14));
  assert.deepEqual([late.list[0], late.reason], [['nastar', 0], 'time']);
});

test('an hour that went by or a date too far away is no question; wrong numbers leave out only their own menu', () => {
  const data = example();
  assert.deepEqual(roomQuestions(data, day(2), at(2, 16)), { orders: [], problem: 'past' });
  assert.deepEqual(roomQuestions(data, day(60), MON8), { orders: [], problem: 'far' });
  const menus = data.menus.map((menu) => (menu.id === 'nastar' ? { ...menu, prepPerTray: 600 } : menu));
  const { orders, problem } = roomQuestions({ ...data, menus }, day(2), MON8);
  assert.deepEqual([orders.map(({ items }) => items[0].menuId), problem], [['kastengel', 'brownies'], null]);
});

test('the search ends at 60 trays: 60 jars, 600 pieces made ten at a time; and it says that there may be more', () => {
  const where = kitchen();
  const most = (menuId) => mostLookedFor(where, order([[menuId, 1]], WED16));
  assert.deepEqual([most('nastar'), most('risol'), most('lapis')], [60, 600, 120]);
  const { found } = roomOn(planned([order([['nastar', 1]], WED16)]), 40);
  assert.deepEqual([found[0].units, found[0].isMost], [60, true]);
});

test('ovens that were done early give their room back: 3 more for Wednesday, not 1', () => {
  const now = at(1, 14);
  const data = planned([order([['nastar', 12]], WED16)]);
  assert.deepEqual(roomOn(data, 2, now).list[0], ['nastar', 1]);
  const bakes = data.plan.loads.filter((load) => load.tool && dayOf(load.tool[0]) === day(1)).map((load) => ({ loadId: load.id, start: load.tool[0] }));
  const loads = tick(openKitchen(data), data.plan.loads, bakes, now, 'tap');
  assert.deepEqual(roomOn({ ...data, plan: { ...data.plan, loads } }, 2, now).list[0], ['nastar', 3]);
});

test('the worker sends each amount as it is found, and a new date stops the old one', async () => {
  const heard = [];
  const desk = createDesk((message) => heard.push(message), () => new Promise((resolve) => setImmediate(resolve)));
  const data = example();
  const ask = (id, ahead) => desk({ id, kind: 'room', data, state: stateFor(data, MON8), orders: roomQuestions(data, day(ahead), MON8).orders });
  const old = ask(1, 2);
  await Promise.all([old, ask(2, 3)]);
  assert.ok(!heard.some(({ id, type }) => id === 1 && type === 'done'));
  assert.deepEqual(heard.filter(({ id }) => id === 2).map(({ type, result }) => [type, result?.units]), [['room', 18], ['room', 29], ['room', 17], ['done', undefined]]);
});

test('in words: one of them, never a sum', () => {
  const amounts = ['14 toples Nastar', '23 toples Kastengel', '16 loyang Brownies'];
  assert.equal(words.fits('Rab 30 Des', amounts), 'Masih muat buat Rab 30 Des, salah satu: 14 toples Nastar, atau 23 toples Kastengel, atau 16 loyang Brownies');
  assert.equal(words.fits('Rab 30 Des', amounts.slice(0, 1)), 'Masih muat buat Rab 30 Des: 14 toples Nastar');
  assert.equal(roomStatus({ pickDate: dateAt(2), amounts }), 'PO Rabu 30 Des masih bisa: 14 toples Nastar, atau 23 toples Kastengel, atau 16 loyang Brownies. Chat ya Kak.');
});

test('nothing to ask gives nothing', () => assert.equal(finish(findingRoom(kitchen(), { orders: [], now: MON8 }, [])), null));
