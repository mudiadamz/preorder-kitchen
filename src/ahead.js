// "Nyicil bikin": a day with free hours is offered work of a later day, as far as it may be made that early and is
// finished today. Accepted, it is pinned: it stays until she takes it out, or until nobody asks for it any more (pins.js).
// Pure: the moment "now" is always given.
import { DAY, dayFromDate, dayOf } from './dates.js';
import { openKitchen } from './kitchen.js';
import { isUntouched } from './pins.js';
import { openBench, sizesOf, startOf, stepsOf, toolIdOf } from './planner.js';
import { clashingOrders, isCurrent } from './progress.js';
import { insideReady, makeEarlier } from './start-now.js';

const endOf = (load) => Math.max(...stepsOf(load).map(([, end]) => end));

/** Put into an earlier day by her, and still there. */
export const isAhead = (load) => Boolean(load.pinned && load.ahead);

/** The day a load is first asked for: load => day */
function pickupDays(orders) {
  const days = new Map(orders.map((order) => [order.id, dayFromDate(order.pickDate)]));
  return (load) => Math.min(...load.for.map(({ orderId }) => days.get(orderId) ?? Infinity));
}

/**
 * What can be made ahead today for the first day that has such work, or null:
 * { loads, day, makes: [{ menuId, units }], endsAt, unpaid: [order] }. loads: the whole schedule with that work in today.
 * What is picked up first comes first.
 */
export function offerAhead(data, now) {
  if (!isCurrent(data)) return null;
  const kitchen = openKitchen(data);
  const today = dayOf(now);
  if (!kitchen.hours(today)) return null;
  const { loads } = data.plan;
  const dayFor = pickupDays(data.orders);
  const clashes = clashingOrders(data, now);
  // Of a package all that goes into it is there already; an order that clashes may still miss some of it.
  const canPack = (load) => !load.for.some(({ orderId }) => clashes.has(orderId)) && insideReady(load, loads) <= today * DAY;
  const canMove = (load) => isUntouched(load, now) && !load.pinned && dayOf(startOf(load)) > today
    && toolIdOf(kitchen.menu(load.menuId), load) === (kitchen.menu(load.menuId).toolId ?? null) && (!load.pack || canPack(load));

  const waiting = [...loads.keys()].filter((index) => canMove(loads[index]))
    .sort((a, b) => dayFor(loads[a]) - dayFor(loads[b]) || loads[a].dueAt - loads[b].dueAt || startOf(loads[a]) - startOf(loads[b]));
  if (!waiting.length) return null;
  const bench = openBench(kitchen, now);
  for (const load of loads) bench.book(load);

  let chosen = new Map(); // index -> the load as it is made today
  const tooMuch = new Set(); // no room for one is no room for the next one like it
  let day = null;
  for (const index of waiting) {
    const load = loads[index];
    if (day !== null && dayFor(load) !== day) break;
    const alike = [load.menuId, load.trays, load.work, load.slack, load.openAt].join();
    if (tooMuch.has(alike)) continue;
    const more = allToday(bench, [...chosen.keys(), index], loads);
    if (!more) {
      tooMuch.add(alike);
      continue;
    }
    chosen = more;
    day = dayFor(load);
  }
  if (!chosen.size) return null;
  const moved = [...chosen.values()];
  return {
    loads: loads.map((load, index) => chosen.get(index) ?? load),
    day, makes: makesOf(moved), endsAt: Math.max(...moved.map(endOf)), unpaid: unpaidIn(data.orders, moved),
  };
}

/**
 * These loads, all of them made and finished today: Map of index -> load, or null. Dough and tool first, as early as they
 * go; then the packing, as late as it goes, beginning with what cools last: that needs the last hour, the others do not.
 */
function allToday(bench, indexes, loads) {
  const endOfDay = DAY / bench.grid;
  const booked = [];
  const book = (load) => {
    bench.book(load);
    booked.push(load);
  };
  for (const index of indexes) bench.book(loads[index], -1);
  try {
    const made = [];
    for (const index of indexes) {
      const { sittings, ...load } = loads[index];
      const size = sizesOf(load, bench);
      const steps = load.pack ? {} : makeEarlier(load, bench);
      if (!steps) return null;
      const one = { ...load, ...steps, finish: [], pinned: true, ahead: true };
      book(one);
      const ready = one.tool ? bench.slotFrom(one.tool[1]) + size.cool : one.prep.length ? bench.slotFrom(one.prep.at(-1)[1]) + size.chill + size.cool : 0;
      made.push({ index, one, size, from: Math.max(bench.now, bench.slotFrom(load.openAt), ready) });
    }
    const done = new Map();
    for (const { index, one, size, from } of made.toSorted((a, b) => b.from - a.from)) {
      if (from > endOfDay) return null;
      const pack = (inGaps) => bench.hands.latestPieces(size.finish, endOfDay, from, inGaps);
      const finish = pack(false) ?? pack(true);
      if (!finish) return null;
      book({ ...one, prep: [], tool: null, finish: bench.toMoments(finish) });
      done.set(index, { ...one, finish: bench.toMoments(finish) });
    }
    return done;
  } finally {
    for (const load of booked) bench.book(load, -1);
    for (const index of indexes) bench.book(loads[index]);
  }
}

/** What she put into today and did not begin yet, a group for each day it is picked up: [{ day, makes, ids }]. */
export function aheadToday(data, now) {
  const dayFor = pickupDays(data.orders);
  const groups = new Map();
  for (const load of data.plan?.loads ?? []) {
    if (!isAhead(load) || !isUntouched(load, now) || dayOf(startOf(load)) !== dayOf(now)) continue;
    const day = dayFor(load);
    if (Number.isFinite(day)) groups.set(day, [...(groups.get(day) ?? []), load]);
  }
  return [...groups].sort(([a], [b]) => a - b).map(([day, loads]) => ({ day, makes: makesOf(loads), ids: loads.map(({ id }) => id) }));
}

/** The same loads, these no longer held in place: the next schedule puts them where they belong. */
export const letGo = (loads, ids) => loads.map((load) => {
  if (!ids.includes(load.id)) return load;
  const { pinned, ahead, ...free } = load;
  return free;
});

/** In the order they are made. A big cake can take loads in which none of it is finished: those count no units. */
function makesOf(loads) {
  const units = new Map();
  for (const load of loads.toSorted((a, b) => startOf(a) - startOf(b))) units.set(load.menuId, (units.get(load.menuId) ?? 0) + load.units);
  return [...units].map(([menuId, count]) => ({ menuId, units: count }));
}

/** Orders that hold their place without a down payment: she should know before she bakes for them. */
function unpaidIn(orders, loads) {
  const ids = new Set(loads.flatMap((load) => load.for.map(({ orderId }) => orderId)));
  return orders.filter((order) => order.status === 'waiting' && ids.has(order.id));
}
