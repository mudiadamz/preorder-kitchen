// "Mulai sekarang": today's work at the front of the free hours, and what happens to its fixed place afterwards.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, rearrange } from '../src/answer.js';
import { DAY, dayOf } from '../src/dates.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { activeOrders, startOf, stepsOf } from '../src/planner.js';
import { clashingOrders, isComplete, planRecord, stateFor } from '../src/progress.js';
import { rowText, rowTime } from '../src/screens/numbers.js';
import { startNow } from '../src/start-now.js';
import { scheduleDays } from '../src/tasks.js';
import { partsOf, tick, untick } from '../src/ticks.js';
import { MON8, WED16, at, dateAt, kitchen, order, problemsOf, said } from './helpers.js';

const TUE8 = at(1, 8);
let made = 0;
const keep = (data, loads, now) => ({ ...data, plan: planRecord(data, loads, now, () => `load-${++made}`) });

function replan(data, now) {
  const got = rearrange(openKitchen(data), stateFor(data, now));
  const orders = data.orders.map((one) => (got.squeezed.includes(one.id) ? { ...one, slack: 1 } : one));
  return keep({ ...data, orders }, got.plan.loads, now);
}
const planned = (orders, { now = MON8, where = kitchen() } = {}) =>
  replan({ ...where.data, plan: null, orders: orders.map((one) => ({ status: 'confirmed', slack: 1.15, ...one })) }, now);
/** Pressed: the schedule that is kept then. */
const pressed = (data, now) => keep(data, startNow(data, now).loads, now);
const linesOf = (data, now) => scheduleDays(data, now)[0].rows.map((row) => `${rowTime(row)} ${rowText(openKitchen(data), row)}`);
const ended = (load) => Math.max(...stepsOf(load).map(([, end]) => end));

/** The rules of the kitchen hold for all that is still to come, pinned work too. */
function problemsIn(data, now) {
  const active = activeOrders(data.orders, now);
  const on = new Set(active.map(({ id }) => id));
  const loads = data.plan.loads.filter((load) => ended(load) > now || load.for.some(({ orderId }) => on.has(orderId)));
  const begun = loads.filter((load) => startOf(load) < now);
  return problemsOf(openKitchen(data), active, { loads, failed: clashingOrders(data, now).size ? [1] : [], usedReady: [] }, now, { begun });
}

test('12 Nastar for Wednesday, pressed on Tuesday 08.00: the last oven at 11.10 instead of 15.40', () => {
  const data = filled('case-a', MON8);
  const before = linesOf(data, TUE8);
  assert.match(before[0], /^11\.00-12\.00 Siapin/);
  const after = pressed(data, TUE8);
  assert.deepEqual(linesOf(after, TUE8), [
    '08.00-09.00 Siapin 2 loyang Nastar',
    '09.00 Oven: Nastar, 2 loyang, panggang 35 menit',
    '09.05-10.05 Siapin 2 loyang Nastar',
    '10.05 Oven: Nastar, 2 loyang, panggang 35 menit',
    '10.10-11.10 Siapin 2 loyang Nastar',
    '11.10 Oven: Nastar, 2 loyang, panggang 35 menit',
  ]);
  const last = Math.max(...after.plan.loads.filter((load) => dayOf(startOf(load)) === dayOf(TUE8)).map((load) => load.tool[1]));
  assert.equal(said(last), 'Sel 12.00');
  assert.deepEqual(problemsIn(after, TUE8), []);
});

test('what is packed tomorrow is still packed tomorrow, and tomorrow itself does not move', () => {
  const data = filled('case-a', MON8);
  const after = pressed(data, TUE8);
  const tomorrow = (one) => scheduleDays(one, TUE8)[1].rows.map((row) => [row.kind, row.start, row.end]);
  assert.deepEqual(tomorrow(after), tomorrow(data));
  assert.deepEqual(after.plan.loads.map((load) => Boolean(load.pinned)), data.plan.loads.map((load) => dayOf(startOf(load)) === dayOf(TUE8)));
});

