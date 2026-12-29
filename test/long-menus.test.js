// Menus that take long: a cake that is decorated for 90 minutes, dough that rests for the night, and work that is
// longer than a working day (450 minutes in the example kitchen).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, problemWith, rearrange } from '../src/answer.js';
import { DAY, dayOf } from '../src/dates.js';
import { plainMenu } from '../src/examples.js';
import { openKitchen } from '../src/kitchen.js';
import { SAFE } from '../src/planner.js';
import { clashingOrders, planRecord, stateFor } from '../src/progress.js';
import { problemText } from '../src/screens/answer-lines.js';
import { rowText } from '../src/screens/numbers.js';
import { rowsOf, todayOf } from '../src/tasks.js';
import { MON8, WED16, at, kitchen, order, problemsOf, said } from './helpers.js';

const THU16 = at(3, 16);
const oven = (trays) => ({ id: 'oven', kind: 'oven', name: 'Oven', trays, count: 1 });
const tart = { ...plainMenu, id: 'tart', name: 'Tart', unit: 'kue', prepPerTray: 30, bake: 45, cool: 120, finishPerUnit: 90, earliestDaysBefore: 2 };
const dough = { ...plainMenu, id: 'dough', name: 'Roti', earliestDaysBefore: 1 };

function ask(where, fresh, now = MON8) {
  const got = answer(where, { orders: [], now }, fresh);
  if (got.say !== 'no') assert.deepEqual(problemsOf(where, [{ ...fresh, slack: got.say === 'fits' ? SAFE : 1 }], got.plan, now), []);
  return got;
}
const finishRows = (where, plan) => rowsOf(where, plan.loads).filter((row) => row.kind === 'finish' && !row.goesOn);

// ---------------------------------------------------------------- decorating

test('two cakes of the golden numbers stay as they were: decorated on one day', () => {
  const { say, startsAt, plan } = ask(kitchen(), order([['birthday-cake', 2]], at(1, 10)));
  assert.deepEqual([say, said(startsAt)], ['fits', 'Sen 08.30']);
  assert.ok(plan.loads.every((load) => !load.sittings));
});

test('eight cakes out of a big oven are decorated over two days, and a bigger oven is never worse', () => {
  for (const [trays, says] of [[4, 'tight'], [8, 'tight']]) {
    assert.equal(ask(kitchen({ menus: [tart], tools: [oven(trays)] }), order([['tart', 8]], THU16)).say, says, `${trays} trays`);
  }
  const where = kitchen({ menus: [tart], tools: [oven(8)] });
  assert.equal(ask(where, order([['tart', 6]], THU16)).say, 'fits');
});

test('each day says what is finished on it, and no cake is left half decorated', () => {
  const where = kitchen({ menus: [tart], tools: [oven(8)] });
  const { plan } = ask(where, order([['tart', 6]], THU16));
  const [load] = plan.loads;
  assert.equal(plan.loads.length, 1);
  assert.deepEqual(load.sittings.map(({ for: done }) => done.reduce((sum, { units }) => sum + units, 0)).reduce((sum, units) => sum + units), 6);
  const rows = finishRows(where, plan);
  assert.deepEqual(rows.map((row) => dayOf(row.start)), load.sittings.map(({ day }) => day));
  assert.equal(rows.reduce((sum, row) => sum + row.units, 0), 6);
  for (const row of rows) assert.match(rowText(where, row), new RegExp(`\\b${row.units} kue Tart`));
  for (const { day, for: [{ units }] } of load.sittings.slice(1)) {
    assert.deepEqual(todayOf(plan.loads, [], day * DAY + 480).packs, [{ menuId: 'tart', units }]);
  }
});

test('sizes are told apart on each day', () => {
  const where = kitchen({ tools: [oven(8)] });
  const data = structuredClone(where.data);
  data.menus.find(({ id }) => id === 'birthday-cake').earliestDaysBefore = 2;
  const open = openKitchen(data);
  const { say, plan } = ask(open, order([['birthday-cake', 4, '20-cm'], ['birthday-cake', 3, '16-cm']], THU16));
  assert.notEqual(say, 'no');
  const [load] = plan.loads;
  assert.ok(load.sittings.length > 1);
  const sum = (id) => load.sittings.flatMap((sitting) => sitting.for).filter(({ variantId }) => variantId === id).reduce((total, { units }) => total + units, 0);
  assert.deepEqual([sum('20-cm'), sum('16-cm')], [4, 3]);
  const texts = finishRows(open, plan).map((row) => rowText(open, row));
  assert.equal(new Set(texts).size, texts.length, texts.join(' | '));
});

test('a schedule with decorating over two days is kept, goes on after it began, and nothing clashes', () => {
  const where = kitchen({ menus: [tart], tools: [oven(8)] });
  const fresh = { ...order([['tart', 6]], THU16, { slack: SAFE }), status: 'confirmed' };
  const data = { ...where.data, ready: [], orders: [fresh] };
  const { plan } = ask(where, fresh);
  let made = 0;
  data.plan = planRecord(data, plan.loads, MON8, () => `load-${++made}`);
  assert.equal(clashingOrders(data, MON8).size, 0);
  const { sittings, tool } = plan.loads[0];
  for (const now of [MON8, tool[0] + 5, sittings[1].day * DAY + 485]) {
    const again = rearrange(openKitchen(data), stateFor(data, now));
    assert.deepEqual(again.clashes, [], said(now));
    assert.deepEqual(again.plan.loads[0].sittings, sittings, said(now));
  }
});

// ---------------------------------------------------------------- dough for the night

