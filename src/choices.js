// What a buyer chose of a menu's sizes or toppings, and how several of them read as one line. The choices themselves, what
// they are called and what they cost, are in variants.js. Pure.
import { choicesOf, priceOf } from './variants.js';
import { amountText, choices as words, orders as orderWords } from './words.js';

/** A hidden one too: an order that was made with it keeps it. */
export const variantOf = (menu, id) => menu?.variants?.find((one) => one.id === id);
export const isOffered = (menu, id) => choicesOf(menu).some((one) => one.id === id);
export const variantLabelOf = (menu) => menu?.variantLabel?.trim() || words.label;

/** The fields of an order item that follow from what was chosen; the names stay when the menu changes later. */
export function chosen(menu, variantId) {
  const variant = variantOf(menu, variantId);
  return { menuId: menu.id, menuName: menu.name, ...(variant && { variantId: variant.id, variantName: variant.name }), price: priceOf(menu, variantId) || 0 };
}

/** An item with another choice of the same menu; without one when variantId is not of this menu. */
export function withChoice({ variantId: _id, variantName: _name, ...item }, menu, variantId) {
  return { ...item, ...chosen(menu, variantId) };
}

/** The first choice she offers that is not taken yet; undefined when all of them are, or there are none. */
export const nextChoice = (menu, taken = []) => choicesOf(menu).find(({ id }) => !taken.includes(id))?.id;

/** null while one of them cannot be read */
export const totalUnits = (rows) => (rows.some(({ units }) => units === null) ? null : rows.reduce((sum, { units }) => sum + units, 0));

/** The rows of a question, [{ variantId, units }], for this menu: each choice once, and always one row. */
export function rowsFor(menu, rows) {
  const known = rows.filter((row, index) => isOffered(menu, row.variantId) && rows.findIndex((other) => other.variantId === row.variantId) === index);
  return known.length ? known : [{ variantId: nextChoice(menu), units: totalUnits(rows) }];
}

/**
 * What is asked, one group for each menu, in the order it came: [{ menuId, menuName, units, unsure, choices:
 * [{ variantId, name, units, unsure }] }]. No choices when nobody chose; units without one stand last, without a name.
 */
export function byMenu(items) {
  const groups = new Map();
  for (const { menuId, menuName, variantId, variantName = '', units, unsure = 0 } of items) {
    if (!groups.has(menuId)) groups.set(menuId, { menuId, menuName, units: 0, unsure: 0, choices: [] });
    const group = groups.get(menuId);
    let choice = group.choices.find((one) => one.variantId === variantId);
    if (!choice) group.choices.push(choice = { variantId, name: variantName, units: 0, unsure: 0 });
    for (const sum of [group, choice]) {
      sum.units += units;
      sum.unsure += unsure;
    }
  }
  return [...groups.values()].map((group) => ({
    ...group,
    choices: group.choices.some(({ name }) => name) ? group.choices.sort((a, b) => Number(!a.name) - Number(!b.name)) : [],
  }));
}

/** Most first, menus and choices alike. */
export const mostFirst = (groups) => groups
  .map((group) => ({ ...group, choices: [...group.choices].sort((a, b) => Number(!a.name) - Number(!b.name) || b.units - a.units) }))
  .sort((a, b) => b.units - a.units);

/** Only what waits for a down payment, in the same shape. */
export const unsureOf = (groups) => groups.filter(({ unsure }) => unsure > 0).map((group) => ({
  ...group, units: group.unsure, choices: group.choices.filter(({ unsure }) => unsure > 0).map((choice) => ({ ...choice, units: choice.unsure })),
}));

// ---- in words

/** "Keju" within a line is "keju"; "XL" and "500 g" stay. */
const small = (name) => (/^\p{Lu}\p{Ll}/u.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name);

export const nameWith = (menuName, variantName) => (variantName ? `${menuName} ${small(variantName)}` : menuName);

/** "keju 2, almond 1"; "2 x 500 g, 1 x 250 g", or the amount would run into the size; "keju" when it is all one. */
export function choicesText(choices) {
  const named = choices.map(({ name, units }) => ({ name: name ? small(name) : words.none, units }));
  if (named.length === 1) return named[0].name;
  const isNumbered = named.some(({ name }) => /\d/.test(name));
  return named.map(({ name, units }) => (isNumbered ? `${units} x ${name}` : `${name} ${units}`)).join(', ');
}

/** In a sentence: "4 loyang Brownies (keju 2, almond 1, polos 1)", "2 loyang Brownies keju"; without a unit "2 Brownies keju" */
export function groupText({ menuName, units, choices }, unit = '') {
  const text = (name) => (unit ? amountText(units, unit, name) : `${units} ${name}`);
  return choices.length < 2 ? text(nameWith(menuName, choices[0]?.name)) : `${text(menuName)} (${choicesText(choices)})`;
}

/** A line of a recap: "Brownies 4 loyang: keju 2, almond 1, polos 1". more: words behind the amount. */
export const recapLine = ({ menuName, units, choices }, unit = '', more = '') =>
  `${orderWords.recap(menuName, units, unit)}${more}${choices.length ? `: ${choicesText(choices)}` : ''}`;

/** The same where commas stand between the menus: "Brownies 4 (keju 2, almond 1, polos 1), Nastar 2" */
export const recapInline = ({ menuName, units, choices }) => `${orderWords.recap(menuName, units)}${choices.length ? ` (${choicesText(choices)})` : ''}`;
