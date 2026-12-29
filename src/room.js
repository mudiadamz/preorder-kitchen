// "Masih muat": how much of each thing a date still has room for. One of them, never all of them together. Pure.
import { safeUnits } from './advice.js';
import { MOST_UNITS, answering, problemWith } from './answer.js';
import { chosen, nextChoice } from './choices.js';
import { dateOfDay } from './dates.js';
import { openKitchen, unitOf } from './kitchen.js';
import { choicesOf } from './variants.js';

const MENUS = 5;
const TRAYS = 60; // where the search ends: 60 jars, or 600 pieces of what is made ten at a time

/**
 * What she would tell buyers about: the menus that most orders ask for, also inside a package, then the others she made
 * herself. Example orders count until there is one of her own. An example menu that nobody ordered is not hers to offer.
 */
export function menusToOffer({ menus, orders }) {
  const times = new Map();
  for (const order of countedOrders(orders)) {
    const asked = order.items.flatMap(({ menuId }) => [menuId, ...(menus.find((menu) => menu.id === menuId)?.parts ?? []).map((part) => part.menuId)]);
    for (const id of new Set(asked)) times.set(id, (times.get(id) ?? 0) + 1);
  }
  return menus
    .filter((menu) => !menu.hidden && menu.kind !== 'package' && (times.has(menu.id) || !menu.isExample))
    .sort((a, b) => (times.get(b.id) ?? 0) - (times.get(a.id) ?? 0))
    .slice(0, MENUS);
}

function countedOrders(orders) {
  const own = orders.filter((order) => !order.isExample);
  return (own.length ? own : orders).filter((order) => order.status !== 'cancelled');
}

/** The size or topping that is ordered most; the first one while nobody chose. */
function usualChoice(menu, orders) {
  const sums = new Map(choicesOf(menu).map(({ id }) => [id, 0]));
  for (const { menuId, variantId, units } of countedOrders(orders).flatMap((order) => order.items)) {
    if (menuId === menu.id && sums.has(variantId)) sums.set(variantId, sums.get(variantId) + units);
  }
  const most = Math.max(0, ...sums.values());
  return most ? [...sums].find(([, units]) => units === most)[0] : nextChoice(menu);
}

/**
 * The questions for one date, at the hour she usually hands over: { orders, problem }. problem: 'past' or 'far', the
 * same for every menu; a menu whose own numbers are wrong is left out, S1 says what is wrong with it.
 */
export function roomQuestions(data, day, now) {
  const kitchen = openKitchen(data);
  const asked = menusToOffer(data).map((menu) => {
    const item = { id: 'item', ...chosen(menu, usualChoice(menu, data.orders)), units: 1 };
    const order = { id: `room-${menu.id}`, pickDate: dateOfDay(day), pickMinute: data.settings.usualPickMinute, items: [item] };
    return { order, problem: problemWith(kitchen, order, now)?.kind };
  });
  return {
    orders: asked.filter(({ problem }) => !problem).map(({ order }) => order),
    problem: asked.map(({ problem }) => problem).find((kind) => kind === 'past' || kind === 'far') ?? null,
  };
}

/** The biggest amount that is looked for. */
export function mostLookedFor(kitchen, { items: [{ menuId, variantId }] }) {
  const fromOneTray = Math.floor(1 / unitOf(kitchen.menu(menuId), variantId).trays + 1e-9);
  return Math.min(MOST_UNITS, TRAYS * Math.max(1, fromOneTray));
}

/**
 * Yields { index, units, isMost } for each order as it is found; isMost: there may be room for more. Units 0: none with
 * room to spare. When that goes for all of them it gives why, as the kinds of answer.js ('time', 'closed', 'hands' ...), or null.
 */
export function* findingRoom(kitchen, state, orders) {
  let hasRoom = false;
  for (const [index, order] of orders.entries()) {
    const most = mostLookedFor(kitchen, order);
    const units = yield* safeUnits(kitchen, state, order, most);
    hasRoom ||= units > 0;
    yield { index, units, isMost: units === most };
  }
  if (hasRoom || !orders.length) return null;
  const { reason } = yield* answering(kitchen, state, orders[0]);
  return reason?.kind ?? null;
}