test('there is nothing to press: no work today, all of it begun, pressed already, or no schedule for these numbers', () => {
  const data = filled('case-a', MON8);
  assert.equal(startNow(data, MON8), null, 'the work is tomorrow');
  assert.equal(startNow(data, at(1, 16)), null, 'the last load has begun');
  assert.equal(startNow(pressed(data, TUE8), TUE8), null, 'a second time');
  assert.equal(startNow({ ...data, menus: data.menus.map((menu) => (menu.id === 'nastar' ? { ...menu, bake: 50 } : menu)) }, TUE8), null);
  assert.equal(startNow({ ...data, plan: null }, TUE8), null);
  assert.equal(startNow({ ...data, plan: null, orders: [] }, TUE8), null);
});

test('begun work stays where it is, the rest goes on behind it', () => {
  const data = filled('case-a', MON8);
  assert.equal(startNow(data, at(1, 11, 30)), null, 'her hands and the oven leave no hour before the next tray');
  // The second load falls away: the third takes its hour, the first is begun and stays.
  const early = pressed(data, TUE8);
  const now = at(1, 8, 30);
  const later = pressed({ ...early, plan: { ...early.plan, loads: early.plan.loads.filter((load) => said(startOf(load)) !== 'Sel 09.05') } }, now);
  assert.deepEqual(linesOf(later, now).filter((line) => line.includes('Siapin')).map((line) => line.slice(0, 5)), ['08.00', '09.05']);
});

test('a minute past the grid, before opening and in the break: the first hour that is really free', () => {
  const data = filled('case-a', MON8);
  assert.equal(said(startNow(data, at(1, 8, 2)).startsAt), 'Sel 08.05');
  assert.equal(said(startNow(data, at(1, 5)).startsAt), 'Sel 08.00');
  const where = kitchen({ settings: { days: { [dateAt(1)]: { away: [[480, 600]] } } } });
  const away = planned([order([['nastar', 4]], at(2, 9))], { where });
  assert.equal(said(startNow(away, TUE8).startsAt), 'Sel 10.00');
  const lunch = planned([order([['risol', 10]], at(1, 17))]);
  assert.equal(said(startOf(lunch.plan.loads[0])), 'Sel 14.55');
  assert.equal(said(startNow(lunch, at(1, 12, 10)).startsAt), 'Sel 13.00');
});

test('packing of today comes forward too, but only when things are cool and after dough and oven', () => {
  const data = planned([order([['nastar', 6]], at(1, 17))]);
  const after = pressed(data, TUE8);
  assert.deepEqual(problemsIn(after, TUE8), []);
  const lines = linesOf(after, TUE8);
  assert.deepEqual(lines.filter((line) => line.includes('Oven')).map((line) => line.slice(0, 5)), ['09.00', '10.05', '11.10'], lines.join('\n'));
  const packed = (one) => Math.max(...one.plan.loads.flatMap((load) => load.finish.map(([, end]) => end)));
  assert.ok(packed(after) < packed(data), `${said(packed(after))} is before ${said(packed(data))}`);
});

test('hampers are put together after what goes into them, and earlier than planned', () => {
  const data = planned([order([['hampers', 2]], at(1, 17))]);
  const after = pressed(data, TUE8);
  const pack = (one) => Math.min(...one.plan.loads.filter((load) => load.pack).map(startOf));
  const inside = Math.max(...after.plan.loads.filter((load) => !load.pack).map(ended));
  assert.ok(pack(after) < pack(data));
  assert.ok(inside <= pack(after));
  assert.deepEqual(problemsIn(after, TUE8), []);
});

