// What still works when an order does not fit: fewer, later, or longer hours. Each suggestion was tried as it will be
// used, so tapping it gives the answer that stood beside it. Generators, like answer.js: undefined means "still busy".
import { DAY, dateOfDay, dayOf, minuteOf } from './dates.js';
import { withDays } from './kitchen.js';
import { HORIZON_DAYS, SAFE, makePlan, pickupOf, stepsOf } from './planner.js';
import { firstStart, ordersIn, rearrange, standing, surelyTooMuch, unmade } from './answer.js';

const DATES_TRIED = 7;
const SOONEST_WITHIN = 14;
const OVERTIME = [60, 120, 180];
const HALF_HOUR = 30; // the hours that can be picked

/** Gives a function that makes one schedule and returns it, or null when something is left over. */
function trial(kitchen, state) {
  const { now, ready = [] } = state;
  const { orders, begun, leaveOut } = standing(kitchen, state);
  return (order, slack, where = kitchen) => {
    if (!ready.length && surelyTooMuch(where, unmade(order, begun), now)) return null;
    const plan = makePlan(where, [...orders, { ...order, slack }], now, { begun, ready, leaveOut, quick: true });
    return plan.failed.length ? null : plan;
  };
}

const withUnits = (order, units) => ({ ...order, items: [{ ...order.items[0], units }] });
const onDay = (order, day) => ({ ...order, pickDate: dateOfDay(day) });

/** The biggest amount that fits, by halving; low is known to fit (or is 0), high is not tried. */
function* mostUnits(tryPlan, order, slack, low, high) {
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (tryPlan(withUnits(order, middle), slack)) low = middle;
    else high = middle;
    yield;
  }
  return low;
}

/** "Masih muat": the biggest safe amount up to `limit`. */
export function* safeUnits(kitchen, state, order, limit = 60) {
  return yield* mostUnits(trial(kitchen, state), order, SAFE, 0, limit + 1);
}

/**
 * Yields { kind: 'amount' | 'date' | 'hours' | 'atMost', say, ... } as each is found. say: 'fits' or 'tight'.
 * Amounts only for an order of one item: with several there is no telling which one to cut.
 */
export function* advising(kitchen, state, order) {
  const tryPlan = trial(kitchen, state);
  yield;
  let most = 0;
  let safe = 0;
  if (order.items.length === 1) {
    const { units } = order.items[0];
    safe = yield* mostUnits(tryPlan, order, SAFE, 0, units);
    if (safe) yield { kind: 'amount', units: safe, say: 'fits' };
    most = yield* mostUnits(tryPlan, order, 1, safe, units);
    if (!safe && most) yield { kind: 'amount', units: most, say: 'tight' };
  }

  const day = dayOf(pickupOf(order));
  const last = Math.min(day + DATES_TRIED, dayOf(state.now) + HORIZON_DAYS - 1);
  const date = yield* firstOf(SAFE, 1, function* (slack) {
    for (let next = day + 1; next <= last; next++) {
      if (tryPlan(onDay(order, next), slack)) return { kind: 'date', pickDate: dateOfDay(next) };
      yield;
    }
    return null;
  });
  if (date) yield date;

  const hours = yield* firstOf(SAFE, 1, function* (slack) {
    for (const extra of OVERTIME) {
      const found = overtime(kitchen, state.now, order, extra, (where) => tryPlan(order, slack, where));
      if (found) return { kind: 'hours', extra, days: found };
      yield;
    }
    return null;
  });
  if (hours) yield hours;

  if (safe && most > safe) yield { kind: 'atMost', units: most, say: 'tight' };
}

/**
 * For an order that was agreed on and is late now: first a later hour of the same day, the least to ask of a buyer
 * ({ kind: 'time', pickMinute }), then all of the above. After closing time nothing more is made, so later hours are of no use.
 */
export function* advisingLate(kitchen, state, order) {
  const tryPlan = trial(kitchen, state);
  yield;
  const day = dayOf(pickupOf(order));
  const closes = kitchen.hours(day)?.to ?? 0;
  const last = Math.min(Math.ceil((closes + kitchen.settings.prepareBefore) / HALF_HOUR) * HALF_HOUR, DAY - HALF_HOUR);
  const time = yield* firstOf(SAFE, 1, function* (slack) {
    for (let pickMinute = (Math.floor(order.pickMinute / HALF_HOUR) + 1) * HALF_HOUR; pickMinute <= last; pickMinute += HALF_HOUR) {
      const later = { ...order, pickMinute };
      if (pickupOf(later) > state.now && tryPlan(later, slack)) return { kind: 'time', pickMinute };
      yield;
    }
    return null;
  });
  if (time) yield time;
  for (const found of advising(kitchen, state, order)) {
    yield found?.kind === 'hours' && !holds(kitchen, state, order, found.days) ? undefined : found;
  }
}

/**
 * Longer hours are for the whole kitchen: everything is planned again with them, and another order that is late may take
 * the room that was found for this one. So they are offered only when this order gets it, and nobody loses his place.
 */
function holds(kitchen, state, order, days) {
  const known = [...ordersIn(standing(kitchen, state).plan.failed)];
  const { clashes } = rearrange(withDays(kitchen, days), { ...state, saved: [], orders: [...state.orders, order] });
  return !clashes.includes(order.id) && clashes.every((id) => known.includes(id));
}

/** First with room to spare; only when nothing is found, without. */
function* firstOf(roomy, tight, search) {
  const best = yield* search(roomy);
  if (best) return { ...best, say: 'fits' };
  const second = yield* search(tight);
  return second && { ...second, say: 'tight' };
}

/** Later closing on as few dates as possible, as records for settings.days: { date: { end } }, or null. */
function overtime(kitchen, now, order, extra, tryIn) {
  const ends = {};
  for (let day = dayOf(now); day <= dayOf(pickupOf(order)); day++) {
    const hours = kitchen.hours(day);
    if (hours) ends[dateOfDay(day)] = { end: Math.min(hours.end + extra, DAY) };
  }
  const plan = tryIn(withDays(kitchen, ends));
  if (!plan) return null;
  const used = new Set();
  for (const step of plan.loads.flatMap(stepsOf)) {
    const day = dayOf(step[1] - 1);
    if (dateOfDay(day) in ends && minuteOf(step[1] - 1) >= kitchen.hours(day).to) used.add(dateOfDay(day));
  }
  const fewer = Object.fromEntries(Object.entries(ends).filter(([date]) => used.has(date)));
  return used.size && tryIn(withDays(kitchen, fewer)) ? fewer : ends;
}

/** "Paling cepat kapan?": the first date on which the whole order fits with room to spare, or null. */
export function* soonest(kitchen, state, order) {
  const tryPlan = trial(kitchen, state);
  const today = dayOf(state.now);
  for (let day = today; day <= today + SOONEST_WITHIN; day++) {
    const there = onDay(order, day);
    const plan = pickupOf(there) > state.now ? tryPlan(there, SAFE) : null;
    if (plan) return { pickDate: there.pickDate, startsAt: firstStart(plan, state.now, order.id) };
    yield;
  }
  return null;
}
