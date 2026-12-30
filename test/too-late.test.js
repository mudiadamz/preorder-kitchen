// An order that will not be in time after all: what is offered was tried, holds when it is taken, and reads well.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advising, advisingLate } from '../src/advice.js';
import { answer, rearrange } from '../src/answer.js';
import { DAY, dayOf } from '../src/dates.js';
import { filled } from '../src/fills.js';
import { openKitchen, withDays } from '../src/kitchen.js';
import { recount, stepsBehind } from '../src/late.js';
import { SAFE } from '../src/planner.js';
import { createDesk } from '../src/planner-worker.js';
import { clashingOrders, planRecord, stateFor } from '../src/progress.js';
import { sorryFor } from '../src/texts.js';
import { MON8, WED16, at, dateAt, kitchen, order } from './helpers.js';

let ids = 0;
const newId = () => `load-${++ids}`;
const keep = (data, { plan, squeezed = [] }, now) => {
  const next = { ...data, orders: data.orders.map((one) => (squeezed.includes(one.id) ? { ...one, slack: 1 } : one)) };
  return { ...next, plan: planRecord(next, plan.loads, now, newId) };
};
/** Nothing of what should be made by now is made. */
function nothingMade(data, now) {
  const { plan, state } = recount(data, now, new Set(stepsBehind(data, now).map(({ id }) => id)));
  return keep({ ...data, plan }, rearrange(openKitchen(data), state), now);
}
const adviceFor = (data, now, one, advice = advisingLate) => [...advice(openKitchen(data), stateFor(data, now, [one]), one)].filter(Boolean);

/** The data after she took a suggestion, planned again as the app does it. */
function taken(data, now, one, found) {
  const changed = {
    time: () => ({ ...one, pickMinute: found.pickMinute }),
    amount: () => ({ ...one, items: [{ ...one.items[0], units: found.units }] }),
    date: () => ({ ...one, pickDate: found.pickDate }),
  }[found.kind]?.();
  if (!changed) {
    const settings = withDays(openKitchen(data), found.days).settings;
    const next = { ...data, settings };
    return keep(next, rearrange(openKitchen(next), stateFor(next, now)), now);
  }
  const result = answer(openKitchen(data), stateFor(data, now, [changed]), changed);
  assert.equal(result.say, found.say, `${found.kind} says ${found.say}`);
  const orders = data.orders.map((other) => (other.id === one.id ? { ...changed, slack: result.say === 'fits' ? SAFE : 1 } : other));
  return keep({ ...data, orders }, result, now);
}

test('Wednesday 08.00 and nothing of Tuesday made: 7 jars, or Thursday, and each of them is in time when it is taken', () => {
  const now = at(2, 8);
  const data = nothingMade(filled('case-a', MON8), now);
  const [rina] = data.orders;
  assert.deepEqual([...clashingOrders(data, now)], [rina.id]);
  const found = adviceFor(data, now, rina);
  const of = (kind) => found.find((one) => one.kind === kind);
  assert.deepEqual([of('amount').units, of('amount').say], [7, 'fits']);
  assert.deepEqual([of('date').pickDate, of('date').say], [dateAt(3), 'fits']);
  for (const one of found.filter(({ kind }) => kind !== 'atMost')) assert.deepEqual([...clashingOrders(taken(data, now, rina, one), now)], [], one.kind);
});

test('a little late: an hour later on the same day comes first, on the half hour, and no hour before it would do', () => {
  const now = at(2, 10, 15);
  const data = keep({ ...kitchen().data, orders: [] }, { plan: { loads: [] } }, now);
  const rina = order([['nastar', 6]], WED16, { id: 'rina', status: 'confirmed', slack: 1 });
  const state = stateFor(data, now, [rina]);
  assert.equal(answer(openKitchen(data), state, rina).say, 'no');
  const [first] = adviceFor(data, now, rina);
  assert.equal(first.kind, 'time');
  assert.ok(first.pickMinute > 960 && first.pickMinute % 30 === 0);
  for (let minute = 990; minute < first.pickMinute; minute += 30) {
    assert.notEqual(answer(openKitchen(data), state, { ...rina, pickMinute: minute }).say, 'fits', String(minute));
  }
});

test('a later hour is never offered on a closed day, after the last hour, or in the past', () => {
  const now = at(2, 10, 15);
  const base = kitchen({ settings: { days: { [dateAt(2)]: { closed: true } } } }).data;
  const closed = { ...base, orders: [], plan: undefined };
  const rina = order([['nastar', 40]], WED16, { id: 'rina' });
  assert.ok(!adviceFor(closed, now, rina).some(({ kind }) => kind === 'time'));
  const open = { ...kitchen().data, orders: [], plan: undefined };
  assert.ok(!adviceFor(open, now, { ...rina, pickMinute: 1430 }).some(({ kind }) => kind === 'time'));
  assert.deepEqual(adviceFor(open, now, rina).filter(({ kind }) => kind !== 'time'), adviceFor(open, now, rina, advising), 'the rest is the same');
});

