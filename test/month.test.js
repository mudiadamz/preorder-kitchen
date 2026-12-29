// The calendar: how full each date is, what is picked up on it, and which months there are.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rearrange } from '../src/answer.js';
import { dayOf, minuteOf } from '../src/dates.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { daysOfMonth, firstDayOf, fullnessOf, monthOf, monthsOf, nextMonth, pickupsOn, shareUsed } from '../src/month.js';
import { planRecord, stateFor } from '../src/progress.js';
import { dayText } from '../src/screens/calendar.js';
import { tick } from '../src/ticks.js';
import { MON8, at, dateAt, kitchen, order, workMs } from './helpers.js';

const example = () => filled('example', MON8);
const day = (ahead) => dayOf(MON8) + ahead;
const on = (data, ahead, now = MON8) => fullnessOf(openKitchen(data), data.plan?.loads ?? [], day(ahead), now);

let made = 0;
/** The example kitchen with these orders and the schedule for them, as the app keeps it. */
function planned(orders, { now = MON8, where = kitchen() } = {}) {
  const data = { ...where.data, plan: null, orders: orders.map((one) => ({ status: 'confirmed', slack: 1.15, ...one })) };
  data.plan = planRecord(data, rearrange(openKitchen(data), stateFor(data, now)).plan.loads, now, () => `load-${++made}`);
  return data;
}

test('the three example orders: how much of each day is taken, and its word', () => {
  const data = example();
  const shares = [0, 1, 2, 3, 4].map((ahead) => Math.round(shareUsed(openKitchen(data), data.plan.loads, day(ahead), MON8) * 100));
  assert.deepEqual(shares, [0, 43, 81, 53, 13]);
  assert.deepEqual([0, 1, 2, 3, 4].map((ahead) => on(data, ahead)), ['easy', 'easy', 'busy', 'easy', 'easy']);
});

test('a date says two things, each in its own words', () => {
  const december = daysOfMonth(example(), '2026-12', MON8);
  const text = (date) => dayText(december[date - 1]);
  assert.equal(text(30), '1 diambil · dapur Padat');
  assert.equal(text(31), '1 diambil · dapur Longgar');
  assert.equal(text(29), 'Nggak ada yang diambil · dapur Longgar');
  assert.equal(text(27), 'Nggak ada yang diambil', 'the kitchen of yesterday is not a question any more');
});

test('one busy tool fills a day, also when the hands have time left', () => {
  // Little work by hand, and two hours in the oven each time.
  const slow = { id: 'slow', name: 'Slow', kind: 'baked', unit: 'loyang', toolId: 'oven', trays: 1, units: 1, prepPerTray: 5, rest: 0, bake: 110, cool: 0, finishPerUnit: 0, doughWait: 1440, earliestDaysBefore: 0, prepareBefore: 60, variants: [] };
  const base = kitchen().data.menus.find((menu) => menu.id === 'nastar');
  const data = planned([order([['slow', 6]], at(1, 18))], { where: kitchen({ menus: [{ ...base, ...slow }] }) });
  const where = openKitchen(data);
  const hands = data.plan.loads.flatMap((load) => [...load.prep, ...load.finish]).reduce((sum, [start, end]) => sum + end - start, 0);
  assert.ok(hands < 120, 'hands are nearly free');
  assert.ok(shareUsed(where, data.plan.loads, day(1), MON8) > 0.7);
  assert.notEqual(on(data, 1), 'easy');
});

test('closed: every week, on one date, or away all day; and work of other days does not count', () => {
  const week = kitchen().settings.week.map((one, weekday) => (weekday === 6 ? { ...one, open: false } : one));
  const where = kitchen({ settings: { week, days: { [dateAt(1)]: { closed: true }, [dateAt(3)]: { away: [[0, 1440]] } } } });
  const data = planned([order([['nastar', 12]], at(5, 16))], { where });
  assert.deepEqual([1, 3, 6].map((ahead) => on(data, ahead)), ['closed', 'closed', 'closed']);
  assert.equal(on(data, 12), 'easy');
});

