// "Nyicil bikin": work of a later day offered to a day with free hours, taken in, and taken out again.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aheadToday, isAhead, letGo, offerAhead } from '../src/ahead.js';
import { answer, rearrange } from '../src/answer.js';
import { DAY, dayOf } from '../src/dates.js';
import { openKitchen } from '../src/kitchen.js';
import { activeOrders, startOf, stepsOf } from '../src/planner.js';
import { clashingOrders, planRecord, stateFor } from '../src/progress.js';
import { scheduleDays } from '../src/tasks.js';
import { MON8, WED16, at, dateAt, kitchen, order, problemsOf, said } from './helpers.js';

const SUN16 = at(6, 16);
let made = 0;
const keep = (data, loads, now) => ({ ...data, plan: planRecord(data, loads, now, () => `load-${++made}`) });

function replan(data, now) {
  const got = rearrange(openKitchen(data), stateFor(data, now));
  const orders = data.orders.map((one) => (got.squeezed.includes(one.id) ? { ...one, slack: 1 } : one));
  return keep({ ...data, orders }, got.plan.loads, now);
}
const planned = (orders, { now = MON8, where = kitchen() } = {}) =>
  replan({ ...where.data, plan: null, orders: orders.map((one) => ({ status: 'confirmed', slack: 1.15, ...one })) }, now);
const taken = (data, now) => keep(data, offerAhead(data, now).loads, now);
const ended = (load) => Math.max(...stepsOf(load).map(([, end]) => end));
const offered = (data, now) => {
  const offer = offerAhead(data, now);
  return offer && [offer.makes.map(({ menuId, units }) => `${units} ${menuId}`).join(' + '), said(offer.day * DAY).slice(0, 3), said(offer.endsAt)];
};

function problemsIn(data, now) {
  const active = activeOrders(data.orders, now);
  const on = new Set(active.map(({ id }) => id));
  const loads = data.plan.loads.filter((load) => ended(load) > now || load.for.some(({ orderId }) => on.has(orderId)));
  return problemsOf(openKitchen(data), active, { loads, failed: clashingOrders(data, now).size ? [1] : [], usedReady: [] }, now, { begun: loads.filter((load) => startOf(load) < now) });
}

test('20 Nastar for Sunday: 8 on Monday, 8 on Tuesday, 4 on Wednesday, and then there is nothing left', () => {
  let data = planned([order([['nastar', 20]], SUN16)]);
  assert.equal(said(Math.min(...data.plan.loads.map(startOf))), 'Jum 13.35');
  for (const [day, name, units] of [[0, 'Sen', 8], [1, 'Sel', 8], [2, 'Rab', 4]]) {
    const now = at(day, 8);
    assert.deepEqual(offered(data, now), [`${units} nastar`, 'Min', `${name} 16.30`]);
    data = taken(data, now);
    assert.deepEqual(problemsIn(data, now), []);
  }
  assert.equal(offerAhead(data, at(3, 8)), null);
});

test('what it is for: on Friday the same Sunday has room for 27 safe and 36 at most, not for 7 and 16', () => {
  const friday = at(4, 8);
  const says = (data, amounts) => amounts.map((units) => answer(openKitchen(data), stateFor(data, friday), order([['nastar', units]], SUN16)).say);
  const usual = planned([order([['nastar', 20]], SUN16)]);
  assert.deepEqual(says(usual, [7, 8, 16, 17]), ['fits', 'tight', 'tight', 'no']);
  const early = [0, 1, 2].reduce((data, day) => taken(data, at(day, 8)), usual);
  assert.deepEqual(says(early, [27, 28, 36, 37]), ['fits', 'tight', 'tight', 'no']);
});

test('nothing to offer: too early for that menu, a day off, no hour left, no work, or a schedule for other numbers', () => {
  const cakes = planned([order([['brownies', 4]], at(4, 16))]);
  assert.equal(offerAhead(cakes, MON8), null, 'H-1');
  assert.ok(offerAhead(cakes, at(3, 8)), 'the day before it may');
  const where = kitchen({ settings: { days: { [dateAt(0)]: { closed: true } } } });
  assert.equal(offerAhead(planned([order([['nastar', 4]], SUN16)], { where }), MON8), null);
  const data = planned([order([['nastar', 4]], SUN16)]);
  assert.equal(offerAhead(data, at(0, 15)), null, 'it would not be packed today');
  assert.equal(offerAhead({ ...data, menus: data.menus.map((menu) => (menu.id === 'nastar' ? { ...menu, bake: 50 } : menu)) }, MON8), null);
  assert.equal(offerAhead({ ...data, plan: null }, MON8), null);
  assert.equal(offerAhead(planned([]), MON8), null);
});

