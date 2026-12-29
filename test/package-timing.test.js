// Packages in the plan (rule 11): the packing is placed first, and what goes in is ready before it starts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advising } from '../src/advice.js';
import { answer, rearrange } from '../src/answer.js';
import { contentsReady, dueBeforePacking, earliestFor, packedIn } from '../src/package-timing.js';
import { unitOf } from '../src/kitchen.js';
import { stillAsked } from '../src/pins.js';
import { SAFE, makePlan, startOf } from '../src/planner.js';
import { MON8, WED16, at, dateAt, kitchen, order, problemsOf, said } from './helpers.js';

const plain = kitchen();
const empty = { orders: [], now: MON8 };
const oneOven = [{ id: 'oven', kind: 'oven', name: 'Oven', trays: 3, count: 1 }];

function ask(where, state, fresh) {
  const got = answer(where, state, fresh);
  if (got.say !== 'no') {
    const slack = got.say === 'fits' ? SAFE : 1;
    assert.deepEqual(problemsOf(where, [...state.orders, { ...fresh, slack }], got.plan, state.now, { begun: state.begun, ready: state.ready, leaveOut: got.leaveOut }), []);
  }
  return got;
}
const packs = (plan) => plan.loads.filter((load) => load.pack).sort((a, b) => startOf(a) - startOf(b));
const readyAt = (load) => Math.max(...load.finish.map(([, end]) => end));
const boxOf = (more) => ({ ...plain.menu('hampers'), id: 'box', name: 'Box', ...more });
const boxOfBrownies = (more) => boxOf({ parts: [{ id: 'b', menuId: 'brownies', units: 1 }], ...more });

test('everything in a package is packed itself before the first package is put together, in pieces of an hour at most', () => {
  for (const units of [1, 6, 14, 18]) {
    const { plan } = ask(plain, empty, order([['hampers', units]], WED16));
    const from = startOf(packs(plan)[0]);
    for (const load of plan.loads) {
      if (load.pack) assert.ok(load.finish.reduce((sum, [start, end]) => sum + end - start, 0) <= 70); // 60, with room to spare
      else assert.ok(readyAt(load) <= from);
    }
  }
});

test('boxes packed already, then two more asked for later: only the two are new work', () => {
  const twelve = order([['hampers', 12]], at(4, 16), { id: 'sari', slack: SAFE });
  const plan = makePlan(plain, [twelve], MON8);
  const now = startOf(packs(plan)[0]) + 5;
  const begun = plan.loads.filter((load) => startOf(load) < now);
  const more = { ...twelve, pickDate: dateAt(7), items: [{ ...twelve.items[0], units: 14 }] };
  const got = ask(plain, { orders: [], now, begun }, more);
  assert.equal(got.say, 'fits');
  assert.equal(said(got.startsAt), 'Sen 09.20');
  for (const load of begun) assert.ok(got.plan.loads.includes(load));
  const units = (menuId) => got.plan.loads.filter((load) => load.menuId === menuId).flatMap((load) => load.for).reduce((sum, part) => sum + part.units, 0);
  assert.deepEqual(['nastar', 'kastengel', 'hampers'].map(units), [14, 14, 14]);
});

test('parts that are made ask for no more time, only the packing does', () => {
  const six = order([['hampers', 6]], WED16, { id: 'sari', slack: SAFE });
  const plan = makePlan(plain, [six], MON8);
  const now = startOf(packs(plan)[0]) - 5;
  const { say, numbers } = ask(plain, { orders: [], now, begun: plan.loads.filter((load) => startOf(load) < now) }, six);
  assert.deepEqual([say, numbers.hands.need, numbers.tools.length], ['fits', 60, 0]);
});

test('an order that is saved although nothing of it can be made gets no hours to put its hampers together', () => {
  const menusOf = (loads) => [...new Set(loads.map(({ menuId }) => menuId))].sort();
  const none = makePlan(plain, [order([['hampers', 2]], at(0, 10), { id: 'sari' })], MON8);
  assert.deepEqual([menusOf(none.loads), menusOf(none.failed)], [[], ['hampers', 'kastengel', 'nastar']]);

  const slow = kitchen({ menus: [{ ...plain.menu('kastengel'), id: 'slow', name: 'Slow', bake: 400 }, boxOf({ parts: [{ id: 'n', menuId: 'nastar', units: 1 }, { id: 's', menuId: 'slow', units: 1 }] })] });
  const some = makePlan(slow, [order([['box', 2]], at(0, 14), { id: 'sari' })], MON8);
  assert.deepEqual([menusOf(some.loads), menusOf(some.failed)], [['box', 'nastar'], ['slow']], 'what is made is put together');

  const ready = [{ id: 'r', menuId: 'nastar', units: 2, madeOn: dateAt(0) }];
  const shelf = makePlan(plain, [order([['hampers', 2]], at(0, 10), { id: 'sari' })], MON8, { ready });
  assert.deepEqual([menusOf(shelf.loads), menusOf(shelf.failed)], [['hampers'], ['kastengel']], 'so is what stands on the shelf');
});

