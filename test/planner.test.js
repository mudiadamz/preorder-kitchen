import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, problemWith } from '../src/answer.js';
import { advising } from '../src/advice.js';
import { DAY, dayOf } from '../src/dates.js';
import { withDays } from '../src/kitchen.js';
import { SAFE, activeOrders, counter, loadsOf, makePlan, needsOf, pickupOf, standardWays, startOf } from '../src/planner.js';
import { createDesk } from '../src/planner-worker.js';
import { rowsOf } from '../src/tasks.js';
import { MON8, WED16, at, dateAt, kitchen, order, problemsOf, said } from './helpers.js';

const plain = kitchen();
const empty = { orders: [], now: MON8 };

test('keys come from ids, also for what is in a package', () => {
  const { needs } = needsOf(plain, [order([['hampers', 3]], WED16, { id: 'sari' })]);
  assert.deepEqual(needs.map((need) => [need.key, need.units]), [['sari/i0', 3], ['sari/i0/nastar', 3], ['sari/i0/kastengel', 3]]);
});

test('orders share a load, and the last tray is a whole one', () => {
  const where = kitchen({ variants: { brownies: [{ id: 'cheese' }, { id: 'almond' }], nastar: [{ id: 'small', factor: 0.5 }] } });
  const loads = (list) => loadsOf(where, needsOf(where, list).needs);
  const toppings = loads([order([['brownies', 2, 'cheese'], ['brownies', 1, 'almond'], ['brownies', 1]], WED16)]);
  assert.deepEqual(toppings.map((load) => load.for.map((part) => [part.variantId, part.units])), [[['cheese', 2]], [['almond', 1], [undefined, 1]]]);
  const jars = loads([order([['nastar', 3, 'small']], WED16)]);
  assert.deepEqual(jars.map((load) => [load.trays, load.units]), [[2, 3]]);
});

test('a unit of several trays is packed after its last tray', () => {
  const where = kitchen({ menus: [{ ...plain.menu('nastar'), id: 'big', trays: 3, units: 1 }] });
  const loads = loadsOf(where, needsOf(where, [order([['big', 2]], WED16)]).needs);
  assert.deepEqual(loads.map((load) => [load.trays, load.units]), [[2, 0], [2, 1], [2, 1]]);
  assert.equal(answer(where, empty, order([['big', 2]], WED16)).say, 'fits');
});

test('dough that rests overnight, and room to spare is not taken from resting', () => {
  const where = kitchen({ menus: [{ ...plain.menu('nastar'), id: 'bread', chill: 720, doughWait: 1440, earliestDaysBefore: 1 }] });
  const fresh = order([['bread', 2]], WED16);
  const got = answer(where, empty, fresh);
  assert.equal(got.say, 'fits');
  assert.deepEqual(problemsOf(where, [{ ...fresh, slack: SAFE }], got.plan, MON8), []);
});

test('the fourth way, from now on, finds a place where the three late ways do not', () => {
  const cakes = order([['birthday-cake', 4]], at(3, 14));
  const now = at(2, 8);
  const ways = standardWays(plain);
  assert.ok(makePlan(plain, [cakes], now, { ways: ways.slice(0, 3) }).failed.length);
  const plan = makePlan(plain, [cakes], now, { ways });
  assert.deepEqual(plan.failed, []);
  assert.deepEqual(problemsOf(plain, [cakes], plan, now), []);
});

test('only agreed or held orders use the kitchen, until they are picked up', () => {
  const list = ['confirmed', 'waiting', 'cancelled', 'done'].map((status) => order([['nastar', 1]], WED16, { id: status, status }));
  list.push(order([['nastar', 1]], WED16, { id: 'held', status: 'waiting', holdsSlot: true }));
  assert.deepEqual(activeOrders(list, MON8).map((one) => one.id), ['confirmed', 'held']);
  assert.deepEqual(activeOrders(list, WED16), []);
});