test('one day at a time, the one picked up first, with all it needs', () => {
  const data = planned([order([['kastengel', 2]], at(5, 16)), order([['nastar', 2], ['kastengel', 2]], at(4, 16))]);
  assert.deepEqual(offered(data, MON8)[1], 'Jum');
  assert.deepEqual(offerAhead(data, MON8).makes.map(({ menuId }) => menuId).toSorted(), ['kastengel', 'nastar']);
  const next = taken(data, MON8);
  assert.equal(offered(next, MON8)[1], 'Sab');
  const both = taken(next, MON8);
  assert.deepEqual(aheadToday(both, MON8).map(({ day }) => said(day * DAY).slice(0, 3)), ['Jum', 'Sab']);
  assert.deepEqual(problemsIn(both, MON8), []);
});

test('work of today keeps its hours: only what is free is given away', () => {
  const data = planned([order([['nastar', 4]], at(0, 17)), order([['nastar', 20]], SUN16)]);
  const today = data.plan.loads.filter((load) => dayOf(startOf(load)) === dayOf(MON8));
  const after = taken(data, MON8);
  assert.ok(today.length && today.every((load) => after.plan.loads.includes(load)));
  assert.deepEqual(problemsIn(after, MON8), []);
  assert.deepEqual(scheduleDays(after, MON8)[0].rows.filter((row) => !row.isAhead).flatMap((row) => row.loads.map(({ id }) => id)).filter((id) => !today.some((load) => load.id === id)), []);
});

test('it stays where she put it when another order comes, and goes when nobody asks for it', () => {
  const data = taken(planned([order([['nastar', 20]], SUN16)]), MON8);
  const [first] = data.orders;
  const held = data.plan.loads.filter(isAhead);
  assert.equal(held.length, 4);
  const more = replan({ ...data, orders: [...data.orders, order([['kastengel', 4]], WED16, { status: 'confirmed', slack: 1.15 })] }, MON8);
  assert.ok(held.every((load) => more.plan.loads.includes(load)));
  const left = (changes) => replan({ ...data, orders: [{ ...first, ...changes }] }, MON8).plan.loads.filter(isAhead).reduce((sum, { units }) => sum + units, 0);
  assert.equal(left({ status: 'cancelled' }), 0);
  assert.equal(left({ status: 'waiting', holdsSlot: false }), 0, 'it lost its place');
  assert.equal(left({ pickDate: dateAt(20) }), 0, 'too early for that day');
  assert.equal(left({ items: [{ ...first.items[0], units: 5 }] }), 4);
  assert.equal(left({ items: [{ ...first.items[0], menuId: 'kastengel' }] }), 0);
});

test('taken out: back at the end of the week, and offered again', () => {
  const before = planned([order([['nastar', 20]], SUN16)]);
  const data = taken(before, MON8);
  const [{ ids }] = aheadToday(data, MON8);
  const after = replan({ ...data, plan: { ...data.plan, loads: letGo(data.plan.loads, ids) } }, MON8);
  assert.ok(after.plan.loads.every((load) => !('ahead' in load) && !('pinned' in load)));
  assert.equal(said(Math.min(...after.plan.loads.map(startOf))), 'Jum 13.35');
  assert.deepEqual(offered(after, MON8), offered(before, MON8));
  assert.deepEqual(aheadToday(after, MON8), []);
});

test('taken out when its old hours went to another order: it stays today, and nobody loses her order', () => {
  let data = planned([order([['nastar', 8]], WED16)]);
  data = taken(data, MON8);
  // Tuesday and Wednesday are filled up as far as they go.
  const now = MON8;
  for (let units = 40; units; units--) {
    const more = order([['kastengel', units]], WED16, { status: 'confirmed', slack: 1 });
    const got = answer(openKitchen(data), stateFor(data, now), more);
    if (got.say === 'no') continue;
    data = keep({ ...data, orders: [...data.orders, more] }, got.plan.loads, now);
    break;
  }
  const ids = aheadToday(data, now).flatMap((one) => one.ids);
  assert.ok(ids.length);
  const after = replan({ ...data, plan: { ...data.plan, loads: letGo(data.plan.loads, ids) } }, now);
  assert.equal(clashingOrders(after, now).size, 0);
  assert.deepEqual(problemsIn(after, now), []);
});