test('nothing is made before it may be: dough for tomorrow waits no longer than it can', () => {
  const night = { ...kitchen().data.menus.find((menu) => menu.id === 'brownies'), id: 'night', name: 'Roti', chill: 900, doughWait: 120, earliestDaysBefore: 0 };
  const data = planned([order([['night', 2]], WED16)], { where: kitchen({ menus: [night] }) });
  const [load] = startNow(data, TUE8).loads;
  assert.deepEqual([said(startOf(data.plan.loads[0])), said(startOf(load))], ['Sel 15.55', 'Sel 14.25']);
  assert.equal(said(load.tool[0]), 'Rab 08.00');
  assert.equal(load.tool[0] - load.prep.at(-1)[1], 900 + 120);
});

test('pressed, and the hours of the afternoon are free for another order', () => {
  const data = filled('case-a', MON8);
  const now = at(1, 12, 5);
  const safe = (one) => {
    let units = 0;
    while (answer(openKitchen(one), stateFor(one, now), order([['nastar', units + 1]], WED16)).say === 'fits') units++;
    return units;
  };
  const usual = safe(data);
  assert.ok(safe(pressed(data, TUE8)) > usual, `more than ${usual}`);
});

test('a new order, another date with other hours: the pinned work keeps its place', () => {
  const after = pressed(filled('case-a', MON8), TUE8);
  const pins = after.plan.loads.filter((load) => load.pinned);
  const more = replan({ ...after, orders: [...after.orders, order([['brownies', 4]], at(3, 12), { status: 'confirmed', slack: 1.15 })] }, TUE8);
  assert.ok(pins.every((load) => more.plan.loads.includes(load)));
  const friday = replan({ ...after, settings: { ...after.settings, days: { [dateAt(4)]: { closed: true } } } }, TUE8);
  assert.ok(pins.every((load) => friday.plan.loads.includes(load)));
});

test('a pin is no fact: work that nobody asks for any more is not made', () => {
  const after = pressed(filled('case-a', MON8), TUE8);
  const [rina] = after.orders;
  const off = replan({ ...after, orders: [{ ...rina, status: 'cancelled' }] }, TUE8);
  assert.equal(off.plan.loads.length, 0);
  const fewer = replan({ ...after, orders: [{ ...rina, items: [{ ...rina.items[0], units: 2 }] }] }, TUE8);
  assert.equal(fewer.plan.loads.reduce((sum, load) => sum + load.units, 0), 2);
  assert.deepEqual(problemsIn(fewer, TUE8), []);
  const other = replan({ ...after, orders: [{ ...rina, items: [{ ...rina.items[0], menuId: 'kastengel' }] }] }, TUE8);
  assert.ok(other.plan.loads.every((load) => load.menuId === 'kastengel'));
  const sooner = replan({ ...after, orders: [{ ...rina, pickDate: dateAt(1), pickMinute: 13 * 60, items: [{ ...rina.items[0], units: 4 }] }] }, TUE8);
  assert.deepEqual([problemsIn(sooner, TUE8), clashingOrders(sooner, TUE8).size], [[], 0]);
  // The first tray is in her hands: that one is a fact.
  assert.equal(replan({ ...after, orders: [{ ...rina, status: 'cancelled' }] }, at(1, 8, 30)).plan.loads.length, 1);
});

test('what she ticked before its hour, or made in part, is no pin: it is not let go', () => {
  const data = filled('case-a', MON8);
  const second = data.plan.loads.find((load) => said(startOf(load)) === 'Sel 13.35');
  const [ticked] = tick(openKitchen(data), [{ ...second, pinned: true }], [{ loadId: second.id, start: startOf(second) }], TUE8, 'tap');
  const unfinished = { ...second, pinned: true, unfinished: true };
  for (const marked of [ticked, unfinished]) {
    const told = { ...data, plan: { ...data.plan, loads: data.plan.loads.map((load) => (load === second ? marked : load)) } };
    const { begun } = stateFor({ ...told, orders: [{ ...data.orders[0], items: [{ ...data.orders[0].items[0], units: 1 }] }] }, TUE8);
    assert.deepEqual(begun.find(({ id }) => id === marked.id), marked);
    if (marked === unfinished) assert.ok(startNow(told, TUE8).loads.includes(marked), 'not moved');
  }
});

