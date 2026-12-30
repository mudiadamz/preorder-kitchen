// S5: a day of work to follow in the kitchen, and what is picked up that day.
import { clockText, dayAndClock, dayOf, minuteOf, shortDate } from '../dates.js';
import { button, el, keepingFocus, nextQuestion, openSheet, toast } from '../dom.js';
import { openKitchen } from '../kitchen.js';
import { clashingOrders } from '../progress.js';
import { numberText, quantityText } from '../quantities.js';
import { doughsOn } from '../shopping.js';
import { startNow } from '../start-now.js';
import { rowState, scheduleDays } from '../tasks.js';
import { ahead as aheadWords, common, fit as fitWords, orders as orderWords, schedule as words } from '../words.js';
import { aheadBoxes, aheadKey } from './ahead.js';
import { itemsShort, labelOf, stateOf } from './labels.js';
import { lateBox, lateKey } from './late.js';
import { rowItem } from './numbers.js';
import { orderSheet } from './orders.js';
import { hasStarts, shareLines } from './schedule-share.js';
import { dayLink } from './special-days.js';

const LOOK_AGAIN = 30000; // ms: "sekarang" moves along while the phone lies on the table

/** "6 Nastar · mulai 08.45 · 3 kali panggang" */
export function dayTitle(kitchen, { start, makes, packs, bakes }) {
  const list = (sums) => sums.map(({ menuId, units }) => `${units} ${kitchen.menu(menuId).name}`).join(', ');
  return [
    makes.length ? list(makes) : packs.length ? fitWords.todayPacks(list(packs)) : '',
    start !== null && words.starts(clockText(minuteOf(start))),
    ...bakes.map(({ kind, count }) => words.bakes(count, kind)),
  ].filter(Boolean).join(' · ');
}

/** A day without work: when the next one is, unless this is the last. */
export const emptyText = ({ day, isToday, next }, now) => [
  isToday ? words.nothingToday : words.nothingOn(shortDate(day)),
  next !== null && words.next(dayAndClock(next, now)),
].filter(Boolean).join(' ');