test('dough that rests for the night is made the day before', () => {
  for (const chill of [480, 720]) {
    const where = kitchen({ menus: [{ ...dough, chill, doughWait: 1440 }] });
    const { say, plan } = ask(where, order([['dough', 2]], THU16));
    const [{ prep, tool }] = plan.loads;
    assert.equal(say, 'fits');
    assert.equal(dayOf(tool[0]) - dayOf(prep[0][0]), 1);
  }
});

test('dough that is ready at night and too old by the morning: says what to change', () => {
  const problem = (more, pickup = THU16) => problemWith(kitchen({ menus: [{ ...dough, ...more }] }), order([['dough', 2]], pickup), MON8);
  assert.deepEqual(problem({ chill: 480 }), { kind: 'rest', name: 'Roti', wait: 120 });
  assert.match(problemText(problem({ chill: 480 })), /^Adonan Roti selesai didiamkan waktu dapurmu tutup, padahal cuma boleh nunggu 2 jam\./);
  for (const fine of [{ chill: 0 }, { chill: 360 }, { chill: 480, doughWait: 1440 }, { chill: 960 }, { chill: 1440 }, { chill: 480, toolId: null, bake: 0 }]) {
    assert.equal(problem(fine), null, JSON.stringify(fine));
  }
  assert.equal(problem({ chill: 480 }, at(0, 16)), null, 'today no change of the dough helps: that is a "no", with its own reason');
});

test('whoever works at night can bake it at night', () => {
  const week = Array.from({ length: 7 }, () => ({ open: true, start: 0, end: 1435, breakStart: 0, breakEnd: 0, away: [] }));
  assert.equal(problemWith(kitchen({ settings: { week }, menus: [{ ...dough, chill: 480 }] }), order([['dough', 2]], THU16), MON8), null);
});

// ---------------------------------------------------------------- longer than a day

test('a step as long as the working day still fits in it', () => {
  for (const minutes of [420, 425, 440, 450]) {
    const long = { ...plainMenu, prepPerTray: minutes, doughWait: 1440 };
    const where = kitchen({ menus: [
      { ...long, id: 'baked' }, { ...long, id: 'hand', toolId: null, bake: 0, cool: 0, earliestDaysBefore: 3 }, { ...plainMenu, id: 'decorated', finishPerUnit: minutes, earliestDaysBefore: 3 },
    ] });
    for (const id of ['baked', 'hand', 'decorated']) {
      const fresh = order([[id, 1]], THU16);
      assert.equal(problemWith(where, fresh, MON8), null, `${id} ${minutes}`);
      assert.equal(ask(where, fresh).say, 'tight', `${id} ${minutes}`);
    }
  }
});

test('one cake that takes more than a day to decorate is said so, also inside a package', () => {
  const box = { ...kitchen().menu('hampers'), id: 'box', parts: [{ id: 'part', menuId: 'wedding', units: 1 }] };
  const where = kitchen({ menus: [{ ...tart, id: 'wedding', finishPerUnit: 455 }, box] });
  for (const id of ['wedding', 'box']) {
    const problem = problemWith(where, order([[id, 1]], THU16), MON8);
    assert.deepEqual(problem, { kind: 'longStep', minutes: 455, tool: 'finish', unit: 'kue' });
    assert.match(problemText(problem), /^Kemas atau hias 1 kue perlu .* lebih panjang dari jam kerjamu$/);
  }
});

test('an oven that holds more than a day can prepare is filled with less', () => {
  const where = kitchen({ menus: [{ ...plainMenu, id: 'slow', prepPerTray: 60, finishPerUnit: 0, earliestDaysBefore: 3, doughWait: 1440 }], tools: [oven(8)] });
  const eight = order([['slow', 8]], THU16);
  assert.equal(problemWith(where, eight, MON8), null);
  const { say, plan } = ask(where, eight);
  assert.equal(say, 'fits');
  assert.deepEqual(plan.loads.map(({ trays }) => trays).sort(), [2, 6]);
});

// ---------------------------------------------------------------- all of it together

test('60 made-up kitchens with long menus: every schedule holds', () => {
  let seed = 20261229;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const seen = { yes: 0, no: 0, days: 0 };
  for (let nth = 0; nth < 60; nth++) {
    const menus = ['a', 'b'].map((id) => ({
      ...plainMenu, id, prepPerTray: pick([15, 40, 90, 200]), chill: pick([0, 60, 480, 720]), doughWait: pick([120, 1440]), cool: pick([60, 120]),
      finishPerUnit: pick([10, 60, 90, 130, 240]), earliestDaysBefore: pick([1, 2, 3]), units: pick([1, 1, 2]),
    }));
    const where = kitchen({ menus, tools: [oven(pick([1, 2, 4, 8]))], settings: { people: pick([1, 1, 2]) } });
    const orders = [];
    for (let turn = 0; turn < 3; turn++) {
      const fresh = order([[pick(['a', 'b']), 1 + Math.floor(random() * 8)]], at(2 + Math.floor(random() * 3), pick([10, 16])));
      if (problemWith(where, fresh, MON8)) continue;
      const { say, plan, squeezed } = answer(where, { orders, now: MON8 }, fresh);
      if (say === 'no') { seen.no++; continue; }
      if (squeezed.length) for (const one of orders) one.slack = 1;
      orders.push({ ...fresh, slack: say === 'fits' ? SAFE : 1 });
      assert.deepEqual(problemsOf(where, orders, plan, MON8), [], `kitchen ${nth}`);
      seen.yes++;
      seen.days += plan.loads.filter((load) => load.sittings).length;
    }
  }
  assert.ok(seen.yes > 40 && seen.no > 10 && seen.days > 5, JSON.stringify(seen));
});
