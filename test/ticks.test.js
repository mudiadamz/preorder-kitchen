// Ticks: what is done early gives its hours back, and a tick that is taken back leaves nothing behind.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, rearrange } from '../src/answer.js';
import { backupOf, readBackup } from '../src/backup.js';
import { DAY, dayOf } from '../src/dates.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { SAFE, activeOrders, startOf } from '../src/planner.js';
import { clashingOrders, isComplete, isCrowded, planRecord, stateFor } from '../src/progress.js';
import { rowText, rowTime } from '../src/screens/numbers.js';
import { startNow } from '../src/start-now.js';
import { LISTS } from '../src/store.js';
import { rowState, scheduleDays, todayOf } from '../src/tasks.js';
import { partsOf, tick, untick } from '../src/ticks.js';
import { MON8, WED16, at, dateAt, kitchen, order, problemsOf, said } from './helpers.js';

let ids = 0;
const newId = () => `id-${++ids}`;
const caseA = () => filled('case-a', MON8);
const withLoads = (data, loads) => ({ ...data, plan: { ...data.plan, loads } });
const rowsOn = (data, now, day) => scheduleDays(data, now).find((one) => one.day === dayOf(at(day, 0)))?.rows ?? [];
const done = (data, row, now) => withLoads(data, tick(openKitchen(data), data.plan.loads, row.parts, now, newId()));
const undone = (data, row) => withLoads(data, untick(data.plan.loads, row.parts));
const linesOf = (data, rows) => rows.map((row) => `${row.isTicked ? 'x' : '-'} ${rowTime(row)} ${rowText(openKitchen(data), row)}`);

function planned(orders, { now = MON8, where = kitchen() } = {}) {
  const data = { ...where.data, plan: null, orders: orders.map((one) => ({ status: 'confirmed', slack: SAFE, ...one })) };
  return replan(data, now);
}
function replan(data, now) {
  const got = rearrange(openKitchen(data), stateFor(data, now));
  const next = { ...data, orders: data.orders.map((one) => (got.squeezed.includes(one.id) ? { ...one, slack: 1 } : one)) };
  return { ...next, plan: planRecord(next, got.plan.loads, now, newId) };
}
/** The most Nastar more for Wednesday that fit with room to spare. */
function safeMore(data, now) {
  let most = 0;
  for (let units = 1; units <= 12; units++) {
    if (answer(openKitchen(data), stateFor(data, now), order([['nastar', units]], WED16)).say === 'fits') most = units;
  }
  return most;
}

test('three bakes out by Tuesday 14.00: 3 more fit for Wednesday, not 1', () => {
  let data = caseA();
  const now = at(1, 14);
  assert.equal(safeMore(data, now), 1);
  for (const row of rowsOn(data, now, 1).filter(({ kind }) => kind === 'tool')) data = done(data, row, now);
  assert.ok(rowsOn(data, now, 1).every((row) => row.isTicked));
  assert.equal(safeMore(data, now), 3);
  for (const row of rowsOn(data, now, 1).filter(({ kind }) => kind === 'tool')) data = undone(data, row);
  assert.equal(safeMore(data, now), 1);
  assert.deepEqual(data, caseA());
});

test('a step under way ends now, rounded to 5 minutes; the next one stays at its hour', () => {
  const data = caseA();
  const [row, oven] = rowsOn(data, MON8, 1);
  assert.deepEqual([said(row.start), said(row.end)], ['Sel 11.00', 'Sel 12.00']);
  const after = done(data, row, at(1, 11, 32));
  const load = after.plan.loads.find(({ id }) => id === row.parts[0].loadId);
  assert.deepEqual(load.prep.flat().map(said), ['Sel 11.00', 'Sel 11.35']);
  assert.equal(load.tool[0], oven.start);
  assert.deepEqual(linesOf(after, rowsOn(after, at(1, 11, 32), 1)).slice(0, 2), [
    'x 11.00-12.00 Siapin 2 loyang Nastar', `- ${rowTime(oven)} ${rowText(openKitchen(data), oven)}`]);
  assert.equal(rowState(rowsOn(after, at(1, 11, 32), 1)[0], at(1, 11, 32)), 'done');
});