test('kept or pinned hours to put hampers together go too, once nothing goes into them; begun packing stays', () => {
  const sari = order([['hampers', 2]], at(0, 17), { id: 'sari' });
  const pack = { ...packs(makePlan(plain, [sari], MON8))[0], id: 'pack' };
  const now = startOf(pack) - 30; // too late for what goes in
  for (const more of [{}, { pinned: true }]) {
    const { plan, clashes } = rearrange(plain, { orders: [sari], now, begun: [{ ...pack, ...more }] });
    assert.deepEqual([plan.loads, clashes], [[], ['sari']]);
    const got = answer(plain, { orders: [sari], now, begun: [{ ...pack, ...more }] }, order([['risol', 1]], at(2, 16)));
    assert.deepEqual([got.say, packs(got.plan)], ['fits', []]);
  }
  const { plan } = rearrange(plain, { orders: [sari], now: startOf(pack) + 5, begun: [pack] });
  assert.deepEqual(plan.loads, [pack]);
});

test('the hours of hampers that are not made are there for another order', () => {
  const sari = order([['hampers', 2]], at(0, 10), { id: 'sari', slack: SAFE });
  const cakes = order([['risol', 8]], at(0, 10));
  const beside = ask(plain, { ...empty, orders: [sari] }, cakes);
  assert.deepEqual([beside.say, beside.clashes], ['fits', ['sari']]);
  assert.ok(beside.plan.loads.every((load) => !load.pack));
});

test('jars on the shelf go into the package', () => {
  const ready = [{ id: 'r', menuId: 'nastar', units: 4, madeOn: dateAt(0) }];
  const got = ask(plain, { ...empty, ready }, order([['hampers', 4]], WED16));
  assert.deepEqual([got.say, said(got.startsAt)], ['fits', 'Rab 10.40']);
  assert.deepEqual(got.plan.loads.map((load) => load.menuId).filter((id) => id === 'nastar'), []);
});

test('three days in a row share the oven only where the food stays fresh', () => {
  const where = kitchen({ tools: oneOven });
  const orders = [1, 2].map((day) => order([['brownies', 1]], at(day, 16), { slack: SAFE }));
  assert.equal(ask(where, { orders, now: MON8 }, order([['brownies', 1]], at(3, 16))).say, 'fits');
  const boxes = kitchen({ tools: oneOven, menus: [boxOfBrownies({ finishPerUnit: 60 })] });
  for (const units of [2, 5, 6]) {
    const state = { orders: [order([['box', units]], at(2, 10), { slack: SAFE })], now: MON8 };
    assert.equal(ask(boxes, state, order([['brownies', 1]], at(3, 10))).say, 'fits');
  }
});

test('a package is not put together before the day its freshest part may be made', () => {
  const where = kitchen({ menus: [boxOfBrownies()] });
  assert.equal(earliestFor(where.menu('box'), where.menu), 1);
  assert.equal(earliestFor(where.menu('hampers'), where.menu), 7);
  const { plan } = ask(where, empty, order([['box', 2]], WED16));
  assert.equal(said(packs(plan)[0].openAt), 'Sel 00.00');
});

test('odd packages: no packing time, a long one, the same menu twice, things made without the oven', () => {
  const variants = { nastar: [{ id: 'small', factor: 0.5, finishPerUnit: 3 }] };
  for (const more of [
    { finishPerUnit: 0 },
    { finishPerUnit: 100 },
    { parts: [{ id: 'a', menuId: 'nastar', units: 1, variantId: 'small' }, { id: 'b', menuId: 'nastar', units: 1 }] },
    { parts: [{ id: 'a', menuId: 'risol', units: 10 }, { id: 'b', menuId: 'lapis', units: 1 }] },
  ]) assert.equal(ask(kitchen({ menus: [boxOf(more)], variants }), empty, order([['box', 4]], WED16)).say, 'fits');
});

test('a package that does not fit is still advised in whole packages', () => {
  const list = [...advising(plain, empty, order([['hampers', 20]], WED16))].filter(Boolean);
  assert.deepEqual(list.map((one) => `${one.kind} ${one.units ?? one.extra ?? one.pickDate} ${one.say}`), ['amount 14 fits', 'date 2027-01-01 fits', 'hours 120 tight', 'atMost 18 tight']);
});

test('what the begun boxes lack is due before them, the rest before the new ones', () => {
  const pack = (units, from) => ({ pack: true, finish: [[from, from + 60]], for: [{ key: 'o/i', units }] });
  const need = { key: 'o/i/p', before: 'o/i', units: 6, each: 2, made: 2, traysPerUnit: 0.5, share: 3, due: 900 };
  const split = dueBeforePacking([need], packedIn([pack(2, 100), pack(1, 50)]), packedIn([pack(1, 500)]));
  assert.deepEqual(split.map(({ units, share, due }) => [units, share, due]), [[4, 2, 50], [2, 1, 500]]);
  const loose = { key: 'o/j', units: 1, due: 900 };
  assert.deepEqual(dueBeforePacking([loose], new Map(), new Map()), [loose]);
});

