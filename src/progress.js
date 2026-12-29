// The schedule that is kept beside the orders: what has begun stays where it is, what is still to come may be kept as
// it was, and what no schedule has room for is a clash. Pure: the moment "now" is always given.
import { DAY, dayOf, momentOf } from './dates.js';
import { openKitchen } from './kitchen.js';
import { isUntouched, pinsThatHold, stillAsked } from './pins.js';
import { GRID, activeOrders, doughUntil, needsOf, startOf, stepsOf, toolIdOf, usesKitchen } from './planner.js';

const KEEP_DAYS = 400; // finished work, for the reports

const endOf = (load) => Math.max(...stepsOf(load).map(([, end]) => end));

/** Work whose hour has come counts as begun, ticked or not; so does ticked work, and pinned work was put where it is by hand. */
export const isBegun = (load, now) => Boolean(load.pinned || load.ticks || load.unfinished) || startOf(load) < now;

/** What is made of a load is dough for the tool. */
const isDough = (menu, load) => !load.pack && !load.tool && toolIdOf(menu, load) !== null;
const suitsTool = (kitchen, menu, load) => toolIdOf(menu, load) === menu.toolId && load.trays <= kitchen.tool(menu.toolId).trays;

/** Whether what is made of a load can still be used. Dough gets too old, and may have been meant for another tool. */
export function canGoOn(kitchen, load, now) {
  const menu = kitchen.menu(load.menuId);
  return !isDough(menu, load) || (suitsTool(kitchen, menu, load) && doughUntil(menu, load) >= now);
}

/** Dough that only its age stands in the way of: she may say that it is still good. */
export function isOldDough(kitchen, load, now) {
  const menu = kitchen.menu(load.menuId);
  return Boolean(menu) && isDough(menu, load) && suitsTool(kitchen, menu, load) && doughUntil(menu, load) < now;
}

/** Begun loads that still matter: for an order that is on, for an order in hand, or still taking hands. */
export function begunLoads(plan, orders, now, inHand = []) {
  const on = new Set([...activeOrders(orders, now).map((order) => order.id), ...[inHand].flat()]);
  return (plan?.loads ?? []).filter((load) => isBegun(load, now) && (endOf(load) > now || load.for.some((part) => on.has(part.orderId))));
}

/**
 * Loads still to come that can stay exactly as they were planned: for these orders, no more than they ask, and in time.
 * An order that was changed, moved or taken out loses its loads here and is planned anew. So does work whose hours
 * were given to it while other work was ticked as done, once that tick is taken back.
 */
export function savedLoads(kitchen, plan, orders, now, begun) {
  const coming = (plan?.loads ?? []).filter((load) => !isBegun(load, now));
  const followsPackage = (need, left) => !(left.get(need.before)?.units > 0); // what goes into a package follows it
  const room = roomFrom(kitchen, now);
  begun.forEach(room.book);
  return stillAsked(kitchen, coming, orders, now, begun, followsPackage).filter((load) => {
    if (!room.isFor(load)) return false;
    room.book(load);
    return true;
  });
}

/** Hands and tools from now on: isFor(load) says whether there are enough of them beside what is booked. */
function roomFrom(kitchen, now) {
  const from = Math.ceil(now / GRID) * GRID;
  const taken = new Map(); // tool id, or null for the hands -> moment -> how many
  const slotsOf = (load) => {
    const hands = [...load.prep, ...load.finish, ...(load.tool ? [[load.tool[0], load.tool[0] + kitchen.settings.swapMinutes]] : [])];
    const steps = [...hands.map((step) => [null, step]), ...(load.tool ? [[toolIdOf(kitchen.menu(load.menuId), load), load.tool]] : [])];
    return steps.flatMap(([id, [start, end]]) => {
      const slots = [];
      for (let at = Math.max(start, from); at < end; at += GRID) slots.push([id, at]);
      return slots;
    });
  };
  const most = (id, at) => (id === null ? kitchen.hours(dayOf(at))?.people ?? 0 : kitchen.tool(id)?.count ?? Infinity); // a tool she threw out
  return {
    isFor: (load) => slotsOf(load).every(([id, at]) => (taken.get(id)?.get(at) ?? 0) < most(id, at)),
    book(load) {
      for (const [id, at] of slotsOf(load)) {
        if (!taken.has(id)) taken.set(id, new Map());
        taken.get(id).set(at, (taken.get(id).get(at) ?? 0) + 1);
      }
    },
  };
}

/** Work that gets its hours back when a tick is taken back may stand where other work was planned since. */
export function isCrowded(kitchen, loads, now) {
  const room = roomFrom(kitchen, now);
  return loads.some((load) => {
    if (!room.isFor(load)) return true;
    room.book(load);
    return false;
  });
}

/**
 * What the planner has to know of the kitchen's work. inHand: orders being changed, one or more; they are asked anew.
 * Of an order in hand its id is enough, but only the order itself can keep the pinned work that it still asks for.
 */
export function stateFor(data, now, inHand = []) {
  const fresh = [inHand].flat().map((one) => (typeof one === 'object' ? one : { id: one }));
  const ids = fresh.map(({ id }) => id);
  const others = data.orders.filter((order) => !ids.includes(order.id));
  const kitchen = openKitchen(data);
  const fixed = begunLoads(data.plan, data.orders, now, ids);
  const isPin = (load) => isUntouched(load, now);
  const made = inUse(data, fixed.filter((load) => !isPin(load)), now);
  const pins = pinsThatHold(kitchen, fixed.filter(isPin), [...others, ...fresh.filter((order) => order.items)], now, made);
  const begun = [...made, ...pins];
  const saved = isCurrent(data) ? savedLoads(kitchen, data.plan, others, now, begun) : [];
  return { orders: others, now, begun, saved };
}

