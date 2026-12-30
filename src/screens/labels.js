// How an order is called in a row, a message or a title.
import { shortRupiah } from '../money.js';
import { isPartPaid, leftOf, totalOf, undecidedOf } from '../orders.js';
import { byMenu, groupText } from '../choices.js';
import { orders as words, payments as paymentWords } from '../words.js';

export const labelOf = (order) => order.buyer || order.note || words.number(order.no);

/** "12 Nastar, 4 Brownies (keju 2, almond 2)" */
export const itemsShort = (order) => byMenu(order.items).map((group) => groupText(group)).join(', ');

/** "12 toples Nastar, 4 loyang Brownies" */
export const itemsLong = (order, menus) =>
  byMenu(order.items).map((group) => groupText(group, menus.find((menu) => menu.id === group.menuId)?.unit)).join(', ');

/** Where it stands, without its money; nothing to say of an order that is simply agreed. */
export const statusOf = ({ status, holdsSlot, delivery }) => ({ cancelled: words.off, waiting: holdsSlot ? words.waiting : words.released, done: delivery ? words.doneDelivered : words.done })[status] ?? '';

export function stateOf(order) {
  const undecided = undecidedOf(order);
  if (undecided) return `${words.off}, ${paymentWords.money(shortRupiah(undecided), isPartPaid(order))}`;
  if (order.status === 'cancelled' || order.status === 'waiting') return statusOf(order);
  const left = leftOf(order);
  const money = totalOf(order) <= 0 ? '' : left > 0 ? words.owes(shortRupiah(left)) : left < 0 ? words.over(shortRupiah(-left)) : words.paid;
  return [statusOf(order), money].filter(Boolean).join(', ');
}