// ---------------------------------------------------------------- after a tick

const rowsToday = (data, now) => scheduleDays(data, now)[0].rows;
let taps = 0;
const ticked = (data, row, now) => ({ ...data, plan: { ...data.plan, loads: tick(openKitchen(data), data.plan.loads, row.parts, now, `tap-${++taps}`) } });
const unticked = (data, row) => ({ ...data, plan: { ...data.plan, loads: untick(data.plan.loads, row.parts) } });
const marks = (data, now) => rowsToday(data, now).map((row, index) => `${row.isTicked ? 'x' : '-'} ${linesOf(data, now)[index]}`);

test('she began by herself and ticks the first dough at 08.50: pressed, its oven is next and the rest follows', () => {
  const now = at(1, 8, 50);
  const data = filled('case-a', MON8);
  const early = ticked(data, rowsToday(data, now)[0], now);
  assert.equal(marks(early, now)[1].slice(0, 7), '- 13.30', 'the oven stays at its hour until she presses');
  const got = startNow(early, now);
  assert.equal(said(got.startsAt), 'Sel 08.50');
  const after = keep(early, got.loads, now);
  assert.deepEqual(marks(after, now), [
    'x 07.50-08.50 Siapin 2 loyang Nastar',
    '- 08.50 Oven: Nastar, 2 loyang, panggang 35 menit',
    '- 08.55-09.55 Siapin 2 loyang Nastar',
    '- 09.55 Oven: Nastar, 2 loyang, panggang 35 menit',
    '- 10.00-11.00 Siapin 2 loyang Nastar',
    '- 11.00 Oven: Nastar, 2 loyang, panggang 35 menit',
  ]);
  assert.deepEqual(problemsIn(after, now), []);
  assert.equal(startNow(after, now), null, 'a second time');
});

test('ticked, pressed, and the tick taken back: whole work in its order, before now', () => {
  const now = at(1, 11, 32);
  const data = filled('case-a', MON8);
  const after = pressed(ticked(data, rowsToday(data, now)[0], now), now);
  assert.equal(marks(after, now)[0], 'x 10.35-11.35 Siapin 2 loyang Nastar');
  assert.equal(marks(after, now)[1].slice(0, 7), '- 11.35');
  const back = unticked(after, rowsToday(after, now)[0]);
  const load = back.plan.loads.find((one) => said(startOf(one)) === 'Sel 10.35');
  assert.ok(!load.ticks && !load.planned);
  assert.deepEqual([...load.prep.flat(), load.tool[0]].map(said), ['Sel 10.35', 'Sel 11.35', 'Sel 11.35']);
  // The next tap, on the oven, stands for the oven alone.
  const baked = ticked(after, rowsToday(after, at(1, 12, 20))[1], at(1, 12, 20));
  assert.deepEqual(rowsToday(baked, at(1, 12, 20)).slice(0, 3).map((row) => row.isTicked), [true, true, false]);
});

test('out of the oven before its hour: the packing of today comes forward, once it is cool', () => {
  const data = planned([order([['nastar', 2]], at(1, 17))]);
  const now = at(1, 10);
  const oven = rowsToday(data, now).find(({ kind }) => kind === 'tool');
  const early = ticked(data, oven, now);
  const packing = (one) => rowsToday(one, now).find(({ kind }) => kind === 'finish');
  const after = pressed(early, now);
  const cool = Math.ceil(60 * data.orders[0].slack / 5) * 5;
  assert.equal(said(packing(after).start), said(now + cool));
  assert.ok(packing(after).start < packing(early).start);
  assert.deepEqual(rowsToday(after, now).map((row) => row.isTicked), [true, true, false]);
  assert.deepEqual(problemsIn(after, now), []);
});

