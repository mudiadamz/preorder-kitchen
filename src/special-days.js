// Dates that are not like the others: closed, other hours, away for a while, with help. Pure. settings.days has one
// record a date, with only what differs from the week: { closed } or { start, end, away, people }. hoursOf() in
// kitchen.js is what the planner makes of it.
import { freeMinutes } from './answer.js';
import { DAY, clockText, dateOfDay, dayFromDate, shortDate, weekdayOf } from './dates.js';
import { openKitchen } from './kitchen.js';
import { specialDays as words } from './words.js';

export const LONGEST = 31; // dates in one go: a holiday, not a season
const usualTrip = [540, 720];

const recordOf = (settings, day) => settings.days[dateOfDay(day)];
const weekOf = (settings, day) => settings.week[weekdayOf(day)];
const daysIn = ({ from, to }) => Array.from({ length: to - from + 1 }, (_, ahead) => from + ahead);
const span = ([start, end]) => `${clockText(start)}-${clockText(end)}`;

// ---------------------------------------------------------------- what is kept, in words

/** "libur", "kerja 08.00-18.00, pergi 09.00-12.00, dibantu 1 orang"; '' for a date that is like its weekday. */
export function specialText(settings, day) {
  const own = recordOf(settings, day);
  const week = weekOf(settings, day);
  if (!own) return '';
  if (own.closed) return words.closed;
  if (!week.open && own.start === undefined) return ''; // closed as every week: the rest has nothing to change
  return [
    (own.start !== undefined || own.end !== undefined) && words.works(span([own.start ?? week.start, own.end ?? week.end])),
    own.away?.length > 0 && words.gone(own.away.map(span)),
    own.people !== undefined && (own.people > settings.people ? words.helped(own.people - settings.people) : words.withPeople(own.people)),
  ].filter(Boolean).join(', ');
}

/** The dates to come, those next to each other with the same words as one: [{ from, to, text }] */
export function specialDays(settings, today) {
  const groups = [];
  const days = Object.keys(settings.days).map(dayFromDate).filter((day) => day >= today).sort((a, b) => a - b);
  for (const day of days) {
    const text = specialText(settings, day);
    const last = groups.at(-1);
    if (last && last.text === text && last.to === day - 1) last.to = day;
    else if (text) groups.push({ from: day, to: day, text });
  }
  return groups;
}

/** "Sel 29 Des", or "Sel 29 Des sampai Kam 31 Des" */
export const rangeText = ({ from, to }) => (from === to ? shortDate(from) : words.range(shortDate(from), shortDate(to)));

/** "Sel 29 Des libur, Rab 30 Des dibantu 1 orang, dan 2 lagi"; '' when every date is like its weekday. */
export function specialSummary(settings, today, most = 2) {
  const groups = specialDays(settings, today);
  const named = groups.slice(0, most).map((group) => `${rangeText(group)} ${group.text}`);
  return [...named, ...(groups.length > most ? [words.more(groups.length - most)] : [])].join(', ');
}

// ---------------------------------------------------------------- the form, and what it makes

/** What the form starts from: the record of the first date, and the usual hours for what it leaves open. */
export function draftOf(settings, { from, to = from }) {
  const own = recordOf(settings, from) ?? {};
  const week = weekOf(settings, from);
  return {
    from,
    to,
    closed: Boolean(own.closed),
    hasHours: own.start !== undefined || own.end !== undefined || (!week.open && !own.closed),
    start: own.start ?? week.start,
    end: own.end ?? week.end,
    isAway: Boolean(own.away?.length),
    away: own.away?.length ? own.away.map((trip) => [...trip]) : [[...usualTrip]],
    hasPeople: own.people !== undefined,
    people: own.people ?? settings.people + 1,
  };
}

/** Another first date: the length stays, and hours she did not touch are those of the new weekday. */
export function movedTo(draft, settings, from) {
  const { start, end, open } = weekOf(settings, from);
  const hours = draft.hoursTouched ? {} : { hasHours: !open, start, end };
  return { ...draft, from, to: from + draft.to - draft.from, ...hours };
}

