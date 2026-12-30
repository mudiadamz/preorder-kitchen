// Loads of a schedule as the rows she reads: work of the same kind that follows on is one row.
import { isAhead } from './ahead.js';
import { dayFromDate, dayOf } from './dates.js';
import { openKitchen } from './kitchen.js';
import { startOf, stepsOf, toolIdOf, usesKitchen } from './planner.js';
import { specialText } from './special-days.js';
import { asPlanned, isTicked, joined, partsOf } from './ticks.js';

/**
 * Rows of { kind: 'prep' | 'tool' | 'finish' | 'pack', menuId, toolId, start, end, trays, units, loads }, in the order of the day.
 * A tool row carries `bake`, the real minutes: its end has room to spare in it, and baking until then would burn.
 * They are those of the menu, corrected ones too, unless it is made in another tool by now.
 * Work cut by a break goes on in a row with `goesOn` and no trays or units: those were said in its first row.
 * Decorating that takes days says each day what is finished on it. `packed`: the units of a row, a variant each.
 * `parts`: [{ loadId, start }], what a tick on the row stands for. Ticked work stays at the hours it was planned for.
 */
export function rowsOf(kitchen, loads) {
  const rows = loads.map(asPlanned).flatMap((load) => {
    const menu = kitchen.menu(load.menuId);
    const toolId = toolIdOf(menu, load);
    const bake = toolId === (menu.toolId ?? null) ? menu.bake : load.bake;
    const row = (kind, [start, end], goesOn = false) => ({
      kind, menuId: load.menuId, toolId, start, end, goesOn, trays: goesOn ? 0 : load.trays, units: goesOn ? 0 : load.units, packed: goesOn ? [] : load.for, loads: [load], bake,
      parts: [{ loadId: load.id, start }], isTicked: isTicked(load, start), isAhead: isAhead(load),
    });
    const finishRows = () => {
      const kind = load.pack ? 'pack' : 'finish';
      const steps = joined(load.finish);
      if (!load.sittings) return steps.map((step, index) => row(kind, step, index > 0));
      return load.sittings.flatMap((sitting, place) => steps.filter(([start]) => dayOf(start) === sitting.day).map((step, index) => (
        index ? row(kind, step, true) : { ...row(kind, step), trays: place ? 0 : load.trays, units: unitsIn(sitting.for), packed: sitting.for })));
    };
    return [
      ...joined(load.prep).map((step, index) => row('prep', step, index > 0)),
      ...(load.tool ? [row('tool', load.tool)] : []),
      ...finishRows(),
    ];
  });
  rows.sort((a, b) => a.start - b.start || a.end - b.end);

  const merged = [];
  for (const row of rows) {
    const before = merged.at(-1);
    const same = before && row.kind !== 'tool' && ['kind', 'menuId', 'toolId', 'goesOn', 'isTicked', 'isAhead'].every((field) => before[field] === row[field]);
    const follows = same && before.end === row.start && dayOf(before.start) === dayOf(row.start);
    if (!follows) {
      merged.push(row);
      continue;
    }
    before.end = row.end;
    before.trays += row.trays;
    before.units += row.units;
    before.packed = [...before.packed, ...row.packed];
    before.loads.push(...row.loads);
    before.parts.push(...row.parts);
  }
  return merged;
}

/**
 * Today in one line: { start, makes: [{ menuId, units }], packs: [...], pickups, next }. makes is what begins today,
 * packs what was begun before and is finished today; next is the first start after today, when today is empty.
 */
export function todayOf(kept, orders, now) {
  const today = dayOf(now);
  const loads = kept.map(asPlanned);
  return {
    ...sumsOf(byStart(loads), today),
    pickups: orders.filter((order) => order.status === 'confirmed' && dayFromDate(order.pickDate) === today).sort((a, b) => a.pickMinute - b.pickMinute),
    next: nextStart(startsOf(loads), today),
  };
}

/**
 * The days of the schedule, today first: every date up to the last one with work or a pickup that has either of them,
 * or is not like its weekday. One day: { day, isToday, special, isClosed, start, makes, packs, bakes, rows, pickups, next }.
 * bakes: [{ kind, count }], how often each kind of tool is filled that day; pickups: the orders that use the kitchen.
 */
