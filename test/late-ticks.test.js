// Ticks, "mulai sekarang" and "belum" on the same schedule: what she ticked stays made, what is not made moves.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rearrange } from '../src/answer.js';
import { backupOf, readBackup } from '../src/backup.js';
import { DAY, dayOf } from '../src/dates.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { askedNow, recount, stepsBehind } from '../src/late.js';
import { SAFE, activeOrders, startOf } from '../src/planner.js';
import { clashingOrders, isCrowded, planRecord, stateFor } from '../src/progress.js';
import { startNow } from '../src/start-now.js';
import { LISTS } from '../src/store.js';
import { scheduleDays } from '../src/tasks.js';
import { asPlanned, isInOrder, partsOf, tick, untick } from '../src/ticks.js';
import { MON8, WED16, at, dateAt, kitchen, order, problemsOf, said } from './helpers.js';

let ids = 0;
const newId = () => `id-${++ids}`;
const withLoads = (data, loads) => ({ ...data, plan: { ...data.plan, loads } });
const loadOf = (data, id) => data.plan.loads.find((load) => load.id === id);
const partOf = (load, kind) => partsOf(load).find((part) => part.kind === kind);
const done = (data, id, kind, now) => withLoads(data, tick(openKitchen(data), data.plan.loads, [{ loadId: id, start: partOf(loadOf(data, id), kind).start }], now, newId()));

function keep(data, { plan, squeezed = [] }, now) {
  const next = { ...data, orders: data.orders.map((one) => (squeezed.includes(one.id) ? { ...one, slack: 1 } : one)) };
  return { ...next, plan: planRecord(next, plan.loads, now, newId) };
}
const replan = (data, now) => keep(data, rearrange(openKitchen(data), stateFor(data, now)), now);
const planned = (orders, now = MON8, where = kitchen()) => replan({ ...where.data, plan: null, orders: orders.map((one) => ({ status: 'confirmed', slack: SAFE, ...one })) }, now);

/** She says these steps are not made: the new data, proved. */
function notMade(data, now, undone, when = said(now)) {
  const { plan, state } = recount(data, now, new Set(undone));
  const found = rearrange(openKitchen(data), state);
  const next = keep({ ...data, plan }, found, now);
  const inPlan = new Set(found.plan.loads);
  const fixed = [state, state.unpinned].filter(Boolean).flatMap(({ begun, firm, saved }) => [...begun, ...firm, ...saved]).filter((load) => load.unfinished || inPlan.has(load));
  assert.deepEqual(problemsOf(openKitchen(data), activeOrders(next.orders, now), found.plan, now, { begun: fixed }), [], when);
  return { data: next, state, say: found.clashes.length ? 'no' : found.squeezed.length ? 'tight' : 'fits' };
}
/** As the app does it: a load that can no longer be done in this order is planned from the beginning. */
function notTicked(data, parts, now) {
  const kitchenNow = openKitchen(data);
  const before = data.plan.loads;
  const all = untick(before, parts);
  const loads = all.filter((load) => before.includes(load) || isInOrder(kitchenNow, load));
  const next = withLoads(data, loads);
  return loads.length < all.length || isCrowded(kitchenNow, loads, now) ? replan(next, now) : next;
}

test('ticked steps are not asked, but stand in the list, so that a wrong tick can be taken off there', () => {
  const data = filled('case-a', MON8);
  const now = at(1, 10);
  const [first] = [...data.plan.loads].sort((a, b) => startOf(a) - startOf(b));
  assert.deepEqual(stepsBehind(data, now), []);
  const ticked = done(data, first.id, 'prep', now);
  assert.deepEqual(stepsBehind(ticked, now).map(({ id, isOver, isAsked }) => [id, isOver, isAsked]), [[`${first.id}/prep`, true, false]]);
  assert.equal(askedNow(ticked, at(2, 8)).some(({ id }) => id === `${first.id}/prep`), false);
  const { data: after } = notMade(ticked, now, [`${first.id}/prep`]);
  assert.equal(loadOf(after, first.id), undefined, 'nothing of it is made: it is planned like any work');
  assert.equal(clashingOrders(after, now).size, 0);
});

