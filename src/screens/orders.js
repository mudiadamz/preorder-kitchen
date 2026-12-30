// S2: the orders by pickup date, what each day asks for in all, and the few questions an order can still have.
import { DAY, clockText, dayFromDate, dayOf, shortDate } from '../dates.js';
import { button, el, moneyLine, openSheet, toast } from '../dom.js';
import { exampleOrders } from '../examples.js';
import { rupiah } from '../money.js';
import { isOwing, leftOf, listed, nextNumber, owedIn, paidOf, paymentsFor, phoneForLink, recapOf, toAskPickedUp, waitingLong, withoutForfeits } from '../orders.js';
import { SAFE, usesKitchen } from '../planner.js';
import { clashingOrders } from '../progress.js';
import { recapByMenu } from '../recap.js';
import { dayRecap, downPaymentReminder, whatsappLink } from '../texts.js';
import { recapInline, recapLine, unsureOf } from '../choices.js';
import { change as changeWords, common, late as lateWords, orders as words, paste as pasteWords, payments as paymentWords } from '../words.js';
import { backupReminder } from './backup.js';
import { calendarView } from './calendar.js';
import { itemsLong, itemsShort, labelOf, stateOf, statusOf } from './labels.js';
import { orderFinder } from './order-finder.js';
import { orderForm } from './order-form.js';
import { pasteSheet } from './paste.js';
import { billSheet, canPay, cancelOrder, moneyPart, payRest } from './payments.js';
import { perItemView } from './per-item.js';
import { shareSheet } from './share-sheet.js';
import { dayLink } from './special-days.js';
import { tooLateSheet } from './too-late.js';

const dayText = (order) => shortDate(dayFromDate(order.pickDate));
const NAMES = 3; // in one question about many
const whenText = (order) => `${dayText(order)} ${clockText(order.pickMinute)}`;

