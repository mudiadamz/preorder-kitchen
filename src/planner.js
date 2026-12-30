// Turns orders into a schedule: needs -> loads (one filling of a tool) -> steps with a time.
// Pure: the moment "now" is always given. plan-checker.js proves what comes out, without knowing this file.
import { DAY, dayOf, momentOf } from './dates.js';
import { longestDay, unitOf } from './kitchen.js';
import { contentsReady, dueBeforePacking, earliestFor, packedIn, partsByKey } from './package-timing.js';
import { isPackage } from './packages.js';

export const GRID = 5; // minutes
export const SAFE = 1.15; // room for work that runs over
export const HORIZON_DAYS = 60;

const SLOTS_A_DAY = DAY / GRID;
const LONGEST_PIECE = 60 / GRID;
const SHORTEST_PIECE = 15 / GRID; // nobody sits down to decorate for five minutes
const APART = 240; // orders share a load only when it can be made and kept for both, with 4 hours between
const TINY = 1e-9;
const slotsFor = (minutes) => Math.ceil(minutes / GRID - TINY);

/** How many schedules were tried: speed is tested by this count, not by seconds. */
export const counter = { plans: 0 };

export const pickupOf = (order) => momentOf(order.pickDate, order.pickMinute);

/** Orders that use the kitchen: agreed, or held while waiting for the down payment, and not picked up yet. */
export const usesKitchen = (order) => order.status === undefined || order.status === 'confirmed' || (order.status === 'waiting' && order.holdsSlot);
export const activeOrders = (orders, now) => orders.filter((order) => usesKitchen(order) && pickupOf(order) > now);

export const stepsOf = (load) => [...load.prep, ...(load.tool ? [load.tool] : []), ...load.finish];
export const startOf = (load) => Math.min(...stepsOf(load).map(([start]) => start));

/** The tool a load was planned in, or null. Its menu may have moved to another one, or to none, since the work began. */
export const toolIdOf = (menu, load) => (load.toolId === undefined ? menu.toolId : load.toolId) ?? null;

/** Until when the dough of a load may go into its tool. usedAt: when she said that it is still good, old as it is. */
export const doughUntil = (menu, load) => Math.max(load.prep.at(-1)[1] + menu.chill, load.usedAt ?? -Infinity) + menu.doughWait;

// ---------------------------------------------------------------- needs

/**
 * What still has to be made, an entry an item. An entry's key is made of ids, never of a place in a list: an item
 * taken out of an order must not make another item look begun. begun: loads that stay as they are; ready: goods on
 * the shelf; leaveOut: Map of key -> { share, units } that is known not to fit.
 */
export function needsOf(kitchen, orders, { begun = [], ready = [], leaveOut } = {}) {
  const needs = [];
  for (const order of orders) {
    const pickup = pickupOf(order);
    const shared = { orderId: order.id, slack: order.slack ?? 1, pickDay: dayOf(pickup), due: pickup - kitchen.settings.prepareBefore };
    for (const item of order.items) {
      const menu = kitchen.menu(item.menuId);
      const key = `${order.id}/${item.id}`;
      if (!isPackage(menu)) {
        needs.push(needOf(kitchen, { ...shared, key, menuId: menu.id, variantId: item.variantId, units: item.units }));
        continue;
      }
      needs.push(needOf(kitchen, { ...shared, key, menuId: menu.id, units: item.units, pack: true }));
      for (const part of menu.parts) {
        const units = part.units * item.units;
        needs.push(needOf(kitchen, { ...shared, key: `${key}/${part.id}`, menuId: part.menuId, variantId: part.variantId, units, before: key, each: part.units }));
      }
    }
  }

  // Begun work counts only for the same item, menu and variant: an item changed into another menu has nothing made yet.
  const made = partsByKey(begun);
  for (const need of needs) {
    const asked = need.units;
    for (const { load, part } of made.get(need.key) ?? []) if (load.menuId === need.menuId && sameVariant(part, need)) take(need, part);
    refit(need);
    need.made = asked - need.units;
  }
  const usedReady = useReady(kitchen, needs, ready);
  if (leaveOut) for (const need of needs) if (leaveOut.has(need.key)) take(need, leaveOut.get(need.key));
  return { needs: needs.filter((need) => need.share > TINY || need.units > 0), usedReady };
}