test('the desk looks for a later hour only for an order that was agreed on', async () => {
  const now = at(2, 10, 15);
  const data = { ...kitchen().data, orders: [], plan: undefined };
  const rina = order([['nastar', 6]], WED16, { id: 'rina' });
  const kinds = async (kind) => {
    const heard = [];
    await createDesk((message) => heard.push(message), async () => {})({ id: 1, kind, data, state: stateFor(data, now), order: rina });
    assert.equal(heard.at(-1).type, 'done');
    return heard.filter(({ type }) => type === 'suggestion').map(({ suggestion }) => suggestion.kind);
  };
  assert.ok((await kinds('late')).includes('time'));
  assert.ok(!(await kinds('form')).includes('time'));
});

test('the buyer reads what is sure, never overtime, and is asked when nothing is left', () => {
  const amountOf = (units) => `${units} toples Nastar`;
  const asked = { buyer: 'Rina', what: amountOf(12), pickDate: '2026-12-30', pickMinute: 960, amountOf };
  const time = { kind: 'time', pickMinute: 1080, say: 'fits' };
  const amount = { kind: 'amount', units: 7, say: 'fits' };
  const date = { kind: 'date', pickDate: '2026-12-31', say: 'fits' };
  const hours = { kind: 'hours', extra: 60, days: {}, say: 'fits' };
  const sorry = 'Halo Kak Rina, maaf banget, order 12 toples Nastar buat Rabu 30 Des jam 16.00 nggak keburu.';
  assert.equal(sorryFor({ ...asked, suggestions: [time, amount, date, hours, { kind: 'atMost', units: 9, say: 'tight' }] }),
    `${sorry} Yang masih bisa: jamnya mundur jadi 18.00 di hari yang sama, 7 toples Nastar dulu di jam yang sama, atau semuanya hari Kamis 31 Des jam 16.00. Mau yang mana, Kak?`);
  assert.equal(sorryFor({ ...asked, suggestions: [{ ...time, say: 'tight' }, date] }), `${sorry} Yang masih bisa: semuanya hari Kamis 31 Des jam 16.00. Gimana, Kak?`);
  assert.match(sorryFor({ ...asked, suggestions: [{ ...amount, say: 'tight' }] }), /7 toples Nastar dulu di jam yang sama\. Gimana, Kak\?$/);
  assert.equal(sorryFor({ ...asked, buyer: '', suggestions: [hours] }), `${sorry.replace(' Rina', '')} Enaknya gimana ya, Kak?`);
});

test('longer hours are offered only when this order gets them: another late order may take them', () => {
  const now = at(1, 15);
  const offered = (mine, theirs) => {
    const orders = [order([['nastar', mine]], WED16, { id: 'rina', status: 'confirmed', slack: SAFE })];
    if (theirs) orders.push(order([['nastar', theirs]], at(2, 15), { id: 'dewi', status: 'confirmed', slack: SAFE }));
    const data = { ...kitchen().data, plan: undefined, orders };
    const hoursIn = (advice) => adviceFor(data, now, orders[0], advice).find(({ kind }) => kind === 'hours');
    const found = hoursIn(advisingLate);
    if (found) assert.ok(!clashingOrders(taken(data, now, orders[0], found), now).has('rina'));
    return [Boolean(hoursIn(advising)), found?.days];
  };
  assert.deepEqual(offered(12), [true, { [dateAt(1)]: { end: 1200 } }]);
  assert.deepEqual(offered(6, 14), [true, undefined]);
});

test('made-up weeks: whatever is offered for a late order is in time when she takes it, and costs nobody else his place', () => {
  let state = 7;
  const roll = (sides) => (state = (state * 48271) % 2147483647) % sides;
  const menuIds = kitchen().data.menus.map((menu) => menu.id);
  const seen = { time: 0, amount: 0, date: 0 };
  let late = 0;
  for (let round = 0; late < 40; round++) {
    assert.ok(round < 600, JSON.stringify(seen));
    const where = kitchen({ settings: { people: 1 + roll(2) } });
    const orders = Array.from({ length: 1 + roll(3) }, (_, index) => order(
      Array.from({ length: 1 + roll(2) }, () => [menuIds[roll(menuIds.length)], 1 + roll(8)]),
      (dayOf(MON8) + 1 + roll(3)) * DAY + (12 + roll(6)) * 60, { id: `o${round}-${index}`, status: 'confirmed', slack: SAFE }));
    const start = { ...where.data, plan: undefined, orders };
    let data = keep(start, rearrange(openKitchen(start), stateFor(start, MON8)), MON8);
    if (clashingOrders(data, MON8).size) continue;
    const now = at(1 + roll(2), 8 + roll(6), roll(12) * 5);
    if (!stepsBehind(data, now).length) continue;
    data = nothingMade(data, now);
    const lost = [...clashingOrders(data, now)];
    if (!lost.length) continue;
    late++;
    const one = data.orders.find(({ id }) => id === lost[0]);
    for (const found of adviceFor(data, now, one)) {
      if (found.kind === 'atMost') continue;
      const after = clashingOrders(taken(data, now, one, found), now);
      assert.ok(!after.has(one.id), `round ${round}, ${JSON.stringify(found)}`);
      assert.ok([...after].every((id) => lost.includes(id)), `round ${round}, ${found.kind} pushed out another`);
      if (found.kind in seen) seen[found.kind]++;
    }
  }
  assert.ok(Object.values(seen).every((count) => count > 1), JSON.stringify(seen));
});
