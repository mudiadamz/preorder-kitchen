// Loads of a schedule as the rows she reads: work of the same kind that follows on is one row.
import { dayFromDate, dayOf } from './dates.js';
import { startOf, stepsOf, toolIdOf } from './planner.js';

/**
 * Rows of { kind: 'prep' | 'tool' | 'finish' | 'pack', menuId, toolId, start, end, trays, units, loads }, in the order of the day.
 * A tool row carries `bake`, the real minutes: its end has room to spare in it, and baking until then would burn.
 * They are those of the menu, corrected ones too, unless it is made in another tool by now.
 * Work cut by a break goes on in a row with `goesOn` and no trays or units: those were said in its first row.
 * Decorating that takes days says each day what is finished on it. `packed`: the units of a row, a variant each.
 */
export function rowsOf(kitchen, loads) {
  const rows = loads.flatMap((load) => {
    const menu = kitchen.menu(load.menuId);
    const toolId = toolIdOf(menu, load);
    const bake = toolId === (menu.toolId ?? null) ? menu.bake : load.bake;
    const row = (kind, [start, end], goesOn = false) => ({
      kind, menuId: load.menuId, toolId, start, end, goesOn, trays: goesOn ? 0 : load.trays, units: goesOn ? 0 : load.units, packed: goesOn ? [] : load.for, loads: [load], bake,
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
    const same = before && row.kind !== 'tool' && ['kind', 'menuId', 'toolId', 'goesOn'].every((field) => before[field] === row[field]);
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
  }
  return merged;
}

/**
 * Today in one line: { start, makes: [{ menuId, units }], packs: [...], pickups, next }. makes is what begins today,
 * packs what was begun before and is finished today; next is the first start after today, when today is empty.
 */
export function todayOf(loads, orders, now) {
  const today = dayOf(now);
  const sum = (list) => {
    const units = new Map();
    for (const { menuId, units: more } of list) units.set(menuId, (units.get(menuId) ?? 0) + more);
    return [...units].map(([menuId, count]) => ({ menuId, units: count })).filter((one) => one.units);
  };
  const steps = loads.flatMap(stepsOf).filter(([start]) => dayOf(start) === today);
  const later = loads.map(startOf).filter((start) => dayOf(start) > today);
  return {
    start: steps.length ? Math.min(...steps.map(([start]) => start)) : null,
    makes: sum(loads.filter((load) => !load.pack && dayOf(startOf(load)) === today)),
    packs: sum(loads.filter((load) => dayOf(startOf(load)) < today && load.finish.some(([start]) => dayOf(start) === today))
      .map((load) => ({ menuId: load.menuId, units: load.sittings ? unitsIn(load.sittings.find(({ day }) => day === today).for) : load.units }))),
    pickups: orders.filter((order) => order.status === 'confirmed' && dayFromDate(order.pickDate) === today).sort((a, b) => a.pickMinute - b.pickMinute),
    next: later.length ? Math.min(...later) : null,
  };
}

const unitsIn = (parts) => parts.reduce((sum, { units }) => sum + units, 0);

function joined(steps) {
  const whole = [];
  for (const [start, end] of steps) {
    if (whole.at(-1)?.[1] === start) whole.at(-1)[1] = end;
    else whole.push([start, end]);
  }
  return whole;
}
