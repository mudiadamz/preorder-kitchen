// A change of the kitchen or of a menu: which orders it hurts, what is said of it, and the way back.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rearrange } from '../src/answer.js';
import { effectOf, openWatch } from '../src/effects.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { clashingOrders, isComplete, planRecord, stateFor } from '../src/progress.js';
import { changeLines } from '../src/screens/change-notice.js';
import { MON8, at, said } from './helpers.js';

let ids = 0;
/** Makes the schedule again, the way the app does. */
function replan(data, now = MON8) {
  const got = rearrange(openKitchen(data), stateFor(data, now));
  data.orders = data.orders.map((order) => (got.squeezed.includes(order.id) ? { ...order, slack: 1 } : order));
  data.plan = planRecord(data, got.plan.loads, now, () => `new-${++ids}`);
}
function watched(fill) {
  const data = filled(fill, MON8);
  const watch = openWatch(data);
  watch.settle();
  return { data, watch, kept: structuredClone(data) };
}
const until = (data, end) => { data.settings = { ...data.settings, week: data.settings.week.map((day) => ({ ...day, end })) }; };
const setMenu = (data, id, fields) => { data.menus = data.menus.map((menu) => (menu.id === id ? { ...menu, ...fields } : menu)); };
const lines = (effect, data, now = MON8) => changeLines(effect, data.orders, now);

test('plan check 3: until 13.00 nothing clashes, until 10.00 Rina does, and the way back takes the mark away', () => {
  const { data, watch, kept } = watched('example');
  until(data, 780);
  replan(data);
  const little = watch.effect(MON8);
  assert.deepEqual(little.clashing, []);
  watch.begin();
  until(data, 600);
  replan(data);
  const effect = watch.effect(MON8);
  assert.equal(effect.part, 'hours');
  const rina = data.orders.find((order) => order.buyer.includes('Rina'));
  assert.ok(effect.clashing.includes(rina.id));
  assert.match(lines(effect, data)[0], /^Dengan jam ini, .*order.* jadi bentrok/);
  watch.goBack();
  assert.equal(data.settings.week[0].end, 780, 'one change back, not two');
  assert.equal(clashingOrders(data, MON8).size, 0);
  assert.ok(isComplete(data));
  assert.notDeepEqual(data.settings, kept.settings);
});

test('the way back gives the very schedule and the room to spare that were there', () => {
  const { data, watch, kept } = watched('example');
  until(data, 600);
  replan(data);
  assert.ok(watch.effect(MON8));
  data.settings.lastBackupAt = 5;
  watch.goBack();
  assert.deepEqual(data, { ...kept, settings: { ...kept.settings, lastBackupAt: 5 } });
});

test('an order that lost its room to spare is named, and is no clash', () => {
  const { data, watch } = watched('case-a');
  const [rina] = data.orders;
  let effect;
  for (let end = 960; end >= 600 && !effect?.squeezed.length; end -= 30) {
    watch.goBack();
    watch.begin();
    until(data, end);
    replan(data);
    effect = watch.effect(MON8);
  }
  assert.deepEqual([effect.squeezed, effect.clashing], [[rina.id], []]);
  assert.equal(lines(effect, data)[0], 'Rina masih muat, tapi mepet.');
});

test('a longer bake moves the start: both hours are said', () => {
  const { data, watch } = watched('case-a');
  setMenu(data, 'nastar', { bake: 60 });
  replan(data);
  const effect = watch.effect(MON8);
  assert.equal(effect.part, 'numbers');
  assert.equal(said(effect.from), 'Sel 11.00');
  assert.ok(effect.to < effect.from);
  assert.equal(lines(effect, data)[0], `Jadwalnya berubah: mulai Sel 11.00 jadi ${said(effect.to)}.`);
});

test('a price, a name or an oven that no menu uses says nothing, and leaves the schedule alone', () => {
  const { data, watch, kept } = watched('example');
  setMenu(data, 'nastar', { price: 1, name: 'Nastar keju' });
  data.tools = [...data.tools, { id: 'second', kind: 'oven', name: 'Oven kedua', trays: 4, count: 1 }];
  assert.ok(isComplete(data));
  assert.ok(watch.cameBack(MON8));
  assert.deepEqual(data.plan, kept.plan);
  assert.equal(data.menus.find((menu) => menu.id === 'nastar').price, 1, 'what she changed stays');
});