/** Unfinished loads only as far as somebody waits for them and they can go on: else the cakes are made anew. */
function inUse(data, loads, now) {
  const on = new Set(activeOrders(data.orders, now).map((order) => order.id));
  return loads.flatMap((one) => {
    if (!one.unfinished) return [one];
    const { stuck, ...load } = one;
    if (!load.for.some((part) => on.has(part.orderId))) return [{ ...load, unfinished: undefined }];
    return canGoOn(openKitchen(data), load, now) ? [load] : [];
  });
}

/** The kept schedule with other loads in it: it was made with the numbers of today when the old one was. */
export const withLoads = (data, loads) => ({ ...data.plan, loads, ...(isCurrent(data) && { inputsHash: inputsHash(data, loads) }) });

/** What the orders ask and the kept schedule does not make: the needs of the planner, see needsOf. */
export const unmadeNeeds = (data, now) =>
  needsOf(openKitchen(data), activeOrders(data.orders, now), { begun: data.plan.loads.filter((load) => !load.unfinished) }).needs;

/** Ids of the orders that the schedule does not make in full. */
export const clashingOrders = (data, now) => new Set(data.plan ? unmadeNeeds(data, now).map((need) => need.orderId) : []);

/** The record to keep. Work that is over is not in a new schedule, but it did happen: it is carried along. */
export function planRecord(data, loads, now, newId) {
  const named = loads.map((load) => (load.id ? load : { ...load, id: newId() }));
  const known = new Set(named.map((load) => load.id));
  const isPast = (load) => !known.has(load.id) && endOf(load) <= now && endOf(load) > now - KEEP_DAYS * DAY;
  const left = (data.plan?.loads ?? []).filter(isPast);
  const old = left.filter((load) => load.unfinished && isOldDough(openKitchen(data), load, now));
  const oldDough = withOldDough((data.plan?.oldDough ?? []).filter(isPast), old);
  const all = [...left.filter((load) => !old.includes(load)), ...named];
  const toldAt = data.plan?.toldAt; // when she last said how far she is
  return {
    ...(toldAt !== undefined && { toldAt }), ...(oldDough.length && { oldDough }),
    madeAt: now, inputsHash: inputsHash(data, all), ordersHash: ordersHash(data.orders), loads: all,
  };
}

/**
 * Dough that waited too long is kept apart from the schedule: its cakes are made anew, but its ingredients are gone.
 * thrownAt: she said so; without it she can still say that the dough is good.
 */
export const withOldDough = (kept, more) => [...kept.filter(({ id }) => !more.some((load) => load.id === id)), ...more];

/** An order that is deleted was never there: neither is the work that was only for it. */
export function withoutOrder(plan, orderId) {
  if (!plan) return plan;
  return { ...plan, loads: plan.loads.filter((load) => load.for.some((part) => part.orderId !== orderId)) };
}

/** Orders cleared away. Of one that is over the work did happen: it stays, and what it used stays used. Nothing was baked for an example. */
export function clearedAway(plan, orders, now) {
  const isOver = ({ isExample, status, pickDate, pickMinute }) => !isExample && (status === 'done' || momentOf(pickDate, pickMinute) <= now);
  return orders.filter((order) => !isOver(order)).reduce((kept, { id }) => withoutOrder(kept, id), plan);
}

// ---------------------------------------------------------------- is the schedule still the one for these numbers?

/** Made with the numbers of today: the loads to come may stay. */
export const isCurrent = (data) => Boolean(data.plan) && data.plan.inputsHash === inputsHash(data, data.plan.loads);
/** Made for exactly these orders too: nothing has to be planned again. */
export const isComplete = (data) => isCurrent(data) && data.plan.ordersHash === ordersHash(data.orders);

function inputsHash({ settings, tools, menus }, loads) {
  const used = new Set(loads.map((load) => load.menuId)); // a menu nobody ordered changes nothing, nor does its tool
  const usedTools = new Set(menus.filter((menu) => used.has(menu.id)).map((menu) => menu.toolId));
  const { people, prepareBefore, tidyMinutes, swapMinutes, week, days } = settings;
  return digest([
    people, prepareBefore, tidyMinutes, swapMinutes, week, days,
    tools.filter((tool) => usedTools.has(tool.id)).map(({ id, trays, count }) => [id, trays, count]),
    menus.filter((menu) => used.has(menu.id)).map((menu) => [
      menu.id, menu.toolId, menu.trays, menu.units, menu.prepPerTray, menu.chill, menu.bake, menu.cool, menu.finishPerUnit,
      menu.earliestDaysBefore, menu.doughWait, menu.variants?.map(({ id, factor, finishPerUnit }) => [id, factor, finishPerUnit]),
      menu.parts?.map(({ id, menuId, variantId, units }) => [id, menuId, variantId, units]),
    ]),
  ]);
}

const ordersHash = (orders) => digest(orders.filter(usesKitchen).map((order) => [
  order.id, order.pickDate, order.pickMinute, order.items.map((item) => [item.id, item.menuId, item.variantId, item.units]),
]));

export function digest(value) {
  let hash = 5381;
  for (const letter of JSON.stringify(value)) hash = (hash * 33 + letter.codePointAt(0)) % 4294967296;
  return hash.toString(36);
}
