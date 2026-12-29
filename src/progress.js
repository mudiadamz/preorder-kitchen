// The schedule that is kept beside the orders: what has begun stays where it is, what is still to come may be kept as
// it was, and what no schedule has room for is a clash. Pure: the moment "now" is always given.
import { DAY } from './dates.js';
import { openKitchen } from './kitchen.js';
import { activeOrders, needsOf, startOf, stepsOf, usesKitchen } from './planner.js';

const KEEP_DAYS = 400; // finished work, for the reports
const TINY = 1e-6;

const endOf = (load) => Math.max(...stepsOf(load).map(([, end]) => end));

/** Work whose hour has come counts as begun, ticked or not; pinned work was put where it is by hand. */
export const isBegun = (load, now) => Boolean(load.pinned) || startOf(load) < now;

/** Begun loads that still matter: for an order that is on, for an order in hand, or still taking hands. */
export function begunLoads(plan, orders, now, inHand = []) {
  const on = new Set([...activeOrders(orders, now).map((order) => order.id), ...[inHand].flat()]);
  return (plan?.loads ?? []).filter((load) => isBegun(load, now) && (endOf(load) > now || load.for.some((part) => on.has(part.orderId))));
}

/**
 * Loads still to come that can stay exactly as they were planned: for these orders, no more than they ask, and in time.
 * An order that was changed, moved or taken out loses its loads here and is planned anew.
 */
export function savedLoads(kitchen, plan, orders, now, begun) {
  const left = new Map(needsOf(kitchen, activeOrders(orders, now), { begun }).needs.map((need) => [need.key, { ...need }]));
  const suits = (load) => {
    const end = endOf(load);
    const first = Math.min(...[...(load.tool ? [load.tool] : load.prep), ...load.finish].map(([start]) => start));
    return load.for.every((part) => {
      const need = left.get(part.key);
      return need && need.menuId === load.menuId && (need.variantId ?? null) === (part.variantId ?? null)
        && part.units <= need.units && part.share <= need.share + TINY && end <= need.due && first >= need.open
        && !(left.get(need.before)?.units > 0); // what goes into a package follows its package
    });
  };
  const coming = (plan?.loads ?? []).filter((load) => !isBegun(load, now));
  return coming.sort((a, b) => Number(b.pack) - Number(a.pack)).filter((load) => {
    if (!suits(load)) return false;
    for (const part of load.for) {
      const need = left.get(part.key);
      need.units -= part.units;
      need.share -= part.share;
    }
    return true;
  });
}

/** What the planner has to know of the kitchen's work. inHand: the id, or the ids, of orders being changed; they are asked anew. */
export function stateFor(data, now, inHand = []) {
  const others = data.orders.filter((order) => ![inHand].flat().includes(order.id));
  const begun = begunLoads(data.plan, data.orders, now, inHand);
  const saved = isCurrent(data) ? savedLoads(openKitchen(data), data.plan, others, now, begun) : [];
  return { orders: others, now, begun, saved };
}

/** Ids of the orders that the schedule does not make in full. */
export function clashingOrders(data, now) {
  if (!data.plan) return new Set();
  const { needs } = needsOf(openKitchen(data), activeOrders(data.orders, now), { begun: data.plan.loads });
  return new Set(needs.map((need) => need.orderId));
}

/** The record to keep. Work that is over is not in a new schedule, but it did happen: it is carried along. */
export function planRecord(data, loads, now, newId) {
  const named = loads.map((load) => (load.id ? load : { ...load, id: newId() }));
  const known = new Set(named.map((load) => load.id));
  const past = (data.plan?.loads ?? []).filter((load) => !known.has(load.id) && endOf(load) <= now && endOf(load) > now - KEEP_DAYS * DAY);
  const all = [...past, ...named];
  return { madeAt: now, inputsHash: inputsHash(data, all), ordersHash: ordersHash(data.orders), loads: all };
}

/** An order that is deleted was never there: neither is the work that was only for it. */
export function withoutOrder(plan, orderId) {
  if (!plan) return plan;
  return { ...plan, loads: plan.loads.filter((load) => load.for.some((part) => part.orderId !== orderId)) };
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