export function scheduleScreen(root, app) {
  const { data, clock } = app;
  let chosen = null; // a day she tapped; null is today, also after midnight
  let drawn = '';
  let timer;
  const strip = el('div', { class: 'day-strip', role: 'group', 'aria-label': words.daysLabel });
  const body = el('div');

  /** What changes on this screen by the clock alone. */
  const clockState = (one, days, now) => [dayOf(now), hasStarts(days, now), lateKey(app), ...one.rows.map((row) => rowState(row, now)), one.pickups.map((order) => order.pickMinute <= minuteOf(now)), canStart(one, now), one.isToday && aheadKey(app, now)].join();

  /** Only when it does something: today, with work that has not begun and room before it. */
  const canStart = (one, now) => one.isToday && !app.isPlanning() && Boolean(startNow(data, now));

  function pullForward() {
    const now = clock.now();
    const pulled = app.isPlanning() ? null : startNow(data, now);
    if (!pulled) return refresh(); // the minute has gone by
    const undo = app.moveWork(pulled.loads);
    toast(words.startedNow(clockText(minuteOf(pulled.startsAt))), { label: common.undo, run: () => {
      undo();
      toast(words.startedBack);
    } });
  }

  const refresh = () => keepingFocus(root, draw, () => nextQuestion(root, 'schedule'));

  function draw() {
    timer ??= setInterval(lookAgain, LOOK_AGAIN);
    const now = clock.now();
    const days = scheduleDays(data, now);
    if (days.length === 1 && !days[0].rows.length && !days[0].pickups.length) {
      chosen = null;
      drawn = '';
      root.replaceChildren(...[
        app.isPlanning() && el('p', { role: 'status' }, words.planning),
        el('p', {}, data.orders.length ? words.nothingAhead : words.empty),
        el('div', { class: 'actions' }, button(words.toOrders, () => { location.hash = 'orders'; }, 'main'), button(orderWords.checkFirst, () => { location.hash = 'fit'; })),
      ].filter(Boolean));
      return;
    }
    const one = days.find(({ day }) => day === chosen) ?? days[0];
    if (one.isToday) chosen = null;
    if (body.parentNode !== root) root.replaceChildren(strip, body);
    strip.replaceChildren(...days.map((each) => el('button', { type: 'button', 'aria-pressed': String(each === one), onclick: () => choose(each.day) },
      each.isToday ? words.today(shortDate(each.day)) : shortDate(each.day), each.special && el('small', {}, each.isClosed ? words.closed : words.special))));
    body.replaceChildren(...dayView(one, days, now));
    drawn = clockState(one, days, now);
  }

  function choose(day) {
    chosen = day;
    refresh();
    strip.querySelector('[aria-pressed="true"]')?.focus();
  }

  function lookAgain() {
    const now = clock.now();
    const days = scheduleDays(data, now);
    const one = days.find(({ day }) => day === chosen) ?? days[0];
    if (body.parentNode === root && clockState(one, days, now) !== drawn) refresh();
  }

  function dayView(one, days, now) {
    const kitchen = openKitchen(data);
    const clashes = app.isPlanning() ? new Set() : clashingOrders(data, now);
    return [
      app.isPlanning() && el('p', { role: 'status' }, words.planning),
      (one.isToday || app.lateNews()) && lateBox(app, { withLink: one.isToday }),
      el('div', { class: 'day-head' }, el('h2', {}, shortDate(one.day)), dayLink(app, one.day)),
      el('p', { class: one.rows.length ? 'day-title' : '' }, one.rows.length ? dayTitle(kitchen, one) : emptyText(one, now)),
      doughLine(one, now),
      one.rows.length > 0 && el('div', { class: 'day' }, el('ul', {}, one.rows.map((row, place) => rowToTick(kitchen, row, rowState(row, now), place)))),
      canStart(one, now) && el('div', { class: 'actions' }, button(words.startNow, pullForward)),
      ...(one.isToday ? aheadBoxes(app, { isEmpty: !one.rows.length }) : []),
      one.pickups.length > 0 && el('section', { class: 'day-orders' }, el('h2', {}, words.pickups),
        el('ul', { class: 'orders' }, one.pickups.map((order) => pickup(order, clashes.has(order.id))))),
      ...(app.isPlanning() ? [] : shareLines(app, one, days, now)), // hours that may change in a moment are not sent
    ].filter(Boolean);
  }

  /** "Adonan hari ini: Nastar 1 adonan", and behind it what to weigh. */
  function doughLine(one, now) {
    const doughs = doughsOn(data, now, one.day);
    if (!doughs.length) return null;
    const said = ({ menu, batches }) => (batches ? words.dough(menu.name, numberText(batches)) : words.leftOverDough(menu.name));
    const lineOf = ({ ingredient, qty, each }, batches) => el('li', {}, `${ingredient.name} ${quantityText(qty, ingredient.base)}`,
      batches !== 1 && el('span', { class: 'quiet-text' }, ` (${words.eachDough(quantityText(each, ingredient.base))})`));
    return button((one.isToday ? words.doughsToday : words.doughs)(doughs.map(said).join(', ')), () => openSheet(words.toWeigh(shortDate(one.day)), el('div', {},
      doughs.map((dough) => [el('h3', {}, said(dough)), dough.batches > 0 && el('ul', {}, dough.lines.map((line) => lineOf(line, dough.batches)))])), common.close), 'link');
  }

  /** The whole row can be tapped: hands in the kitchen are not clean. */
  function rowToTick(kitchen, row, state, place) {
    const item = rowItem(kitchen, row);
    if (state === 'now') item.lastElementChild.append(' ', el('strong', { class: 'now-mark' }, words.now));
    if (row.isAhead) item.lastElementChild.append(' ', el('span', { class: 'ahead-mark' }, aheadWords.mark));
    const box = el('input', { type: 'checkbox', checked: row.isTicked, onchange: () => {
      app.tick(row.parts, box.checked);
      body.querySelectorAll('.day input')[place]?.focus(); // the row was drawn anew
    } });
    item.replaceChildren(el('label', {}, box, ...item.children));
    item.setAttribute('class', state);
    item.setAttribute('data-id', `row ${place}`);
    return item;
  }

  const pickup = (order, isClash) => el('li', { class: isClash ? 'clash' : '' },
    el('button', { type: 'button', class: 'order', onclick: () => orderSheet(app, order.id) },
      el('span', { class: 'when' }, clockText(order.pickMinute)),
      el('span', { class: 'who' }, el('strong', {}, labelOf(order)), el('span', { class: 'what' }, itemsShort(order), order.delivery && ` (${words.delivered})`)),
      el('span', { class: 'state' }, isClash && el('strong', { class: 'say no' }, orderWords.clash), el('span', {}, stateOf(order)))));

  /** Another tab is open: nothing to keep up to date here. */
  function leave() {
    clearInterval(timer);
    timer = undefined;
  }

  return { refresh, leave };
}