test('a step that is done by half stays, and so does work of another day', () => {
  const where = kitchen({ menus: [{ ...kitchen().menu('brownies'), id: 'rolls', name: 'Roti', prepPerTray: 240, trays: 1, units: 1 }] });
  const rolls = planned([order([['rolls', 1]], at(1, 17))], { where });
  const day = scheduleDays(rolls, MON8).find(({ rows }) => rows.some(({ goesOn }) => goesOn));
  const now = day.rows[0].end;
  const half = ticked(rolls, day.rows[0], now);
  assert.equal(startNow(half, now), null);
  const data = filled('case-a', MON8);
  const [tomorrow] = scheduleDays(data, MON8)[1].rows;
  assert.equal(startNow(ticked(data, tomorrow, at(0, 10)), at(0, 10)), null);
});

test('an order being changed keeps the pins that it still asks for', () => {
  const after = pressed(filled('case-a', MON8), TUE8);
  const [rina] = after.orders;
  const asked = (units) => ({ ...rina, items: [{ ...rina.items[0], units }] });
  assert.equal(stateFor(after, TUE8, asked(13)).begun.length, 3);
  assert.equal(stateFor(after, TUE8, asked(2)).begun.length, 1);
  assert.equal(stateFor(after, TUE8, rina.id).begun.length, 0, 'an id alone does not say what is asked');
});

test('a pin at an hour that is gone is planned anew: she is away, or it takes longer now', () => {
  const after = pressed(filled('case-a', MON8), TUE8);
  const away = replan({ ...after, settings: { ...after.settings, days: { [dateAt(1)]: { away: [[540, 660]] } } } }, TUE8);
  assert.deepEqual(problemsIn(away, TUE8), []);
  assert.equal(clashingOrders(away, TUE8).size, 0);
  const slower = replan({ ...after, menus: after.menus.map((menu) => (menu.id === 'nastar' ? { ...menu, bake: 45 } : menu)) }, TUE8);
  assert.deepEqual(problemsIn(slower, TUE8), []);
  assert.ok(isComplete(slower));
});

test('40 made-up days, ticked as they go and pressed: what is left comes forward, what is done is not lost', () => {
  let state = 5;
  const roll = (sides) => (state = (state * 48271) % 2147483647) % sides;
  const menuIds = kitchen().data.menus.map((menu) => menu.id);
  const seen = { pressed: 0, rest: 0, back: 0 };
  for (let round = 0; round < 40; round++) {
    const where = kitchen({ settings: { people: 1 + roll(2) }, tools: [{ id: 'oven', kind: 'oven', name: 'Oven', trays: 1 + roll(3), count: 1 + roll(2) }] });
    const wants = Array.from({ length: 2 + roll(4) }, () => order([[menuIds[roll(menuIds.length)], 1 + roll(8)]], (dayOf(MON8) + 1 + roll(3)) * DAY + (10 + roll(8)) * 60));
    let data = planned(wants, { where });
    let now = at(roll(3), 6 + roll(6), roll(60));
    for (let turn = 0; turn < 5; turn++, now += 20 + roll(90)) {
      const open = (one) => rowsToday(one, now).filter((row) => !row.isTicked);
      if (dayOf(now) !== scheduleDays(data, now)[0].day || !open(data).length) break;
      data = ticked(data, open(data)[roll(Math.min(3, open(data).length))], now);
      const pulled = startNow(data, now);
      if (!pulled) continue;
      const label = `round ${round}, ${said(now)}`;
      const next = keep(data, pulled.loads, now);
      seen.pressed++;
      assert.equal(startNow(next, now), null, `${label}: again`);
      assert.ok(pulled.startsAt >= now, label);
      for (const [index, load] of pulled.loads.entries()) {
        const was = data.plan.loads[index];
        assert.equal(load.ticks?.length, was.ticks?.length, `${label}: a tick was lost`);
        assert.ok(ended(load) <= ended(was), `${label}: later`);
        if (load.ticks && load !== was) seen.rest++;
      }
      assert.deepEqual(problemsIn(next, now), [], label);
      assert.deepEqual([...clashingOrders(next, now)], [...clashingOrders(data, now)], label);
      const done = rowsToday(next, now).find((row) => row.isTicked);
      if (done && roll(2)) {
        const back = unticked(next, done);
        for (const load of back.plan.loads) { // at the hours of her list; what stays ticked in one tap was all over at one moment
          const parts = partsOf(load);
          assert.ok(parts.every(({ start, end }, place) => start < end && (!place || start >= parts[place - 1].end)), `${label}: taken back ${JSON.stringify(load)}`);
          if (!load.ticks) assert.deepEqual(stepsOf(load).toSorted((a, b) => a[0] - b[0]), stepsOf(load), label);
        }
        seen.back++;
      }
      data = next;
    }
  }
  assert.ok(seen.pressed > 25 && seen.rest > 10 && seen.back > 10, JSON.stringify(seen));
});

