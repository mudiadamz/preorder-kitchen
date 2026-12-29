// "Mulai sekarang" on a schedule that lives: ticks, steps that are not made after all, ticks taken back, in any order.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rearrange } from '../src/answer.js';
import { DAY, dayOf } from '../src/dates.js';
import { openKitchen } from '../src/kitchen.js';
import { recount, stepsBehind } from '../src/late.js';
import { SAFE, activeOrders, startOf, stepsOf } from '../src/planner.js';
import { clashingOrders, isCrowded, isCurrent, planRecord, stateFor, withLoads as planWith } from '../src/progress.js';
import { startNow } from '../src/start-now.js';
import { scheduleDays } from '../src/tasks.js';
import { isInOrder, partsOf, tick, untick } from '../src/ticks.js';
import { MON8, at, kitchen, order, problemsOf, said } from './helpers.js';

let ids = 0;
const newId = () => `id-${++ids}`;
const withLoads = (data, loads) => ({ ...data, plan: { ...data.plan, loads } });
const ended = (load) => Math.max(...stepsOf(load).map(([, end]) => end));

function keep(data, { plan, squeezed = [] }, now) {
  const next = { ...data, orders: data.orders.map((one) => (squeezed.includes(one.id) ? { ...one, slack: 1 } : one)) };
  return { ...next, plan: planRecord(next, plan.loads, now, newId) };
}
const replan = (data, now) => keep(data, rearrange(openKitchen(data), stateFor(data, now)), now);
const planned = (orders, where = kitchen(), now = MON8) =>
  replan({ ...where.data, plan: null, orders: orders.map((one) => ({ status: 'confirmed', slack: SAFE, ...one })) }, now);
const done = (data, parts, now) => withLoads(data, tick(openKitchen(data), data.plan.loads, parts, now, newId()));
/** As the app does it: work out of its order, or whose hours are given away by now, is planned anew. */
function undone(data, parts, now) {
  const before = data.plan.loads;
  const all = untick(before, parts);
  const next = withLoads(data, all.filter((load) => before.includes(load) || isInOrder(openKitchen(data), load)));
  return next.plan.loads.length < all.length || isCrowded(openKitchen(next), next.plan.loads, now) ? replan(next, now) : next;
}
function notMade(data, steps, now) {
  const { plan, state } = recount(data, now, new Set(steps));
  return keep({ ...data, plan }, rearrange(openKitchen(data), state), now);
}

/** What breaks a rule of the kitchen in all that is still to come. */
function problemsIn(data, now) {
  const active = activeOrders(data.orders, now);
  const on = new Set(active.map(({ id }) => id));
  const loads = data.plan.loads.filter((load) => ended(load) > now || load.for.some(({ orderId }) => on.has(orderId)));
  const begun = loads.filter((load) => startOf(load) < now || load.ticks || load.unfinished);
  return problemsOf(openKitchen(data), active, { loads, failed: clashingOrders(data, now).size ? [1] : [], usedReady: [] }, now, { begun });
}

test('hampers are not put together early while something that goes into them is made in part', () => {
  const data = planned([order([['hampers', 2]], at(1, 17))]);
  const now = at(1, 8);
  const pack = data.plan.loads.find((load) => load.pack);
  const inside = data.plan.loads.find((load) => load.tool);
  const early = startNow(data, now).loads.find(({ id }) => id === pack.id);
  assert.ok(startOf(early) < startOf(pack), 'they come forward when nothing is wrong');
  const part = { ...inside, tool: null, finish: [], unfinished: true };
  const stuck = withLoads(data, data.plan.loads.map((load) => (load === inside ? part : load)));
  const after = startNow(stuck, now)?.loads ?? stuck.plan.loads;
  assert.deepEqual(after.find(({ id }) => id === pack.id).finish, pack.finish);
  assert.ok(after.includes(part));
});

test('hampers stay where they are while something that goes into them has no place in the schedule', () => {
  const data = planned([order([['hampers', 2]], at(1, 17))]);
  const now = at(1, 8);
  const pack = data.plan.loads.find((load) => load.pack);
  const packedIn = (loads) => loads.find(({ id }) => id === pack.id).finish;
  for (const missing of [['kastengel'], ['nastar', 'kastengel']]) {
    const short = { ...data, plan: planWith(data, data.plan.loads.filter(({ menuId }) => !missing.includes(menuId))) };
    assert.ok(isCurrent(short));
    assert.equal(clashingOrders(short, now).size, 1);
    const after = startNow(short, now);
    assert.deepEqual(packedIn(after?.loads ?? short.plan.loads), pack.finish, missing.join());
    assert.equal(Boolean(after), missing.length === 1, 'the nastar that has a place still comes forward');
  }
});