test('dough done early, and the oven late: only the oven moves, the tick stays', () => {
  const data = planned([order([['nastar', 12]], WED16)]);
  const [first, second] = data.plan.loads.filter((load) => dayOf(startOf(load)) === dayOf(WED16)).sort((a, b) => startOf(a) - startOf(b));
  const early = first.prep[0][0] + 10;
  const ticked = done(data, first.id, 'prep', early);
  const now = first.tool[0] + 20;
  const { data: after } = notMade(ticked, now, [`${first.id}/tool`, `${second.id}/prep`]);
  const load = loadOf(after, first.id);
  assert.ok(load.tool[0] >= now && load.planned.tool[0] === load.tool[0], said(load.tool[0]));
  assert.deepEqual([load.prep, load.planned.prep, load.ticks], [loadOf(ticked, first.id).prep, first.prep, loadOf(ticked, first.id).ticks]);
  assert.deepEqual(load.planned.finish, load.finish);
  const rows = scheduleDays(after, now)[0].rows;
  assert.ok(rows.some((row) => row.isTicked && row.kind === 'prep') && rows.some((row) => !row.isTicked && row.kind === 'tool' && row.start === load.tool[0]));
});

test('a bake that moved in front of the hour its dough was planned for: not made after all, the whole load is planned again', () => {
  const data = planned([order([['nastar', 2]], at(1, 16)), order([['brownies', 2]], at(1, 14))]);
  const nastar = data.plan.loads.find(({ menuId }) => menuId === 'nastar');
  const now = nastar.prep[0][0] - 60;
  const ticked = done(data, nastar.id, 'prep', now);
  const [prep] = nastar.prep;
  const moved = { ...loadOf(ticked, nastar.id), tool: [now + 5, now + 5 + nastar.tool[1] - nastar.tool[0]] };
  moved.planned = { ...moved.planned, tool: moved.tool };
  assert.ok(moved.tool[0] < prep[1]);
  const early = withLoads(ticked, ticked.plan.loads.map((load) => (load.id === nastar.id ? moved : load)));
  assert.ok(isInOrder(openKitchen(early), moved), 'its dough is there');
  const after = notTicked(early, [{ loadId: nastar.id, start: prep[0] }], now);
  assert.equal(loadOf(after, nastar.id), undefined);
  assert.equal(clashingOrders(after, now).size, 0);
  assert.ok(after.plan.loads.filter(({ menuId }) => menuId === 'nastar').every((load) => load.prep.at(-1)[1] <= load.tool[0]));
});

test('unticking only the packing leaves a load alone whose dough and bake were ticked early', () => {
  const data = planned([order([['nastar', 2]], WED16)]);
  const [{ id }] = data.plan.loads;
  const now = startOf(data.plan.loads[0]) - 120;
  const twice = done(done(data, id, 'tool', now), id, 'finish', now + 5);
  const after = notTicked(twice, [{ loadId: id, start: partOf(loadOf(twice, id), 'finish').start }], now + 10);
  assert.equal(loadOf(after, id).ticks.length, 2);
});

for (const units of [6, 8, 12, 16]) test(`${units} Nastar pulled forward and then late: the pinned work behind makes way before an order is lost`, () => {
  const data = planned([order([['nastar', units]], WED16)]);
  const now = at(2, 8);
  const pulled = startNow(data, now);
  assert.ok(pulled);
  const pinned = withLoads(data, pulled.loads);
  const [first] = pinned.plan.loads.filter((load) => startOf(load) >= now).sort((a, b) => startOf(a) - startOf(b));
  const late = first.tool[0] + 25;
  const behind = stepsBehind(pinned, late).filter((one) => dayOf(one.start) === dayOf(now) && one.id !== `${first.id}/prep`).map(({ id }) => id);
  const { data: after, say, state } = notMade(pinned, late, behind);
  assert.ok(state.unpinned);
  assert.notEqual(say, 'no', `${said(late)}: ${behind.length} steps`);
  assert.equal(clashingOrders(after, late).size, 0);
});

test('a load that is made in part goes into a backup with its tick', () => {
  const data = filled('case-a', MON8);
  const [load] = [...data.plan.loads].sort((a, b) => startOf(a) - startOf(b));
  const now = load.tool[0] + 10;
  const after = { ...data, plan: recount(done(data, load.id, 'prep', load.prep.at(-1)[1] - 5), now, new Set([`${load.id}/tool`])).plan };
  const part = loadOf(after, load.id);
  assert.deepEqual([part.unfinished, part.tool, part.planned.tool, part.ticks.length], [true, null, null, 1]);
  const text = JSON.stringify(backupOf({ ...Object.fromEntries(LISTS.map((name) => [name, after[name] ?? []])), settings: after.settings, plan: after.plan }, now));
  assert.deepEqual(readBackup(text).stores.plan, JSON.parse(JSON.stringify(after.plan)));
});