export function scheduleDays(data, now) {
  const kitchen = openKitchen(data);
  const today = dayOf(now);
  const loads = (data.plan?.loads ?? []).map(asPlanned).filter((load) => stepsOf(load).some(([start]) => dayOf(start) >= today));
  const rows = groupBy(rowsOf(kitchen, loads), (row) => dayOf(row.start));
  const pickups = groupBy(data.orders.filter(usesKitchen), (order) => dayFromDate(order.pickDate));
  const last = Math.max(today, ...rows.keys(), ...pickups.keys());
  const worked = new Map(); // day -> the loads with work on it: a season has many days, and each looks only at its own
  for (const load of byStart(loads)) {
    for (const day of new Set(stepsOf(load).map(([start]) => dayOf(start)))) {
      if (!worked.has(day)) worked.set(day, []);
      worked.get(day).push(load);
    }
  }
  const starts = startsOf(loads);
  const days = [];
  for (let day = today; day <= last; day++) {
    const special = specialText(data.settings, day);
    if (day > today && !rows.has(day) && !pickups.has(day) && !special) continue;
    const own = rows.get(day) ?? [];
    const bakes = groupBy(own.filter((row) => row.kind === 'tool'), (row) => kitchen.tool(row.toolId)?.kind);
    days.push({
      day,
      isToday: day === today,
      special,
      isClosed: !kitchen.hours(day),
      ...sumsOf(worked.get(day) ?? [], day),
      bakes: [...bakes].map(([kind, list]) => ({ kind, count: list.length })),
      rows: own,
      pickups: (pickups.get(day) ?? []).sort((a, b) => a.pickMinute - b.pickMinute),
      next: nextStart(starts, day),
    });
  }
  return days;
}

/** Work whose hour is over counts as done, ticked or not. */
export const rowState = (row, now) => (row.isTicked ? 'done' : row.end <= now ? 'over' : row.start <= now ? 'now' : 'ahead');

function groupBy(list, keyOf) {
  const groups = new Map();
  for (const one of list) {
    const key = keyOf(one);
    if (groups.has(key)) groups.get(key).push(one);
    else groups.set(key, [one]);
  }
  return groups;
}

/** Loads in the order she makes them. */
const byStart = (loads) => loads.map((load) => ({ load, start: startOf(load) })).sort((a, b) => a.start - b.start).map(({ load }) => load);

/** Of each load that she did not do in full: the day it begins on, and the first work that is left of it. */
const startsOf = (loads) => loads.flatMap((load) => {
  const next = partsOf(load).find(({ start }) => !isTicked(load, start));
  return next ? [{ begins: dayOf(startOf(load)), start: next.start }] : [];
});

/** The first work after a day that is begun after it, and that she did not do already. */
function nextStart(starts, day) {
  const later = starts.filter(({ begins }) => begins > day).map(({ start }) => start);
  return later.length ? Math.min(...later) : null;
}

/** What a day asks for: when it starts, what is begun on it, and what was begun before and is packed on it. Named in the order of the loads. */
function sumsOf(loads, today) {
  const sum = (list) => {
    const units = new Map();
    for (const { menuId, units: more } of list) units.set(menuId, (units.get(menuId) ?? 0) + more);
    return [...units].map(([menuId, count]) => ({ menuId, units: count })).filter((one) => one.units);
  };
  const steps = loads.flatMap(stepsOf).filter(([start]) => dayOf(start) === today);
  return {
    start: steps.length ? Math.min(...steps.map(([start]) => start)) : null,
    makes: sum(loads.filter((load) => !load.pack && dayOf(startOf(load)) === today)),
    packs: sum(loads.filter((load) => dayOf(startOf(load)) < today && load.finish.some(([start]) => dayOf(start) === today))
      .map((load) => ({ menuId: load.menuId, units: load.sittings ? unitsIn(load.sittings.find(({ day }) => day === today).for) : load.units }))),
  };
}

const unitsIn = (parts) => parts.reduce((sum, { units }) => sum + units, 0);
