// The golden numbers, worked out by hand from the rules: a change here is a change of the rules.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, figuresOf, finish } from '../src/answer.js';
import { advising, soonest } from '../src/advice.js';
import { SAFE, makePlan, startOf } from '../src/planner.js';
import { plainMenu } from '../src/examples.js';
import { MON8, WED16, at, dateAt, kitchen, order, problemsOf, said } from './helpers.js';

const plain = kitchen();
const empty = { orders: [], now: MON8 };

function ask(where, state, fresh) {
  const got = answer(where, state, fresh);
  if (got.say !== 'no') {
    const slack = got.say === 'fits' ? SAFE : 1;
    assert.deepEqual(problemsOf(where, [...state.orders, { ...fresh, slack }], got.plan, state.now, { ready: state.ready, begun: state.begun, leaveOut: got.leaveOut }), []);
  }
  return got;
}
const advice = (where, state, fresh) => [...advising(where, state, fresh)].filter(Boolean);
const short = (list) =>
  Object.fromEntries(list.map((one) => [one.kind, `${one.units ?? one.extra ?? one.pickDate} ${one.say}`]));

for (const [what, pickup, now, say, start, more = {}] of [
  [[['nastar', 12]], WED16, MON8, 'fits', 'Sel 11.00', { loads: 6 }],
  [[['nastar', 12]], WED16, at(0, 21), 'fits', 'Sel 11.00'],
  [[['nastar', 27]], WED16, MON8, 'fits', 'Sen 08.50'],
  [[['nastar', 28]], WED16, MON8, 'tight', 'Sen 13.10'],
  [[['nastar', 36]], WED16, MON8, 'tight', 'Sen 08.25'],
  [[['birthday-cake', 2]], at(1, 10), MON8, 'fits', 'Sen 08.30'],
  [[['risol', 50]], WED16, MON8, 'fits', 'Rab 08.25'],
  [[['lapis', 4]], WED16, MON8, 'fits', 'Rab 10.30'],
  [[['hampers', 6]], WED16, MON8, 'fits', 'Sel 13.50'],
  [[['hampers', 14]], WED16, MON8, 'fits', 'Sen 08.05'],
  [[['hampers', 15]], WED16, MON8, 'tight', 'Sen 11.45'],
  [[['hampers', 18]], WED16, MON8, 'tight', 'Sen 08.35'],
  [[['nastar', 6], ['brownies', 4]], WED16, MON8, 'fits', 'Sel 14.40'],
]) {
  test(`${what.map(([menu, units]) => `${units} ${menu}`).join(' + ')} for ${said(pickup)}, asked ${said(now)}: ${say}, starts ${start}`, () => {
    const got = ask(plain, { orders: [], now }, order(what, pickup));
    assert.equal(got.say, say);
    assert.equal(said(got.startsAt), start);
    if (more.loads) assert.equal(got.plan.loads.length, more.loads);
  });
}

test('12 nastar with room to spare: 300 minutes of oven, 480 of work', () => {
  const { plan } = answer(plain, empty, order([['nastar', 12]], WED16));
  const minutes = (steps) => steps.reduce((sum, [start, end]) => sum + end - start, 0);
  assert.equal(minutes(plan.loads.map((load) => load.tool)), 300);
  assert.equal(minutes(plan.loads.flatMap((load) => [...load.prep, ...load.finish])) + 6 * 5, 480);
});

test('40 nastar: no, 21 hours 40 of work against 21 hours, and what still fits', () => {
  const fresh = order([['nastar', 40]], WED16);
  const got = ask(plain, empty, fresh);
  assert.equal(got.say, 'no');
  assert.deepEqual(got.reason, { kind: 'hands', need: 1300, free: 1260 });
  assert.deepEqual(short(advice(plain, empty, fresh)), { amount: '27 fits', date: '2027-01-01 fits', hours: '60 tight', atMost: '36 tight' });
});

test('20 hampers: no, the hands fall 40 minutes short', () => {
  assert.deepEqual(ask(plain, empty, order([['hampers', 20]], WED16)).reason, { kind: 'hands', need: 1300, free: 1260 });
});

test('40 nastar asked at 21.00: both are short in the schedule, the sentence names the hands', () => {
  const state = { orders: [], now: at(0, 21) };
  const fresh = order([['nastar', 40]], WED16);
  const got = ask(plain, state, fresh);
  assert.equal(got.short, 'both');
  assert.deepEqual(got.reason, { kind: 'hands', need: 1300, free: 810 });
  assert.deepEqual([got.numbers.tools[0].need, got.numbers.tools[0].free], [800, 930]);
  assert.deepEqual(short(advice(plain, state, fresh)), { amount: '17 fits', date: '2027-01-02 fits', atMost: '22 tight' });
});

