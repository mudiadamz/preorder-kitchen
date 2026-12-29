// Orders that are kept with their schedule: begun work, a schedule that stands, clashes that stay where they belong.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, rearrange } from '../src/answer.js';
import { DAY, dayOf } from '../src/dates.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { SAFE, activeOrders, startOf } from '../src/planner.js';
import { clashingOrders, isComplete, isCurrent, planRecord, savedLoads, stateFor, withoutOrder } from '../src/progress.js';
import { todayOf } from '../src/tasks.js';
import { MON8, WED16, at, dateAt, kitchen, order, problemsOf, said } from './helpers.js';

let ids = 0;
const newId = () => `load-${++ids}`;
const confirmed = (what, pickup, more) => order(what, pickup, { status: 'confirmed', ...more });
const start = (settings) => ({ ...kitchen(settings).data, orders: [], plan: undefined });

/** Saves an order the way the app does, and proves the schedule that is kept. */
function save(data, fresh, now) {
  const state = stateFor(data, now, fresh.id);
  const got = answer(openKitchen(data), state, fresh);
  const others = state.orders.map((one) => (got.squeezed.includes(one.id) ? { ...one, slack: 1 } : one));
  const next = { ...data, orders: [...others, { ...fresh, slack: got.say === 'fits' ? SAFE : 1 }] };
  if (got.say === 'no') return { got, data: replan(next, now).data };
  return { got, data: { ...next, plan: planRecord(next, got.plan.loads, now, newId) } };
}
function replan(data, now) {
  const got = rearrange(openKitchen(data), stateFor(data, now));
  const next = { ...data, orders: data.orders.map((one) => (got.squeezed.includes(one.id) ? { ...one, slack: 1 } : one)) };
  return { got, data: { ...next, plan: planRecord(next, got.plan.loads, now, newId) } };
}
const saveAll = (list, now = MON8, data = start()) => list.reduce((sum, one) => save(sum, one, now).data, data);

test('case A kept, 10 more for the same day: the kitchen starts on Monday instead of Tuesday', () => {
  const data = filled('case-a', MON8);
  assert.equal(data.orders[0].items[0].units, 12);
  const got = answer(openKitchen(data), stateFor(data, MON8), confirmed([['nastar', 10]], WED16));
  assert.deepEqual([got.say, said(got.startedAt), said(got.kitchenStartsAt)], ['fits', 'Sel 11.00', 'Sen 11.00']);
  const other = answer(openKitchen(data), stateFor(data, MON8), confirmed([['nastar', 2]], at(5, 16)));
  assert.deepEqual([said(other.startsAt), said(other.kitchenStartsAt)], ['Sab 10.55', 'Sel 11.00']);
});

test('in the middle of the work, nothing ticked: 2 more for Saturday fit at every hour, and nothing begun moves', () => {
  const data = filled('case-a', MON8);
  for (const now of [at(1, 11, 30), at(1, 14), at(1, 17), at(2, 8), at(2, 10), at(2, 12), at(2, 14), at(2, 15, 30)]) {
    const state = stateFor(data, now);
    const got = answer(openKitchen(data), state, confirmed([['nastar', 2]], at(5, 16)));
    assert.deepEqual([got.say, got.clashes], ['fits', []], said(now));
    assert.ok(state.begun.length && state.begun.every((load) => got.plan.loads.includes(load)));
  }
});

test('an item taken out of a begun order leaves the other one to be made in full', () => {
  const two = confirmed([['nastar', 6], ['brownies', 4]], WED16);
  let data = saveAll([two]);
  const now = at(2, 9);
  const changed = { ...data.orders[0], items: [two.items[1]] };
  const { got, data: after } = save(data, changed, now);
  assert.notEqual(got.say, 'no');
  const trays = after.plan.loads.filter((load) => load.menuId === 'brownies').reduce((sum, load) => sum + load.trays, 0);
  assert.equal(trays, 4);
  assert.deepEqual([...clashingOrders(after, now)], []);
});

test('a begun order made bigger asks only for what is not made yet', () => {
  const data = saveAll([confirmed([['nastar', 12]], WED16)]);
  const now = at(2, 8);
  const bigger = { ...data.orders[0], items: [{ ...data.orders[0].items[0], units: 13 }] };
  const { got } = save(data, bigger, now);
  assert.equal(got.numbers.need.menus[0].trays, 7);
});

