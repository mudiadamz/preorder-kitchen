// Her own list of menus: what one may be called, which examples can still be added, how one is kept, what may go. Pure.
import { exampleMenus, plainMenu } from './examples.js';

// What the answer is made of. A price or a name can change without these being hers.
const NUMBERS = ['toolId', 'trays', 'units', 'prepPerTray', 'chill', 'bake', 'cool', 'finishPerUnit', 'earliestDaysBefore', 'doughWait'];
const BY_PIECE = 'pcs'; // a donut goes into its bag in a minute, a jar takes longer

export const tidyName = (text) => text.trim().replace(/\s+/g, ' ');
export const isSameName = (one, other) => tidyName(one).toLowerCase() === tidyName(other).toLowerCase();

export const packingOf = (unit) => (unit === BY_PIECE ? 1 : plainMenu.finishPerUnit);

/** 'empty', 'taken', 'hidden' (taken by a menu that is out of sight), or null. id: the menu that is being changed. */
export function nameProblem(name, menus, id) {
  if (!tidyName(name)) return 'empty';
  const other = menus.find((menu) => menu.id !== id && isSameName(menu.name, name));
  if (!other) return null;
  return other.hidden ? 'hidden' : 'taken';
}

/** "kast, kstg" as a list, each once */
export const shortNamesIn = (text) =>
  text.split(/[,;\n]+/).map(tidyName).filter((name, index, all) => name && all.findIndex((other) => isSameName(other, name)) === index);

/** The first of these names that another menu goes by: a chat with it could mean both. { name, menu } or null */
export function takenShortName(names, menus, id) {
  for (const name of names) {
    const menu = menus.find((one) => one.id !== id && [one.name, ...(one.shortNames ?? [])].some((other) => isSameName(other, name)));
    if (menu) return { name, menu };
  }
  return null;
}

/** Examples that are not in her list, hidden ones included. A package only when what is in it is there. */
export function examplesLeft(menus) {
  const has = (id) => menus.some((menu) => menu.id === id && menu.kind !== 'package');
  return exampleMenus().filter((example) => !menus.some((menu) => menu.id === example.id || isSameName(menu.name, example.name))
    && (example.kind !== 'package' || example.parts.every((part) => has(part.menuId))));
}

/** The menu as it is kept. before: what the form started from; an example stays one until a number of it is changed. */
export function menuToKeep(draft, before) {
  const menu = { ...draft, name: tidyName(draft.name), unit: tidyName(draft.unit) || before.unit };
  if (menu.kind !== 'package' && !menu.toolId) Object.assign(menu, { trays: 1, bake: 0, chill: 0 }); // no trays: made in one go
  menu.isExample = Boolean(draft.isExample) && NUMBERS.every((name) => menu[name] === before[name]);
  return menu;
}

/** In place of the one with its id, or behind the others. */
export const withKept = (menus, menu) => (menus.some((one) => one.id === menu.id) ? menus.map((one) => (one.id === menu.id ? menu : one)) : [...menus, menu]);

/** An order, a package, the schedule or what is ready needs it: it can be hidden, never deleted. */
export function isUsed(id, { menus, orders, plan, ready = [] }) {
  return orders.some((order) => order.items.some((item) => item.menuId === id))
    || menus.some((menu) => menu.parts?.some((part) => part.menuId === id))
    || Boolean(plan?.loads.some((load) => load.menuId === id))
    || ready.some((goods) => goods.menuId === id);
}

/** Without a single menu to choose there is no question to ask. */
export const isLastShown = (id, menus) => menus.filter((menu) => !menu.hidden && menu.kind !== 'package').every((menu) => menu.id === id);