export function ordersScreen(root, app) {
  const { data, clock } = app;
  const opened = new Set(); // folded lists that she opened
  let asked = [];
  let isOneByOne = false; // she wants to look at each of them
  let view = 'list';
  const finder = orderFinder(app, () => refresh());
  let clashes = new Set();
  const calendar = calendarView(app, (order, isToday) => row(order, clashes, isToday));
  const head = el('div');
  const body = el('div');
  const views = Object.entries(words.views).map(([name, label]) => el('button', { type: 'button', 'aria-pressed': String(name === view), onclick: () => show(name) }, label));
  const parts = [head, el('div', { class: 'choices views', role: 'group', 'aria-label': words.viewsLabel }, views), finder.node, body];

  function show(name) {
    view = name;
    Object.keys(words.views).forEach((one, index) => views[index].setAttribute('aria-pressed', String(one === view)));
    refresh();
  }

  function refresh() {
    const now = clock.now();
    const { orders } = data;
    clashes = app.isPlanning() ? new Set() : clashingOrders(data, now);
    asked = toAskPickedUp(orders, now);
    const add = button(words.add, () => orderForm(app), 'main');
    const paste = button(pasteWords.open, () => pasteSheet(app));
    if (!orders.length) {
      root.replaceChildren(
        el('p', {}, words.empty),
        el('div', { class: 'actions' }, add, paste, button(words.checkFirst, () => { location.hash = 'fit'; }), button(words.tryExamples, tryExamples)),
        button(words.fromBackup, () => { location.hash = 'kitchen'; }, 'link'));
      return;
    }
    if (body.parentNode !== root) root.replaceChildren(...parts);
    head.replaceChildren(...[
      el('div', { class: 'actions' }, add, paste),
      orders.some((order) => order.isExample) && el('p', { class: 'example-line' }, words.examplesIn, ' ', button(words.removeExamples, () => app.removeExamples(), 'link')),
      backupReminder(app),
      ...(asked.length > 1 && !isOneByOne ? [askAllPickedUp()] : asked.map(askPickedUp)),
      ...waitingLong(orders, now).map((order) => askWaiting(order, now)),
      owingLine(orders),
    ].filter(Boolean));
    const found = finder.find(clashes);
    if (view === 'items') {
      finder.node.hidden = true; // it finds orders, this view adds them up
      body.replaceChildren(...perItemView({ days: listed(orders, now).days, menus: data.menus, opened, openOrder: (id) => orderSheet(app, id) }));
      return;
    }
    if (view === 'calendar') {
      finder.node.hidden = true;
      calendar.refresh();
      if (calendar.node.parentNode !== body) body.replaceChildren(calendar.node);
      return;
    }
    const { days, past, cancelled } = listed(found ?? orders, now);
    body.replaceChildren(...[
      ...days.map(({ day, orders: list }) => dayList(day, list, clashes, day === dayOf(now), Boolean(found))),
      folded('past', words.past(past.length), past, clashes, Boolean(found)),
      folded('cancelled', words.cancelled(cancelled.length), cancelled, clashes, Boolean(found)),
    ].filter(Boolean));
  }

  /** What all buyers together still owe, and the way to them; not while she looks for something. */
  function owingLine(orders) {
    const { count, amount } = owedIn(orders);
    return count > 0 && view === 'list' && !finder.isFinding()
      && el('p', { class: 'example-line' }, paymentWords.owing(count, rupiah(amount)), ' ', button(paymentWords.look, () => finder.only('unpaid'), 'link'));
  }

  /** She saw the question and went on: it is not asked twice. The order stays as it is. */
  function leave() {
    const ids = new Set(asked.map((order) => order.id));
    asked = [];
    isOneByOne = false;
    if (ids.size) app.note(data.orders.map((order) => (ids.has(order.id) ? { ...order, askedPickedUp: true } : order)));
  }

  /** isFound: only the orders she looked for, so there is no total of the day to give. */
  function dayList(day, list, clashes, isToday, isFound) {
    const recap = isFound ? [] : recapByMenu(list);
    const unitOf = (menuId) => data.menus.find((menu) => menu.id === menuId)?.unit ?? '';
    const unsure = unsureOf(recap).map(recapInline).join(', ');
    const items = recap.map((one) => recapLine(one, unitOf(one.menuId)));
    const share = () => shareSheet(words.recapTitle(shortDate(day)), dayRecap({ date: shortDate(day), items, count: list.filter((order) => recapOf([order]).length).length, unsure }));
    return el('section', { class: 'day-orders' },
      el('div', { class: 'day-head' }, el('h2', {}, words.dayTitle(shortDate(day), list.length)), dayLink(app, day)),
      recap.length > 0 && el('button', { type: 'button', class: 'recap', onclick: share }, el('span', {}, items.join(' · ')), ' ', el('span', { class: 'hint' }, words.shareRecap)),
      unsure && el('p', { class: 'quiet-text' }, words.unsure(unsure)),
      el('ul', { class: 'orders' }, list.map((order) => row(order, clashes, isToday))));
  }

  function folded(name, title, list, clashes, isFound) {
    if (!list.length) return null;
    const rows = el('ul', { class: 'orders' });
    const fill = () => rows.childElementCount || rows.append(...list.map((order) => row(order, clashes, false, true))); // a season of orders is drawn only when she looks
    const fold = el('details', { class: 'more', open: isFound || opened.has(name) }, el('summary', {}, title), rows);
    if (fold.open) fill();
    fold.addEventListener('toggle', () => {
      if (fold.open) fill();
      if (!isFound) (fold.open ? opened.add(name) : opened.delete(name));
    });
    return fold;
  }

  function row(order, clashes, isToday, withDate = false) {
    const done = order.status === 'done';
    const tick = isToday && (done || order.status === 'confirmed') && el('label', { class: 'tick' },
      el('input', { type: 'checkbox', checked: done, onchange: () => (done ? app.updateOrder(order.id, { status: 'confirmed', askedPickedUp: false }) : pickUp([order], false)) }), order.delivery ? words.isDelivered : words.pickedUp);
    return el('li', { class: clashes.has(order.id) ? 'clash' : '' },
      el('button', { type: 'button', class: 'order', onclick: () => orderSheet(app, order.id) },
        el('span', { class: 'when' }, withDate ? whenText(order) : clockText(order.pickMinute)),
        el('span', { class: 'who' }, el('strong', {}, labelOf(order)), order.isExample && ` (${words.example})`, el('span', { class: 'what' }, itemsShort(order))),
        el('span', { class: 'state' }, clashes.has(order.id) && el('strong', { class: 'say no' }, words.clash), usesKitchen(order) && order.slack < SAFE && !clashes.has(order.id) && el('span', { class: 'say tight' }, words.tight), el('span', {}, stateOf(order)))),
      tick);
  }

  /** They have their food. The one that still owes can be paid off with one more tap; more of them wait under "Belum lunas". */
  function pickUp(list, withUndo = true) {
    const ids = new Set(list.map(({ id }) => id));
    const owing = list.filter(isOwing);
    const set = (from, fields) => app.setOrders(data.orders.map((order) => (ids.has(order.id) && order.status === from ? { ...order, ...fields } : order)));
    set('confirmed', { status: 'done', askedPickedUp: true });
    const undo = { label: common.undo, run: () => set('done', { status: 'confirmed', askedPickedUp: false }) };
    if (list.length > 1) return toast(words.allPickedUp(list.length, owing.length), undo);
    const [order] = list;
    const said = words.pickedUpNow(labelOf(order), order.delivery);
    if (owing.length) toast(`${said} ${paymentWords.stillOwes(rupiah(leftOf(order)))}`, { label: paymentWords.paidNow, run: () => payRest(app, order.id) });
    else if (withUndo) toast(said, undo);
  }

  /** The morning after a pickup day: one question, not a screen of them. */
  function askAllPickedUp() {
    const names = changeWords.names(asked.slice(0, NAMES).map(labelOf), Math.max(0, asked.length - NAMES));
    return el('div', { class: 'ask' }, el('p', {}, words.askAllPickedUp(asked.length, names)),
      el('div', { class: 'actions' },
        button(words.yesAll, () => pickUp(asked)),
        button(words.oneByOne, () => { isOneByOne = true; refresh(); })));
  }

  function askPickedUp(order) {
    return el('div', { class: 'ask' }, el('p', {}, words.askPickedUp(labelOf(order), whenText(order), order.delivery)),
      el('div', { class: 'actions' },
        button(words.yes, () => pickUp([order])),
        button(words.notYet, () => orderForm(app, { id: order.id }))));
  }

  function askWaiting(order, now) {
    const days = Math.floor((now - (order.waitingSince ?? order.createdAt)) / DAY);
    return el('div', { class: 'ask' }, el('p', {}, words.waitsLong(labelOf(order), days)),
      el('div', { class: 'actions' }, button(words.remind, () => remind(app, order)), button(words.release, () => release(app, order))));
  }

  function tryExamples() {
    app.setOrders([...data.orders, ...exampleOrders(data.menus, clock.now(), nextNumber(data.orders))]);
  }

  return { refresh, leave };
}

