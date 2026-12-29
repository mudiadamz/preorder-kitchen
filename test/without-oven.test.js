// Menus that are steamed, or made by hand alone, from the answer to the rows; and a menu that changes its tool, or what
// a tray makes, after its work began.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, needMinutes, problemWith, rearrange } from '../src/answer.js';
import { exampleKitchen, plainMenu } from '../src/examples.js';
import { openKitchen } from '../src/kitchen.js';
import { SAFE, startOf } from '../src/planner.js';
import { clashingOrders, planRecord, stateFor } from '../src/progress.js';
import { rowText } from '../src/screens/numbers.js';
import { promise } from '../src/screens/answer-lines.js';
import { rowsOf } from '../src/tasks.js';
import { problems } from '../src/words.js';
import { MON8, WED16, at, kitchen, order, problemsOf, said } from './helpers.js';

const empty = { orders: [], now: MON8 };
const byHand = { ...plainMenu, toolId: null, bake: 0, cool: 0, unit: 'pcs', finishPerUnit: 1 };
const sum = (list, field) => list.reduce((total, one) => total + one[field], 0);

function ask(where, fresh, state = empty) {
  const got = answer(where, state, fresh);
  if (got.say !== 'no') assert.deepEqual(problemsOf(where, [...state.orders, { ...fresh, slack: got.say === 'fits' ? SAFE : 1 }], got.plan, state.now), []);
  return got;
}
const says = (where, fresh) => promise({ data: where.data, clock: { now: () => MON8 } }, fresh, ask(where, fresh));

test('50 risol and 4 lapis: what S1 says', () => {
  assert.equal(says(kitchen(), order([['risol', 50]], WED16)), 'Mulai paling lambat Rab 08.25. 5 kali bikin. Kalau semua molor 15%, masih keburu.');
  assert.equal(says(kitchen(), order([['lapis', 4]], WED16)), 'Mulai paling lambat Rab 10.30. 2 kali kukus. Kalau semua molor 15%, masih keburu.');
});

test('40 lapis: the steamer is full, not the oven', () => {
  const got = ask(kitchen(), order([['lapis', 40]], WED16));
  assert.deepEqual([got.say, got.reason], ['no', { kind: 'tool', toolId: 'steamer', need: 1000, free: 930 }]);
});

test('the steamer and the oven are on at the same time', () => {
  const { say, plan } = ask(kitchen(), order([['lapis', 4], ['nastar', 4]], WED16));
  const on = (toolId) => plan.loads.filter((load) => load.toolId === toolId).map((load) => load.tool);
  assert.equal(say, 'fits');
  assert.ok(on('oven').some(([start, end]) => on('steamer').some(([from, to]) => start < to && from < end)));
});

test('made one by one or ten at once, the same minutes give the same answer', () => {
  const where = kitchen({ menus: [
    { ...byHand, id: 'one', name: 'Lemper', prepPerTray: 2 },
    { ...byHand, id: 'ten', name: 'Lemper isi', units: 10, prepPerTray: 20 },
  ] });
  for (const units of [60, 200]) {
    const one = ask(where, order([['one', units]], WED16));
    const ten = ask(where, order([['ten', units]], WED16));
    assert.deepEqual([one.say, ten.say], ['fits', 'fits']);
    assert.equal(needMinutes(where, order([['one', units]], WED16)).hands, needMinutes(where, order([['ten', units]], WED16)).hands);
    assert.ok(Math.abs(one.startsAt - ten.startsAt) <= 60, `${units}: ${said(one.startsAt)} and ${said(ten.startsAt)}`);
  }
  const { plan } = ask(where, order([['one', 60]], WED16));
  const rows = rowsOf(where, plan.loads).filter((row) => row.kind === 'prep' && !row.goesOn);
  assert.equal(sum(rows, 'units'), 60);
  assert.match(rowText(where, rows[0]), /^Bikin \d+ pcs Lemper$/);
  assert.equal(problemWith(where, order([['one', 999]], WED16), MON8), null);
});

test('quick to make but long to decorate: not an hour of making at once, or its decorating would fill a day', () => {
  const where = kitchen({ menus: [{ ...byHand, id: 'cone', name: 'Tumpeng mini', unit: 'box', prepPerTray: 5, finishPerUnit: 60 }] });
  const got = ask(where, order([['cone', 6]], WED16));
  assert.equal(got.say, 'fits');
  assert.equal(got.plan.loads.length, 6);
});