test('a step whose hour is over keeps it; ticked before its hour it is over all the same', () => {
  const data = caseA();
  const [row] = rowsOn(data, MON8, 1);
  const times = (one) => { const load = one.plan.loads.find(({ id }) => id === row.parts[0].loadId); return [load.prep, load.tool, load.finish]; };
  assert.deepEqual(times(done(data, row, at(1, 13))), times(data));
  for (const now of [at(1, 8), at(1, 0), at(1, 0, 2), at(0, 23, 59), at(1, 11)]) {
    const [prep, tool] = times(done(data, row, now));
    assert.ok(prep.length === 1 && prep[0][0] < now && prep[0][0] < prep[0][1] && prep[0][1] >= now && prep[0][1] < now + 5, said(now));
    assert.deepEqual(tool, times(data)[1]);
  }
});

test('out of the oven means it was prepared; not prepared after all means nothing after it is done', () => {
  const data = caseA();
  const now = at(2, 14, 50);
  const packing = (one) => rowsOn(one, now, 2).at(-1);
  const all = done(data, packing(data), now);
  assert.ok([...rowsOn(all, now, 2)].every((row) => row.isTicked));
  assert.ok(all.plan.loads.every((load) => load.ticks.length === partsOf(load).length), 'also the bakes of Tuesday');
  assert.deepEqual(undone(all, rowsOn(all, now, 2)[0]), data, 'one tap is taken back whole');

  let slowly = data;
  for (let place = 0; place < rowsOn(data, now, 2).length; place++) slowly = done(slowly, rowsOn(slowly, now, 2)[place], now);
  slowly = undone(slowly, rowsOn(slowly, now, 2)[0]);
  assert.deepEqual(rowsOn(slowly, now, 2).map((row) => row.isTicked), [false, false, true, true, true, true, false]);
  slowly = undone(done(slowly, packing(slowly), now), packing(slowly));
  assert.deepEqual(rowsOn(slowly, now, 2).map((row) => row.isTicked), [false, false, true, true, true, true, false]);
});

test('ticks say nothing about orders: the schedule stays complete, and the same row twice changes nothing', () => {
  const data = caseA();
  const [row] = rowsOn(data, MON8, 1);
  const once = done(data, row, at(1, 9));
  assert.ok(isComplete(once) && clashingOrders(once, at(1, 9)).size === 0);
  assert.deepEqual(done(once, rowsOn(once, at(1, 9), 1)[0], at(1, 10)), once);
  assert.deepEqual(untick(data.plan.loads, row.parts), data.plan.loads);
  assert.deepEqual(tick(openKitchen(data), data.plan.loads, [{ loadId: 'gone', start: 5 }], MON8, 'x'), data.plan.loads);
});

test('work with a break in it: the first half ticked leaves the second half to do', () => {
  const where = kitchen({ menus: [{ ...kitchen().menu('brownies'), id: 'rolls', name: 'Roti', prepPerTray: 240, trays: 1, units: 1 }] });
  let data = planned([order([['rolls', 1]], at(1, 17))], { where });
  const rows = () => scheduleDays(data, MON8).flatMap((day) => day.rows).filter(({ kind }) => kind === 'prep');
  assert.ok(rows().length > 1 && rows()[1].goesOn, 'the plan has a break in it');
  const start = data;
  const [first, second] = rows();
  data = done(data, first, first.end - 20);
  assert.deepEqual(rows().map((row) => row.isTicked), [true, false]);
  const [load] = data.plan.loads;
  assert.deepEqual([load.prep.filter(([from]) => from < second.start).at(-1)[1], load.prep.at(-1)[1]], [first.end - 20, second.end]);
  data = done(start, second, second.start + 10);
  assert.deepEqual(rows().map((row) => row.isTicked), [true, true]);
  assert.equal(data.plan.loads[0].prep.at(-1)[1], second.start + 10);
  assert.deepEqual(undone(data, rows()[0]), start);
});

