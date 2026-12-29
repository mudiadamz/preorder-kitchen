// The days of the schedule: what is on them, their titles and rows, and what the clock changes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rearrange } from '../src/answer.js';
import { DAY, dayOf } from '../src/dates.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { planRecord, stateFor } from '../src/progress.js';
import { rowText, rowTime } from '../src/screens/numbers.js';
import { dayTitle, emptyText } from '../src/screens/schedule.js';
import { rowState, rowsOf, scheduleDays, todayOf } from '../src/tasks.js';
import { MON8, at, dateAt, kitchen, order, said } from './helpers.js';

const caseA = () => filled('case-a', MON8);
const linesOf = (data, day) => day.rows.map((row) => `${rowTime(row)} ${rowText(openKitchen(data), row)}`);
const titleOf = (data, day) => dayTitle(openKitchen(data), day);

let made = 0;
/** The example kitchen with these orders and the schedule for them, as the app keeps it. */
function planned(orders, { now = MON8, where = kitchen() } = {}) {
  const data = { ...where.data, plan: null, orders: orders.map((one) => ({ status: 'confirmed', slack: 1.15, ...one })) };
  data.plan = planRecord(data, rearrange(openKitchen(data), stateFor(data, now)).plan.loads, now, () => `load-${++made}`);
  return data;
}

test('12 Nastar for Wednesday: the title and every row of both days', () => {
  const data = caseA();
  const [today, tuesday, wednesday, ...rest] = scheduleDays(data, MON8);
  assert.equal(rest.length, 0);
  assert.ok(today.isToday && !today.rows.length);
  assert.equal(emptyText(today, MON8), 'Hari ini nggak ada yang dibikin. Berikutnya mulai Sel 11.00.');
  assert.equal(titleOf(data, tuesday), '6 Nastar · mulai 11.00 · 3 kali panggang');
  assert.equal(titleOf(data, wednesday), '6 Nastar · mulai 08.45 · 3 kali panggang');
  assert.deepEqual(linesOf(data, wednesday), [
    '08.45-09.45 Siapin 2 loyang Nastar',
    '09.45 Oven: Nastar, 2 loyang, panggang 35 menit',
    '09.50-10.50 Siapin 2 loyang Nastar',
    '10.50 Oven: Nastar, 2 loyang, panggang 35 menit',
    '10.55-11.55 Siapin 2 loyang Nastar',
    '11.55 Oven: Nastar, 2 loyang, panggang 35 menit',
    '13.30-15.00 Kemas 12 toples Nastar',
  ]);
  assert.deepEqual(wednesday.pickups.map((one) => one.buyer), ['Rina']);
});

test('what the clock changes: over, now, ahead; yesterday is gone, the morning of today stays', () => {
  const data = caseA();
  const now = at(2, 9, 45);
  const [today] = scheduleDays(data, now);
  assert.deepEqual(today.rows.map((row) => rowState(row, now)), ['over', 'now', 'ahead', 'ahead', 'ahead', 'ahead', 'ahead']);
  assert.equal(titleOf(data, today), '6 Nastar · mulai 08.45 · 3 kali panggang');
  assert.deepEqual(scheduleDays(data, at(2, 20)).map((day) => day.day), [dayOf(MON8) + 2]);
  assert.equal(scheduleDays(data, at(3, 8))[0].rows.length, 0);
});

test('the first screen and the schedule say the same of today', () => {
  const data = planned([order([['nastar', 12]], at(2, 16)), order([['brownies', 4]], at(3, 12)), order([['hampers', 3]], at(4, 10))]);
  for (let hour = 0; hour < 24 * 5; hour++) {
    const now = MON8 - 480 + hour * 60;
    const [{ start, makes, packs, next }] = scheduleDays(data, now);
    const line = todayOf(data.plan.loads, data.orders, now);
    assert.deepEqual({ start, makes, packs, next }, { start: line.start, makes: line.makes, packs: line.packs, next: line.next }, said(now));
  }
});

test('a title names the menus in the order she makes them', () => {
  const data = planned([order([['brownies', 4]], at(3, 12)), order([['nastar', 12]], at(2, 16)), order([['hampers', 3]], at(4, 10))]);
  const wednesday = scheduleDays(data, MON8).find(({ day }) => day === dayOf(at(2, 8)));
  const firstMade = wednesday.rows.filter((row) => row.kind === 'prep').map((row) => row.menuId);
  assert.ok(new Set(firstMade).size > 1);
  assert.deepEqual(wednesday.makes.map(({ menuId }) => menuId), [...new Set(firstMade)]);
});

