// What is in a package: menus of hers, and things she buys ready. What may go in, how it reads, what there is to buy. Pure.
import { tidyName } from './menus.js';
import { choicesOf, priceOf } from './variants.js';
import { packages as words } from './words.js';

/** The most of one thing in one package: 100 risol in a big box, but not a phone number. */
export const MOST = 500;

export const isPackage = (menu) => menu.kind === 'package';
const isSame = (one, other) => one.menuId === other.menuId && (one.variantId ?? null) === (other.variantId ?? null);
const menuOf = (part, menus) => menus.find((menu) => menu.id === part.menuId);
const isAmount = (units) => Number.isInteger(units) && units >= 1 && units <= MOST;

/** "Nastar 250 g"; "Nastar biasa" when the menu got its sizes after the package was made */
export function partName(part, menus) {
  const menu = menuOf(part, menus);
  const variant = menu.variants?.find((one) => one.id === part.variantId);
  if (variant) return `${menu.name} ${variant.name}`;
  return choicesOf(menu).length ? words.usual(menu.name) : menu.name;
}

/**
 * What this part can be: [{ menuId, variantId?, label, unit }]. Every menu she sells, each of its sizes by itself, but
 * nothing that is in the package already and never a package. What the part is now stays, also when it is not sold any more.
 */
export function partOptions(menus, parts, part) {
  const offered = menus.filter((menu) => !isPackage(menu) && !menu.hidden).flatMap((menu) => {
    const choices = choicesOf(menu);
    return choices.length ? choices.map(({ id }) => ({ menuId: menu.id, variantId: id })) : [{ menuId: menu.id }];
  });
  const free = offered.filter((one) => !parts.some((other) => other !== part && isSame(other, one)));
  if (part && !free.some((one) => isSame(one, part))) free.unshift({ menuId: part.menuId, ...(part.variantId && { variantId: part.variantId }) });
  return free.map((one) => ({ ...one, label: partName(one, menus), unit: menuOf(one, menus).unit }));
}

export const isOption = (option, part) => isSame(option, part);

/** One more part, of the first menu that is not in it yet; undefined when all of them are. */
export function nextPart(menus, parts, id) {
  const [option] = partOptions(menus, parts);
  return option && { id, menuId: option.menuId, ...(option.variantId && { variantId: option.variantId }), units: 1 };
}

export const newPackage = (menus, newId) => ({
  id: newId(),
  kind: 'package',
  name: '',
  shortNames: [],
  unit: words.units[0],
  price: 0,
  finishPerUnit: 10,
  earliestDaysBefore: 1,
  hidden: false,
  isExample: false,
  parts: [nextPart(menus, [], newId())],
  goods: [],
});

export const listText = (list) => list.map(({ units, name }) => `${units} ${name}`).join(', ');
/** "1 Nastar 250 g, 1 Kastengel" */
export const partsText = (menu, menus) => listText(menu.parts.map((part) => ({ units: part.units, name: partName(part, menus) })));
/** "Beli jadi: 1 Kotak hampers, 2 Pita.", or nothing */
export const goodsText = (goods = []) => (goods.length ? words.goods(listText(goods)) : '');

/** What its menus cost when they are bought one by one, or null when one of them has no price. */
export function priceApart(menu, menus) {
  const prices = menu.parts.map((part) => (part.units ?? 0) * priceOf(menuOf(part, menus), part.variantId));
  return prices.every((price) => price > 0) ? prices.reduce((sum, price) => sum + price, 0) : null;
}

const isBlank = (good) => !tidyName(good.name) && good.units === 1; // a row that was only opened

/** The first thing that is wrong, or null: { kind: 'units' or 'name', id } */
export function contentsProblem({ parts, goods = [] }) {
  const part = parts.find(({ units }) => !isAmount(units));
  if (part) return { kind: 'units', id: part.id };
  for (const good of goods.filter((one) => !isBlank(one))) {
    if (!tidyName(good.name)) return { kind: 'name', id: good.id };
    if (!isAmount(good.units)) return { kind: 'units', id: good.id };
  }
  return null;
}

/**
 * The package as it is kept: the same thing twice is one line, blank rows are gone. Work that has begun is known by the
 * id of its part: the same menu as before gets the id it had, and another menu never gets the id of what it replaced.
 */
export function withContents(menu, before, newId) {
  const had = before.parts ?? [];
  const parts = [];
  for (const part of menu.parts) {
    const twin = parts.find((one) => isSame(one, part));
    if (twin) {
      twin.units += part.units;
      continue;
    }
    const old = had.find((one) => isSame(one, part));
    parts.push({ ...part, id: old?.id ?? (had.some(({ id }) => id === part.id) ? newId() : part.id) });
  }
  const plain = (list) => JSON.stringify(list.map(({ menuId, variantId, units }) => [menuId, variantId, units]));
  return { ...menu, parts, goods: addUp((menu.goods ?? []).filter((good) => !isBlank(good))), isExample: menu.isExample && plain(parts) === plain(had) };
}

/** Each thing once, however it was typed: "Pita" and "pita " are one. */
export function addUp(goods) {
  const sums = new Map();
  for (const good of goods) {
    const name = tidyName(good.name);
    const same = sums.get(name.toLowerCase());
    if (same) same.units += good.units;
    else sums.set(name.toLowerCase(), { ...good, name });
  }
  return [...sums.values()];
}

/** What is in so many packages of the things she buys ready. */
export const goodsOf = (menu, units) => (menu.goods ?? []).map(({ name, units: each }) => ({ name, units: each * units }));
