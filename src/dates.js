// Calendar arithmetic without time zones. A moment is a whole number of minutes: day number x 1440 + minutes since
// midnight, on the clock of the kitchen. Day 0 is 1 January 1970, a Thursday.
import { days, months, durationWords } from './words.js';

export const DAY = 1440;
const DAY_MS = 86400000;

export const dayOf = (moment) => Math.floor(moment / DAY);
export const minuteOf = (moment) => moment - dayOf(moment) * DAY;
export const weekdayOf = (day) => (((day + 3) % 7) + 7) % 7; // 0 is Monday

export function dayFromDate(date) {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / DAY_MS;
}

export const dateOfDay = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);

export function isDate(text) {
  return /^\d{4}-\d{2}-\d{2}$/.test(text ?? '') && !Number.isNaN(dayFromDate(text)) && dateOfDay(dayFromDate(text)) === text;
}

export const momentOf = (date, minute) => dayFromDate(date) * DAY + minute;

/** The wall clock of a Date, as a moment. */
export const momentFromClock = (clock) =>
  (Date.UTC(clock.getFullYear(), clock.getMonth(), clock.getDate()) / DAY_MS) * DAY + clock.getHours() * 60 + clock.getMinutes();

/** "16:00" (a time input) to minutes, or null. */
export function minuteFromInput(text) {
  const found = /^(\d{1,2}):(\d{2})$/.exec(text ?? '');
  if (!found) return null;
  const minute = Number(found[1]) * 60 + Number(found[2]);
  return Number(found[2]) < 60 && minute <= DAY ? minute : null;
}

const two = (number) => String(number).padStart(2, '0');
export const inputFromMinute = (minute) => `${two(Math.floor(minute / 60))}:${two(minute % 60)}`;

export const clockText = (minute) => `${two(Math.floor(minute / 60))}.${two(minute % 60)}`;

const dayAndMonth = (day) => {
  const [, month, date] = dateOfDay(day).split('-').map(Number);
  return `${date} ${months[month - 1]}`;
};

/** "Rab 30 Des" */
export const shortDate = (day) => `${days[weekdayOf(day)].short} ${dayAndMonth(day)}`;
/** "Rabu 30 Des", for what a buyer reads */
export const longDate = (day) => `${days[weekdayOf(day)].long} ${dayAndMonth(day)}`;
/** "Sel 11.00"; with the date too when it is a week away or more, where the name of the day alone would mislead */
export function dayAndClock(moment, now) {
  const day = dayOf(moment);
  const far = now !== undefined && day - dayOf(now) >= 7;
  return `${far ? shortDate(day) : days[weekdayOf(day)].short} ${clockText(minuteOf(moment))}`;
}

/** "2 jam 40 menit" */
export function duration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const parts = [];
  if (hours) parts.push(`${hours} ${durationWords.hour}`);
  if (rest || !hours) parts.push(`${rest} ${durationWords.minute}`);
  return parts.join(' ');
}