// Two hampers whose jars are begun and are closed by Wednesday 14.20, and other hampers whose jars stand on the shelf.
function begunJars(others, pickup) {
  const where = kitchen({ settings: { people: 1 } });
  const jars = (menuId, part, from) => ({
    id: menuId, menuId, toolId: 'oven', bake: where.menu(menuId).bake, pack: false, trays: 2, units: 2, work: 10, slack: 1, dueAt: at(2, 13), openAt: at(-5, 0),
    for: [{ key: `sari/i0/${part.id}`, orderId: 'sari', share: 2 * unitOf(where.menu(menuId)).trays, units: 2 }],
    prep: [[at(1, 9), at(1, 10)]], tool: [at(1, 10), at(1, 11)], finish: [[from, from + 10]],
  });
  const parts = where.menu('hampers').parts;
  const begun = parts.map((part, index) => jars(part.menuId, part, at(2, 14, 10 * index)));
  const ready = parts.map((part) => ({ id: part.id, menuId: part.menuId, units: others, madeOn: dateAt(0) }));
  const orders = [order([['hampers', others]], pickup, { id: 'other' }), order([['hampers', 2]], pickup, { id: 'sari' })];
  return { where, begun, ready, orders, now: at(2, 8), done: Math.max(...begun.map(readyAt)) };
}

test('hampers wait for jars that were begun before, also when other hampers want the same hours', () => {
  const { where, begun, ready, orders, now, done } = begunJars(10, WED16);
  const plan = makePlan(where, orders, now, { begun, ready });
  const sari = packs(plan).find((load) => load.for[0].orderId === 'sari');
  assert.deepEqual(plan.failed, []);
  assert.ok(startOf(sari) >= done, `${said(startOf(sari))}, and the jars are ready ${said(done)}`);
  assert.deepEqual(problemsOf(where, orders, plan, now, { begun, ready }), []);
  const early = { ...plan, loads: plan.loads.map((load) => (load === sari ? { ...load, finish: [[at(2, 10), at(2, 10, 20)]] } : load)) };
  assert.deepEqual(problemsOf(where, orders, early, now, { begun, ready }), ['part after its package']);
});

test('hampers with no time left after their begun jars do not fit', () => {
  const { where, begun, ready, orders, now } = begunJars(1, at(2, 15, 25)); // due 14.25, the jars are closed at 14.20
  const state = { orders, now, begun, ready };
  assert.deepEqual(rearrange(where, state).clashes, ['sari']);
  assert.equal(answer(where, { ...state, orders: [orders[0]] }, orders[1]).say, 'no');
});

test('kept or pinned hours to put hampers together go when begun jars are ready later than that', () => {
  const { where, begun, ready, orders, now, done } = begunJars(1, WED16);
  const pack = { ...packs(makePlan(where, orders, now, { begun, ready })).find((load) => load.for[0].orderId === 'sari'), id: 'pack', finish: [[at(2, 10), at(2, 10, 20)]] };
  assert.deepEqual(stillAsked(where, [pack], orders, now, begun), []);
  const later = { ...pack, finish: [[done, done + 20]] };
  assert.deepEqual(stillAsked(where, [later], orders, now, begun), [later]);
});

test('only as many begun jars as the hampers ask for are waited for', () => {
  const load = (units, end) => ({ menuId: 'nastar', for: [{ key: 'o/i/n', units }], prep: [], tool: null, finish: [[end - 10, end]] });
  const menu = { id: 'box', kind: 'package', parts: [{ id: 'n', menuId: 'nastar', units: 2 }] };
  const when = (units, begun) => contentsReady(() => menu, [{ id: 'o', items: [{ id: 'i', menuId: 'box', units }] }], begun).get('o/i');
  const begun = [load(2, 900), load(2, 500)];
  assert.deepEqual([when(1, begun), when(2, begun), when(3, begun)], [500, 900, 900]);
  assert.equal(when(2, [load(2, 500), { ...load(2, 900), unfinished: true }]), 500);
});

test('any moment of the work, any later wish: whatever is promised keeps every rule', () => {
  let seed = 7;
  const pick = (count) => { seed = (seed * 48271) % 2147483647; return seed % count; };
  const where = kitchen({ menus: [boxOfBrownies({ finishPerUnit: 15 })] });
  let promised = 0;
  for (let round = 0; round < 60; round++) {
    const items = [[pick(2) ? 'hampers' : 'box', 1 + pick(9)], ['nastar', 1 + pick(4)]];
    const old = order(items, at(2 + pick(3), 10 + pick(7)), { id: 'sari', slack: SAFE });
    const first = answer(where, empty, old);
    if (first.say === 'no') continue;
    const loads = [...first.plan.loads].sort((a, b) => startOf(a) - startOf(b));
    const now = startOf(loads[pick(loads.length)]) + 5;
    const begun = loads.filter((load) => startOf(load) < now);
    const wish = { ...old, pickDate: dateAt(5 + pick(3)), items: old.items.map((item) => ({ ...item, units: item.units + pick(4) })) };
    if (ask(where, { orders: [], now, begun }, wish).say !== 'no') promised++;
  }
  assert.ok(promised >= 40, `${promised} promised`);
});