function needOf(kitchen, need) {
  const menu = kitchen.menu(need.menuId);
  const unit = need.pack ? { trays: 1, finish: menu.finishPerUnit } : unitOf(menu, need.variantId);
  const open = (need.pickDay - earliestFor(menu, kitchen.menu)) * DAY;
  return { ...need, traysPerUnit: unit.trays, finishPerUnit: unit.finish, share: need.units * unit.trays, open };
}

const sameVariant = (one, other) => (one.variantId ?? null) === (other.variantId ?? null);

function take(need, { share, units }) {
  need.share = Math.max(0, need.share - share);
  need.units = Math.max(0, need.units - units);
}

// Begun work was measured in the trays of its day. When a tray makes another number of units by now, that share says
// nothing about what is left: the units do. A unit that is baked in part may take less than its whole room.
function refit(need) {
  const most = need.units * need.traysPerUnit;
  if (need.share > most + TINY || need.share <= most - need.traysPerUnit + TINY) need.share = most;
}

// The order picked up first gets the oldest goods, as long as they are not older than the menu allows.
function useReady(kitchen, needs, ready) {
  const used = [];
  const shelf = ready.map((goods) => ({ ...goods, day: dayOf(momentOf(goods.madeOn, 0)) })).sort((a, b) => a.day - b.day);
  for (const need of [...needs].sort((a, b) => a.due - b.due)) {
    if (need.pack) continue;
    const { earliestDaysBefore } = kitchen.menu(need.menuId);
    for (const goods of shelf) {
      const fresh = need.pickDay - goods.day <= earliestDaysBefore;
      if (goods.menuId !== need.menuId || !sameVariant(goods, need) || !fresh) continue;
      const units = Math.min(goods.units, need.units);
      if (!units) continue;
      goods.units -= units;
      take(need, { units, share: units * need.traysPerUnit });
      need.made += units;
      used.push({ key: need.key, orderId: need.orderId, readyId: goods.id, units });
    }
  }
  return used;
}

// ---------------------------------------------------------------- loads

/** Orders for the same menu share loads: laid end to end by pickup time, then cut by what the tool holds. Each can
 * be made together with the one after it, but the first and the last of a long line maybe not: see tooNewIn. */
export function loadsOf(kitchen, needs) {
  const byMenu = new Map();
  for (const need of needs) byMenu.set(need.menuId, [...(byMenu.get(need.menuId) ?? []), need]);
  return [...byMenu].flatMap(([menuId, list]) => {
    const pools = [];
    for (const need of list.sort((a, b) => a.due - b.due)) {
      const pool = pools.at(-1);
      const joins = pool && !need.pack && need.slack === pool[0].slack && need.open + APART <= pool.at(-1).due;
      if (joins) pool.push(need);
      else pools.push([need]);
    }
    return pools.flatMap((pool) => cutPool(kitchen, menuId, pool));
  });
}

/** Trays in one load. Without a tool: as many batches as an hour of making and packing holds, so that things made one
 * by one in 2 minutes are not each rounded up to 5. */
export function capacityOf(kitchen, menuId) {
  const menu = kitchen.menu(menuId);
  if (isPackage(menu)) return inAnHour(menu.finishPerUnit);
  if (menu.toolId) return kitchen.tool(menu.toolId).trays;
  const packing = [undefined, ...(menu.variants ?? []).map(({ id }) => id)].map((id) => {
    const unit = unitOf(menu, id);
    return unit.finish / unit.trays;
  });
  return inAnHour(menu.prepPerTray + Math.max(...packing));
}

const inAnHour = (minutes) => Math.max(1, Math.floor(60 / Math.max(minutes, 1) + TINY));

/** Trays she fills at once: what the tool holds, but never more than she can prepare in a day. */
export function fillingOf(kitchen, menuId) {
  const holds = capacityOf(kitchen, menuId);
  const { toolId, prepPerTray } = kitchen.menu(menuId);
  const day = longestDay(kitchen.settings);
  if (!toolId || !prepPerTray || !day) return holds;
  return clamp(Math.floor(day / (prepPerTray * SAFE) + TINY), 1, holds);
}

