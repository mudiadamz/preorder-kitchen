// What the coming orders ask for item by item, and finding an order again. Pure.
import { paidOf, recapOf, totalOf } from './orders.js';
import { byMenu, mostFirst, variantOf } from './choices.js';
import { goodsOf } from './packages.js';
import { orders as words } from './words.js';

/** Menu by menu, most first: [{ menuId, menuName, units, unsure, choices }], see byMenu. */
export const recapByMenu = (orders) => mostFirst(byMenu(recapOf(orders)));

/**
 * Every menu with its days, most first, packages last. What is in a package counts for the menu it is made of, and is
 * said apart: { menuId, name, unit, isPackage, units, unsure, packages: [{ name, units }], days: [{ day, units, unsure,
 * orders: [{ order, units, packages }] }], goods: what to buy ready for it, [{ name, units }] }. Each of the three sums has its `choices` too. days: as listed() gives them.
 */
export function perItem(days, menus) {
  const items = new Map();

  function add(menu, day, order, { units, unsure, packageName, variantId, variantName }) {
    const item = found(items, menu.id, () => ({ menuId: menu.id, name: menu.name, unit: menu.unit ?? '', isPackage: menu.kind === 'package', units: 0, unsure: 0, packages: [], asked: [], days: new Map() }));
    const onDay = found(item.days, day, () => ({ day, units: 0, unsure: 0, asked: [], orders: new Map() }));
    const inOrder = found(onDay.orders, order.id, () => ({ order, units: 0, packages: [], asked: [] }));
    for (const sum of [item, onDay, inOrder]) {
      sum.units += units;
      sum.asked.push({ menuId: menu.id, variantId, variantName, units });
    }
    for (const sum of [item, onDay]) sum.unsure += unsure;
    if (!packageName) return;
    for (const { packages } of [item, inOrder]) {
      const same = packages.find((one) => one.name === packageName);
      if (same) same.units += units;
      else packages.push({ name: packageName, units });
    }
  }

  for (const { day, orders } of days) {
    for (const order of orders) {
      for (const { menuId, menuName, variantId, variantName, units, unsure } of recapOf([order])) {
        const menu = menus.find((one) => one.id === menuId) ?? { id: menuId, name: menuName };
        add(menu, day, order, { units, unsure, variantId, variantName });
        for (const part of menu.parts ?? []) {
          const partMenu = menus.find((one) => one.id === part.menuId);
          if (!partMenu) continue;
          const variant = variantOf(partMenu, part.variantId);
          add(partMenu, day, order, { units: units * part.units, unsure: unsure * part.units, packageName: menu.name, variantId: variant?.id, variantName: variant?.name });
        }
      }
    }
  }
  return [...items.values()]
    .map((item) => withChoices({ ...item, goods: goodsOf(menus.find((menu) => menu.id === item.menuId) ?? {}, item.units), days: [...item.days.values()].map((onDay) => withChoices({ ...onDay, orders: [...onDay.orders.values()].map(withChoices) })) }))
    .sort((a, b) => Number(a.isPackage) - Number(b.isPackage) || b.units - a.units);
}

const withChoices = ({ asked, ...sum }) => ({ ...sum, choices: mostFirst(byMenu(asked))[0].choices });

function found(map, key, make) {
  if (!map.has(key)) map.set(key, make());
  return map.get(key);
}

// ---------------------------------------------------------------- finding an order

const FILTERS = {
  unpaid: (order) => order.status !== 'cancelled' && totalOf(order) > paidOf(order),
  waiting: (order) => order.status === 'waiting',
  clash: (order, clashes) => clashes.has(order.id),
};
export const filterNames = Object.keys(FILTERS);

/** filter: a name of filterNames, or null. Both have to hold. */
export const findOrders = (orders, { query = '', filter = null, clashes = new Set(), menus = [] }) =>
  orders.filter((order) => (!filter || FILTERS[filter](order, clashes)) && isAbout(order, query, menus));

const plain = (text) => String(text ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const localDigits = (text) => String(text ?? '').replace(/\D/g, '').replace(/^(62|0)/, ''); // 0812, +62 812 and 62812 are one number

/** Every word of the query is in the buyer, the order number, a menu or a note; or the query is a piece of the phone number. */
function isAbout(order, query, menus) {
  const asked = plain(query).trim();
  if (!asked) return true;
  if (/^[\d\s()+.-]+$/.test(asked) && localDigits(asked).length >= 3 && localDigits(order.phone).includes(localDigits(asked))) return true;
  const names = order.items.flatMap((item) => [item.menuName, item.variantName, item.note, ...(menus.find((menu) => menu.id === item.menuId)?.shortNames ?? [])]);
  const text = plain([order.buyer, words.number(order.no), order.note, ...names].filter(Boolean).join('\n'));
  // A number is a whole number: "2" is order 2, not order 12.
  return asked.split(/\s+/).every((word) => {
    const number = /^#?(\d+)$/.exec(word)?.[1];
    return number ? (text.match(/\d+/g) ?? []).includes(number) : text.includes(word);
  });
}
