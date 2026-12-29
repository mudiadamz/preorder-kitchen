// Under a day of the schedule: that day as a text for who helps her, and the start of every day of work for her calendar.
import { calendarFile } from '../calendar-file.js';
import { clockText, dateOfDay, dayOf, shortDate } from '../dates.js';
import { button, el, toast } from '../dom.js';
import { openKitchen } from '../kitchen.js';
import { clashingOrders } from '../progress.js';
import { scheduleDays } from '../tasks.js';
import { dayPlan } from '../texts.js';
import { schedule as words } from '../words.js';
import { itemsLong, labelOf } from './labels.js';
import { rowText, rowTime } from './numbers.js';
import { saveFile } from './save-file.js';
import { shareSheet } from './share-sheet.js';

/** What a day asks for, line by line. No phone number, address or price: others read it. */
function linesOf(data, one, clashes) {
  const kitchen = openKitchen(data);
  return {
    rows: one.rows.map((row) => ({ text: `${rowTime(row)} ${rowText(kitchen, row)}`, isDone: row.isTicked })),
    pickups: one.pickups.map((order) => ({
      time: clockText(order.pickMinute),
      who: labelOf(order),
      what: itemsLong(order, data.menus),
      isDelivered: Boolean(order.delivery),
      isWaiting: order.status === 'waiting',
      isClash: clashes.has(order.id),
    })),
  };
}

export const dayText = (data, one, now) => dayPlan({ date: shortDate(one.day), ...linesOf(data, one, clashingOrders(data, now)) });

/** The first work of each day that is still to come: what is ticked is done, and a day that has begun needs no reminder. */
const startsOf = (days, now) => days.flatMap((one) => {
  const first = one.rows.find((row) => !row.isTicked);
  return first && first.start > now ? [{ one, first }] : [];
});

export function calendarEvents(data, now) {
  const kitchen = openKitchen(data);
  const clashes = clashingOrders(data, now);
  return startsOf(scheduleDays(data, now), now).map(({ one, first }) => ({
    id: `work-${dateOfDay(one.day)}`,
    at: first.start,
    title: words.eventTitle(rowText(kitchen, first)),
    text: dayPlan(linesOf(data, one, clashes)),
  }));
}

/** Whether there is a start to put in the calendar; days: of scheduleDays. */
export const hasStarts = (days, now) => startsOf(days, now).length > 0;

function toCalendar({ data, clock }) {
  const now = clock.now();
  const events = calendarEvents(data, now);
  if (!events.length) return toast(words.noStarts); // the hour has come while she looked at it
  const name = `${words.calendarName}-${dateOfDay(dayOf(now))}.ics`;
  try {
    saveFile(calendarFile(events, Date.now()), name, 'text/calendar');
  } catch {
    return toast(words.calendarFailed);
  }
  toast(words.calendarSaved(name));
}

/** The two buttons, as far as there is something to send. */
export function shareLines(app, one, days, now) {
  const { data } = app;
  const isBusy = one.rows.length > 0 || one.pickups.length > 0;
  const canRemind = hasStarts(days, now);
  if (!isBusy && !canRemind) return [];
  return [
    el('div', { class: 'actions' },
      isBusy && button(words.send, () => shareSheet(words.sendTitle(shortDate(one.day)), dayText(data, one, app.clock.now()))),
      canRemind && button(words.toCalendar, () => toCalendar(app))),
    canRemind && el('p', { class: 'quiet-text' }, words.calendarHint),
  ];
}
