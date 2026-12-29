// The kitchen as the planner asks about it: which hours are open on a day, which menu, which tool.
import { dateOfDay, weekdayOf } from './dates.js';

const byId = (list) => new Map(list.map((one) => [one.id, one]));

/** data: { settings, tools, menus }, as it is kept on the phone. */
export function openKitchen(data) {
  const menus = byId(data.menus);
  const tools = byId(data.tools);
  const known = new Map();
  return {
    data,
    settings: data.settings,
    menu: (id) => menus.get(id),
    tool: (id) => tools.get(id),
    hours(day) {
      if (!known.has(day)) known.set(day, hoursOf(data.settings, day));
      return known.get(day);
    },
  };
}

// A date with a record of its own wins over the week; what the record leaves out follows the week.
// away: nobody is home, so there are no hands and no tool is left on. The week's gaps and the date's add up.
function hoursOf(settings, day) {
  const week = settings.week[weekdayOf(day)];
  const own = settings.days?.[dateOfDay(day)] ?? {};
  if (own.closed || (!week.open && own.start === undefined)) return null;
  return {
    from: own.start ?? week.start,
    end: own.end ?? week.end,
    to: (own.end ?? week.end) - settings.tidyMinutes,
    people: own.people ?? settings.people,
    breaks: week.breakEnd > week.breakStart ? [[week.breakStart, week.breakEnd]] : [],
    away: [...(week.away ?? []), ...(own.away ?? [])],
  };
}

/** The same kitchen with these dates changed; the other fields of a date stay. */
export function withDays(kitchen, changes) {
  const days = { ...kitchen.settings.days };
  for (const [date, change] of Object.entries(changes)) days[date] = { ...days[date], ...change };
  return openKitchen({ ...kitchen.data, settings: { ...kitchen.settings, days } });
}

/** Every day open, nobody away: tells "she is closed" apart from "there is no time". */
export function neverClosed(kitchen) {
  const week = kitchen.settings.week.map((day) => ({ ...day, open: true, away: [] }));
  return openKitchen({ ...kitchen.data, settings: { ...kitchen.settings, week, days: {} } });
}

/** Minutes of work in the longest day of her week. A step stays on one day, so nothing longer can be done in one go. */
export const longestDay = ({ week, tidyMinutes }) => Math.max(0, ...week.filter((day) => day.open)
  .map((day) => day.end - tidyMinutes - day.start - Math.max(0, day.breakEnd - day.breakStart)));

/** What one unit of a menu takes: trays, and minutes of packing. A variant shares the dough and the oven of its menu. */
export function unitOf(menu, variantId) {
  const variant = menu.variants?.find((one) => one.id === variantId);
  return {
    trays: (menu.trays / menu.units) * (variant?.factor ?? 1),
    finish: variant?.finishPerUnit ?? menu.finishPerUnit,
  };
}
