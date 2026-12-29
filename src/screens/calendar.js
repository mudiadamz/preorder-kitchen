// S2, by month: on which dates orders are picked up, and how full the kitchen is. A date that is tapped opens under it.
import { dateOfDay, dayOf, shortDate } from '../dates.js';
import { button, el } from '../dom.js';
import { daysOfMonth, monthOf, monthsOf, nextMonth, pickupsOn } from '../month.js';
import { HORIZON_DAYS } from '../planner.js';
import { days as names, months, orderCalendar as words, schedule as scheduleWords } from '../words.js';
import { roomBox } from './room.js';
import { dayLink } from './special-days.js';

/** "Des 2026" */
const monthText = (month) => `${months[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

/** "1 diambil · dapur Padat": two things, each with a word of its own */
export const dayText = ({ count, fullness }) => [count ? words.pickups(count) : words.noPickups, fullness && words.kitchen[fullness]].filter(Boolean).join(' · ');

/** row(order, isToday): an order as the list of S2 shows it. */
export function calendarView(app, row) {
  const { data, clock } = app;
  const node = el('div');
  const room = roomBox(app);
  let month = null; // null is the month of today, also after midnight
  let chosen = null; // the same for the date

  function show(next) {
    const now = clock.now();
    const today = dayOf(now);
    const days = daysOfMonth(data, next, now);
    month = next === monthOf(today) ? null : next;
    chosen = month === null ? null : (days.find(({ count }) => count) ?? days[0]).day;
  }

  function step(by) {
    show(nextMonth(month ?? monthOf(dayOf(clock.now())), by));
    refresh();
    // The arrow she tapped is a new one now, and may have nowhere left to go.
    const [back, on] = node.querySelectorAll('.month-head button');
    const [same, other] = by < 0 ? [back, on] : [on, back];
    (same.disabled ? other : same).focus();
  }

  function choose(day) {
    chosen = day;
    refresh();
    node.querySelector('.month [aria-pressed="true"]')?.focus();
  }

  function refresh() {
    const now = clock.now();
    const today = dayOf(now);
    const { first, last } = monthsOf(data.orders, now);
    if (month && (month < first || month > last)) month = chosen = null; // the order it was there for is gone
    const shown = month ?? monthOf(today);
    if (chosen !== null && monthOf(chosen) !== shown) chosen = null;
    const days = daysOfMonth(data, shown, now);
    const one = days.find(({ day }) => day === (chosen ?? today)) ?? days[0];
    const arrow = (by, label, sign, isOff) => el('button', { type: 'button', 'aria-label': label, disabled: isOff, onclick: () => step(by) }, sign);
    node.replaceChildren(...[
      app.isPlanning() && el('p', { role: 'status' }, scheduleWords.planning),
      el('div', { class: 'month-head' },
        arrow(-1, words.earlier, '‹', shown <= first), el('h2', { 'aria-live': 'polite' }, monthText(shown)), arrow(1, words.later, '›', shown >= last)),
      el('div', { class: 'month', role: 'group', 'aria-label': monthText(shown) },
        names.map(({ short }) => el('span', { class: 'weekday', 'aria-hidden': 'true' }, short)),
        Array.from({ length: days[0].weekday }, () => el('span', { 'aria-hidden': 'true' })),
        days.map((each) => cell(each, each === one))),
      legend(),
      ...dayView(one, today),
    ].filter(Boolean));
    room.refresh(canAsk(one, today) ? one.day : null);
  }

  const cell = (one, isChosen) => el('button', {
    type: 'button',
    class: [one.isToday && 'is-today', one.isPast && 'is-past'].filter(Boolean).join(' '),
    'aria-label': `${one.isToday ? scheduleWords.today(shortDate(one.day)) : shortDate(one.day)}: ${dayText(one)}`,
    'aria-pressed': String(isChosen),
    onclick: () => choose(one.day),
  },
  el('span', { class: 'date' }, Number(dateOfDay(one.day).slice(8))),
  one.count > 0 && el('span', { class: 'count' }, one.count),
  one.fullness && el('span', { class: `fullness ${one.fullness}` }));

  const legend = () => el('div', { class: 'legend' },
    el('ul', {},
      el('li', {}, el('span', { class: 'count', 'aria-hidden': 'true' }, 1), el('span', {}, words.countMeans)),
      Object.entries(words.fullness).map(([name, label]) => el('li', {}, el('span', { class: `fullness ${name}`, 'aria-hidden': 'true' }), el('span', {}, label)))),
    el('p', { class: 'quiet-text' }, words.means));

  const canAsk = (one, today) => !one.isPast && one.day - today < HORIZON_DAYS;

  function dayView(one, today) {
    const orders = pickupsOn(data.orders, one.day);
    return [
      el('section', { class: 'day-orders' },
        el('div', { class: 'day-head' }, el('h2', {}, shortDate(one.day)), !one.isPast && dayLink(app, one.day)),
        el('p', {}, dayText(one)),
        orders.length > 0 && el('ul', { class: 'orders' }, orders.map((order) => row(order, one.isToday)))),
      room.node,
      canAsk(one, today) && el('div', { class: 'actions' }, button(words.check, () => app.askForDay(one.day))),
    ];
  }

  return { node, refresh };
}