test('a step longer than the day is named by how it is made', () => {
  const where = kitchen({ menus: [
    { ...byHand, id: 'hand', prepPerTray: 600 }, { ...plainMenu, id: 'steam', toolId: 'steamer', prepPerTray: 600 }, { ...plainMenu, id: 'baked', prepPerTray: 600 },
  ] });
  const text = (id) => {
    const { kind, tool } = problemWith(where, order([[id, 1]], WED16), MON8);
    return problems[kind]('10 jam', tool);
  };
  assert.match(text('hand'), /^Sekali bikin perlu 10 jam/);
  assert.match(text('steam'), /^Siapin sekali kukus perlu/);
  assert.match(text('baked'), /^Siapin sekali panggang perlu/);
});

// ---- a change in the middle of the work: 12 nastar for Wednesday, asked on Tuesday at 15.00

function changed(change, tools = []) {
  const data = { ...exampleKitchen(), ready: [], orders: [{ ...order([['nastar', 12]], WED16, { slack: SAFE }), status: 'confirmed' }] };
  data.tools.push({ id: 'steamer', kind: 'steamer', name: 'Kukusan', trays: 1, count: 1 });
  let made = 0;
  const keep = (now) => { data.plan = planRecord(data, rearrange(openKitchen(data), stateFor(data, now)).plan.loads, now, () => `load-${++made}`); };
  keep(MON8);
  const now = at(1, 15);
  const begun = data.plan.loads.filter((load) => startOf(load) < now);
  data.menus = data.menus.map((menu) => (menu.id === 'nastar' ? { ...menu, ...change } : menu));
  if (tools.length) data.tools = tools;
  const state = stateFor(data, now);
  const { plan, clashes } = rearrange(openKitchen(data), state);
  assert.deepEqual(problemsOf(openKitchen(data), data.orders, plan, now, { begun: state.begun }), []);
  for (const load of begun) assert.ok(plan.loads.some((other) => other.id === load.id), 'begun work stays');
  keep(now);
  return { data, now, clashes, begun, fresh: plan.loads.filter((load) => !begun.some((other) => other.id === load.id)) };
}

for (const [what, change, trays] of [
  ['nothing', {}, 6],
  ['made by hand', { toolId: null, bake: 0, cool: 0 }, 6],
  ['made by hand, ten at once', { toolId: null, bake: 0, cool: 0, units: 10 }, 1],
  ['steamed', { toolId: 'steamer' }, 6],
  ['a tray makes two', { units: 2 }, 3],
  ['three trays make one', { trays: 3, prepPerTray: 5, bake: 10 }, 18],
]) {
  test(`changed after the work began, ${what}: the other 6 are planned, and nothing clashes`, () => {
    const { data, now, clashes, begun, fresh } = changed(change);
    assert.deepEqual([sum(begun, 'units'), sum(fresh, 'units'), sum(fresh, 'trays')], [6, 6, trays]);
    assert.deepEqual([clashes, clashingOrders(data, now).size], [[], 0]);
  });
}

test('what is in the oven stays in the oven, with its own minutes, when the menu goes to the steamer', () => {
  const { data, begun } = changed({ toolId: 'steamer', bake: 50 });
  const where = openKitchen(data);
  const texts = rowsOf(where, begun).filter((row) => row.kind === 'tool').map((row) => rowText(where, row));
  assert.deepEqual([...new Set(texts)], ['Oven: Nastar, 2 loyang, panggang 35 menit']);
  const corrected = changed({ bake: 30 });
  assert.match(rowText(openKitchen(corrected.data), rowsOf(openKitchen(corrected.data), corrected.begun).find((row) => row.kind === 'tool')), /panggang 30 menit$/);
});

test('the oven is thrown out while its last trays are in it: the plan goes on', () => {
  const steamer = { id: 'steamer', kind: 'steamer', name: 'Kukusan', trays: 1, count: 1 };
  const data = exampleKitchen();
  const menus = data.menus.map((menu) => (menu.toolId ? { ...menu, toolId: 'steamer' } : menu));
  const twelve = order([['nastar', 12]], WED16, { slack: SAFE });
  const begun = answer(openKitchen(data), empty, twelve).plan.loads.filter((load) => startOf(load) < at(1, 15));
  const where = openKitchen({ ...data, menus, tools: [steamer] });
  const { plan } = rearrange(where, { orders: [twelve], now: at(1, 15), begun });
  assert.equal(plan.failed.length, 0);
  assert.match(rowText(where, rowsOf(where, begun).find((row) => row.kind === 'tool')), /^Alat yang udah dihapus: Nastar, 2 loyang, jalan 35 menit$/);
});