test('made-up weeks with ticks, "mulai sekarang" and "belum" in any order: every schedule holds, no tick is lost', () => {
  let seed = 41;
  const roll = (sides) => (seed = (seed * 48271) % 2147483647) % sides;
  const menuIds = kitchen().data.menus.map((menu) => menu.id);
  const seen = { ticks: 0, unticks: 0, again: 0, pulled: 0, late: 0, lateTicked: 0, no: 0 };
  for (let round = 0; round < 60; round++) {
    let now = MON8;
    const where = kitchen({
      settings: { people: 1 + roll(2), days: roll(2) ? { [dateAt(2)]: { away: [[540, 660]] } } : {} },
      tools: [{ id: 'oven', kind: 'oven', name: 'Oven', trays: 1 + roll(3), count: 1 + roll(2) }],
    });
    let data = planned(Array.from({ length: 1 + roll(3) }, () => order([[menuIds[roll(menuIds.length)], 1 + roll(6)]], (dayOf(now) + 1 + roll(4)) * DAY + (9 + roll(9)) * 60)), now, where);
    if (clashingOrders(data, now).size) continue;
    for (let turn = 0; turn < 12; turn++) {
      const what = roll(4);
      const when = `week ${round}, turn ${turn}, ${said(now)}, ${['tick', 'untick', 'start now', 'late'][what]}`;
      const rows = scheduleDays(data, now).flatMap((day) => day.rows);
      const pick = (list) => list[roll(Math.min(list.length, 6))];
      if (what === 0 && rows.some((row) => !row.isTicked)) {
        data = withLoads(data, tick(openKitchen(data), data.plan.loads, pick(rows.filter((row) => !row.isTicked)).parts, now, newId()));
        seen.ticks++;
      } else if (what === 1 && rows.some((row) => row.isTicked)) {
        const next = notTicked(data, pick(rows.filter((row) => row.isTicked)).parts, now);
        seen.unticks++;
        if (next.plan.madeAt !== data.plan.madeAt) seen.again++;
        data = next;
      } else if (what === 2) {
        const pulled = startNow(data, now);
        if (pulled) data = withLoads(data, pulled.loads);
        seen.pulled += Boolean(pulled);
      } else if (what === 3) {
        const steps = stepsBehind(data, now);
        if (steps.length) {
          const undone = pick([...steps].reverse());
          const place = steps.filter(({ loadId }) => loadId === undone.loadId).indexOf(undone);
          const ticksOf = (one) => new Map(one.plan.loads.filter((load) => load.ticks).map((load) => [load.id, load.ticks]));
          const before = ticksOf(data);
          const late = notMade(data, now, [undone.id], when);
          const after = ticksOf(late.data);
          for (const [id, ticks] of before) {
            const kept = after.get(id)?.length ?? 0;
            if (id === undone.loadId) assert.ok(place === 0 || kept <= ticks.length, when);
            else assert.equal(kept, ticks.length, `a tick was lost: ${when}`);
          }
          seen.late++;
          seen.lateTicked += Boolean(after.get(undone.loadId));
          if (late.say === 'no') seen.no++;
          data = late.data;
        }
      }
      for (const load of data.plan.loads) {
        assert.equal(Boolean(load.ticks), Boolean(load.planned), when);
        assert.deepEqual([load.tool === null, load.finish.length === 0], [asPlanned(load).tool === null, asPlanned(load).finish.length === 0], when);
        if (!load.pack) assert.ok(isInOrder(openKitchen(data), load), `out of order: ${when}`);
        assert.ok(load.ticks?.every(({ start }) => partsOf(load).some((part) => part.start === start)) ?? true, `a tick on nothing: ${when}`);
      }
      const state = stateFor(data, now);
      assert.ok(!isCrowded(openKitchen(data), state.begun, now), `two things at once: ${when}`);
      now += roll(5) * 55;
      if (now % DAY > 1200) now = (dayOf(now) + 1) * DAY + 480;
    }
  }
  assert.ok(seen.ticks > 40 && seen.unticks > 20 && seen.pulled > 10 && seen.late > 30 && seen.lateTicked > 3, JSON.stringify(seen));
});
