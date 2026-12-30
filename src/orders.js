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

export const totalOf = (order) => Math.max(0, order.items.reduce((sum, item) => sum + item.units * item.price, 0) - order.discount + order.shippingFee);
/** What came in and was not given back. A 'forfeit' is only her word that she keeps it: that money came in before. */
export const paidOf = (order) => order.payments.reduce((sum, { kind, amount }) => sum + (kind === 'refund' ? -amount : kind === 'forfeit' ? 0 : amount), 0);

/** What the buyer still owes, below zero when she paid too much. A cancelled order asks for nothing. */
export const leftOf = (order) => (order.status === 'cancelled' ? 0 : totalOf(order) - paidOf(order));
/** Too much came in. Without prices nobody can say so. */
export const overOf = (order) => (totalOf(order) > 0 ? Math.max(0, -leftOf(order)) : 0);
export const isPartPaid = (order) => paidOf(order) < totalOf(order);

/** Money of a cancelled order that she did not say of yet whether it goes back. */
export const undecidedOf = (order) => (order.status === 'cancelled'
  ? Math.max(0, paidOf(order) - order.payments.reduce((sum, { kind, amount }) => sum + (kind === 'forfeit' ? amount : 0), 0)) : 0);

export const paymentOf = (amount, at, kind = 'pay') => ({ at, amount, kind, note: '' });
/** Without that entry. What was given back out of money that never came in goes with it, as few entries as will do. */
export function withoutPayment(payments, entry) {
  let rest = payments.filter((one) => one !== entry);
  for (let short = -paidOf({ payments: rest }); short > 0; short = -paidOf({ payments: rest })) {
    const back = rest.filter(({ kind }) => kind === 'refund').sort((a, b) => a.amount - b.amount);
    const gone = back.find(({ amount }) => amount >= short) ?? back.at(-1);
    rest = rest.filter((one) => one !== gone);
  }
  return rest;
}
/** For an order that goes on after all: what was kept counts for it again. */
export const withoutForfeits = (payments) => payments.filter(({ kind }) => kind !== 'forfeit');

/** All that buyers still owe: { count, amount }. The money of examples is no money. */
export function owedIn(orders) {
  const owing = orders.filter(isOwing);
  return { count: owing.length, amount: owing.reduce((sum, order) => sum + leftOf(order), 0) };
}
export const isOwing = (order) => !order.isExample && leftOf(order) > 0;

/** The payments after "this much has come in" was set to `paid`: the difference is one more entry, nothing is rewritten. */
export function paymentsFor(order, paid, at) {
  const more = paid - paidOf(order);
  if (!more) return order.payments;
  return [...order.payments, paymentOf(Math.abs(more), at, more > 0 ? 'pay' : 'refund')];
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
  const sorted = orders.map((order) => ({ order, pickup: pickupOf(order) }))
    .sort((a, b) => a.pickup - b.pickup || (a.order.no ?? 0) - (b.order.no ?? 0));
  const days = new Map();
  const past = [];
  const cancelled = [];
  for (const { order, pickup } of sorted) {
    const day = dayOf(pickup);
    if (order.status === 'cancelled') cancelled.push(order);
    else if (day < today) past.push(order);
    else if (days.has(day)) days.get(day).push(order);
    else days.set(day, [order]);
  }
  return { days: [...days].map(([day, list]) => ({ day, orders: list })), past: past.reverse(), cancelled };
}

/** Its day has passed and she was not asked yet whether it was picked up; the first to come first. Today's have their own tick. */
export const toAskPickedUp = (orders, now) => orders
  .filter((order) => order.status === 'confirmed' && !order.askedPickedUp && dayOf(pickupOf(order)) < dayOf(now))
  .sort((a, b) => pickupOf(a) - pickupOf(b));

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