function cutPool(kitchen, menuId, pool) {
  const capacity = fillingOf(kitchen, menuId);
  let length = 0;
  const line = pool.map((need) => {
    const from = length;
    length += need.share;
    return { need, from, to: length };
  });
  const { toolId = null, bake } = kitchen.menu(menuId);
  const tooNew = tooNewIn(line, capacity);
  if (tooNew > 0) return [pool.slice(0, tooNew), pool.slice(tooNew)].flatMap((part) => cutPool(kitchen, menuId, part));
  const trays = Math.ceil(length - TINY); // the last tray is a whole one, also when half of it is empty
  const loads = [];
  for (let start = 0; start < trays; start += capacity) {
    const end = Math.min(start + capacity, trays);
    const load = { menuId, toolId, ...(toolId && { bake }), pack: Boolean(pool[0].pack), trays: end - start, units: 0, work: 0, slack: pool[0].slack, dueAt: Infinity, openAt: 0, for: [] };
    for (const { need, from, to } of line) {
      // A unit belongs to the load in which its last piece is baked.
      const doneBy = (point) => clamp(need.units - Math.ceil((to - point) / need.traysPerUnit - TINY), 0, need.units);
      const units = doneBy(end) - (start === 0 ? 0 : doneBy(start));
      const share = Math.max(0, Math.min(end, to) - Math.max(start, from));
      if (share <= TINY && !units) continue;
      load.for.push({ key: need.key, orderId: need.orderId, ...(need.variantId && { variantId: need.variantId }), share, units });
      load.units += units;
      load.work += units * need.finishPerUnit;
      load.dueAt = Math.min(load.dueAt, need.due);
      load.openAt = Math.max(load.openAt, need.open);
    }
    loads.push(load);
  }
  return loads;
}

