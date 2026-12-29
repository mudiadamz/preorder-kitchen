// How an order is called in a row, a message or a title.
import { shortRupiah } from '../money.js';
import { paidOf, totalOf } from '../orders.js';
import { byMenu, groupText } from '../choices.js';
import { orders as words } from '../words.js';

export const labelOf = (order) => order.buyer || order.note || words.number(order.no);

/** "12 Nastar, 4 Brownies (keju 2, almond 2)" */
export const itemsShort = (order) => byMenu(order.items).map((group) => groupText(group)).join(', ');

/** "12 toples Nastar, 4 loyang Brownies" */
export const itemsLong = (order, menus) =>
  byMenu(order.items).map((group) => groupText(group, menus.find((menu) => menu.id === group.menuId)?.unit)).join(', ');

export function stateOf(order) {
  if (order.status === 'cancelled') return words.off;
  if (order.status === 'waiting') return order.holdsSlot ? words.waiting : words.released;
  const left = totalOf(order) - paidOf(order);
  const money = totalOf(order) <= 0 ? '' : left > 0 ? words.owes(shortRupiah(left)) : left < 0 ? words.over(shortRupiah(-left)) : words.paid;
  return [order.status === 'done' && words.done, money].filter(Boolean).join(', ');
}