/** Trips in order, those that touch as one. */
function merged(trips) {
  const list = [];
  for (const [start, end] of [...trips].sort((a, b) => a[0] - b[0])) {
    if (list.length && start <= list.at(-1)[1]) list.at(-1)[1] = Math.max(list.at(-1)[1], end);
    else list.push([start, end]);
  }
  return list;
}

/** opens: these hours also hold for a weekday on which she is closed. */
function recordFor(draft, settings, day, opens) {
  if (draft.closed) return { closed: true };
  const week = weekOf(settings, day);
  if (!week.open && !(draft.hasHours && opens)) return null;
  const record = {};
  if (draft.hasHours && (!week.open || draft.start !== week.start)) record.start = draft.start;
  if (draft.hasHours && (!week.open || draft.end !== week.end)) record.end = draft.end;
  if (draft.isAway) record.away = merged(draft.away);
  if (draft.hasPeople && draft.people !== settings.people) record.people = draft.people;
  return Object.keys(record).length ? record : null;
}

const inOrder = (days) => Object.fromEntries(Object.entries(days).sort(([a], [b]) => (a < b ? -1 : 1)));

/** settings.days without these dates. */
export function daysWithout(settings, range) {
  const gone = new Set(daysIn(range).map(dateOfDay));
  return Object.fromEntries(Object.entries(settings.days).filter(([date]) => !gone.has(date)));
}

/**
 * settings.days with this draft in the place of `old`, the dates it was opened with. In a row of dates a weekday on
 * which she is always closed stays closed, unless it was one of her open dates already.
 */
export function daysWith(settings, draft, old = null) {
  const days = old ? daysWithout(settings, old) : { ...settings.days };
  const wasOpened = (day) => old && day >= old.from && day <= old.to && recordOf(settings, day)?.start !== undefined;
  for (const day of daysIn(draft)) {
    const record = recordFor(draft, settings, day, draft.from === draft.to || wasOpened(day));
    if (record) days[dateOfDay(day)] = record;
    else delete days[dateOfDay(day)];
  }
  return inOrder(days);
}

/** Dates that were special already and that this draft would write over: [{ from, to, text }] */
export const writtenOver = (settings, draft, old = null) => specialDays({ ...settings, days: old ? daysWithout(settings, old) : settings.days }, draft.from)
  .filter(({ from }) => from <= draft.to)
  .map((group) => ({ ...group, to: Math.min(group.to, draft.to) }));

/** Why this draft cannot be kept, or null: 'choose', 'same', 'hours', 'trip', 'outside', 'nothing' or 'people'. */
export function draftProblem(draft, settings, old = null) {
  if (!draft.closed) {
    if (!draft.hasHours && !draft.isAway && !draft.hasPeople) return 'choose';
    if (draft.hasHours && draft.end <= draft.start) return 'hours';
    if (draft.isAway && draft.away.some(([start, end]) => end <= start)) return 'trip';
    if (draft.hasPeople && !(draft.people >= 1)) return 'people';
  }
  const days = daysWith(settings, draft, old);
  const open = (records) => openKitchen({ settings: { ...settings, days: records }, tools: [], menus: [] });
  const kitchen = open(days);
  const changed = daysIn(draft).filter((day) => days[dateOfDay(day)]);
  if (!changed.length || (draft.closed && !changed.some((day) => weekOf(settings, day).open))) return 'same';
  if (draft.closed) return null;
  const hours = changed.map((day) => kitchen.hours(day));
  // A trip after closing time changes nothing, and she would think it was counted.
  if (draft.isAway && draft.away.some(([start, end]) => !hours.some(({ from, to }) => start < to && end > from))) return 'outside';
  return changed.some((day) => !freeMinutes(kitchen, day * DAY, (day + 1) * DAY).hands) ? 'nothing' : null;
}