test('the checker sees each kind of damage', () => {
  const twelve = order([['nastar', 12]], WED16, { slack: SAFE });
  const { plan } = answer(plain, empty, twelve);
  const damaged = (change) => {
    const loads = structuredClone(plan.loads).sort((a, b) => startOf(a) - startOf(b));
    change(loads);
    return problemsOf(plain, [twelve], { ...plan, loads }, MON8);
  };
  const shift = (steps, by) => steps.forEach((step) => { step[0] += by; step[1] += by; });
  assert.deepEqual(damaged(() => {}), []);
  const seen = (change, problem) => assert.ok(damaged(change).includes(problem), `${problem}: ${damaged(change)}`);
  seen((loads) => loads.pop(), 'wrong count');
  seen((loads) => shift(loads[0].prep, 30), 'outside working hours');
  seen((loads) => shift(loads[0].prep, -DAY * 2), 'starts in the past');
  seen((loads) => shift(loads[0].prep, 180), 'steps out of order');
  seen((loads) => shift([loads[0].tool], 5 * 60), 'tool on while closed');
  seen((loads) => { loads[1].tool = [...loads[0].tool]; }, 'tool used twice');
  seen((loads) => { loads[1].prep = structuredClone(loads[0].prep); }, 'too few hands');
  seen((loads) => { loads[0].tool[1] -= 5; }, 'wrong length');
  seen((loads) => { loads[0].trays = 3; }, 'tool too full');
  seen((loads) => shift(loads[5].finish, 60), 'late');
  seen((loads) => shift(loads[5].finish, -120), 'packed before it is cool');
  seen((loads) => shift(loads[5].prep, -DAY), 'dough too old');
  seen((loads) => { loads[0].for[0].key = 'nobody/i0'; }, 'made for nobody');
  const cakes = order([['brownies', 2]], WED16, { slack: SAFE });
  const baked = structuredClone(answer(plain, empty, cakes).plan);
  for (const load of baked.loads) { shift(load.prep, -2 * DAY); shift([load.tool], -2 * DAY); }
  assert.ok(problemsOf(plain, [cakes], baked, MON8).includes('made too early'));
  const risol = kitchen({ menus: [{ ...plain.menu('risol'), id: 'fresh', earliestDaysBefore: 0 }] });
  const ten = order([['fresh', 10]], WED16, { slack: SAFE });
  const made = structuredClone(answer(risol, empty, ten).plan);
  assert.deepEqual(problemsOf(risol, [ten], made, MON8), []);
  shift(made.loads[0].prep, -DAY);
  assert.ok(problemsOf(risol, [ten], made, MON8).includes('made too early'));
  const hampers = order([['hampers', 2]], WED16, { slack: SAFE });
  const packed = structuredClone(answer(plain, empty, hampers).plan);
  shift(packed.loads.find((load) => load.pack).finish, -60);
  assert.ok(problemsOf(plain, [hampers], packed, MON8).includes('part after its package'));
});

// ---------------------------------------------------------------- made-up kitchens, the same each run

function dice(seed) {
  let state = seed;
  return (sides) => (state = (state * 48271) % 2147483647) % sides;
}

test('100 made-up kitchens, a week of orders each: every plan keeps the rules, begun work never moves', () => {
  const roll = dice(11);
  const menuIds = plain.data.menus.map((menu) => menu.id);
  const seen = { fits: 0, tight: 0, no: 0, begun: 0 };
  for (let round = 0; round < 100; round++) {
    const days = {};
    for (let day = 1; day < 9; day++) {
      const kinds = [{ away: [[540, 660]] }, { start: 720, end: 1200 }, { people: 3 }, { closed: true }];
      const kind = kinds[roll(8)];
      if (kind) days[dateAt(day)] = kind;
    }
    const closed = roll(3) ? -1 : roll(7);
    const rest = roll(4) ? {} : { breakStart: 0, breakEnd: 0 };
    const away = roll(5) ? [] : [[600, 660], [870, 930]];
    const where = kitchen({
      settings: { days, people: 1 + roll(2), week: plain.settings.week.map((day, index) => ({ ...day, ...rest, away, open: index !== closed })) },
      tools: [{ id: 'oven', kind: 'oven', name: 'Oven', trays: 1 + roll(4), count: 1 + roll(2) }],
      variants: { brownies: [{ id: 'cheese' }], nastar: [{ id: 'small', factor: 0.5, finishPerUnit: 3 }] },
    });
    const variants = { brownies: 'cheese', nastar: 'small' };
    const ready = roll(3) ? [] : [{ id: 'r', menuId: menuIds[roll(4)], units: 1 + roll(4), madeOn: dateAt(0) }];
    let orders = [];
    let saved = [];
    let now = MON8;
    for (let turn = 0; turn < 7; turn++) {
      const what = Array.from({ length: 1 + roll(2) }, () => {
        const menuId = menuIds[roll(menuIds.length)];
        return [menuId, 1 + roll(8), roll(2) ? variants[menuId] : undefined];
      });
      const fresh = order(what, (dayOf(now) + 1 + roll(7)) * DAY + (9 + roll(9)) * 60);
      const begun = saved.filter((load) => startOf(load) < now);
      seen.begun += begun.length;
      const got = answer(where, { orders, now, begun, ready }, fresh);
      seen[got.say]++;
      if (got.say !== 'no') {
        if (got.squeezed.length) orders = orders.map((one) => ({ ...one, slack: 1 }));
        orders.push({ ...fresh, slack: got.say === 'fits' ? SAFE : 1 });
        const problems = problemsOf(where, activeOrders(orders, now), got.plan, now, { ready, begun, leaveOut: got.leaveOut });
        assert.deepEqual(problems, [], `kitchen ${round}, order ${turn}`);
        for (const load of begun) assert.ok(got.plan.loads.includes(load));
        saved = got.plan.loads;
      }
      now += roll(6) * 120;
      if (now % DAY > 1200) now = (dayOf(now) + 1) * DAY + 480;
      orders = activeOrders(orders, now);
    }
  }
  assert.ok(seen.fits > 300 && seen.tight > 20 && seen.no > 50 && seen.begun > 100, JSON.stringify(seen));
});