test('no step is lost or told twice, and each stands on its own day', () => {
  const data = planned([order([['nastar', 12]], at(2, 16)), order([['brownies', 4]], at(3, 12)), order([['hampers', 3]], at(4, 10)), order([['birthday-cake', 5]], at(5, 14)), order([['risol', 50]], at(5, 9))]);
  const days = scheduleDays(data, MON8);
  assert.deepEqual(days.flatMap((day) => day.rows.map((row) => [row.kind, row.start, row.end])), rowsOf(openKitchen(data), data.plan.loads).map((row) => [row.kind, row.start, row.end]));
  for (const { day, rows, bakes } of days) {
    for (const row of rows) {
      assert.equal(dayOf(row.start), day);
      if (row.kind === 'tool') {
        assert.match(rowText(openKitchen(data), row), /\d+ menit$/);
        assert.match(rowTime(row), /^\d\d\.\d\d$/, 'the end has room to spare in it, a cake left until then burns');
      }
    }
    assert.equal(bakes.reduce((sum, { count }) => sum + count, 0), rows.filter((row) => row.kind === 'tool').length);
  }
});

test('oven and steamer are counted apart, and work without a tool has nothing to count', () => {
  const steamed = planned([order([['lapis', 4]], at(2, 16)), order([['brownies', 2]], at(2, 16))]);
  const wednesday = scheduleDays(steamed, MON8).at(-1);
  assert.match(titleOf(steamed, wednesday), / · 2 kali kukus/);
  assert.match(titleOf(steamed, wednesday), / · 1 kali panggang/);
  const fried = planned([order([['risol', 20]], at(1, 16))]);
  const [day] = scheduleDays(fried, MON8).filter((one) => one.rows.length);
  assert.match(titleOf(fried, day), /^20 Risol frozen · mulai \d\d\.\d\d$/);
});

test('a day only to pack, a day only to pick up, and a day that is not like the others', () => {
  const where = kitchen({ settings: { days: { [dateAt(1)]: { closed: true }, [dateAt(3)]: { start: 600, end: 1020 }, [dateAt(9)]: { closed: true } } } });
  const data = planned([order([['risol', 20]], at(2, 9), { id: 'early' }), order([['risol', 20]], at(4, 5), { id: 'dawn' })], { where });
  const days = scheduleDays(data, MON8);
  assert.deepEqual(days.map(({ day }) => day - dayOf(MON8)), [0, 1, 2, 3, 4], 'nothing after the last pickup');
  assert.deepEqual(days.map(({ special }) => special), ['', 'libur', '', 'kerja 10.00-17.00', '']);
  assert.ok(days[1].isClosed);
  const last = days.at(-1);
  assert.ok(!last.rows.length && last.pickups.length === 1 && last.next === null);
  assert.equal(emptyText(last, MON8), 'Jum 1 Jan nggak ada yang dibikin.');
  const packing = titleOf(data, { start: at(2, 8), makes: [], packs: [{ menuId: 'nastar', units: 6 }], bakes: [] });
  assert.equal(packing, 'kemas 6 Nastar · mulai 08.00');
});

test('pickups: held and agreed orders in the order of the day, not those that are off, let go or gone', () => {
  const one = (id, hour, more) => order([['risol', 10]], at(1, hour), { id, ...more });
  const data = planned([one('late', 17), one('early', 9), one('held', 12, { status: 'waiting', holdsSlot: true }),
    one('let-go', 10, { status: 'waiting', holdsSlot: false }), one('off', 10, { status: 'cancelled' }), one('gone', 10, { status: 'done' })]);
  assert.deepEqual(scheduleDays(data, MON8)[1].pickups.map(({ id }) => id), ['early', 'held', 'late']);
});

test('no orders, no schedule yet, and orders long ago', () => {
  const none = { ...kitchen().data, orders: [], plan: null };
  assert.equal(scheduleDays(none, MON8).length, 1);
  assert.equal(emptyText(scheduleDays(none, MON8)[0], MON8), 'Hari ini nggak ada yang dibikin.');
  const old = caseA();
  const [today, ...more] = scheduleDays(old, MON8 + 30 * DAY);
  assert.ok(!today.rows.length && !today.pickups.length && !more.length);
});