/** The first order in a load that may not be made yet when the first one in that load has to be ready; -1: none. */
function tooNewIn(line, capacity) {
  for (let start = 0; start < line.at(-1).to - TINY; start += capacity) {
    const inside = line.filter(({ from, to }) => to > start + TINY && from < start + capacity - TINY);
    const other = inside.slice(1).find(({ need }) => need.open + APART > inside[0].need.due);
    if (other) return line.indexOf(other);
  }
  return -1;
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

// ---------------------------------------------------------------- the bench: who and what is free, in slots of 5 minutes

class Lane {
  constructor(capacity) {
    this.capacity = capacity;
    this.used = new Uint8Array(capacity.length);
  }

  isFree(start, end) {
    if (start < 0 || end > this.capacity.length || Math.floor(start / SLOTS_A_DAY) !== Math.floor((end - 1) / SLOTS_A_DAY)) return false;
    for (let slot = start; slot < end; slot++) if (this.used[slot] >= this.capacity[slot]) return false;
    return true;
  }

  book(start, end, by = 1) {
    for (let slot = Math.max(0, start); slot < Math.min(end, this.used.length); slot++) this.used[slot] += by;
  }

  /** The latest free stretch that ends by `end` and does not start before `from`; it never runs past midnight. */
  latest(length, end, from) {
    let run = 0;
    for (let slot = Math.min(end, this.used.length) - 1; slot >= Math.max(from, 0); slot--) {
      if (slot % SLOTS_A_DAY === SLOTS_A_DAY - 1) run = 0;
      run = this.used[slot] < this.capacity[slot] ? run + 1 : 0;
      if (run === length) return slot;
    }
    return null;
  }

  earliest(length, from, end) {
    let run = 0;
    for (let slot = Math.max(from, 0); slot < Math.min(end, this.used.length); slot++) {
      if (slot % SLOTS_A_DAY === 0) run = 0;
      run = this.used[slot] < this.capacity[slot] ? run + 1 : 0;
      if (run === length) return slot - length + 1;
    }
    return null;
  }

  /** Work of any length in pieces of at most an hour, all on one day, as late as it goes. inGaps: a piece may be
   * shorter, to use what is left before a break. */
  latestPieces(total, end, from, inGaps = false) {
    let pieces = [];
    let left = total;
    while (left > 0) {
      const longest = Math.min(LONGEST_PIECE, left);
      let length = inGaps ? Math.min(SHORTEST_PIECE, left) : longest;
      let start = this.latest(length, end, from);
      if (start === null) return null;
      for (; length < longest && start > from && this.isFree(start - 1, start + length); length++) start--;
      if (pieces.length && dayOfSlot(start) !== dayOfSlot(pieces[0][0])) {
        end = (dayOfSlot(start) + 1) * SLOTS_A_DAY;
        pieces = [];
        left = total;
        continue;
      }
      pieces.unshift([start, start + length]);
      left -= length;
      end = start;
    }
    return pieces;
  }

  earliestPieces(total, from, end, inGaps = false) {
    let pieces = [];
    let left = total;
    while (left > 0) {
      const longest = Math.min(LONGEST_PIECE, left);
      let length = inGaps ? Math.min(SHORTEST_PIECE, left) : longest;
      const start = this.earliest(length, from, end);
      if (start === null) return null;
      while (length < longest && start + length < end && this.isFree(start, start + length + 1)) length++;
      if (pieces.length && dayOfSlot(start) !== dayOfSlot(pieces[0][0])) {
        from = dayOfSlot(start) * SLOTS_A_DAY;
        pieces = [];
        left = total;
        continue;
      }
      pieces.push([start, start + length]);
      left -= length;
      from = start + length;
    }
    return pieces;
  }

  /** Runs `work` while these steps are taken, and gives them back. */
  holding(steps, work) {
    for (const [start, end] of steps) this.book(start, end);
    try {
      return work();
    } finally {
      for (const [start, end] of steps) this.book(start, end, -1);
    }
  }
}

const dayOfSlot = (slot) => Math.floor(slot / SLOTS_A_DAY);
const MANY = 200; // hands or tools without a limit, to find out what is short

const measured = new WeakMap(); // kitchen -> first day -> what is open in each slot

function openSlots(kitchen, firstDay) {
  if (!measured.has(kitchen)) measured.set(kitchen, new Map());
  const days = measured.get(kitchen);
  if (!days.has(firstDay)) {
    const people = new Uint8Array(HORIZON_DAYS * SLOTS_A_DAY);
    const home = new Uint8Array(HORIZON_DAYS * SLOTS_A_DAY); // somebody is there: a tool may be on
    for (let day = 0; day < HORIZON_DAYS; day++) {
      const hours = kitchen.hours(firstDay + day);
      if (!hours) continue;
      for (let slot = 0; slot < SLOTS_A_DAY; slot++) {
        const start = slot * GRID;
        const end = start + GRID;
        const meets = ([from, to]) => start < to && end > from;
        if (start < hours.from || end > hours.to || hours.away.some(meets)) continue;
        home[day * SLOTS_A_DAY + slot] = 1;
        if (!hours.breaks.some(meets)) people[day * SLOTS_A_DAY + slot] = hours.people;
      }
    }
    days.set(firstDay, { people, home, limits: new Map() });
  }
  return days.get(firstDay);
}

/** What is open, for so many at once. An answer tries many schedules: all of them share these lists, nothing changes them. */
function openFor(slots, name, count) {
  const key = `${name} ${count}`;
  if (!slots.limits.has(key)) slots.limits.set(key, slots[name].map((open) => open && count));
  return slots.limits.get(key);
}

export function openBench(kitchen, now, unlimited = {}) {
  const firstDay = dayOf(now);
  const base = firstDay * DAY;
  const slots = openSlots(kitchen, firstDay);
  const hands = new Lane(unlimited.hands ? openFor(slots, 'people', MANY) : slots.people);
  const tools = new Map(
    kitchen.data.tools.map((tool) => [tool.id, new Lane(openFor(slots, 'home', unlimited.tools ? MANY : tool.count))]),
  );
  const swap = slotsFor(kitchen.settings.swapMinutes);
  const toSlots = (steps) => steps.map(([start, end]) => [Math.floor((start - base) / GRID), Math.ceil((end - base) / GRID)]);
  const toMoments = (steps) => steps.map(([start, end]) => [base + start * GRID, base + end * GRID]);
  return {
    kitchen,
    hands,
    swap,
    grid: GRID,
    toSlots,
    toMoments,
    now: Math.ceil((now - base) / GRID),
    slotFrom: (moment) => Math.max(0, Math.ceil((moment - base) / GRID)),
    slotBy: (moment) => Math.floor((moment - base) / GRID),
    slotAfter: (moment) => Math.ceil((moment - base) / GRID), // below 0 for what ended before today
    toolOf: (menu) => tools.get(menu.toolId),
    /** by: -1 gives its hours back */
    book(load, by = 1) {
      for (const [start, end] of toSlots([...load.prep, ...load.finish])) hands.book(start, end, by);
      if (!load.tool) return;
      const [[start, end]] = toSlots([load.tool]);
      tools.get(toolIdOf(kitchen.menu(load.menuId), load))?.book(start, end, by); // she may have thrown that tool out
      hands.book(start, start + swap, by);
    },
    times: ({ prep, tool, finish, sittings }) => ({
      prep: toMoments(prep), tool: tool && toMoments([tool])[0], finish: toMoments(finish),
      ...(sittings && { sittings: sittings.map((sitting) => ({ ...sitting, day: firstDay + sitting.day })) }),
    }),
  };
}

// ---------------------------------------------------------------- placing one load

/** Slots each step takes. Resting dough and taking trays in and out do not run over; the rest does. */
export function sizesOf(load, { kitchen, swap }) {
  const menu = kitchen.menu(load.menuId);
  const roomy = (minutes) => slotsFor(minutes * load.slack);
  return {
    prep: roomy(menu.prepPerTray * load.trays),
    chill: slotsFor(menu.chill),
    tool: swap + roomy(menu.bake),
    cool: roomy(menu.cool),
    finish: roomy(load.work),
    wait: Math.floor(menu.doughWait / GRID),
  };
}

/** Packing or decorating, as late as it goes: { finish, sittings }, or null. It stays on one day. loose: it may go on
 * the next day, but nobody leaves a cake half decorated: each unit is finished on the day it was begun. sittings, when
 * there are more days than one: [{ day, for: [{ variantId, units }] }], what is finished on each. */
function latestFinish(load, size, bench, end, from, loose) {
  const { hands, kitchen } = bench;
  if (!loose) {
    const finish = hands.latestPieces(size.finish, end, from);
    return finish && { finish };
  }
  const finish = [];
  const sittings = [];
  for (const { variantId, slots } of unitsOf(load, kitchen).reverse()) {
    const pieces = hands.latestPieces(slots, end, from, true);
    if (!pieces) return null;
    const day = pieces.length ? dayOfSlot(pieces[0][0]) : sittings[0]?.day ?? dayOfSlot(end - 1);
    if (sittings[0]?.day !== day) sittings.unshift({ day, for: [] });
    const same = sittings[0].for.find((one) => one.variantId === variantId);
    if (same) same.units++;
    else sittings[0].for.unshift({ ...(variantId && { variantId }), units: 1 });
    if (!pieces.length) continue;
    finish.unshift(...pieces);
    end = pieces[0][0];
  }
  return { finish, ...(sittings.length > 1 && { sittings }) };
}

/** Every unit of a load with the slots it takes; together exactly what the whole packing takes. */
function unitsOf(load, kitchen) {
  const menu = kitchen.menu(load.menuId);
  let minutes = 0;
  let before = 0;
  return load.for.flatMap(({ variantId, units }) => Array.from({ length: units }, () => {
    minutes += load.pack ? menu.finishPerUnit : unitOf(menu, variantId).finish;
    const until = slotsFor(minutes * load.slack);
    const slots = until - before;
    before = until;
    return { variantId, slots };
  }));
}

/** Hour by hour first. Only when that finds no place, and a step takes more than an hour, it may be cut up more. */
const orLoose = (place) => (load, bench) => {
  const steps = place(load, bench, false);
  if (steps) return steps;
  const { prep, finish } = sizesOf(load, bench);
  return Math.max(prep, finish) > LONGEST_PIECE ? place(load, bench, true) : null;
};

/** From the due time back: every step as late as it goes. Null when it does not fit.
 * openAt holds for the tool and what follows; dough may be older. Without a tool the making itself waits for it. */
const placeLate = orLoose((load, bench, loose) => {
  const { hands, now } = bench;
  const menu = bench.kitchen.menu(load.menuId);
  const due = bench.slotBy(load.dueAt);
  const open = Math.max(now, bench.slotFrom(load.openAt));
  const size = sizesOf(load, bench);
  const end = latestFinish(load, size, bench, due, open, loose);
  if (!end) return null;
  const { finish } = end;
  if (load.pack) return { prep: [], tool: null, ...end };

  const baked = (finish.length ? finish[0][0] : due) - size.cool;
  return hands.holding(finish, () => {
    if (!menu.toolId) {
      const prep = hands.latestPieces(size.prep, baked - size.chill, open, loose);
      return prep && { prep, tool: null, ...end };
    }
    const lane = bench.toolOf(menu);
    for (let start = baked - size.tool; start >= open; start--) {
      if (!hands.isFree(start, start + bench.swap) || !lane.isFree(start, start + size.tool)) continue;
      const rested = start - size.chill;
      const prep = hands.latestPieces(size.prep, rested, Math.max(now, rested - size.wait - size.prep), loose);
      if (prep) return { prep, tool: [start, start + size.tool], ...end };
    }
    return null;
  });
});

/** From now on: dough and oven as early as they go, packing still as late as it goes (packed early, it would hold
 * the hands that the next tray needs). This is what saves a day that is running late. */
const placeEarly = orLoose((load, bench, loose) => {
  if (load.pack) return placeLate(load, bench);
  const { hands, now } = bench;
  const menu = bench.kitchen.menu(load.menuId);
  const due = bench.slotBy(load.dueAt);
  const open = Math.max(now, bench.slotFrom(load.openAt));
  const size = sizesOf(load, bench);
  const withFinish = (prep, tool) => {
    const baked = tool ? tool[1] : (prep.at(-1)?.[1] ?? now) + size.chill;
    const held = tool ? [...prep, [tool[0], tool[0] + bench.swap]] : prep;
    const end = hands.holding(held, () => latestFinish(load, size, bench, due, Math.max(open, baked + size.cool), loose));
    return end && { prep, tool, ...end };
  };

  let from = menu.toolId ? Math.max(now, open - size.chill - size.wait - size.prep) : open;
  while (from < due) {
    const prep = hands.earliestPieces(size.prep, from, due, loose);
    if (!prep) return null;
    if (!menu.toolId) return withFinish(prep, null);
    const lane = bench.toolOf(menu);
    const rested = (prep.at(-1)?.[1] ?? from) + size.chill;
    for (let start = Math.max(rested, open); start <= rested + size.wait && start + size.tool <= due; start++) {
      if (hands.isFree(start, start + bench.swap) && lane.isFree(start, start + size.tool)) return withFinish(prep, [start, start + size.tool]);
    }
    from = (prep[0]?.[0] ?? from) + 1; // the oven has no room before this dough is too old: make it later
  }
  return null;
});

// ---------------------------------------------------------------- the rest of a load that was made in part

/**
 * load.unfinished: its steps are the ones that are made, what follows them has no hour (yet). Only that is placed: the
 * dough is used, the cakes that came out of the oven are packed. Gives the new steps alone.
 */
const placeRest = (isEarly) => orLoose((load, bench, loose) => {
  const { hands, kitchen, now } = bench;
  const menu = kitchen.menu(load.menuId);
  const due = bench.slotBy(load.dueAt);
  const open = Math.max(now, bench.slotFrom(load.openAt));
  const left = leftToFinish(load, kitchen);
  const size = sizesOf(left, bench);
  const finishAfter = (ready) => latestFinish(left, size, bench, due, Math.max(open, ready), loose);
  const only = (end, tool = null) => end && { prep: [], tool, ...end };

  if (load.pack) return only(finishAfter(now));
  if (load.tool) return only(finishAfter(bench.slotAfter(load.tool[1]) + size.cool));
  const rested = bench.slotAfter(load.prep.at(-1)[1]) + size.chill;
  if (!menu.toolId) return only(finishAfter(rested + size.cool));

  const lane = bench.toolOf(menu);
  const first = Math.max(open, rested);
  const last = Math.min(bench.slotBy(doughUntil(menu, load)), due - size.tool - size.cool);
  for (let turn = 0; turn <= last - first; turn++) {
    const start = isEarly ? first + turn : last - turn;
    const baked = start + size.tool;
    if (!hands.isFree(start, start + bench.swap) || !lane.isFree(start, baked)) continue;
    const end = hands.holding([[start, start + bench.swap]], () => finishAfter(baked + size.cool));
    if (end) return only(end, [start, baked]);
  }
  return null;
});
const restEarly = placeRest(true);
const restLate = placeRest(false);

/** The load with only the units that are not packed or decorated yet. */
function leftToFinish(load, kitchen) {
  if (!load.sittings) return load;
  const menu = kitchen.menu(load.menuId);
  const finished = load.sittings.flatMap((sitting) => sitting.for).map((one) => ({ ...one }));
  const parts = load.for.map((part) => {
    let { units } = part;
    for (const one of finished.filter((other) => sameVariant(other, part))) {
      const here = Math.min(units, one.units);
      units -= here;
      one.units -= here;
    }
    return { ...part, units };
  });
  return { ...load, for: parts, work: parts.reduce((sum, { variantId, units }) => sum + units * (load.pack ? menu.finishPerUnit : unitOf(menu, variantId).finish), 0) };
}

/** What was made and what is planned after it, as one load again. */
function wholeAgain({ unfinished, ...load }, kitchen, times) {
  const add = (steps) => ({ prep: steps.prep, tool: steps.tool ?? times.tool, finish: [...steps.finish, ...times.finish] });
  const whole = { ...load, ...add(load), ...(load.planned && { planned: add(load.planned) }) }; // see ticks.js
  if (!load.sittings) return times.sittings ? { ...whole, sittings: times.sittings } : whole;
  const left = leftToFinish(load, kitchen).for.filter(({ units }) => units).map(({ variantId, units }) => ({ ...(variantId && { variantId }), units }));
  const later = times.sittings ?? (times.finish.length ? [{ day: dayOf(times.finish[0][0]), for: left }] : []);
  const sittings = load.sittings.map((sitting) => ({ ...sitting }));
  for (const sitting of later) {
    const same = sittings.find(({ day }) => day === sitting.day);
    if (same) same.for = [...same.for, ...sitting.for];
    else sittings.push(sitting);
  }
  return { ...whole, sittings };
}

/** A load made in part follows its orders as they are now: when they are picked up, and with how much room to spare. */
function asOrdered(kitchen, load, orders, packed) {
  const parts = load.for.flatMap(({ key, orderId }) => {
    const order = orders.find(({ id }) => id === orderId);
    if (!order) return [];
    const pickup = pickupOf(order);
    const [, item, inside] = key.slice(orderId.length).split('/');
    const from = inside === undefined ? Infinity : packed.get(`${orderId}/${item}`)?.from ?? Infinity;
    return [{ due: Math.min(pickup - kitchen.settings.prepareBefore, from), day: dayOf(pickup), slack: order.slack ?? 1 }];
  });
  if (!parts.length) return load;
  const menu = kitchen.menu(load.menuId);
  return {
    ...load,
    ...(menu.toolId && !load.tool && { bake: menu.bake }),
    slack: Math.min(...parts.map(({ slack }) => slack)),
    dueAt: Math.min(...parts.map(({ due }) => due)),
    openAt: (Math.max(...parts.map(({ day }) => day)) - earliestFor(menu, kitchen.menu)) * DAY,
  };
}

// ---------------------------------------------------------------- the whole plan

const inOrder = (place, compare) => ({ place, sort: (loads) => [...loads].sort((a, b) => compare(a, b, loads)) });
const lateFirst = (a, b) => b.dueAt - a.dueAt || b.openAt - a.openAt;

export const standardWays = (kitchen) => {
  const prep = (load) => kitchen.menu(load.menuId).prepPerTray * load.trays;
  return [
    inOrder(placeLate, lateFirst),
    inOrder(placeLate, (a, b) => b.openAt - a.openAt || b.dueAt - a.dueAt),
    inOrder(placeLate, (a, b) => b.dueAt - a.dueAt || prep(b) - prep(a)),
    inOrder(placeEarly, (a, b) => a.dueAt - b.dueAt || a.openAt - b.openAt),
  ];
};

/** A shuffled way: late ones still first, but neighbours change places. The seed is fixed, so that the same question
 * always gets the same answer. */
export function shuffledWay(attempt) {
  let seed = 20261228 + attempt * 7919;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const wide = [0.2, 1, 3][attempt % 3];
  return {
    place: placeLate,
    sort: (loads) =>
      loads
        .map((load) => ({ load, turn: load.dueAt / DAY + random() * wide }))
        .sort((a, b) => b.turn - a.turn)
        .map(({ load }) => load),
  };
}

/**
 * The schedule for these orders. begun loads keep their place; of the unfinished ones among them the rest is placed,
 * before all other making, as their dough cannot wait. One whose rest has no place is in both loads and failed; stuck:
 * that is known, do not try it again. Tries a few ways and takes the first that places everything, else the one that
 * leaves the least. quick: stop a way at its first failure (only "does it fit" counts).
 */
export function makePlan(kitchen, orders, now, { begun = [], ready, leaveOut, quick = false, unlimited = {}, ways = standardWays(kitchen) } = {}) {
  counter.plans++;
  const { needs, usedReady } = needsOf(kitchen, orders, { begun, ready, leaveOut });
  const packing = loadsOf(kitchen, needs.filter((need) => need.pack));
  const making = needs.filter((need) => !need.pack);
  const packedBefore = packedIn(begun);
  const contents = contentsReady(kitchen.menu, orders, begun);
  // A package waits for what was begun for it. Only while it is placed: the hours of that work may still change.
  const waiting = (load) => (load.pack ? { ...load, openAt: Math.max(load.openAt, ...load.for.map(({ key }) => contents.get(key) ?? -Infinity)) } : load);
  const whole = begun.filter((load) => !load.unfinished || load.stuck);
  const inPart = begun.filter((load) => load.unfinished && !load.stuck);

  let best = null;
  for (const way of ways) {
    const bench = openBench(kitchen, now, unlimited);
    for (const load of begun) bench.book(load);
    const placed = [];
    const failed = [];
    const placeAll = (loads) => {
      const known = new Map(loads.map((load) => [waiting(load), load]));
      for (const opened of way.sort([...known.keys()])) {
        const load = known.get(opened);
        if (quick && failed.length) return;
        const isEarly = way.place === placeEarly || load.usedAt !== undefined; // old dough does not get older than it has to
        const place = !load.unfinished ? way.place : isEarly ? restEarly : restLate;
        const steps = place(opened, bench);
        if (!steps) {
          failed.push(load);
          continue;
        }
        const times = bench.times(steps);
        bench.book({ ...load, ...times }); // of an unfinished load the made steps are booked already
        placed.push(load.unfinished ? wholeAgain(load, kitchen, times) : { ...load, ...times });
      }
    };

    const rest = (loads) => loads.map((load) => asOrdered(kitchen, load, orders, packedIn([...begun, ...placed])));
    placeAll([...rest(inPart.filter((load) => load.pack)), ...packing]); // first: what goes into a package has to be ready before the first one is put together
    placeAll(rest(inPart.filter((load) => !load.pack)));
    placeAll(loadsOf(kitchen, dueBeforePacking(making, packedBefore, packedIn(placed))));

    if (!best || failed.length < best.failed.length) best = { loads: [...whole, ...placed, ...failed.filter((load) => load.unfinished)], failed, usedReady };
    if (!failed.length) break;
  }
  return best.failed.length ? withoutEmptyPacks(kitchen, best, now) : best;
}

/** Packages of which nothing that goes in is made are not put together: they fail as well, and their hours are free,
 * also when those were kept or pinned. With something in them they keep their hours, and so does packing that began. */
function withoutEmptyPacks(kitchen, plan, now) {
  const isToCome = (load) => !load.ticks && !load.unfinished && startOf(load) >= now;
  const made = [...plan.loads.flatMap((load) => load.for), ...plan.usedReady].map(({ key }) => key);
  const isEmpty = (load) => load.pack && isToCome(load) && kitchen.menu(load.menuId).parts.length > 0
    && load.for.every((part) => !made.some((key) => key.startsWith(`${part.key}/`)));
  const empty = plan.loads.filter(isEmpty);
  return empty.length ? { ...plan, loads: plan.loads.filter((load) => !empty.includes(load)), failed: [...plan.failed, ...empty] } : plan;
}