test('a suggestion gives, when it is used, the answer that stood beside it', () => {
  const roll = dice(5);
  const base = [order([['nastar', 12]], WED16, { slack: SAFE }), order([['brownies', 4]], at(3, 12), { slack: SAFE })];
  const kinds = {};
  for (let round = 0; round < 40; round++) {
    const menuId = ['nastar', 'brownies', 'hampers', 'kastengel', 'birthday-cake', 'risol'][roll(6)];
    const fresh = order([[menuId, (menuId === 'risol' ? 200 : 10) + roll(30)]], at(roll(5), 10 + roll(8)));
    const state = { orders: roll(2) ? base : [], now: at(0, 8 + roll(6)) };
    if (pickupOf(fresh) <= state.now || answer(plain, state, fresh).say !== 'no') continue;
    for (const one of [...advising(plain, state, fresh)].filter(Boolean)) {
      kinds[one.kind] = (kinds[one.kind] ?? 0) + 1;
      const used = { ...fresh, ...(one.pickDate && { pickDate: one.pickDate }), ...(one.units && { items: [{ ...fresh.items[0], units: one.units }] }) };
      const got = answer(one.kind === 'hours' ? withDays(plain, one.days) : plain, state, used);
      assert.equal(got.say, one.say, `${menuId} ${JSON.stringify(one)}`);
    }
  }
  assert.ok(kinds.amount > 5 && kinds.date > 5 && kinds.hours > 2 && kinds.atMost > 2, JSON.stringify(kinds));
});

test('started at the hour shown, and everything 15% longer: a "fits" is still in time', () => {
  for (const menuId of ['nastar', 'kastengel', 'brownies', 'hampers']) {
    for (let units = 1; units <= 30; units++) {
      const fresh = order([[menuId, units]], WED16);
      const got = answer(plain, empty, fresh);
      if (got.say === 'fits') assert.deepEqual(makePlan(plain, [{ ...fresh, slack: SAFE }], got.startsAt).failed, [], `${units} ${menuId}`);
    }
  }
});

test('with 60 orders in, an answer tries at most 20 schedules and advice at most 40', () => {
  const orders = Array.from({ length: 60 }, (_, index) => order([[['nastar', 'brownies'][index % 2], 1 + (index % 6)]], at(3 + (index % 30), 16), { slack: SAFE }));
  for (const units of [4, 40, 60, 100, 400]) {
    const fresh = order([['nastar', units]], at(5, 16));
    counter.plans = 0;
    const got = answer(plain, { orders, now: MON8 }, fresh);
    assert.ok(counter.plans <= 20, `${units}: ${counter.plans}`);
    if (got.say !== 'no') continue;
    counter.plans = 0;
    assert.ok([...advising(plain, { orders, now: MON8 }, fresh)].length);
    assert.ok(counter.plans <= 40, `advice for ${units}: ${counter.plans}`);
  }
});

