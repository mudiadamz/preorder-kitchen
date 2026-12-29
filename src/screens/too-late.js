// An order she said yes to that will not be ready in time: what can still be done, and the words for its buyer.
import { problemWith } from '../answer.js';
import { byMenu, groupText } from '../choices.js';
import { clockText, dayFromDate, shortDate } from '../dates.js';
import { button, el, openSheet, toast } from '../dom.js';
import { openKitchen } from '../kitchen.js';
import { phoneForLink } from '../orders.js';
import { SAFE } from '../planner.js';
import { stateFor } from '../progress.js';
import { sorryFor, whatsappLink } from '../texts.js';
import { common, fit as fitWords, late as words, orders as orderWords, problems, share as shareWords } from '../words.js';
import { problemText, promise, reasonText } from './answer-lines.js';
import { itemsLong, labelOf } from './labels.js';
import { orderForm } from './order-form.js';
import { longerText, workLonger } from './special-days.js';

/** tell: she came to write to the buyer, so the text is what she sees first. */
export function tooLateSheet(app, id, { tell = false } = {}) {
  const { data, clock, desk } = app;
  const order = data.orders.find((one) => one.id === id);
  if (!order) return;
  const unitOf = (menuId) => data.menus.find((menu) => menu.id === menuId)?.unit;
  const amount = (units) => groupText(byMenu([{ ...order.items[0], units }])[0], unitOf(order.items[0].menuId));
  const date = shortDate(dayFromDate(order.pickDate));
  const suggestions = [];

  const box = el('section', { class: 'answer small no', 'aria-live': 'polite', 'aria-busy': 'true' }, el('p', { class: 'quiet-text' }, fitWords.loading));
  const message = el('div');
  const sheet = openSheet(words.lostTitle(labelOf(order)), el('div', { class: 'too-late' },
    el('p', {}, el('strong', {}, itemsLong(order, data.menus)), '. ', orderWords.forDay(date, clockText(order.pickMinute), order.delivery), '.'),
    box, message), common.close, { onclose: () => desk.forget('late') });
  const act = (label, run, className) => button(label, () => { sheet.close(); run(); }, className);
  const change = (draft) => () => orderForm(app, { id, draft }); // she sees the answer once more, and what it costs now

  const wrong = problemWith(openKitchen(data), order, clock.now());
  if (wrong) return stop(problemText(wrong));
  let result;
  desk.ask('late', { data: { settings: data.settings, tools: data.tools, menus: data.menus }, state: stateFor(data, clock.now(), [order]), order }, {
    answer(found) {
      result = found;
      if (result.say === 'no') draw(false);
      else drawRoom();
    },
    suggestion(found) {
      suggestions.push(found);
      draw(false);
    },
    done() {
      if (result.say === 'no') draw(true);
    },
    failed: () => stop(problems.failed),
  });

  function stop(text) {
    box.removeAttribute('aria-busy');
    box.replaceChildren(el('p', {}, text));
    message.replaceChildren(el('div', { class: 'actions' }, act(words.changeMyself, change({}))));
  }

  /** Looking longer at this order alone found a place for it after all: nobody has to be told. */
  function drawRoom() {
    box.removeAttribute('aria-busy');
    box.className = `answer small ${result.say}`;
    box.replaceChildren(el('h3', {}, words.stillFits), el('p', {}, promise(app, order, result)));
    message.replaceChildren(el('div', { class: 'actions' }, act(words.useSchedule, () => {
      const slack = result.say === 'fits' ? SAFE : 1;
      app.setOrders(data.orders.map((one) => (one.id === id ? { ...one, slack } : one)), { loads: result.plan.loads, squeezed: result.squeezed });
      toast(words.scheduleUsed(labelOf(order)));
    }, 'main')));
  }

  function draw(isComplete) {
    const offers = suggestions.filter(({ kind }) => kind !== 'atMost');
    if (isComplete) box.removeAttribute('aria-busy');
    box.replaceChildren(...[
      el('p', {}, reasonText(app, order, result)),
      offers.length > 0 && el('p', { class: 'small-title' }, fitWords.stillPossible),
      offers.length > 0 && el('ul', { class: 'offers' }, offers.map((one) => el('li', {}, offer(one)))),
      !isComplete && el('p', { class: 'quiet-text' }, fitWords.looking),
      isComplete && el('p', { class: offers.length ? 'quiet-text' : '' }, offers.length ? words.askFirst : fitWords.noneFound),
    ].filter(Boolean));
    if (isComplete) drawMessage();
  }

  function offer(one) {
    const [text, run] = {
      time: () => [words.sameDay(clockText(one.pickMinute), date), change({ pickMinute: one.pickMinute })],
      amount: () => [fitWords.fewer(amount(one.units), date), change({ items: [{ ...order.items[0], units: one.units }] })],
      date: () => [fitWords.otherDate(shortDate(dayFromDate(one.pickDate))), change({ pickDate: one.pickDate })],
      hours: () => [longerText(one), () => workLonger(app, one.days)],
    }[one.kind]();
    return act([el('span', {}, text), el('span', { class: `say ${one.say}` }, fitWords.say[one.say])], run, 'offer');
  }

  /** Only when all is known: a text that was sent too early would offer the buyer less than there is. */
  function drawMessage() {
    const text = sorryFor({ buyer: order.buyer, what: itemsLong(order, data.menus), pickDate: order.pickDate, pickMinute: order.pickMinute, suggestions, amountOf: amount });
    const title = words.tell(order.buyer);
    const area = el('textarea', { readonly: true, rows: 7, 'aria-label': title, value: text });
    const failed = el('p', { class: 'problem', role: 'alert', hidden: true }, common.copyFailed);
    const copyButton = button(shareWords.copy, copy);
    async function copy() {
      try {
        await navigator.clipboard.writeText(text);
        copyButton.textContent = common.copied; // a toast would stand under the sheet
      } catch {
        failed.hidden = false;
        area.focus();
        area.select();
      }
    }
    message.replaceChildren(
      el('p', { class: 'small-title' }, title), area, failed,
      el('div', { class: 'actions' },
        button(shareWords.send, () => window.open(whatsappLink(text, phoneForLink(order.phone)), '_blank', 'noopener'), 'main'),
        copyButton,
        act(words.changeMyself, change({}))));
    if (tell) area.focus();
  }
}
