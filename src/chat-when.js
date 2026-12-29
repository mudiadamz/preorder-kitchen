// The day and the time a chat asks for. What was read is masked, so its numbers can never become an amount. Pure.
import { DAY, dateOfDay, dayFromDate, dayOf, isDate, minuteOf, weekdayOf } from './dates.js';
import { digits, monthNames, partsOfDay, patterns as p, units, weekdays, wholeNumbers } from './chat-words.js';

export const READ = '\u0001'; // was understood
export const QUOTE = '\u0002'; // belongs together and was not understood: it is quoted as a whole

/** Masks every whole-word match that `use` accepts. No lookbehind: a phone of 2021 would not even load the app. */
export function mask(text, source, use, sign = READ) {
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])(${source})(?![\\p{L}\\p{N}])`, 'giu');
  return text.replace(pattern, (whole, edge, found, ...more) => {
    const groups = typeof more.at(-1) === 'object' ? more.pop() : {};
    const start = more.at(-2) + edge.length;
    const before = text.slice(0, start);
    return use({ found, groups, before, after: text.slice(start + found.length) }) === false ? whole : edge + sign.repeat(found.length);
  });
}

const longDays = weekdays.map((names) => names.filter((name) => name.length > 3));
const anyDay = weekdays.flat().join('|');
const anyLongDay = longDays.flat().join('|');
const anyMonth = monthNames.flat().join('|');
const indexIn = (lists, word) => lists.findIndex((names) => names.includes(word.toLowerCase()));

const GAP = '[^\\S\\n]*'; // a number on the next line is about something else
const dateLabel = `(?:${p.dateWord})(?:${GAP}(?:${p.pickUp}))?${GAP}[:=]?${GAP}`; // "tgl 31", "Tanggal ambil : 31"
const anyHourLabel = `(?:(?:${p.hourWord})(?:${GAP}(?:${p.pickUp}))?|(?:${p.timeWord})(?:${GAP}(?:${p.pickUp}))?)`;
const endsInHourLabel = new RegExp(`(?:^|[^\\p{L}])${anyHourLabel}${GAP}[:=]?[\\s\\u0001]*$`, 'iu');
/** "Jam : sesudah maghrib": the field for the hour, and what is still unread in it. */
const hourField = new RegExp(`(?:^|\\n)[^\\p{L}\\p{N}\\n]*(?:(?:(?:${p.pickUp})[^\\S\\n]+)?(?:${p.hourWord})(?:[^\\S\\n]+\\p{L}+){0,2}|(?:${p.timeWord})(?:${GAP}(?:${p.pickUp}))?)${GAP}[:=][^\\p{L}\\p{N}\\n]*[\\p{L}\\p{N}]`, 'iu');
const startsLine = /(?:^|\n)[^\p{L}\p{N}\n]*$/u;
const endsLine = /^[^\S\n]*(?:(?:ya+|aja|kak|ka|kk|bu|mbak|mas)[^\S\n]*)*[,)]*[^\S\n]*(?:[.!]|\n|$)/i;

const hourNames = { ...digits, ...wholeNumbers };
const anyHour = Object.keys(hourNames).join('|');
const partOf = (word) => (word ? word.toLowerCase().replace('malem', 'malam') : undefined);

const picksUp = new RegExp(`(?:^|[^\\p{L}])(?:${p.pickUp})\\s*(?:(?:${p.linking}|\u0001+)\\s*)*$`, 'iu');
const buysFor = new RegExp(`(?:^|[^\\p{L}])(?:${p.buyingFor})\\s*(?:(?:${p.linking})\\s*)*$`, 'iu');
const corrects = new RegExp(`(?:^|[^\\p{L}])(?:${p.correction})\\s*(?:(?:${p.linking})\\s*)*$`, 'iu');
const weightOf = (before) => (corrects.test(before) ? 3 : picksUp.test(before) ? 2 : buysFor.test(before) ? 1 : 0);
const countsUnits = new RegExp(`^\\s*(?:${p.dozen}|${[...units].join('|')})(?!\\p{L})`, 'iu');

/**
 * { pickDate: '' when no day was said, pickMinute: null when no time was said, doubts: ['date', 'time'], rest: the text, masked }
 * usualMinute tells whether "Rabu", said on a Wednesday, can still be today.
 */
export function readWhen(text, { now, usualMinute = 960 }) {
  const today = dayOf(now);
  const days = []; // { day | weekday, doubt, weight }
  const clocks = []; // { minute, doubt, weight }
  const loose = []; // parts of a day without an hour
  let rest = text;

  const sayDay = (one, before) => days.push({ doubt: false, ...one, weight: weightOf(before) });
  const calendarDay = ({ d, month, y }) => {
    const thisYear = Number(dateOfDay(today).slice(0, 4));
    const year = y ? Number(y) + (Number(y) < 100 ? 2000 : 0) : thisYear;
    const make = (one) => {
      const date = `${one}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      return isDate(date) ? dayFromDate(date) : null;
    };
    const day = make(year);
    return day !== null && !y && day < today - 180 ? make(year + 1) : day; // "5 Jan", said in December
  };

  // "Rabu 30 Des", "30/12", "30-12-2026"
  const fullDate = ({ groups, before, after }) => {
    const { w, d, m, n, y } = groups;
    if (!m && !y && countsUnits.test(after)) return false; // "1/2 lusin"
    const day = calendarDay({ d: Number(d), month: m ? indexIn(monthNames, m) + 1 : Number(n), y });
    if (day === null) return false;
    return void sayDay({ day, doubt: day < today || Boolean(w && indexIn(weekdays, w) !== weekdayOf(day)) }, before);
  };
  const named = `(?:(?<w>${anyDay})[\\s,(]*)?(?:${dateLabel})?`;
  rest = mask(rest, `${named}(?<d>\\d{1,2})${GAP}(?<m>${anyMonth})(?:${GAP}(?<y>20\\d{2}))?`, fullDate);
  rest = mask(rest, `${named}(?<d>\\d{1,2})[/.-](?<n>\\d{1,2})[/.-](?<y>(?:20)?\\d{2})`, fullDate);
  rest = mask(rest, `${named}(?<d>\\d{1,2})/(?<n>\\d{1,2})`, fullDate);
  rest = mask(rest, `(?:(?<w>${anyDay})[\\s,(]*)?${dateLabel}(?<d>\\d{1,2})(?:[-.](?<n>\\d{1,2}))?`, ({ groups, before, after }) => {
    if (countsUnits.test(after)) return false;
    if (groups.n) return fullDate({ groups, before, after: '' });
    const [year, month] = dateOfDay(today).split('-').map(Number);
    const near = [0, 1, 2]
      .map((ahead) => `${year + Math.floor((month - 1 + ahead) / 12)}-${String(((month - 1 + ahead) % 12) + 1).padStart(2, '0')}-${groups.d.padStart(2, '0')}`)
      .filter(isDate)
      .map(dayFromDate)
      .find((day) => day >= today);
    if (near === undefined) return false;
    return void sayDay({ day: near, doubt: Boolean(groups.w && indexIn(weekdays, groups.w) !== weekdayOf(near)) }, before);
  });

  // "besok", "nanti sore", "3 hari lagi", "Rabu depan"
  rest = mask(rest, `(?<n>\\d{1,2})\\s*(?<unit>${p.dayCount})\\s*(?:${p.fromNow})`, ({ groups, before }) => {
    if (groups.unit.toLowerCase() !== p.day) return false;
    sayDay({ day: today + Number(groups.n) }, before);
  });
  rest = mask(rest, `\\d{1,2}\\s*(?:${p.dayCount})\\s*(?:${p.fromNow})|h\\s?[-+]\\s?\\d{1,2}|(?:${p.week})\\s+(?:${p.nextOne}|${p.thisOne})`, ({ before }) => !new RegExp(`(?:${p.day})\\s*$`, 'i').test(before), QUOTE);
  rest = mask(rest, `(?:${p.later})\\s+(?<b>${p.part})|(?<c>${p.part})\\s+(?:${p.thisOne})`, ({ groups, before }) => {
    sayDay({ day: today }, before);
    loose.push(partOf(groups.b ?? groups.c));
  });
  rest = mask(rest, `(?<a>${p.today})|(?<b>${p.tomorrow})|(?<c>${p.dayAfter})`, ({ groups, before }) => sayDay({ day: today + (groups.a ? 0 : groups.b ? 1 : 2) }, before) > 0);
  rest = mask(rest, `(?<eve>mal[ae]m\\s+)?(?:(?:${p.day})\\s+)?(?<w>${anyLongDay})(?:\\s+(?<which>${p.nextOne}|${p.thisOne}))?`, ({ groups, before }) => {
    const { eve, w, which } = groups;
    const weekday = (indexIn(longDays, w) + (eve ? 6 : 0)) % 7; // "malam Minggu" is Saturday evening
    if (eve) loose.push('malam');
    sayDay({ weekday, next: which?.toLowerCase() === p.nextOne, doubt: Boolean(eve) }, before);
  });

  // "jam 4 sore", "sore jam 4", "jam setengah 5", "jam 10-12", "16.00", "Rabu 4 sore"
  const sayClock = ({ hour, minutes = 0, part, half, doubt = false, exact = false, isField = false }, before) => {
    if (hour > 24 || minutes > 59) return false;
    clocks.push({ hour, minutes: minutes - (half ? 30 : 0), part: partOf(part), doubt, exact, weight: Math.max(isField ? 2 : 0, weightOf(before)) });
    return true;
  };
  const zone = `(?:${GAP}(?:${p.zone}))?`;
  // "Jam : 10 pagi", "Waktu ambil: 10", "Jam: Rabu 10 pagi"
  const hourLabel = `(?:(?:${p.hourWord})(?:${GAP}(?<told>${p.pickUp}))?${GAP}(?:(?<colon>[:=])${GAP}(?:\u0001+[ ,/]*)?)?|(?:${p.timeWord})${GAP}(?<told2>${p.pickUp})?${GAP}(?<colon2>[:=])${GAP}(?:\u0001+[ ,/]*)?|(?:${p.timeWord})[^\\S\\n]+(?<told3>${p.pickUp})${GAP})`;
  rest = mask(rest, `(?:(?<a>${p.part})[^\\S\\n]+)?${hourLabel}(?<half>(?:${p.half})${GAP})?(?:(?<h>\\d{1,2})(?:[.:](?<m>\\d{2}))?|(?<word>${anyHour}))(?<range>${GAP}(?:-|–|${p.until})${GAP}\\d{1,2}(?:[.:]\\d{2})?)?(?<about>${GAP}an)?(?:${GAP}(?<b>${p.part}))?${zone}`,
    ({ groups: g, before }) => sayClock({ hour: g.word ? hourNames[g.word.toLowerCase()] : Number(g.h), minutes: Number(g.m ?? 0), part: g.b ?? g.a, half: g.half, doubt: Boolean(g.range || g.about), exact: /^0/.test(g.h ?? ''), isField: Boolean(g.told || g.told2 || g.told3 || g.colon || g.colon2) }, before));
  rest = mask(rest, `(?<h>\\d{1,2})[.:](?<m>\\d{2})(?:${GAP}(?<b>${p.part}))?${zone}`, ({ groups: g, before }) =>
    (Number(g.h) >= 5 || g.b ? sayClock({ hour: Number(g.h), minutes: Number(g.m), part: g.b, exact: /^0/.test(g.h) }, before) : false));
  const afterDay = (before) => /\u0001[\s,]*$/.test(before) || picksUp.test(before) || endsInHourLabel.test(before);
  // "10 pagi" on a line of its own is the hour; behind a comma it is most of the time
  const isAlone = (before, after) => endsLine.test(after) && (startsLine.test(before) || /,\s*$/.test(before));
  rest = mask(rest, `(?<h>\\d{1,2})${GAP}(?<b>${p.part})`, ({ groups: g, before, after }) =>
    (afterDay(before) || (isAlone(before, after) && Number(g.h) <= 12)) && sayClock({ hour: Number(g.h), part: g.b, doubt: !afterDay(before) && !startsLine.test(before) }, before));
  rest = mask(rest, `(?<b>${p.part})`, ({ groups, before }) => (afterDay(before) ? loose.push(partOf(groups.b)) > 0 : false));

  const time = settle(clocks.map((clock) => ({ ...clock, ...minuteFor(clock, loose.at(-1)) })), 'minute');
  if (!time && loose.length) {
    const { from, to, usual } = partsOfDay[loose.at(-1)];
    const fits = usualMinute >= from * 60 && usualMinute <= to * 60;
    return finish({ value: fits ? usualMinute : usual * 60, doubt: true });
  }
  const isUnclear = !time && hourField.test(rest); // an hour was said, but which?
  return finish(time);

  function finish(clock) {
    const at = clock?.value ?? usualMinute;
    const day = settle(days.map((one) => ({ ...one, ...dayFor(one, at) })), 'day');
    return {
      pickDate: day ? dateOfDay(day.value) : '',
      pickMinute: clock?.value ?? null,
      doubts: [day?.doubt && 'date', (clock ? clock.doubt : isUnclear) && 'time'].filter(Boolean),
      rest,
    };
  }

  function dayFor({ day, weekday, next, doubt }, minute) {
    if (weekday === undefined) return { day, doubt };
    const ahead = (weekday - weekdayOf(today) + 7) % 7;
    if (next) return { day: today + 7 - weekdayOf(today) + weekday, doubt: true }; // the one of next week, most of the time
    if (ahead === 0) return minute > minuteOf(now) ? { day: today, doubt: true } : { day: today + 7, doubt };
    return { day: today + ahead, doubt };
  }
}