test('questions that cannot be asked', () => {
  const kind = (what, pickup, where = plain) => problemWith(where, order(what, pickup), MON8)?.kind;
  assert.equal(kind([['nastar', 12]], WED16), undefined);
  assert.equal(kind([['nastar', 0]], WED16), 'amount');
  assert.equal(kind([['nastar', NaN]], WED16), 'amount');
  assert.equal(kind([['nastar', 1000]], WED16), 'tooMany');
  assert.equal(kind([['nastar', 900]], WED16), 'tooManyLoads');
  assert.equal(kind([['nastar', 2]], at(0, 7)), 'past');
  assert.equal(kind([['nastar', 2]], at(61, 7)), 'far');
  const reversed = kitchen({ settings: { week: plain.settings.week.map((day) => ({ ...day, start: 1020, end: 480 })) } });
  assert.equal(kind([['nastar', 2]], WED16, reversed), 'hours');
  const slow = kitchen({ menus: [270, 540].map((prepPerTray) => ({ ...plain.menu('nastar'), id: `slow-${prepPerTray}`, prepPerTray })) });
  assert.equal(kind([['slow-270', 2]], WED16, slow), undefined); // two trays are too much for a day: she fills one at a time
  assert.deepEqual(problemWith(slow, order([['slow-540', 2]], WED16), MON8), { kind: 'longStep', minutes: 540, tool: 'oven' });
});

test('rows of a day: packing that follows on is one row, the oven row says the real minutes', () => {
  const { plan } = answer(plain, empty, order([['nastar', 12]], WED16));
  const rows = rowsOf(plain, plan.loads).filter((row) => dayOf(row.start) === dayOf(WED16));
  assert.equal(rows.length, 7);
  assert.deepEqual([rows[0].kind, said(rows[0].start), said(rows[0].end), rows[0].trays], ['prep', 'Rab 08.45', 'Rab 09.45', 2]);
  assert.deepEqual([rows[1].kind, said(rows[1].start), rows[1].bake], ['tool', 'Rab 09.45', 35]);
  assert.deepEqual([rows[6].kind, said(rows[6].start), said(rows[6].end), rows[6].units], ['finish', 'Rab 13.30', 'Rab 15.00', 12]);
});

test('work cut by the break: units and trays are said once, then it goes on', () => {
  for (const menuId of ['birthday-cake', 'nastar', 'risol', 'hampers', 'brownies']) {
    for (const units of [1, 2, 3, 4, 7, 12]) {
      const { say, plan } = answer(plain, empty, order([[menuId, units]], WED16));
      if (say === 'no') continue;
      const rows = rowsOf(plain, plan.loads);
      const sum = (kind, field, id = menuId) => rows.filter((row) => row.kind === kind && row.menuId === id).reduce((total, row) => total + row[field], 0);
      const loads = plan.loads.filter((load) => load.menuId === menuId);
      assert.equal(sum(menuId === 'hampers' ? 'pack' : 'finish', 'units'), units, `${units} ${menuId}`);
      if (menuId !== 'hampers') assert.equal(sum('prep', 'trays'), loads.reduce((total, load) => total + load.trays, 0), `${units} ${menuId}`);
      for (const row of rows) assert.equal(row.goesOn, row.kind !== 'tool' && !row.trays && !row.units, `${units} ${menuId}`);
    }
  }
  const { plan } = answer(plain, empty, order([['birthday-cake', 2]], WED16));
  const packing = rowsOf(plain, plan.loads).filter((row) => row.kind === 'finish');
  assert.deepEqual(packing.map((row) => [said(row.start), said(row.end), row.units, row.goesOn]), [['Rab 10.30', 'Rab 12.00', 2, false], ['Rab 13.00', 'Rab 15.00', 0, true]]);
});

test('the worker: the answer first, then suggestions; a newer question stops the older one', async () => {
  const posted = [];
  const pause = () => new Promise((resolve) => setImmediate(resolve));
  const handle = createDesk((message) => posted.push(message), pause);
  const question = (id, units, kind = 'fit') => handle({ id, kind, data: plain.data, state: empty, order: order([['nastar', units]], WED16) });
  counter.plans = 0;
  const old = question(1, 400);
  await pause();
  await Promise.all([old, question(2, 40)]);
  assert.deepEqual(posted.map((message) => message.id).filter((id) => id !== 2), []);
  assert.deepEqual(posted.map((message) => message.type), ['answer', 'suggestion', 'suggestion', 'suggestion', 'suggestion', 'done']);
  posted.length = 0;
  await question(3, 40, 'soonest');
  assert.equal(posted[0].result.pickDate, dateAt(4));
  assert.equal(said(posted[0].result.startsAt), 'Sen 13.35');
  assert.ok(structuredClone(answer(plain, empty, order([['nastar', 40]], WED16))));
});
