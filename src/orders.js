// What an order is worth, what a day asks for in all, and which orders want an answer from her. Pure.
import { DAY, dayFromDate, dayOf } from './dates.js';
import { pickupOf } from './planner.js';

const WAITS_LONG = 2 * DAY; // held for a down payment: after two days she is asked about it

/** Every field an order has; what is not given starts empty. */
export const newOrder = (fields) => ({
  kind: 'buyer',
  buyerId: null,
  buyer: '',
  phone: '',
  note: '',
  items: [],
  discount: 0,
  pickDate: '',
  pickMinute: null,
  delivery: false,
  address: '',
  shippingFee: 0,
  status: 'confirmed',
  holdsSlot: true,
  slack: 1,
  payments: [],
  seasonId: null,
  isExample: false,
  ...fields,
});

export const nextNumber = (orders) => Math.max(0, ...orders.map((order) => order.no ?? 0)) + 1;

export const totalOf = (order) => order.items.reduce((sum, item) => sum + item.units * item.price, 0) - order.discount + order.shippingFee;
export const paidOf = (order) => order.payments.reduce((sum, { kind, amount }) => sum + (kind === 'refund' ? -amount : amount), 0);

/** The payments after "this much has come in" was set to `paid`: the difference is one more entry, nothing is rewritten. */
export function paymentsFor(order, paid, at) {
  const more = paid - paidOf(order);
  if (!more) return order.payments;
  return [...order.payments, { at, amount: Math.abs(more), kind: more > 0 ? 'pay' : 'refund', note: '' }];
}

/** Units asked for, a menu (and variant) each, most first; `unsure` is the part that still waits for a down payment. */
export function recapOf(orders) {
  const sums = new Map();
  for (const order of orders) {
    if (order.status !== 'confirmed' && order.status !== 'waiting') continue;
    for (const { menuId, menuName, variantId, variantName, units } of order.items) {
      const key = `${menuId}/${variantId ?? ''}`;
      const sum = sums.get(key) ?? { menuId, menuName, variantId, variantName, units: 0, unsure: 0 };
      sum.units += units;
      if (order.status === 'waiting') sum.unsure += units;
      sums.set(key, sum);
    }
  }
  return [...sums.values()].sort((a, b) => b.units - a.units);
}

/** { days: [{ day, orders }] from today on, past: latest first, cancelled } */
export function listed(orders, now) {
  const today = dayOf(now);
  const sorted = [...orders].sort((a, b) => pickupOf(a) - pickupOf(b) || (a.no ?? 0) - (b.no ?? 0));
  const days = new Map();
  const past = [];
  const cancelled = [];
  for (const order of sorted) {
    const day = dayFromDate(order.pickDate);
    if (order.status === 'cancelled') cancelled.push(order);
    else if (day < today) past.unshift(order);
    else days.set(day, [...(days.get(day) ?? []), order]);
  }
  return { days: [...days].map(([day, list]) => ({ day, orders: list })), past, cancelled };
}

/** The hour has passed and she was not asked yet whether it was picked up. */
export const toAskPickedUp = (orders, now) => orders.filter((order) => order.status === 'confirmed' && !order.askedPickedUp && pickupOf(order) <= now);

/** Orders that hold their place for a down payment for two days or more, since the last reminder. */
export const waitingLong = (orders, now) =>
  orders.filter((order) => order.status === 'waiting' && order.holdsSlot && pickupOf(order) > now && now - (order.waitingSince ?? order.createdAt) >= WAITS_LONG);

/** "0812-3456", "+62 812", "62812" to what a wa.me link takes; '' when it is no phone number. */
export function phoneForLink(text) {
  const digits = String(text ?? '').replace(/\D/g, '');
  if (digits.length < 8) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits.startsWith('62') ? digits : digits.startsWith('8') ? `62${digits}` : digits;
}
