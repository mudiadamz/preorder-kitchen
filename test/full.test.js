// A long season on one phone: 200 orders, 40 menus, names of 40 letters.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advising } from '../src/advice.js';
import { answer, finish, rearrange } from '../src/answer.js';
import { DAY, dateOfDay, dayOf } from '../src/dates.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { listed, newOrder } from '../src/orders.js';
import { SAFE, activeOrders, counter, startOf, stepsOf } from '../src/planner.js';
import { isComplete, stateFor } from '../src/progress.js';
import { scheduleDays } from '../src/tasks.js';
import { MON8, problemsOf, workMs } from './helpers.js';

const data = filled('full', MON8);
const kitchen = openKitchen(data);

test('a full kitchen: 200 orders and 40 menus with long names, and each order is listed once', () => {
  assert.deepEqual([data.orders.length, data.menus.length], [200, 40]);
  assert.ok([...data.menus.filter(({ id }) => id.startsWith('long-')).map(({ name }) => name), ...data.orders.map(({ buyer }) => buyer)].every((name) => name.length === 40));
  assert.ok(isComplete(data));
  const { days, past, cancelled } = listed(data.orders, MON8);
  assert.equal(new Set([...days.flatMap(({ orders }) => orders), ...past, ...cancelled]).size, 200);
  assert.ok(past.every(({ pickDate }, index) => !index || pickDate <= past[index - 1].pickDate)); // latest first
});

test('a full kitchen: every rule holds, and planning it again moves nothing', () => {
  const { plan, clashes } = rearrange(kitchen, stateFor(data, MON8));
  const fitting = activeOrders(data.orders, MON8).filter(({ id }) => !clashes.includes(id)); // the others are made in part: no whole schedule to check
  const whole = rearrange(kitchen, { orders: fitting, now: MON8, begun: [], saved: [] });
  assert.deepEqual(whole.clashes, []);
  const asPlanned = fitting.map((order) => (whole.squeezed.includes(order.id) ? { ...order, slack: 1 } : order));
  assert.deepEqual(problemsOf(kitchen, asPlanned, whole.plan, MON8), []);
  const hours = (loads) => loads.map((load) => `${load.for.map(({ key }) => key)} ${stepsOf(load)}`).sort();
  assert.deepEqual(hours(plan.loads), hours(data.plan.loads));
});

test('a full kitchen: an answer tries at most 20 schedules and advice at most 40', () => {
  for (const [units, day] of [[2, 3], [12, 4], [60, 6]]) {
    const fresh = newOrder({ id: 'fresh', no: 201, buyer: 'Rina', items: [{ id: 'item', menuId: 'nastar', units, price: 75000 }], pickDate: dateOfDay(dayOf(MON8) + day), pickMinute: 960, slack: SAFE, createdAt: MON8 });
    const state = stateFor(data, MON8, [fresh]);
    counter.plans = 0;
    const { say } = answer(kitchen, state, fresh);
    assert.ok(counter.plans <= 20);
    counter.plans = 0;
    if (say === 'no') finish(advising(kitchen, state, fresh));
    assert.ok(counter.plans <= 40);
  }
});

test('a full kitchen: each day of the schedule says its own work, and making them all stays quick', () => {
  const { loads } = data.plan;
  const first = (list) => (list.length ? Math.min(...list) : null);
  const days = scheduleDays(data, MON8);
  assert.ok(days.length > 30);
  for (const { day, start, next } of days) {
    assert.equal(start, first(loads.flatMap(stepsOf).map(([from]) => from).filter((from) => dayOf(from) === day)));
    assert.equal(next, first(loads.map(startOf).filter((from) => from >= (day + 1) * DAY)));
  }
  // The quickest of a few, in processor time: over 450 ms when every day still looked at all the work.
  const tries = Array.from({ length: 6 }, () => {
    const from = workMs();
    scheduleDays(data, MON8);
    return workMs() - from;
  });
  assert.ok(Math.min(...tries) < 250, `${Math.min(...tries)} ms`);
});