test('decorating over two days: each day is ticked by itself', () => {
  const where = kitchen();
  const data = planned([order([['birthday-cake', 4]], at(4, 16))], { where: openKitchen({ ...where.data, tools: where.data.tools.map((tool) => ({ ...tool, trays: 6 })) }) });
  const cakes = data.plan.loads.find((load) => load.sittings);
  assert.ok(cakes, 'the plan has decorating on more days than one');
  const [first, second] = cakes.sittings.map(({ day }) => day - dayOf(MON8));
  const finishing = (one, day) => rowsOn(one, MON8, day).filter(({ kind }) => kind === 'finish');
  const half = finishing(data, first).reduce((sum, row) => done(sum, row, at(first, 16, 30)), data);
  assert.ok(finishing(half, first).every((row) => row.isTicked) && finishing(half, second).every((row) => !row.isTicked));
  assert.deepEqual(linesOf(half, finishing(half, second)), linesOf(data, finishing(data, second)));
});

test('a package put together early: what is in it is made, and nothing is short when the schedule is made again', () => {
  const data = planned([order([['hampers', 3]], at(4, 10))]);
  const now = at(1, 9);
  const day = scheduleDays(data, now).find(({ rows }) => rows.some(({ kind }) => kind === 'pack'));
  const packed = done(data, day.rows.find(({ kind }) => kind === 'pack'), now);
  assert.ok(packed.plan.loads.every((load) => load.ticks));
  assert.equal(clashingOrders(replan(packed, now), now).size, 0);
  assert.equal(scheduleDays(packed, now)[0].next, null, 'nothing is left to begin');
  assert.deepEqual(undone(packed, rowsOn(packed, now, day.day - dayOf(MON8)).find(({ kind }) => kind === 'pack')), data);
});

test('the first screen and the schedule still say the same, and the next start is one that is not done', () => {
  let data = caseA();
  const now = at(0, 15);
  const [prep] = rowsOn(data, now, 1);
  data = done(data, prep, now);
  const [today] = scheduleDays(data, now);
  const line = todayOf(data.plan.loads, data.orders, now);
  assert.deepEqual([today.start, today.makes, today.next], [line.start, line.makes, line.next]);
  assert.equal(line.start, null);
  assert.equal(said(today.next), 'Sel 13.30', 'its dough is done, the oven is not');
});

test('hours that were given away are seen when a tick is taken back', () => {
  let data = caseA();
  const now = at(1, 14);
  for (const row of rowsOn(data, now, 1).filter(({ kind }) => kind === 'tool')) data = done(data, row, now);
  assert.ok(!isCrowded(openKitchen(data), data.plan.loads, now));
  const more = order([['nastar', 3]], WED16, { status: 'confirmed', slack: SAFE });
  const got = answer(openKitchen(data), stateFor(data, now), more);
  assert.equal(got.say, 'fits');
  data = { ...data, orders: [...data.orders, more] };
  data.plan = planRecord(data, got.plan.loads, now, newId);
  for (const row of rowsOn(data, now, 1).filter(({ kind, isTicked }) => kind === 'tool' && isTicked)) data = undone(data, row);
  assert.ok(isCrowded(openKitchen(data), data.plan.loads, now));
  data = replan(data, now);
  assert.ok(!isCrowded(openKitchen(data), data.plan.loads, now));
});

test('what is pulled forward uses the hours of a tick, and makes way when that tick is taken back', () => {
  const start = caseA();
  const now = at(1, 11);
  const [prep, row] = rowsOn(start, now, 1); // the first bake is out already, and so its dough was made
  let data = done(start, row, now);
  const pulled = startNow(data, now);
  assert.ok(pulled && pulled.startsAt >= now && pulled.startsAt < prep.end, 'the hour of that dough is free');
  assert.deepEqual(pulled.loads.filter((load) => load.ticks), data.plan.loads.filter((load) => load.ticks), 'what is ticked stays');
  data = undone(withLoads(data, pulled.loads), row);
  assert.ok(isCrowded(openKitchen(data), data.plan.loads, now));
  data = replan(data, now);
  assert.ok(!isCrowded(openKitchen(data), data.plan.loads, now));
  assert.equal(clashingOrders(data, now).size, 0);
});