test('12 nastar for today: no; 2 nastar for 09.30: no time for even one load', () => {
  const today = order([['nastar', 12]], at(0, 16));
  assert.deepEqual(ask(plain, empty, today).reason, { kind: 'hands', need: 390, free: 360 });
  assert.deepEqual(short(advice(plain, empty, today)), { amount: '7 fits', date: '2026-12-29 fits', atMost: '8 tight' });
  const soon = order([['nastar', 2]], at(0, 9, 30));
  const got = ask(plain, empty, soon);
  assert.equal(got.reason.kind, 'time');
  assert.equal(got.numbers.oneLoad, 160);
  assert.deepEqual(short(advice(plain, empty, soon)), { date: '2026-12-29 fits' });
});

test('24 brownies: the hours add up, the order of work does not', () => {
  const fresh = order([['brownies', 24]], WED16);
  const got = ask(plain, empty, fresh);
  assert.equal(got.reason.kind, 'order');
  assert.deepEqual([got.numbers.hands.need, got.numbers.tools[0].need, got.numbers.tools[0].free], [660, 540, 930]);
  assert.deepEqual(short(advice(plain, empty, fresh)), { amount: '20 fits', hours: '60 tight', atMost: '21 tight' });
  const two = ask(kitchen({ tools: [{ id: 'oven', kind: 'oven', name: 'Oven', trays: 2, count: 2 }] }), empty, fresh);
  assert.equal(two.say, 'tight');
  assert.equal(said(two.startsAt), 'Sel 09.45');
});

test('two orders of 1 brownies an hour apart share one load, unless one of them is tight', () => {
  const first = order([['brownies', 1]], WED16, { slack: SAFE });
  const fresh = order([['brownies', 1]], at(2, 17));
  assert.equal(ask(plain, { orders: [first], now: MON8 }, fresh).plan.loads.length, 1);
  assert.equal(ask(plain, { orders: [{ ...first, slack: 1 }], now: MON8 }, fresh).plan.loads.length, 2);
});

test('closed on Tuesday: the reason says so, by date or by week', () => {
  const fresh = order([['brownies', 4]], at(2, 10));
  const byDate = kitchen({ settings: { days: { [dateAt(1)]: { closed: true } } } });
  const week = plain.settings.week.map((day, index) => (index === 1 ? { ...day, open: false } : day));
  for (const where of [byDate, kitchen({ settings: { week } })]) {
    const got = ask(where, empty, fresh);
    assert.equal(got.reason.kind, 'closed');
    assert.deepEqual(short(advice(where, empty, fresh)), { date: '2026-12-31 fits' });
  }
});

test('soonest: 12 nastar on Tuesday, 40 on Friday', () => {
  assert.equal(finish(soonest(plain, empty, order([['nastar', 12]], WED16))).pickDate, dateAt(1));
  assert.equal(finish(soonest(plain, empty, order([['nastar', 40]], WED16))).pickDate, dateAt(4));
});

test('10 more on top of 12 for the same day: the kitchen starts on Monday', () => {
  const twelve = order([['nastar', 12]], WED16, { slack: SAFE });
  const got = ask(plain, { orders: [twelve], now: MON8 }, order([['nastar', 10]], WED16));
  assert.equal(got.say, 'fits');
  assert.equal(said(got.kitchenStartsAt), 'Sen 11.00');
});

test('2 for Saturday beside 12 for Wednesday: this order starts on Saturday, the kitchen on Tuesday', () => {
  const twelve = order([['nastar', 12]], WED16, { slack: SAFE });
  const got = ask(plain, { orders: [twelve], now: MON8 }, order([['nastar', 2]], at(5, 16)));
  assert.equal(said(got.startsAt), 'Sab 10.55');
  assert.equal(said(got.kitchenStartsAt), 'Sel 11.00');
});

test('goods on the shelf are used while they are fresh enough', () => {
  const ready = (menuId) => ({ ...empty, ready: [{ id: 'r', menuId, units: 4, madeOn: dateAt(0) }] });
  const nastar = ask(plain, ready('nastar'), order([['nastar', 14]], WED16));
  assert.deepEqual([nastar.say, said(nastar.startsAt), nastar.plan.loads.length], ['fits', 'Sel 13.35', 5]);
  const brownies = ask(plain, ready('brownies'), order([['brownies', 4]], WED16));
  assert.deepEqual([said(brownies.startsAt), brownies.plan.usedReady.length], ['Rab 10.25', 0]);
});