test('hampers come forward when all that goes into them is made and ticked, also beside an order that clashes', () => {
  const noon = at(1, 12);
  let data = planned([order([['hampers', 2]], at(1, 17)), order([['nastar', 2]], at(1, 17))]);
  const other = data.orders[1].id;
  data = { ...data, plan: planWith(data, data.plan.loads.filter((load) => load.for.every(({ orderId }) => orderId !== other))) };
  for (;;) {
    const row = scheduleDays(data, noon).flatMap(({ rows }) => rows).find(({ kind, isTicked }) => kind !== 'pack' && !isTicked);
    if (!row) break;
    data = done(data, row.parts, noon);
  }
  assert.deepEqual([...clashingOrders(data, noon)], [other]);
  const pack = data.plan.loads.find((load) => load.pack);
  const early = startNow(data, noon).loads.find(({ id }) => id === pack.id);
  assert.equal(said(startOf(early)), 'Sel 13.00', 'right after the break');
  assert.ok(startOf(pack) > startOf(early));
});

test('80 made-up weeks of ticks, "belum", ticks taken back and "mulai sekarang": nothing later, no tick lost, every rule holds', () => {
  let seed = 17;
  const roll = (sides) => (seed = (seed * 48271) % 2147483647) % sides;
  const menuIds = kitchen().data.menus.map((menu) => menu.id);
  const seen = { pressed: 0, afterLate: 0, rest: 0, late: 0, back: 0, clash: 0 };
  for (let round = 0; round < 80; round++) {
    const where = kitchen({ settings: { people: 1 + roll(2) }, tools: [{ id: 'oven', kind: 'oven', name: 'Oven', trays: 1 + roll(3), count: 1 + roll(2) }] });
    let now = MON8;
    let data = planned(Array.from({ length: 1 + roll(3) }, () =>
      order([[menuIds[roll(menuIds.length)], 1 + roll(6)]], (dayOf(now) + 1 + roll(3)) * DAY + (9 + roll(9)) * 60)), where);
    let wasLate = false;
    for (let turn = 0; turn < 12; turn++) {
      now += 15 + roll(6) * 35;
      if (now % DAY > 1080) now = (dayOf(now) + 1) * DAY + 480 + roll(60);
      const when = `week ${round}, turn ${turn}, ${said(now)}`;
      const rows = scheduleDays(data, now)[0]?.rows ?? [];
      const what = roll(4);
      const open = rows.filter((row) => !row.isTicked);
      const over = rows.filter((row) => row.isTicked);
      if (what < 2 && open.length) data = done(data, open[roll(Math.min(3, open.length))].parts, now);
      else if (what === 2 && over.length) {
        data = undone(data, over[roll(over.length)].parts, now);
        seen.back++;
      } else if (what === 3) {
        const steps = stepsBehind(data, now);
        if (steps.length) {
          data = notMade(data, [steps[steps.length - 1 - roll(Math.min(3, steps.length))].id], now);
          wasLate = true;
          seen.late++;
        }
      }
      if (roll(3) === 0) continue;

      const before = problemsIn(data, now);
      const pulled = startNow(data, now);
      if (!pulled) continue;
      const next = withLoads(data, pulled.loads);
      seen.pressed++;
      if (wasLate) seen.afterLate++;
      if (clashingOrders(data, now).size) seen.clash++;
      assert.ok(pulled.startsAt >= now, when);
      assert.equal(startNow(next, now), null, `${when}: again`);
      assert.deepEqual([...clashingOrders(next, now)], [...clashingOrders(data, now)], when);
      for (const [index, load] of pulled.loads.entries()) {
        const was = data.plan.loads[index];
        assert.equal(load.id, was.id, when);
        assert.ok(ended(load) <= ended(was), `${when}: later`);
        assert.equal(load.ticks?.length, was.ticks?.length, `${when}: a tick was lost`);
        if (load.unfinished) assert.equal(load, was, `${when}: made in part, not hers to move`);
        if (load !== was && load.ticks) seen.rest++;
        if (!load.pack) assert.ok(isInOrder(where, load), `${when}: out of order`);
        assert.ok(load.ticks?.every(({ start }) => partsOf(load).some((part) => part.start === start)) ?? true, `${when}: a tick on nothing`);
      }
      const known = new Set(before.map((problem) => JSON.stringify(problem)));
      assert.deepEqual(problemsIn(next, now).filter((problem) => !known.has(JSON.stringify(problem))), [], when);
      data = next;
    }
  }
  if (process.env.SHOW) console.log(JSON.stringify(seen));
  assert.ok(seen.pressed > 60 && seen.afterLate > 15 && seen.rest > 15 && seen.late > 40 && seen.back > 20, JSON.stringify(seen));
});
