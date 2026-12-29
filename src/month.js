// The calendar of S2: what is picked up on each date of a month, and how full the kitchen is on it. Pure.
import { freeMinutes } from './answer.js';
import { DAY, dateOfDay, dayFromDate, dayOf, weekdayOf } from './dates.js';
import { openKitchen } from './kitchen.js';
import { HORIZON_DAYS, stepsOf } from './planner.js';

const BUSY = 0.6; // of the hands, or of a tool: whichever is used most
const FULL = 0.9;

/** A month is written as '2026-12'. */
export const monthOf = (day) => dateOfDay(day).slice(0, 7);
export const firstDayOf = (month) => dayFromDate(`${month}-01`);
/** The month after this one, or before it with by = -1. */
export const nextMonth = (month, by = 1) => monthOf(by > 0 ? firstDayOf(month) + 31 : firstDayOf(month) - 1);

/** Orders that are picked up, or were: also those that wait for money, as in the recap of a day. */
export const pickupsOn = (orders, day) => orders
  .filter((order) => order.status !== 'cancelled' && dayFromDate(order.pickDate) === day)
  .sort((a, b) => a.pickMinute - b.pickMinute);

/** How much of a day is taken, 0 to 1, from now on; null when no work can be done on it (any more). */
export function shareUsed(kitchen, loads, day, now) {
  const from = Math.max(now, day * DAY);
  const due = (day + 1) * DAY;
  const own = loads.filter((load) => stepsOf(load).some(([start, end]) => end > from && start < due));
  const open = freeMinutes(kitchen, from, due).hands;
  if (!open) return null;
  const used = [1 - freeMinutes(kitchen, from, due, { loads: own }).hands / open];
  for (const { id } of kitchen.data.tools) {
    const all = freeMinutes(kitchen, from, due, { toolId: id }).tool;
    if (all) used.push(1 - freeMinutes(kitchen, from, due, { toolId: id, loads: own }).tool / all);
  }
  return Math.max(...used);
}

/** 'easy', 'busy', 'full' or 'closed'; null for a date on which nothing can be planned: gone by, or too far away. */
export function fullnessOf(kitchen, loads, day, now) {
  const ahead = day - dayOf(now);
  if (ahead < 0 || ahead >= HORIZON_DAYS) return null;
  if (!kitchen.hours(day)) return 'closed';
  const share = shareUsed(kitchen, loads, day, now);
  if (share === null) return ahead ? 'closed' : null; // away all day, or today after work
  return share < BUSY ? 'easy' : share <= FULL ? 'busy' : 'full';
}

/** { first, last }: the months worth looking at, from the first order to the last date that can be planned. */
export function monthsOf(orders, now) {
  const today = dayOf(now);
  const days = orders.filter((order) => order.status !== 'cancelled').map((order) => dayFromDate(order.pickDate));
  return { first: monthOf(Math.min(today, ...days)), last: monthOf(Math.max(today + HORIZON_DAYS - 1, ...days)) };
}

/** Every date of a month: [{ day, weekday, isToday, isPast, count, fullness }] */
export function daysOfMonth(data, month, now) {
  const kitchen = openKitchen(data);
  const today = dayOf(now);
  const loads = data.plan?.loads ?? [];
  const counts = new Map();
  for (const { status, pickDate } of data.orders) if (status !== 'cancelled') counts.set(pickDate, (counts.get(pickDate) ?? 0) + 1);
  const first = firstDayOf(month);
  return Array.from({ length: firstDayOf(nextMonth(month)) - first }, (_, index) => {
    const day = first + index;
    return { day, weekday: weekdayOf(day), isToday: day === today, isPast: day < today, count: counts.get(dateOfDay(day)) ?? 0, fullness: fullnessOf(kitchen, loads, day, now) };
  });
}