test('today counts from now on; after work it has no word', () => {
  const data = example();
  const wednesday = (hour, minute) => on(data, 2, at(2, hour, minute));
  assert.equal(wednesday(8), 'busy');
  assert.equal(wednesday(20), null);
  assert.equal(on({ ...data, plan: null }, 2, at(2, 15)), 'easy');
  assert.equal(on(data, 1, at(2, 8)), null, 'yesterday');
  assert.equal(on(data, 59), 'easy');
  assert.equal(on(data, 60), null, 'nothing can be planned that far away');
});

test('work done early gives its hours back to the date', () => {
  const data = example();
  const now = at(1, 8, 30);
  const load = data.plan.loads.filter((one) => dayOf(one.prep[0]?.[0] ?? 0) === day(1)).sort((a, b) => a.prep[0][0] - b.prep[0][0])[0];
  assert.ok(minuteOf(load.prep[0][0]) > 510);
  const loads = tick(openKitchen(data), data.plan.loads, load.prep.map(([start]) => ({ loadId: load.id, start })), now, 'pin');
  assert.ok(shareUsed(openKitchen(data), loads, day(1), now) < shareUsed(openKitchen(data), data.plan.loads, day(1), now));
});

test('pickups: waiting and done ones too, not cancelled ones, in the order of the day', () => {
  const one = (id, hour, status) => order([['risol', 10]], at(1, hour), { id, status });
  const data = planned([one('late', 17, 'confirmed'), one('waits', 12, 'waiting'), one('off', 10, 'cancelled'), one('gone', 9, 'done')]);
  assert.deepEqual(pickupsOn(data.orders, day(1)).map(({ id }) => id), ['gone', 'waits', 'late']);
  assert.equal(daysOfMonth(data, '2026-12', MON8)[28].count, 3);
});

test('a month has all its dates under the right weekday, over the end of a year and in a leap year', () => {
  assert.equal(nextMonth('2026-12'), '2027-01');
  assert.equal(nextMonth('2027-01', -1), '2026-12');
  assert.equal(nextMonth('2027-01'), '2027-02');
  assert.equal(nextMonth('2027-03', -1), '2027-02');
  const data = { ...kitchen().data, orders: [], plan: null };
  const lengths = ['2026-12', '2027-01', '2027-02', '2027-04', '2028-02'].map((month) => daysOfMonth(data, month, MON8).length);
  assert.deepEqual(lengths, [31, 31, 28, 30, 29]);
  const january = daysOfMonth(data, '2027-01', MON8);
  assert.equal(january[0].weekday, 4, 'Friday');
  assert.equal(january[0].day, firstDayOf('2027-01'));
  assert.deepEqual(daysOfMonth(data, '2026-12', MON8).filter(({ isToday }) => isToday).map((one) => one.day), [day(0)]);
});

test('the months to look at: from the first order to the last date that can be planned', () => {
  assert.deepEqual(monthsOf([], MON8), { first: '2026-12', last: monthOf(day(59)) });
  const orders = [order([['risol', 1]], at(-40, 9), { status: 'done' }), order([['risol', 1]], at(-90, 9), { status: 'cancelled' }), order([['risol', 1]], at(100, 9), { status: 'waiting' })];
  assert.deepEqual(monthsOf(orders, MON8), { first: '2026-11', last: '2027-04' });
});

test('200 orders are drawn at once', () => {
  const data = example();
  const orders = Array.from({ length: 200 }, (_, index) => ({ ...data.orders[index % 3], id: `o${index}`, pickDate: dateAt(index % 58) }));
  const loads = Array.from({ length: 300 }, (_, index) => ({ ...data.plan.loads[index % data.plan.loads.length], id: `l${index}` }));
  const start = workMs();
  daysOfMonth({ ...data, orders, plan: { ...data.plan, loads } }, '2027-01', MON8);
  assert.ok(workMs() - start < 300);
});