function remind(app, order) {
  const text = downPaymentReminder({ buyer: order.buyer, what: itemsLong(order, app.data.menus), pickDate: order.pickDate });
  window.open(whatsappLink(text, phoneForLink(order.phone)), '_blank', 'noopener');
  app.note(app.data.orders.map((one) => (one.id === order.id ? { ...one, waitingSince: app.clock.now() } : one)));
}

function release(app, order) {
  app.updateOrder(order.id, { holdsSlot: false });
  // Taking it back asks again: the place may have gone to somebody else in the meantime.
  toast(words.releasedNow(labelOf(order)), { label: common.undo, run: () => app.updateOrder(order.id, { holdsSlot: true }) });
}

/** One order, and what can be done with it. */
export function orderSheet(app, id) {
  const { data, clock } = app;
  const order = data.orders.find((one) => one.id === id);
  if (!order) return;
  const name = labelOf(order);
  const act = (label, run, className) => button(label, () => { sheet.close(); run(); }, className);
  const change = (draft) => () => orderForm(app, { id, draft });
  const cancelled = order.status === 'cancelled';
  const waiting = order.status === 'waiting';
  const line = (label, value) => value && el('p', {}, el('span', { class: 'quiet-text' }, `${label}: `), value);

  let coming = 0;
  const downPayment = waiting && el('form', { class: 'ask', onsubmit: (event) => { event.preventDefault(); takeDownPayment(); } },
    moneyLine({ label: words.downPayment, value: 0, onvalue: (amount) => { coming = amount; } }),
    el('button', { type: 'submit', class: 'main' }, words.downPaymentIn));

  function takeDownPayment() {
    if (coming === null) return;
    const now = clock.now();
    sheet.close();
    const payments = paymentsFor(order, paidOf(order) + coming, now);
    // Without a place in the kitchen the answer comes first: the form shows it before anything is agreed.
    if (!order.holdsSlot) return orderForm(app, { id, draft: { status: 'confirmed', holdsSlot: true, payments } });
    app.updateOrder(id, { status: 'confirmed', payments });
    toast(words.downPaymentSaved(name));
  }

  const clash = !app.isPlanning() && clashingOrders(data, clock.now()).has(id);
  const sheet = openSheet(name, el('div', { class: 'order-sheet' },
    el('p', {}, el('strong', {}, itemsLong(order, data.menus))),
    el('p', {}, words.forDay(dayText(order), clockText(order.pickMinute), order.delivery)),
    statusOf(order) && el('p', {}, statusOf(order)),
    clash && el('p', { class: 'problem' }, `${words.clash}. ${words.clashWhy}`),
    line(words.phone, order.phone), order.delivery && line(words.address, order.address), order.buyer && line(words.note, order.note),
    moneyPart(app, order, () => sheet.close(), !clash),
    downPayment,
    el('div', { class: 'actions' },
      clash && act(lateWords.choices, () => tooLateSheet(app, id), 'main'),
      leftOf(order) > 0 && act(paymentWords.bill, () => billSheet(app, id)),
      !cancelled && act(words.change, change({}), waiting || clash || canPay(order) ? '' : 'main'),
      cancelled && act(words.backOn, change({ status: 'confirmed', holdsSlot: true, payments: withoutForfeits(order.payments) }), 'main'),
      waiting && order.holdsSlot && act(words.release, () => release(app, order)),
      waiting && !order.holdsSlot && act(words.hold, change({ holdsSlot: true })),
      !cancelled && order.status !== 'done' && act(words.cancel, () => cancelOrder(app, order)),
      act(words.remove, () => toast(words.removed(name), { label: common.undo, run: app.removeOrders([id]) })))), common.close);
}
