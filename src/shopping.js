// What to buy for the work that is still to come: doughs a day, from the schedule and not from the pickup dates, then
// whole packs, less what she has. Pure: the moment "now" is always given.
import { dayOf } from './dates.js';
import { openKitchen } from './kitchen.js';
import { isSameName } from './menus.js';
import { goodsOf } from './packages.js';
import { activeOrders, needsOf, startOf, stepsOf } from './planner.js';
import { planRecord } from './progress.js';
import { hasRecipe, packingFor } from './recipes.js';
import { asPlanned, isTicked, joined } from './ticks.js';

const DOUGH_KEEPS = 2; // days that left-over dough may wait for the next one
const WEEK = 7;
const TINY = 1e-6;

const endOf = (load) => Math.max(...stepsOf(load).map(([, end]) => end));

/** Its ingredients are in the bowl: the hour has come, she ticked it, or only the rest of it is still to do. */
export const isMixed = (load, now) => Boolean(load.ticks || load.unfinished) || startOf(load) < now;

/** When it began: at the hour of the plan, or with her tick when that came first. */
const begunAt = (load) => Math.min(startOf(asPlanned(load)), ...(load.ticks ?? []).map(({ at }) => at));

/** Work as { menuId, pack, day, isMixed, begunAt, for, packing: [{ day, for }] }; packing is what still has to be packed. */
export function workOf(kitchen, data, now) {
  const { loads = [], oldDough = [] } = data.plan ?? {};
  const active = activeOrders(data.orders, now);
  const on = new Set(active.map(({ id }) => id));
  // Begun work stays in the schedule when its order is cancelled or over, but nobody waits for a jar of it.
  const stillOn = (packing) => packing.map(({ day, for: parts }) => ({ day, for: parts.filter(({ orderId }) => on.has(orderId)) }));
  const planned = loads.map((load) => ({
    menuId: load.menuId, pack: load.pack, day: dayOf(startOf(load)), isMixed: isMixed(load, now), begunAt: begunAt(load), for: load.for, packing: stillOn(packingOf(load, now).filter(({ isPacked }) => !isPacked)),
  }));
  // Dough that got too old was made all the same: what was left of that day is counted with it.
  const old = oldDough.map((load) => ({ menuId: load.menuId, pack: false, day: dayOf(startOf(load)), isMixed: true, begunAt: begunAt(load), for: load.for, packing: [] }));
  // An order that clashes has no hours, or not enough. She said yes to it, so it is bought for: by the day it is due.
  const clashing = needsOf(kitchen, active, { begun: loads }).needs.map((need) => {
    const day = Math.max(dayOf(now), dayOf(need.due));
    const own = [{ orderId: need.orderId, variantId: need.variantId, share: need.share, units: need.units }];
    return { menuId: need.menuId, pack: Boolean(need.pack), day, isMixed: false, isClash: true, for: own, packing: [{ day, for: own }] };
  });
  return [...planned, ...old, ...clashing].filter(({ menuId }) => kitchen.menu(menuId));
}

/** The packing of a load, begun by now or not: [{ day, for, at, isPacked }]. Decorating can take days, each with its own part of the units. */
export function packingOf(load, now) {
  if (!load.finish.length && load.unfinished) return [{ day: dayOf(now), for: load.for, isPacked: false }]; // no hour was found for it yet
  if (!load.finish.length) return [{ day: dayOf(endOf(load) - 1), for: load.for, at: endOf(load), isPacked: endOf(load) <= now }];
  const steps = joined(asPlanned(load).finish);
  const tickOf = (start) => load.ticks?.find((one) => one.start === start)?.at ?? Infinity;
  const { days, rest } = load.sittings ? sharedOut(load) : { days: [{ day: dayOf(load.finish[0][0]), for: load.for }], rest: [] };
  const packing = days.map(({ day, for: parts }) => {
    const own = steps.filter(([start]) => !load.sittings || dayOf(start) === day);
    return { day, for: parts, at: Math.min(...own.map(([start]) => Math.min(start, tickOf(start)))), isPacked: own.some(([start]) => start < now || isTicked(load, start)) };
  });
  return load.unfinished && rest.length ? [...packing, { day: dayOf(now), for: rest, isPacked: false }] : packing;
}

/** Whose units are decorated on which day: the schedule only says how many. rest: units that have no day (yet). */
function sharedOut(load) {
  const open = load.for.map(({ orderId, variantId, units }) => ({ orderId, variantId, units }));
  const take = ({ variantId, units }) => open.filter((part) => (part.variantId ?? null) === (variantId ?? null)).flatMap((part) => {
    const here = Math.min(units, part.units);
    units -= here;
    part.units -= here;
    return here > 0 ? [{ ...part, units: here }] : [];
  });
  const days = load.sittings.map(({ day, for: parts }) => ({ day, for: parts.flatMap(take) }));
  return { days, rest: open.filter(({ units }) => units > 0) };
}

