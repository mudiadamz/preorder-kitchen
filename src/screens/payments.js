// S8, the money of one order: what came in, what is left, the bill, and what becomes of it when the order is cancelled.
import { dayOf, shortDate } from '../dates.js';
import { button, el, moneyLine, openSheet, toast } from '../dom.js';
import { rupiah } from '../money.js';
import { isPartPaid, leftOf, overOf, paidOf, paymentOf, phoneForLink, totalOf, undecidedOf, withoutPayment } from '../orders.js';
import { billText } from '../texts.js';
import { common, orders as orderWords, payments as words, shop as shopWords } from '../words.js';
import { itemsLong, labelOf } from './labels.js';
import { shareSheet } from './share-sheet.js';
import { shopSheet } from './shop.js';

const moneyName = (order, amount) => words.money(rupiah(amount), isPartPaid(order));

/** Other payments for an order as it is now: she may have changed it since. Nothing in the kitchen follows from it. */
function changePayments(app, id, change) {
  app.note(app.data.orders.map((one) => (one.id === id ? { ...one, payments: change(one.payments) } : one)));
}

/** One more entry, with the way back for that entry alone. */
function take(app, order, amount, kind, text) {
  const entry = paymentOf(amount, app.clock.now(), kind);
  changePayments(app, order.id, (list) => [...list, entry]);
  toast(text, { label: common.undo, run: () => changePayments(app, order.id, (list) => withoutPayment(list, entry)) });
}

/** All that was left of it came in, as when the buyer pays at the door. */
export function payRest(app, id) {
  const order = app.data.orders.find((one) => one.id === id);
  const left = order ? leftOf(order) : 0;
  if (left > 0) take(app, order, left, 'pay', words.recorded(rupiah(left), labelOf(order), words.rest.none));
}

function drop(app, order, entry) {
  const rest = withoutPayment(order.payments, entry);
  const gone = order.payments.filter((one) => !rest.includes(one));
  changePayments(app, order.id, (list) => list.filter((one) => !gone.includes(one)));
  toast(gone.length > 1 ? words.droppedWithRefund : words.dropped, { label: common.undo, run: () => changePayments(app, order.id, (list) => [...list, ...gone].sort((a, b) => a.at - b.at)) });
}

const decide = (order, amount, run) => [
  el('p', {}, words.ask(moneyName(order, amount))),
  el('div', { class: 'actions' }, button(words.refund, () => run('refund')), button(words.forfeit, () => run('forfeit'))),
];

export const canPay = (order) => order.status !== 'cancelled' && order.status !== 'waiting' && (leftOf(order) > 0 || totalOf(order) <= 0);

/** The part of an order's sheet that is about money. close: closes that sheet. isMain: paying is what she most likely came for. */
export function moneyPart(app, order, close, isMain) {
  const total = totalOf(order);
  const paid = paidOf(order);
  const left = leftOf(order);
  const over = overOf(order);
  const undecided = undecidedOf(order);
  const isOff = order.status === 'cancelled';
  const line = (label, value) => el('p', {}, el('span', { class: 'quiet-text' }, `${label}: `), value);
  const then = (run) => (...all) => { close(); run(...all); };

  function payForm() {
    let coming = Math.max(0, left);
    const field = moneyLine({ label: words.cameIn, value: coming, onvalue: (amount) => { coming = amount; } });
    const record = then(() => {
      const rest = left - coming;
      const outcome = total <= 0 ? '' : rest > 0 ? words.rest.left(rupiah(rest)) : rest < 0 ? words.rest.over(rupiah(-rest)) : words.rest.none;
      take(app, order, coming, 'pay', words.recorded(rupiah(coming), labelOf(order), outcome));
    });
    return el('form', { class: 'pay', novalidate: true, onsubmit: (event) => {
      event.preventDefault();
      if (coming) record();
      else field.querySelector('input').focus();
    } }, field, el('button', { type: 'submit', class: isMain ? 'main' : '' }, words.record));
  }

  const entryLine = (entry) => {
    const what = words.entries[entry.kind](rupiah(entry.amount));
    return el('li', {}, el('span', {}, `${shortDate(dayOf(entry.at))}: ${what}`), button('\u00d7', then(() => drop(app, order, entry)), 'drop'));
  };
  const history = order.payments.length > 0 && el('details', { class: 'more' }, el('summary', {}, words.history(order.payments.length)), el('ul', { class: 'entries' }, order.payments.map(entryLine)));
  history && history.querySelectorAll('.drop').forEach((node, index) => node.setAttribute('aria-label', words.drop(words.entries[order.payments[index].kind](rupiah(order.payments[index].amount)))));

  return [
    total > 0 && line(orderWords.total, `${rupiah(total)}${!isOff && paid === total ? `, ${orderWords.paid}` : ''}`),
    paid > 0 && (left > 0 || isOff || total <= 0) && line(orderWords.paidIn, rupiah(paid)),
    paid > 0 && left > 0 && line(orderWords.left, rupiah(left)),
    over > 0 && el('div', { class: 'ask' }, el('p', {}, words.over(rupiah(over))),
      el('div', { class: 'actions' }, button(words.overBack, then(() => take(app, order, over, 'refund', words.isBack(rupiah(over))))))),
    undecided > 0 && el('div', { class: 'ask' }, decide(order, undecided, then((kind) => take(app, order, undecided, kind, words.decided[kind](moneyName(order, undecided)))))),
    history,
    canPay(order) && payForm(),
  ].filter(Boolean);
}

/** Cancels it; when money came in she says what becomes of that, now or later. One way back for both. */
export function cancelOrder(app, order) {
  const name = labelOf(order);
  const paid = paidOf(order);

  function cancel(kind) {
    const entry = kind && paymentOf(paid, app.clock.now(), kind);
    app.updateOrder(order.id, { status: 'cancelled', payments: entry ? [...order.payments, entry] : order.payments });
    toast([orderWords.cancelledNow(name), kind && words.decided[kind](moneyName(order, paid))].filter(Boolean).join(' '), { label: common.undo, run() {
      const now = app.data.orders.find((one) => one.id === order.id);
      if (now) app.updateOrder(order.id, { status: order.status, payments: now.payments.filter((one) => one !== entry) });
    } });
  }

  if (paid <= 0) return cancel();
  const then = (kind) => { sheet.close(); cancel(kind); };
  const sheet = openSheet(words.cancelTitle(name), el('div', {}, decide(order, paid, then), button(words.later, () => then(), 'link')), common.close);
}

/** What the buyer gets to read. How to pay is asked for here, where it is missed. */
export function billSheet(app, id) {
  const order = app.data.orders.find((one) => one.id === id);
  const { payText = '', shopName = '' } = app.data.settings;
  const items = order.items.map((item) => ({ what: itemsLong({ items: [item] }, app.data.menus), amount: item.units * item.price }));
  const text = billText({ ...order, items, total: totalOf(order), paid: paidOf(order), payText, shopName });
  shareSheet(words.billTitle, text, {
    phone: phoneForLink(order.phone),
    below: (close) => el('p', { class: 'quiet-text' }, !payText && `${shopWords.missing} `,
      button(payText ? shopWords.change : shopWords.fill, () => { close(); shopSheet(app, () => billSheet(app, id)); }, 'link')),
  });
}