test('an order saved although it does not fit clashes itself, and does not push out the ones that did', () => {
  const rina = confirmed([['nastar', 12]], WED16);
  const dewi = confirmed([['brownies', 4]], at(3, 12));
  const big = confirmed([['nastar', 40]], at(2, 12));
  const data = saveAll([rina, dewi, big]);
  assert.deepEqual([...clashingOrders(data, MON8)], [big.id]);
  const later = answer(openKitchen(data), stateFor(data, MON8), confirmed([['nastar', 2]], at(5, 16)));
  assert.deepEqual([later.say, later.clashes], ['fits', [big.id]]);
  const passed = answer(openKitchen(data), stateFor(data, at(3, 13)), confirmed([['nastar', 2]], at(5, 16)));
  assert.deepEqual([passed.say, passed.clashes], ['fits', []]);
  const freed = replan({ ...data, orders: data.orders.filter((one) => one.id !== rina.id) }, MON8);
  assert.deepEqual([...clashingOrders(freed.data, MON8)], freed.got.clashes);
  const gone = { ...data, orders: data.orders.filter((one) => one.id !== big.id), plan: withoutOrder(data.plan, big.id) };
  assert.deepEqual([...clashingOrders(replan(gone, MON8).data, MON8)], []);
});

test('a new order that makes an older one tight says which', () => {
  const rina = confirmed([['nastar', 26]], WED16);
  let data = saveAll([rina]);
  const { got, data: after } = save(data, confirmed([['nastar', 6]], WED16), MON8);
  assert.deepEqual([got.say, got.squeezed], ['tight', [rina.id]]);
  assert.equal(after.orders.find((one) => one.id === rina.id).slack, 1);
  assert.deepEqual([...clashingOrders(after, MON8)], []);
});

test('shorter hours: first without room to spare, only then a clash', () => {
  const data = saveAll([confirmed([['nastar', 27]], WED16)]);
  const hours = (end) => ({ ...data, settings: { ...data.settings, week: data.settings.week.map((day) => ({ ...day, end })) } });
  assert.equal(isCurrent(hours(990)), false);
  const little = replan(hours(930), MON8);
  assert.deepEqual([little.got.squeezed.length, little.got.clashes.length], [1, 0]);
  assert.equal(replan(hours(720), MON8).got.clashes.length, 1);
});

test('the schedule knows whether it is still the one for these orders and numbers', () => {
  const data = saveAll([confirmed([['nastar', 12]], WED16)]);
  assert.ok(isComplete(data));
  const menus = (change) => ({ ...data, menus: data.menus.map(change) });
  assert.ok(isComplete(menus((menu) => (menu.id === 'brownies' ? { ...menu, bake: 99 } : menu))), 'a menu nobody ordered');
  assert.ok(isComplete(menus((menu) => ({ ...menu, isExample: false, price: 1 }))), 'a price');
  assert.ok(!isCurrent(menus((menu) => (menu.id === 'nastar' ? { ...menu, bake: 40 } : menu))));
  assert.ok(!isComplete({ ...data, orders: [] }));
  assert.ok(isCurrent({ ...data, orders: [] }));
});

test('loads to come stay for an order as it was, not for one that moved or shrank', () => {
  const data = saveAll([confirmed([['hampers', 3]], WED16), confirmed([['nastar', 4]], at(4, 16))]);
  const where = openKitchen(data);
  const kept = (change) => savedLoads(where, data.plan, data.orders.map(change), MON8, []).length;
  assert.equal(kept((one) => one), data.plan.loads.length);
  const hampers = data.orders[0];
  const own = data.plan.loads.filter((load) => load.for.some((part) => part.orderId === hampers.id)).length;
  assert.equal(kept((one) => (one === hampers ? { ...one, pickDate: dateAt(1) } : one)), data.plan.loads.length - own);
  assert.ok(kept((one) => (one === hampers ? { ...one, items: [{ ...one.items[0], units: 2 }] } : one)) <= data.plan.loads.length - own);
});

test('work that is over is carried along, also when its order is gone from the kitchen', () => {
  const data = saveAll([confirmed([['nastar', 2]], at(1, 16))]);
  const { data: after } = save(data, confirmed([['nastar', 2]], at(5, 16)), at(3, 8));
  assert.equal(after.plan.loads.length, 2);
  assert.equal(stateFor(after, at(3, 8)).begun.length, 0);
});

