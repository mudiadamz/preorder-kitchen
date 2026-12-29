// What to buy for the work that is still to come: doughs a day, from the schedule and not from the pickup dates, then
// whole packs, less what she has. Pure: the moment "now" is always given.
import { dayOf } from './dates.js';
import { openKitchen } from './kitchen.js';
import { isSameName } from './menus.js';
import { goodsOf } from './packages.js';
import { activeOrders, needsOf, startOf, stepsOf } from './planner.js';
import { hasRecipe, packingFor } from './recipes.js';

const DOUGH_KEEPS = 2; // days that left-over dough may wait for the next one
const WEEK = 7;
const TINY = 1e-6;

const endOf = (load) => Math.max(...stepsOf(load).map(([, end]) => end));

/** Its ingredients are in the bowl: the hour has come, she ticked it, or only the rest of it is still to do. */
export const isMixed = (load, now) => Boolean(load.ticks || load.unfinished) || startOf(load) < now;

/** Work as { menuId, pack, day, isMixed, for, packing: [{ day, for }] }; packing is what still has to be packed. */
function workOf(kitchen, data, now) {
  const { loads = [], oldDough = [] } = data.plan ?? {};
  const active = activeOrders(data.orders, now);
  const on = new Set(active.map(({ id }) => id));
  // Begun work stays in the schedule when its order is cancelled or over, but nobody waits for a jar of it.
  const stillOn = (packing) => packing.map(({ day, for: parts }) => ({ day, for: parts.filter(({ orderId }) => on.has(orderId)) }));
  const planned = loads.map((load) => ({
    menuId: load.menuId, pack: load.pack, day: dayOf(startOf(load)), isMixed: isMixed(load, now), for: load.for, packing: stillOn(toPack(load, now)),
  }));
  // Dough that got too old was made all the same: what was left of that day is counted with it.
  const old = oldDough.map((load) => ({ menuId: load.menuId, pack: false, day: dayOf(startOf(load)), isMixed: true, for: load.for, packing: [] }));
  // An order that clashes has no hours, or not enough. She said yes to it, so it is bought for: by the day it is due.
  const clashing = needsOf(kitchen, active, { begun: loads }).needs.map((need) => {
    const day = Math.max(dayOf(now), dayOf(need.due));
    const own = [{ orderId: need.orderId, variantId: need.variantId, share: need.share, units: need.units }];
    return { menuId: need.menuId, pack: Boolean(need.pack), day, isMixed: false, isClash: true, for: own, packing: [{ day, for: own }] };
  });
  return [...planned, ...old, ...clashing].filter(({ menuId }) => kitchen.menu(menuId));
}

/** Decorating can take days: each has its own part of the units. */
function toPack(load, now) {
  if (!load.finish.length && load.unfinished) return [{ day: dayOf(now), for: load.for }]; // no hour was found for it yet
  if (!load.finish.length) return endOf(load) <= now ? [] : [{ day: dayOf(endOf(load) - 1), for: load.for }];
  const sittings = load.sittings ?? [{ day: dayOf(load.finish[0][0]), for: load.for }];
  return sittings.filter(({ day }) => !load.finish.some(([start]) => start < now && (!load.sittings || dayOf(start) === day)));
}

/** Units of dough: a choice of half the size takes half of it, and a tray that is not full takes no more than is on it. */
const doughIn = (menu, work) => work.for.reduce((sum, { share }) => sum + share, 0) * (menu.units / menu.trays);

const wholeDoughs = (units, { makes, half }) => (half ? Math.ceil((units / makes) * 2 - TINY) / 2 : Math.ceil(units / makes - TINY));

/**
 * The doughs of one menu, a day each: { menuId, day, batches, toMix, left }. batches: all of that day, toMix: those that
 * are not begun, left: units that dough is left for at the end of the day.
 */
function doughsOf(menu, works) {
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
    return { menuId: menu.id, day, batches, toMix: batches - mixed, left: kept.reduce((sum, { units }) => sum + units, 0) };
  });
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