/** Units of dough: a choice of half the size takes half of it, and a tray that is not full takes no more than is on it. */
const doughIn = (menu, work) => work.for.reduce((sum, { share }) => sum + share, 0) * (menu.units / menu.trays);

const wholeDoughs = (units, { makes, half }) => (half ? Math.ceil((units / makes) * 2 - TINY) / 2 : Math.ceil(units / makes - TINY));

/**
 * The doughs of one menu, a day each: { menuId, day, batches, toMix, left, opened }. batches: all of that day, toMix:
 * those that are not begun, left: units that dough is left for at the end of the day, opened: those that are begun, as
 * [{ at, from, size }], each a dough or half a dough that was started because the one before it was used up.
 */
export function doughsOf(menu, works) {
  const days = new Map();
  for (const work of works) days.set(work.day, [...(days.get(work.day) ?? []), work]);
  let kept = []; // [{ day, units }], oldest first
  return [...days].sort(([a], [b]) => a - b).map(([day, list]) => {
    kept = kept.filter((one) => menu.recipe.doughKeeps && day - one.day <= DOUGH_KEEPS);
    let asked = list.reduce((sum, work) => sum + doughIn(menu, work), 0);
    let begun = list.filter((work) => work.isMixed).reduce((sum, work) => sum + doughIn(menu, work), 0);
    for (const one of kept) {
      const used = Math.min(one.units, asked);
      one.units -= used;
      asked -= used;
      begun = Math.max(0, begun - used);
    }
    const batches = wholeDoughs(asked, menu.recipe);
    kept = [...kept, { day, units: batches * menu.recipe.makes - asked }].filter(({ units }) => units > TINY);
    const mixed = Math.min(batches, wholeDoughs(begun, menu.recipe));
    const opened = openedBy(menu, list.filter((work) => work.isMixed), begun, mixed);
    return { menuId: menu.id, day, batches, toMix: batches - mixed, left: kept.reduce((sum, { units }) => sum + units, 0), opened };
  });
}

/** Which work started each dough. fresh: units that no left-over dough was there for. */
function openedBy(menu, works, fresh, mixed) {
  const size = menu.recipe.half ? 0.5 : 1;
  const sorted = works.toSorted((a, b) => a.begunAt - b.begunAt);
  let units = fresh - works.reduce((sum, work) => sum + doughIn(menu, work), 0); // left-over dough goes first
  const opened = [];
  for (const work of sorted) {
    units += doughIn(menu, work);
    while (opened.length * size < mixed && opened.length * size * menu.recipe.makes < units - TINY) opened.push({ at: work.begunAt, from: opened.length * size, size });
  }
  return opened;
}

/** What goes into the bowl on one day: [{ menu, batches, lines: [{ ingredient, qty, each }] }]; no batches: left-over dough is enough. */
export function doughsOn(data, now, day) {
  const kitchen = openKitchen(data);
  const works = workOf(kitchen, data, now).filter((work) => !work.pack && !work.isClash);
  return [...new Set(works.filter((work) => work.day === day).map(({ menuId }) => menuId))].map(kitchen.menu).filter(hasRecipe).map((menu) => {
    const { batches } = doughsOf(menu, works.filter(({ menuId }) => menuId === menu.id)).find((one) => one.day === day);
    const lines = menu.recipe.items.map(({ ingredientId, qty }) => ({ ingredient: data.ingredients.find(({ id }) => id === ingredientId), qty: qty * batches, each: qty })).filter(({ ingredient }) => ingredient);
    return { menu, batches, lines };
  });
}

/**
 * What has to be bought before an order that is only asked about can be made: { before, names }, or null. loads: the
 * schedule that answered for it; before: when its own work starts.
 */
export function toBuyFirst(data, now, order, loads) {
  const kitchen = openKitchen(data);
  let made = 0;
  const asked = { ...data, orders: [...data.orders, order] };
  asked.plan = planRecord(asked, loads, now, () => `asked-${++made}`);
  const own = asked.plan.loads.filter((load) => load.for.some(({ orderId }) => orderId === order.id));
  if (!own.length) return null;
  const last = Math.max(...own.map((load) => dayOf(endOf(load) - 1)));
  const day = shoppingOf(asked, now).days.findLast((one) => one <= last);
  if (day === undefined) return null;
  const menus = own.map(({ menuId }) => kitchen.menu(menuId));
  const needs = new Set(menus.flatMap((menu) => [...(menu.recipe?.items ?? []), ...(menu.perUnit ?? []), ...(menu.variants ?? []).flatMap((one) => one.perUnit ?? [])]).map(({ ingredientId }) => ingredientId));
  const names = shoppingOf(asked, now, day).items.filter(({ ingredient }) => needs.has(ingredient.id)).map(({ ingredient }) => ingredient.name);
  return names.length ? { before: Math.min(...own.map(startOf)), names } : null;
}