test('begun, it is work like any other: there is nothing to take out', () => {
  const data = taken(planned([order([['nastar', 2]], SUN16)]), MON8);
  assert.equal(aheadToday(data, MON8).length, 1);
  assert.equal(aheadToday(data, at(0, 8, 30)).length, 0);
  const cancelled = replan({ ...data, orders: [{ ...data.orders[0], status: 'cancelled' }] }, at(0, 8, 30));
  assert.equal(cancelled.plan.loads.length, 1, 'the dough is there');
});

test('who has not paid yet is named', () => {
  const data = planned([order([['nastar', 2]], SUN16, { status: 'waiting', holdsSlot: true, name: 'Dewi' }), order([['nastar', 2]], SUN16)]);
  assert.deepEqual(offerAhead(data, MON8).unpaid.map(({ name }) => name), ['Dewi']);
  assert.deepEqual(offerAhead(planned([order([['nastar', 2]], SUN16)]), MON8).unpaid, []);
});

test('hampers are put together ahead only when all that goes into them is there', () => {
  const data = planned([order([['hampers', 2]], at(4, 16))]);
  const first = offerAhead(data, MON8);
  assert.ok(first.makes.every(({ menuId }) => menuId !== 'hampers'));
  const inside = taken(data, MON8);
  const tuesday = at(1, 8);
  assert.equal(aheadToday(inside, MON8).length, 1);
  assert.deepEqual(offerAhead(inside, tuesday)?.makes, [{ menuId: 'hampers', units: 2 }]);
  assert.deepEqual(problemsIn(taken(inside, tuesday), tuesday), []);
});

test('60 made-up weeks, everything taken in each morning: every rule holds, nobody loses an order, what is taken out fits again', () => {
  let state = 23;
  const roll = (sides) => (state = (state * 48271) % 2147483647) % sides;
  const menuIds = kitchen().data.menus.map((menu) => menu.id);
  const seen = { offers: 0, none: 0, packs: 0, out: 0, late: 0 };
  for (let week = 0; week < 60; week++) {
    const where = kitchen({
      settings: { people: 1 + roll(2), days: roll(2) ? { [dateAt(roll(5))]: roll(2) ? { closed: true } : { away: [[540, 660]] } } : {} },
      tools: [{ id: 'oven', kind: 'oven', name: 'Oven', trays: 1 + roll(3), count: 1 + roll(2) }],
    });
    const wants = Array.from({ length: 2 + roll(5) }, () => order(
      Array.from({ length: 1 + roll(2) }, () => [menuIds[roll(menuIds.length)], 1 + roll(12)]), (dayOf(MON8) + 1 + roll(7)) * DAY + (9 + roll(9)) * 60));
    let data = planned(wants, { where });
    for (let day = 0; day < 6; day++) {
      const now = at(day, 6 + roll(8), roll(60));
      const label = `week ${week}, ${said(now)}`;
      const clashes = [...clashingOrders(data, now)];
      for (let turn = 0; ; turn++) {
        assert.ok(turn < 40, `${label}: it never ends`);
        const offer = offerAhead(data, now);
        if (!offer) {
          seen.none++;
          break;
        }
        seen.offers++;
        const next = keep(data, offer.loads, now);
        assert.deepEqual(next.plan.loads.map(({ id }) => id), data.plan.loads.map(({ id }) => id), label);
        for (const [index, load] of next.plan.loads.entries()) {
          const was = data.plan.loads[index];
          if (load === was) continue;
          assert.ok(startOf(load) >= now && dayOf(startOf(load)) === dayOf(now) && dayOf(ended(load) - 1) === dayOf(now), `${label}: not whole today`);
          assert.ok(dayOf(startOf(was)) > dayOf(now), `${label}: not of a later day`);
          if (load.pack) seen.packs++;
        }
        assert.ok(offer.endsAt <= (dayOf(now) + 1) * DAY, label);
        assert.deepEqual(problemsIn(next, now), [], label);
        assert.deepEqual([...clashingOrders(next, now)], clashes, label);
        data = next;
      }
      const [group] = aheadToday(data, now);
      if (!group || roll(3)) continue;
      const out = replan({ ...data, plan: { ...data.plan, loads: letGo(data.plan.loads, group.ids) } }, now);
      seen.out++;
      assert.deepEqual(problemsIn(out, now), [], `${label}: taken out`);
      assert.ok(clashingOrders(out, now).size <= clashes.length, `${label}: taken out, and an order is lost`);
      data = out;
    }
  }
  assert.ok(seen.offers > 60 && seen.out > 10, JSON.stringify(seen));
});
