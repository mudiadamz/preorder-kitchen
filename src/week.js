// Her working hours, a weekday at a time: what can be kept, and the week in a few words. Pure. Weekday 0 is Monday.
import { clockText } from './dates.js';
import { days as names, tools as words } from './words.js';

export const usualBreak = { breakStart: 720, breakEnd: 780 };

export const hasBreak = (day) => day.breakEnd > day.breakStart;
const hoursText = (day) => `${clockText(day.start)}-${clockText(day.end)}`;
export const breakText = (day) => (hasBreak(day) ? words.rest(clockText(day.breakStart), clockText(day.breakEnd)) : words.noRest);
export const dayText = (day) => (day.open ? hoursText(day) : words.closed);

const sameBreak = (one, other) => breakText(one) === breakText(other);
const allAlike = (list, isAlike) => list.every((one) => isAlike(one, list[0]));
const openDays = (week) => week.filter((day) => day.open);

/** Every day she works has the same hours and the same break: then one line can stand for the week, and change it. */
export const isEven = (week) => allAlike(openDays(week), (one, other) => dayText(one) === dayText(other) && sameBreak(one, other));
export const breaksAreEven = (week) => allAlike(openDays(week), sameBreak);

/** "Tiap hari 08.00-17.00", or "Sen-Jum 08.00-17.00, Sab 08.00-12.00, Min libur" */
export function weekText(week) {
  const groups = [];
  week.forEach((day, weekday) => {
    const text = dayText(day);
    if (groups.at(-1)?.text === text) groups.at(-1).to = weekday;
    else groups.push({ from: weekday, to: weekday, text });
  });
  if (groups.length === 1) return `${words.everyDay} ${groups[0].text}`;
  return groups.map(({ from, to, text }) => `${names[from].short}${to > from ? `-${names[to].short}` : ''} ${text}`).join(', ');
}

/** Minutes of a day in which work can be planned: without the break, and without tidying up. */
export function workMinutes(day, tidyMinutes) {
  if (!day.open) return 0;
  const until = day.end - tidyMinutes;
  const rest = Math.max(0, Math.min(until, day.breakEnd) - Math.max(day.start, day.breakStart));
  return Math.max(0, until - day.start - rest);
}

/** Weekdays she works on in name only: tidying up takes all there is. */
export const lostDays = (week, tidyMinutes) => week.flatMap((day, weekday) => (day.open && !workMinutes(day, tidyMinutes) ? [weekday] : []));

/** No break is a break of no length. rests: she said there is one. */
export const hoursToKeep = ({ open, start, end, breakStart, breakEnd, rests }) => ({ open, start, end, breakStart, breakEnd: rests ? breakEnd : breakStart });

/** Why this day cannot be kept: 'hours', 'rest', 'nothing' or null. */
export function dayProblem(day, tidyMinutes) {
  if (!day.open) return null;
  if (day.end <= day.start) return 'hours';
  if (day.rests && !hasBreak(day)) return 'rest';
  return workMinutes(hoursToKeep(day), tidyMinutes) ? null : 'nothing';
}

/** The week with these hours on these weekdays; what else is known of a day stays. */
export const withHours = (week, weekdays, hours) => week.map((day, weekday) => ({ ...day, ...(weekdays.includes(weekday) && hours) }));