test('40 made-up weeks, pressed at any hour: nothing later, nothing lost, every rule holds, a second press does nothing', () => {
  let state = 11;
  const roll = (sides) => (state = (state * 48271) % 2147483647) % sides;
  const menuIds = kitchen().data.menus.map((menu) => menu.id);
  const seen = { pressed: 0, idle: 0, moved: 0, packs: 0, after: 0 };
  for (let week = 0; week < 40; week++) {
    const where = kitchen({ settings: { people: 1 + roll(2), days: roll(2) ? { [dateAt(1 + roll(3))]: { away: [[540, 660]] } } : {} }, tools: [{ id: 'oven', kind: 'oven', name: 'Oven', trays: 1 + roll(3), count: 1 + roll(2) }] });
    const wants = Array.from({ length: 3 + roll(4) }, () => order(
      Array.from({ length: 1 + roll(2) }, () => [menuIds[roll(menuIds.length)], 1 + roll(9)]), (dayOf(MON8) + 1 + roll(5)) * DAY + (9 + roll(9)) * 60));
    let data = planned(wants, { where });
    for (let day = 0; day < 6; day++) {
      const now = at(day, 6 + roll(11), roll(60));
      const old = data.plan.loads;
      const pulled = startNow(data, now);
      const label = `week ${week}, ${said(now)}`;
      if (!pulled) {
        seen.idle++;
        continue;
      }
      seen.pressed++;
      const next = keep(data, pulled.loads, now);
      assert.equal(startNow(next, now), null, `${label}: again`);
      assert.deepEqual(next.plan.loads.map(({ id }) => id), old.map(({ id }) => id), label);
      for (const [index, load] of next.plan.loads.entries()) {
        const was = old[index];
        assert.ok(startOf(load) <= startOf(was) && ended(load) <= ended(was), `${label}: later`);
        if (startOf(was) < now || dayOf(startOf(was)) !== dayOf(now)) assert.equal(load, was, `${label}: not hers to move`);
        if (startOf(load) < startOf(was)) seen[load.pack ? 'packs' : 'moved']++;
      }
      assert.deepEqual(problemsIn(next, now), [], label);
      assert.deepEqual([...clashingOrders(next, now)], [...clashingOrders(data, now)], label);

      // And one more order: the pins stay, and the schedule around them is whole.
      const more = order([[menuIds[roll(menuIds.length)], 1 + roll(5)]], (dayOf(now) + 2 + roll(3)) * DAY + 960, { status: 'confirmed', slack: 1.15 });
      data = replan({ ...next, orders: [...next.orders, more] }, now);
      const inPlan = new Set(data.plan.loads);
      for (const load of next.plan.loads) if (load.pinned && ended(load) > now) assert.ok(inPlan.has(load), `${label}: a pin was lost`);
      assert.deepEqual(problemsIn(data, now), [], `${label}: with one more`);
      seen.after++;
    }
  }
  assert.ok(seen.pressed > 40 && seen.moved > 80 && seen.packs > 3 && seen.after > 40, JSON.stringify(seen));
});
