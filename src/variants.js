// The choices of a menu, sizes or toppings: they share its dough and its oven. What one may be called, what it costs, what may go. Pure.
import { tidyName } from './menus.js';

/** The part of a usual unit's room that one takes: a topping 1, the half jar 0.5. */
export const PLACES = { same: 1, half: 0.5 };
const BARE_NUMBER = /^\d+([.,]\d+)?$/; // "250" in a chat is an amount, "250 g" is a size

const keyOf = (name) => tidyName(name).toLowerCase().replace(/\s/g, ''); // "250 g" and "250g" are one
const namesOf = (variant) => [variant.name, ...(variant.shortNames ?? [])];

/** What a buyer can choose from now. The hidden ones are there for orders that were made with them. */
export const choicesOf = (menu) => (menu.variants ?? []).filter((variant) => !variant.hidden);

export const newVariant = (id) => ({ id, name: '', shortNames: [], price: 0, factor: PLACES.same });

/** Nothing was filled in: a row that was only opened. */
export const isBlank = (variant) => !namesOf(variant).some(tidyName) && !variant.price && (variant.factor ?? PLACES.same) === PLACES.same && variant.finishPerUnit === undefined;

export const placeOf = (factor = PLACES.same) => Object.keys(PLACES).find((name) => PLACES[name] === factor) ?? 'own';

/** How many units one tray gives, or when it takes more than a tray, how many: { units } or { trays }. */
export function roomOf(menu, factor = PLACES.same) {
  const trays = (menu.trays / menu.units) * factor;
  const round = (number) => Math.round(number * 10) / 10;
  return trays > 1 ? { trays: round(trays) } : { units: round(1 / trays) };
}

/** A variant without a price of its own costs what its menu costs. */
export const priceOf = (menu, variantId) => menu.variants?.find((variant) => variant.id === variantId)?.price || menu.price;

/** The lowest price there is to choose, and whether another one costs more. */
export function lowestPrice(menu) {
  const prices = choicesOf(menu).map((variant) => priceOf(menu, variant.id));
  if (!prices.length) return { price: menu.price, varies: false };
  return { price: Math.min(...prices), varies: new Set(prices).size > 1 };
}

/**
 * The first thing that is wrong, or null: { kind, id?, name? }.
 * 'label': what the choice is about; 'empty', 'bare', 'taken', 'hidden' (taken by one that is out of sight): a name of `id`;
 * 'alone': one choice is none, the usual one could no longer be told.
 */
export function variantProblem(menu, isUsed) {
  const choices = choicesOf(menu).filter((variant) => !isBlank(variant));
  if (!choices.length) return null;
  if (!tidyName(menu.variantLabel ?? '')) return { kind: 'label' };
  const taken = new Map([[keyOf(menu.name), 'taken']]);
  for (const variant of menu.variants) {
    if (variant.hidden && isUsed(variant.id)) for (const name of namesOf(variant)) taken.set(keyOf(name), 'hidden');
  }
  for (const variant of choices) {
    const { id } = variant;
    if (!tidyName(variant.name)) return { kind: 'empty', id };
    for (const name of namesOf(variant)) {
      if (BARE_NUMBER.test(tidyName(name))) return { kind: 'bare', id, name };
      if (taken.has(keyOf(name))) return { kind: taken.get(keyOf(name)), id, name };
    }
    for (const name of namesOf(variant)) taken.set(keyOf(name), 'taken');
  }
  return choices.length === 1 ? { kind: 'alone', id: choices[0].id } : null;
}

/** An order, a package, the schedule or what is ready was made with it. Without it, its room in the oven would be forgotten. */
export function isVariantUsed(menuId, id, { menus, orders, plan, ready = [] }) {
  const isIt = (one) => one.menuId === menuId && one.variantId === id;
  return orders.some((order) => order.items.some(isIt))
    || menus.some((menu) => menu.parts?.some(isIt))
    || Boolean(plan?.loads.some((load) => load.menuId === menuId && load.for.some((part) => part.variantId === id)))
    || ready.some(isIt);
}

/**
 * The menu with its choices as they are kept: rows that stayed blank are gone, and so are removed ones that nothing
 * needs. before: what the form started from; an example stops being one when a number of a choice is hers.
 */
export function withVariants(menu, before, isUsed) {
  const variants = (menu.variants ?? [])
    .filter((variant) => !isBlank(variant) && (!variant.hidden || isUsed(variant.id)))
    .map((variant) => ({ ...variant, name: tidyName(variant.name) }));
  const numbersOf = ({ factor = PLACES.same, finishPerUnit }) => `${factor} ${finishPerUnit}`;
  const isUntouched = (variant) => numbersOf(variant) === numbersOf(before.variants?.find(({ id }) => id === variant.id) ?? {});
  return {
    ...menu,
    variants,
    variantLabel: variants.length ? tidyName(menu.variantLabel ?? '') : '',
    isExample: menu.isExample && variants.every(isUntouched),
  };
}