/**
 * The list. until: a day, or nothing for the coming week; it is always one of `days` when there are any.
 * { days, until, hasLater, items, enough, goods, cost, unpriced, noRecipe, waiting, clashing, doughs }
 * items and enough: { ingredient, need, packs, buy, left, cost }, packs and left null when nobody knows what a pack holds.
 */
export function shoppingOf(data, now, until) {
  const kitchen = openKitchen(data);
  const today = dayOf(now);
  const works = workOf(kitchen, data, now);
  const byMenu = new Map();
  for (const work of works) if (!work.pack) byMenu.set(work.menuId, [...(byMenu.get(work.menuId) ?? []), work]);

  const uses = []; // { day, ingredientId, qty }
  const doughs = [];
  const goodsAsked = []; // { day, name, units }
  for (const [menuId, list] of byMenu) {
    const menu = kitchen.menu(menuId);
    if (!hasRecipe(menu)) continue;
    for (const dough of doughsOf(menu, list).filter(({ toMix }) => toMix > 0)) {
      doughs.push(dough);
      for (const { ingredientId, qty } of menu.recipe.items) uses.push({ day: dough.day, ingredientId, qty: qty * dough.toMix });
    }
  }
  for (const work of works) {
    const menu = kitchen.menu(work.menuId);
    for (const { day, for: parts } of work.packing) {
      for (const { variantId, units } of parts) {
        if (work.pack) for (const good of goodsOf(menu, units)) goodsAsked.push({ day, ...good });
        else for (const { ingredientId, qty } of packingFor(menu, variantId)) uses.push({ day, ingredientId, qty: qty * units });
      }
    }
  }
  // What she buys ready may stand in her own list too, with a price: then it is one of the ingredients.
  const loose = goodsAsked.filter(({ day, name, units }) => {
    const known = data.ingredients.find((one) => one.base === 'piece' && isSameName(one.name, name));
    if (known) uses.push({ day, ingredientId: known.id, qty: units });
    return !known;
  });

  const toMake = works.filter((work) => !work.isMixed);
  const days = [...new Set([...toMake, ...uses.filter(({ qty }) => qty > 0), ...loose].map(({ day }) => day))].sort((a, b) => a - b);
  const last = days.includes(until) ? until : days.findLast((day) => day < today + WEEK) ?? days[0] ?? today;
  const inTime = ({ day }) => day <= last;

  const needed = new Map();
  for (const { ingredientId, qty } of uses.filter(inTime)) needed.set(ingredientId, (needed.get(ingredientId) ?? 0) + qty);
  const all = data.ingredients.filter(({ id }) => needed.get(id) > 0).map((ingredient) => lineOf(ingredient, needed.get(ingredient.id)));
  const items = all.filter(({ buy }) => buy > 0);
  const goods = new Map();
  for (const { name, units } of loose.filter(inTime)) goods.set(name, (goods.get(name) ?? 0) + units);

  const making = toMake.filter(inTime);
  const withOrder = (list) => {
    const ids = new Set(list.flatMap((work) => work.for.map(({ orderId }) => orderId)));
    return data.orders.filter(({ id }) => ids.has(id));
  };
  return {
    days,
    until: last,
    hasLater: days.some((day) => day > last),
    items,
    enough: all.filter(({ buy }) => !buy),
    goods: [...goods].map(([name, units]) => ({ name, units })),
    cost: items.reduce((sum, { cost }) => sum + cost, 0),
    unpriced: items.filter(({ cost }) => !cost).map(({ ingredient }) => ingredient.name),
    noRecipe: [...new Set(making.filter((work) => !work.pack).map(({ menuId }) => menuId))].filter((id) => !hasRecipe(kitchen.menu(id))),
    waiting: withOrder(making).filter(({ status }) => status === 'waiting'),
    clashing: withOrder(making.filter(({ isClash }) => isClash)),
    doughs: doughs.filter(inTime).sort((a, b) => a.day - b.day),
  };
}

function lineOf(ingredient, need) {
  const { stock, packSize, packPrice } = ingredient;
  const short = Math.max(0, need - stock);
  const buy = short > TINY ? short : 0;
  if (!packSize) return { ingredient, need, buy, packs: null, left: null, cost: 0 };
  const packs = Math.ceil(buy / packSize - TINY);
  return { ingredient, need, buy, packs, left: stock + packs * packSize - need, cost: packs * packPrice };
}