test('away on Wednesday 09.00-12.00', () => {
  const where = kitchen({ settings: { days: { [dateAt(2)]: { away: [[540, 720]] } } } });
  const state = { orders: [], now: at(1, 13) };
  assert.equal(ask(where, state, order([['nastar', 6]], WED16)).say, 'tight');
  const ten = order([['nastar', 10]], WED16);
  assert.equal(ask(where, state, ten).reason.kind, 'order');
  assert.deepEqual(short(advice(where, state, ten)), { amount: '5 fits', date: '2026-12-31 fits', hours: '180 fits', atMost: '6 tight' });
  assert.equal(said(ask(plain, state, order([['nastar', 6]], WED16)).startsAt), 'Rab 08.45');
  assert.equal(said(ask(plain, state, ten).startsAt), 'Sel 13.35');
});

test('the same gaps every week count too', () => {
  const away = [[600, 660], [870, 930]];
  const where = kitchen({ settings: { week: plain.settings.week.map((day) => ({ ...day, away })) } });
  const fresh = order([['nastar', 27]], WED16);
  assert.equal(ask(where, empty, fresh).say, 'no');
  assert.equal(advice(where, empty, fresh)[0].units, 16);
});

test('a helper on Tuesday and Wednesday makes 40 nastar tight', () => {
  const where = kitchen({ settings: { days: { [dateAt(1)]: { people: 2 }, [dateAt(2)]: { people: 2 } } } });
  const got = ask(where, empty, order([['nastar', 40]], WED16));
  assert.deepEqual([got.say, said(got.startsAt)], ['tight', 'Sen 11.10']);
});

test('with Rina and Dewi in: what is free is counted after their orders', () => {
  const rina = order([['nastar', 12]], WED16, { slack: SAFE });
  const dewi = order([['brownies', 4]], at(3, 12), { slack: SAFE });
  const state = { orders: [rina, dewi], now: MON8 };
  assert.deepEqual(ask(plain, state, order([['nastar', 26]], WED16)).reason, { kind: 'hands', need: 845, free: 740 });
  const sari = order([['hampers', 3]], at(4, 10), { slack: SAFE });
  const three = { orders: [rina, dewi, sari], now: MON8 };
  assert.equal(ask(plain, three, order([['nastar', 14]], WED16)).say, 'fits');
  assert.equal(ask(plain, three, order([['nastar', 15]], WED16)).say, 'tight');
  const more = order([['nastar', 26]], WED16);
  assert.equal(ask(plain, three, more).say, 'no');
  const found = short(advice(plain, three, more));
  assert.deepEqual([found.amount, found.atMost, found.date], ['14 fits', '20 tight', '2027-01-02 fits']);
});

test('a menu of her own, 1 / 30 / 20: how early it may be made decides the most', () => {
  for (const [early, safe] of [[0, 8], [1, 22], [7, 34]]) {
    const where = kitchen({ menus: [{ ...plain.menu('nastar'), id: 'sus', prepPerTray: 20, bake: 30, earliestDaysBefore: early }] });
    assert.equal(advice(where, empty, order([['sus', 60]], WED16))[0].units, safe);
    const twelve = ask(where, empty, order([['sus', 12]], WED16));
    assert.equal(twelve.say, early ? 'fits' : 'no');
    if (early) assert.equal(said(twelve.startsAt), 'Sel 14.05');
  }
});

test('donuts without a tool, to be made on the day itself: yesterday does not help', () => {
  const donuts = (finishPerUnit) => kitchen({ menus: [{ ...plainMenu, id: 'donut', name: 'Donat', unit: 'pcs', toolId: null, units: 20, prepPerTray: 60, bake: 0, cool: 0, finishPerUnit, earliestDaysBefore: 0 }] });
  const slow = ask(donuts(5), empty, order([['donut', 49]], WED16));
  assert.deepEqual([slow.say, slow.reason], ['no', { kind: 'hands', need: 425, free: 360 }]);
  const sixty = ask(donuts(1), empty, order([['donut', 60]], WED16));
  assert.deepEqual([sixty.say, said(sixty.startsAt)], ['fits', 'Rab 09.15']);
  assert.equal(ask(donuts(1), empty, order([['donut', 200]], WED16)).numbers.hands.free, 360);
  assert.equal(ask(donuts(0), empty, order([['donut', 60]], WED16)).say, 'fits');
  // The most that is offered is made on Wednesday too, whichever way placed it: ask() proves each with the checker.
  for (let units = 20; units <= 160; units += 7) ask(donuts(1), empty, order([['donut', units]], WED16));
});