/** The one that is about picking up counts more than one that is not; of the rest the last, in doubt when they differ. */
function settle(found, field) {
  if (!found.length) return null;
  const most = Math.max(...found.map((one) => one.weight));
  const pool = found.filter((one) => one.weight === most);
  const last = pool.at(-1);
  // "ambil Rabu, eh Kamis aja": corrected, so she looks once more; the same when another one is named after it
  const later = found.slice(found.lastIndexOf(last) + 1);
  const others = most === 3 ? found : [...pool, ...later];
  return { value: last[field], doubt: last.doubt || others.some((one) => one[field] !== last[field]) };
}

function minuteFor({ hour, minutes, part: own, doubt, exact }, nearby) {
  const part = own ?? nearby;
  const at = (hours, unsure = false) => ({ minute: Math.max(0, Math.min(DAY, hours * 60 + minutes)), doubt: doubt || unsure });
  if (hour > 12 || hour === 0) return at(hour);
  if (part === 'pagi') return at(hour);
  if (part === 'siang') return at(hour < 6 ? hour + 12 : hour);
  if (part === 'sore') return at(hour < 12 ? hour + 12 : hour);
  if (part === 'malam') return at(hour < 5 ? hour : hour + 12, hour < 5);
  if (hour <= 6) return at(hour + 12, true); // nobody picks up at four in the morning
  return at(hour, hour <= 8 && !exact);
}