test('three example orders: all fit, the first work on Tuesday 11.00', () => {
  const data = filled('example', MON8);
  assert.deepEqual(data.orders.map((one) => [one.buyer, one.slack]), [['Rina', SAFE], ['Dewi', SAFE], ['Bu Sari', SAFE]]);
  assert.equal(clashingOrders(data, MON8).size, 0);
  assert.equal(said(Math.min(...data.plan.loads.map(startOf))), 'Sel 11.00');
  const { reason } = answer(openKitchen(data), stateFor(data, MON8), confirmed([['nastar', 26]], WED16));
  assert.deepEqual(reason, { kind: 'hands', need: 845, free: 740 });
});

test('today in one line', () => {
  const { plan, orders } = filled('case-a', MON8);
  const line = (now) => {
    const { start: first, makes, packs, pickups, next } = todayOf(plan.loads, orders, now);
    return [said(first), makes.map((one) => one.units), packs.map((one) => one.units), pickups.length, said(next)];
  };
  assert.deepEqual(line(MON8), [null, [], [], 0, 'Sel 11.00']);
  assert.deepEqual(line(at(1, 9)), ['Sel 11.00', [6], [], 0, 'Rab 08.45']);
  assert.deepEqual(line(at(2, 7)), ['Rab 08.45', [6], [6], 1, null]);
});

test('40 made-up weeks kept order by order, some changed, moved, deleted or forced in: every schedule holds', () => {
  let state = 7;
  const roll = (sides) => (state = (state * 48271) % 2147483647) % sides;
  const seen = { saved: 0, forced: 0, changed: 0, deleted: 0, fixed: 0, begun: 0 };
  const menuIds = kitchen().data.menus.map((menu) => menu.id);
  for (let round = 0; round < 40; round++) {
    let now = MON8;
    let data = start({ settings: { people: 1 + roll(2), days: roll(2) ? { [dateAt(2)]: { away: [[540, 660]] } } : {} }, tools: [{ id: 'oven', kind: 'oven', name: 'Oven', trays: 1 + roll(3), count: 1 }] });
    for (let turn = 0; turn < 8; turn++) {
      const known = activeOrders(data.orders, now);
      const what = () => Array.from({ length: 1 + roll(2) }, () => [menuIds[roll(menuIds.length)], 1 + roll(10)]);
      const pickup = (dayOf(now) + 1 + roll(6)) * DAY + (9 + roll(9)) * 60;
      const before = data;
      let begun;
      if (known.length && roll(5) === 0) {
        seen.deleted++;
        const { id } = known[roll(known.length)];
        data = { ...data, orders: data.orders.filter((one) => one.id !== id), plan: withoutOrder(data.plan, id) };
        begun = stateFor(data, now).begun;
        data = replan(data, now).data;
      } else {
        const old = known.length && roll(4) === 0 ? known[roll(known.length)] : null;
        const fresh = old ? { ...old, ...(roll(2) ? { items: [{ ...old.items[0], units: 1 + roll(12) }] } : { pickDate: dateAt(dayOf(pickup) - dayOf(MON8)) }) } : confirmed(what(), pickup);
        if (old) seen.changed++;
        begun = stateFor(data, now, fresh.id).begun;
        const saved = save(data, fresh, now);
        data = saved.data;
        seen[saved.got.say === 'no' ? 'forced' : 'saved']++;
      }
      seen.begun += begun.length;
      const inPlan = new Set(data.plan.loads.map((load) => load.id));
      for (const load of begun) assert.ok(inPlan.has(load.id), 'begun work was lost');
      const clashes = clashingOrders(data, now);
      if (clashes.size && data.plan.loads.some((load) => before.plan?.loads.includes(load) && startOf(load) >= now)) seen.fixed++;
      const active = activeOrders(data.orders, now);
      const relevant = stateFor(data, now);
      const loads = [...relevant.begun, ...data.plan.loads.filter((load) => startOf(load) >= now)];
      // A clash is known by its missing units; everything that is in the schedule has to keep the rules.
      const problems = problemsOf(openKitchen(data), active, { loads, failed: clashes.size ? [1] : [], usedReady: [] }, now, { begun: relevant.begun });
      assert.deepEqual(problems, [], `week ${round}, turn ${turn}`);
      now += roll(6) * 120;
      if (now % DAY > 1200) now = (dayOf(now) + 1) * DAY + 480;
    }
  }
  assert.ok(seen.saved > 100 && seen.forced > 20 && seen.changed > 20 && seen.deleted > 10 && seen.fixed > 5 && seen.begun > 100, JSON.stringify(seen));
});