test('typed and typed back: the old schedule is there again, not one like it', () => {
  const { data, watch, kept } = watched('example');
  watch.touch(1000);
  data.settings.people = 2; // the first screen changes numbers in place
  replan(data);
  watch.effect(MON8);
  watch.touch(3000);
  data.settings.people = 1;
  assert.ok(!isComplete(data));
  assert.ok(watch.cameBack(MON8));
  assert.deepEqual([data.plan, data.orders], [kept.plan, kept.orders]);
});

test('numbers typed in one go have one way back; after a while a new one begins', () => {
  const { data, watch } = watched('case-a');
  const bake = (value, ms) => {
    watch.touch(ms);
    data.menus.find((menu) => menu.id === 'nastar').bake = value;
    replan(data);
    return watch.effect(MON8);
  };
  bake(5, 1000);
  bake(55, 2000);
  assert.ok(bake(60, 60_000));
  watch.goBack();
  assert.equal(data.menus.find((menu) => menu.id === 'nastar').bake, 55);
  bake(5, 120_000);
  bake(50, 121_000);
  watch.goBack();
  assert.equal(data.menus.find((menu) => menu.id === 'nastar').bake, 55);
});

test('an oven more: an order that clashed has its place now', () => {
  const { data, watch } = watched('case-a');
  data.orders = data.orders.map((order) => ({ ...order, slack: 1, items: [{ ...order.items[0], menuId: 'brownies', menuName: 'Brownies', units: 24 }] }));
  data.plan = undefined;
  replan(data);
  assert.equal(clashingOrders(data, MON8).size, 1);
  watch.settle();
  data.tools = data.tools.map((tool) => ({ ...tool, count: 2 }));
  replan(data);
  const effect = watch.effect(MON8);
  assert.deepEqual([effect.part, effect.solved.length, effect.clashing.length], ['tools', 1, 0]);
  assert.equal(lines(effect, data)[0], 'Rina sekarang kebagian jadwal.');
});

test('hours of one date: only what hurts or starts earlier is said', () => {
  const { data, watch } = watched('case-a');
  const day = (date, own) => { data.settings = { ...data.settings, days: { [date]: own } }; };
  day('2026-12-29', { end: 1200 });
  replan(data);
  const longer = watch.effect(MON8);
  assert.ok(!longer || longer.to < longer.from);
  watch.settle();
  day('2026-12-29', { closed: true });
  replan(data);
  const closed = watch.effect(MON8);
  assert.equal(closed.part, 'dates');
  assert.ok(closed.clashing.length || closed.squeezed.length || closed.to < closed.from);
});

test('orders whose hour is over are not warned about, and nothing is said when orders changed too', () => {
  const { data, watch } = watched('case-a');
  until(data, 600);
  replan(data, at(3, 8));
  assert.equal(watch.effect(at(3, 8)), null);
  watch.forget();
  until(data, 540);
  replan(data);
  assert.equal(watch.effect(MON8), null);
});

test('many clashes: three names and a count', () => {
  const orders = ['Rina', 'Dewi', 'Bu Sari', 'Tuti', 'Ani'].map((buyer, id) => ({ id, buyer }));
  const effect = { part: 'tools', clashing: [0, 1, 2, 3, 4], squeezed: [], solved: [], from: null, to: null };
  assert.deepEqual(changeLines(effect, orders, MON8), ['Dengan alat ini, 5 order jadi bentrok: Rina, Dewi, Bu Sari, dan 2 lagi.']);
  assert.deepEqual(changeLines({ ...effect, clashing: [1] }, orders, MON8), ['Dengan alat ini, order Dewi jadi bentrok.']);
});

test('no schedule yet: nothing to say', () => {
  const { data } = watched('empty');
  assert.equal(effectOf({ ...data, slacks: [] }, { ...data, plan: undefined }, MON8), null);
});