test('28 nastar: tight at 25 minutes a tray, fits at 20', () => {
  const where = kitchen({ menus: [{ ...plain.menu('nastar'), id: 'fast', prepPerTray: 20 }] });
  assert.equal(ask(where, empty, order([['fast', 28]], WED16)).say, 'fits');
});

test('toppings share the oven, sizes share the dough', () => {
  const where = kitchen({
    variants: {
      brownies: [{ id: 'cheese', name: 'Keju' }, { id: 'almond', name: 'Almond' }, { id: 'plain', name: 'Polos' }, { id: 'choco', name: 'Cokelat' }],
      nastar: [{ id: 'small', name: '250 g', factor: 0.5 }],
    },
  });
  const four = ask(where, empty, order([['brownies', 2, 'cheese'], ['brownies', 1, 'almond'], ['brownies', 1, 'plain']], WED16));
  assert.deepEqual([four.say, four.plan.loads.length, said(four.startsAt)], ['fits', 2, 'Rab 10.25']);
  const twenty = ask(where, empty, order(['cheese', 'almond', 'plain', 'choco'].map((one) => ['brownies', 5, one]), WED16));
  assert.deepEqual([twenty.say, twenty.plan.loads.length, said(twenty.startsAt)], ['fits', 10, 'Sel 08.00']);
  const jars = ask(where, empty, order([['nastar', 2], ['nastar', 2, 'small']], WED16));
  assert.equal(jars.plan.loads.reduce((sum, load) => sum + load.trays, 0), 3);
});

test('an order saved although it does not fit: another date still fits, also with advice', () => {
  const big = order([['nastar', 40]], WED16, { slack: 1 });
  const state = { orders: [big], now: MON8 };
  const got = ask(plain, state, order([['nastar', 2]], at(5, 16)));
  assert.deepEqual([got.say, got.clashes], ['fits', [big.id]]);
  assert.deepEqual(answer(plain, { orders: [big], now: at(3, 8) }, order([['nastar', 2]], at(5, 16))).clashes, []);
  assert.ok(advice(plain, state, order([['nastar', 200]], at(5, 16))).length);
});

test('asked in the middle of the work: begun loads stay, the rest is planned around them', () => {
  const twelve = order([['nastar', 12]], WED16, { slack: SAFE });
  const saved = answer(plain, empty, twelve).plan;
  for (const now of [at(1, 11, 30), at(1, 14), at(1, 17), at(2, 8), at(2, 10), at(2, 12), at(2, 14), at(2, 15, 30)]) {
    const begun = saved.loads.filter((load) => startOf(load) < now);
    const got = ask(plain, { orders: [twelve], now, begun }, order([['nastar', 2]], at(5, 16)));
    assert.deepEqual([got.say, got.clashes], ['fits', []]);
    for (const load of begun) assert.ok(got.plan.loads.includes(load));
  }
});

test('an item taken out of a begun order, or changed into another menu, leaves nothing behind', () => {
  const two = order([['nastar', 6], ['brownies', 4]], WED16, { slack: SAFE });
  const begun = answer(plain, empty, two).plan.loads.filter((load) => startOf(load) < at(2, 9));
  const trays = (plan, menuId) => plan.loads.filter((load) => !begun.includes(load) && load.menuId === menuId).reduce((sum, load) => sum + load.trays, 0);
  assert.equal(trays(makePlan(plain, [{ ...two, items: [two.items[1]] }], at(2, 9), { begun }), 'brownies'), 4);

  const twelve = order([['nastar', 12]], WED16, { slack: SAFE });
  const half = answer(plain, empty, twelve).plan.loads.filter((load) => startOf(load) < at(2, 8));
  const changed = { ...twelve, slack: 1, items: [{ ...twelve.items[0], menuId: 'kastengel' }] };
  const plan = makePlan(plain, [changed], at(2, 8), { begun: half });
  const units = [...plan.loads, ...plan.failed].filter((load) => load.menuId === 'kastengel').reduce((sum, load) => sum + load.units, 0);
  assert.equal(units, 12);
});

test('what is free is said after other orders, and never below zero', () => {
  const big = order([['nastar', 36]], WED16, { slack: 1 });
  const { plan } = answer(plain, empty, big);
  const numbers = figuresOf(plain, order([['nastar', 2]], at(0, 16)), MON8, plan);
  assert.ok(numbers.hands.free >= 0 && numbers.tools[0].free >= 0);
});