test('ticks go into a backup and come back; broken ones cost the schedule, not the orders', () => {
  const data = caseA();
  const ticked = done(data, rowsOn(data, MON8, 1)[0], at(1, 9));
  const text = (one) => JSON.stringify(backupOf({ ...Object.fromEntries(LISTS.map((name) => [name, one[name] ?? []])), settings: one.settings, plan: one.plan }, at(1, 9)));
  assert.deepEqual(readBackup(text(ticked)).stores.plan, JSON.parse(JSON.stringify(ticked.plan)));
  const broken = structuredClone(ticked);
  delete broken.plan.loads.find((load) => load.ticks).planned;
  const { stores } = readBackup(text(broken));
  assert.deepEqual([stores.plan, stores.orders.length], [undefined, 1]);
});

test('15 made-up weeks, ticked and unticked as they go: every schedule holds and nothing begun is lost', () => {
  let seed = 23;
  const roll = (sides) => (seed = (seed * 48271) % 2147483647) % sides;
  const seen = { early: 0, late: 0, exact: 0, crowded: 0, orders: 0 };
  const menuIds = kitchen().data.menus.map((menu) => menu.id);
  for (let round = 0; round < 15; round++) {
    const where = kitchen({ settings: { people: 1 + roll(2), days: roll(2) ? { [dateAt(2)]: { away: [[540, 660]] } } : {} }, tools: [{ id: 'oven', kind: 'oven', name: 'Oven', trays: 1 + roll(3), count: 1 + roll(2) }] });
    let data = { ...where.data, orders: [], plan: null };
    let now = MON8;
    for (let turn = 0; turn < 8; turn++) {
      const add = () => {
        const pickup = (dayOf(now) + 1 + roll(5)) * DAY + (9 + roll(9)) * 60;
        const fresh = order([[menuIds[roll(menuIds.length)], 1 + roll(8)]], pickup, { status: 'confirmed', slack: SAFE });
        data = replan({ ...data, orders: [...data.orders, fresh] }, now);
        seen.orders++;
      };
      const proof = (what) => {
        const state = stateFor(data, now);
        const loads = [...state.begun, ...data.plan.loads.filter((load) => !load.ticks && startOf(load) >= now)];
        const clashes = clashingOrders(data, now);
        const problems = problemsOf(openKitchen(data), activeOrders(data.orders, now), { loads, failed: clashes.size ? [1] : [], usedReady: [] }, now, { begun: state.begun });
        // Of an order that clashes, the packing may stand before the part it never had room for: so it was before ticks.
        const known = clashes.size ? ['part after its package'] : [];
        assert.deepEqual(problems.filter((one) => !known.includes(one)), [], `week ${round}, turn ${turn}, ${what}`);
      };
      add();
      proof('an order');
      const rows = scheduleDays(data, now).flatMap((day) => day.rows).filter((row) => !row.isTicked);
      if (rows.length) {
        const row = rows[roll(Math.min(rows.length, 6))];
        seen[row.end > now ? 'early' : 'late']++;
        const before = data;
        data = done(data, row, now);
        proof('a tick');
        const again = () => scheduleDays(data, now).flatMap((day) => day.rows).find((one) => one.isTicked && one.parts.some((part) => row.parts.some((other) => other.loadId === part.loadId && other.start === part.start)));
        if (roll(3) === 0) {
          assert.deepEqual(undone(data, again()), before);
          seen.exact++;
        }
        if (roll(2)) {
          const ticked = data.plan.loads.filter((load) => load.ticks).map((load) => load.id);
          add();
          assert.ok(ticked.every((id) => data.plan.loads.find((load) => load.id === id)?.ticks), 'a tick was lost');
          proof('an order after a tick');
          if (roll(2)) {
            data = undone(data, again());
            if (isCrowded(openKitchen(data), data.plan.loads, now)) {
              seen.crowded++;
              data = replan(data, now);
            }
            proof('a tick taken back');
          }
        }
      }
      now += roll(6) * 95;
      if (now % DAY > 1200) now = (dayOf(now) + 1) * DAY + 480;
    }
  }
  assert.ok(seen.early > 50 && seen.late > 5 && seen.exact > 20 && seen.crowded > 2, JSON.stringify(seen));
});
