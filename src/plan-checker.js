// An independent proof of a schedule. It never imports planner.js and reads the kitchen's hours by itself: a mistake
// in the planner must not be repeated here. An empty list means every rule holds.
import { DAY, dateOfDay, dayOf, momentOf, weekdayOf } from './dates.js';

const GRID = 5;
const roundUp = (minutes) => Math.ceil(minutes / GRID - 1e-9) * GRID;
const lengthOf = (steps) => steps.reduce((sum, [start, end]) => sum + end - start, 0);

/** begun: loads that were fixed before, and unfinished ones: of those the steps that were made stay, what follows them
 * has to keep every rule; ready: goods on the shelf; leaveOut: Map of key -> units known to be missing. */
export function checkPlan({ data, orders, now, plan, begun = [], ready = [], leaveOut = new Map() }) {
  const problems = new Set();
  const { settings } = data;
  const menuOf = (id) => data.menus.find((menu) => menu.id === id);
  const wanted = wantedUnits(orders, menuOf, settings);

  const hands = new Map(); // moment -> people at work
  const tools = new Map(); // tool id -> moment -> how many are on
  const made = new Map();
  const packedFrom = new Map();
  const count = (map, key, by = 1) => map.set(key, (map.get(key) ?? 0) + by);

  for (const load of plan.loads) {
    if (load.unfinished) continue; // its rest has no hour: nothing of it is ready for anybody
    for (const part of load.for) {
      count(made, `${part.key}|${load.menuId}|${part.variantId ?? ''}`, part.units);
      if (load.pack && !begun.includes(load)) packedFrom.set(part.key, Math.min(packedFrom.get(part.key) ?? Infinity, ...load.finish.map(([start]) => start)));
    }
  }
  for (const used of plan.usedReady) {
    const goods = ready.find((one) => one.id === used.readyId);
    const target = wanted.find((one) => one.key === used.key);
    count(made, `${used.key}|${goods.menuId}|${goods.variantId ?? ''}`, used.units);
    if (target.day - dayOf(momentOf(goods.madeOn, 0)) > menuOf(goods.menuId).earliestDaysBefore) problems.add('ready goods too old');
  }

  for (const load of plan.loads) {
    const menu = menuOf(load.menuId);
    const toolId = (load.toolId === undefined ? menu.toolId : load.toolId) ?? null; // begun work stays in the tool it is in
    const tool = data.tools.find((one) => one.id === toolId);
    const old = begun.includes(load);
    const before = begun.find((one) => one.unfinished && one.id !== undefined && one.id === load.id);
    const busy = [...load.prep, ...load.finish, ...(load.tool ? [[load.tool[0], load.tool[0] + settings.swapMinutes]] : [])];
    for (const [start, end] of busy) for (let at = start; at < end; at += GRID) if (at >= now) count(hands, at);
    if (load.tool && tool) {
      if (!tools.has(tool.id)) tools.set(tool.id, new Map());
      for (let at = load.tool[0]; at < load.tool[1]; at += GRID) if (at >= now) count(tools.get(tool.id), at);
    }
    if (old || load.unfinished) continue;

    const long = (minutes) => roundUp(minutes * load.slack);
    if (before) {
      for (const problem of restProblems(load, before, { menu, tool, settings, wanted, packedFrom, long, now })) problems.add(problem);
      continue;
    }
    const all = [...load.prep, ...(load.tool ? [load.tool] : []), ...load.finish];
    if (all.some(([start]) => start < now)) problems.add('starts in the past');
    if ([...load.prep, ...load.finish].some((step) => !isOpen(settings, step, true))) problems.add('outside working hours');
    if (load.tool && !isOpen(settings, load.tool, false)) problems.add('tool on while closed');
    for (const steps of [load.prep, load.finish]) {
      if (new Set(steps.map(([start]) => dayOf(start))).size > 1 && !(steps === load.finish && isByUnit(load, menu, long))) problems.add('one step on two days');
      if (steps.some(([start, end]) => end - start > 60)) problems.add('a piece longer than an hour');
      if (steps.some(([start], index) => index && start < steps[index - 1][1])) problems.add('steps out of order');
    }

    let work = 0;
    for (const part of load.for) {
      const target = wanted.find((one) => one.key === part.key);
      if (!target || target.menuId !== load.menuId || target.variantId !== part.variantId) {
        problems.add('made for nobody');
        continue;
      }
      const variant = menu.variants?.find((one) => one.id === part.variantId);
      work += part.units * (variant?.finishPerUnit ?? menu.finishPerUnit);
      if (all.some(([, end]) => end > target.due)) problems.add('late');
      if (target.inPackage && all.some(([, end]) => end > (packedFrom.get(target.inPackage) ?? Infinity))) problems.add('part after its package');
      const early = [...(load.tool ? [load.tool] : load.prep), ...load.finish].some(([start]) => dayOf(start) < target.day - menu.earliestDaysBefore);
      if (early) problems.add('made too early');
    }
    if (lengthOf(load.finish) !== long(work)) problems.add('wrong length');
    if (load.pack) continue;

    if (lengthOf(load.prep) !== long(menu.prepPerTray * load.trays)) problems.add('wrong length');
    if (load.for.reduce((sum, part) => sum + part.share, 0) > load.trays + 1e-6) problems.add('more than the trays hold');
    const prepared = load.prep.at(-1)?.[1];
    const packed = load.finish[0]?.[0] ?? Infinity;
    if (Boolean(load.tool) !== Boolean(tool) || toolId !== (menu.toolId ?? null)) problems.add('wrong tool');
    if (load.tool) {
      const [start, end] = load.tool;
      if (end - start !== settings.swapMinutes + long(menu.bake)) problems.add('wrong length');
      if (load.trays > tool.trays) problems.add('tool too full');
      if (prepared !== undefined && prepared + menu.chill > start) problems.add('steps out of order');
      if (prepared !== undefined && prepared + roundUp(menu.chill) + menu.doughWait < start) problems.add('dough too old');
      if (end + long(menu.cool) > packed) problems.add('packed before it is cool');
    } else if (prepared !== undefined && prepared + menu.chill + long(menu.cool) > packed) {
      problems.add('packed before it is cool');
    }
  }

  for (const [at, people] of hands) if (people > (hoursOn(settings, dayOf(at))?.people ?? 0)) problems.add('too few hands');
  for (const [id, times] of tools) {
    const { count: have } = data.tools.find((one) => one.id === id);
    if ([...times.values()].some((on) => on > have)) problems.add('tool used twice');
  }
  if (!plan.failed.length) {
    for (const one of wanted) {
      const units = made.get(`${one.key}|${one.menuId}|${one.variantId ?? ''}`) ?? 0;
      if (units !== one.units - (leaveOut.get(one.key)?.units ?? 0)) problems.add('wrong count');
    }
    const packing = new Set([...begun, ...plan.loads].filter((load) => load.pack && !load.unfinished));
    for (const load of packing) if (load.finish.some(([start]) => start >= now) && lacksParts(load, plan, wanted, leaveOut)) problems.add('part after its package');
  }
  return [...problems];
}

/** What is wrong with the rest of a load that was made in part. Its dough is as old as it is, without room to spare. */
function restProblems(load, before, { menu, tool, settings, wanted, packedFrom, long, now }) {
  const problems = [];
  const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
  const finish = load.finish.slice(before.finish.length);
  if (!same(load.prep, before.prep) || (before.tool && !same(load.tool, before.tool)) || !same(load.finish.slice(0, before.finish.length), before.finish)) problems.push('made work moved');
  const newTool = before.tool ? [] : load.tool ? [load.tool] : [];
  const rest = [...newTool, ...finish];
  if (rest.some(([start]) => start < now)) problems.push('starts in the past');
  if (finish.some((step) => !isOpen(settings, step, true))) problems.push('outside working hours');
  if (finish.some(([start, end]) => end - start > 60)) problems.push('a piece longer than an hour');
  if (finish.some(([start], index) => index && start < finish[index - 1][1])) problems.push('steps out of order');
  const prepared = load.prep.at(-1)?.[1];
  if (Boolean(load.tool) !== Boolean(tool)) problems.push('wrong tool');
  for (const [start, end] of newTool) {
    if (!isOpen(settings, [start, end], false)) problems.push('tool on while closed');
    if (end - start !== settings.swapMinutes + long(menu.bake)) problems.push('wrong length');
    if (load.trays > tool.trays) problems.push('tool too full');
    if (prepared + menu.chill > start) problems.push('steps out of order');
    if (Math.max(prepared + roundUp(menu.chill), before.usedAt ?? -Infinity) + menu.doughWait < start) problems.push('dough too old');
  }
  const ready = load.tool ? load.tool[1] : prepared === undefined ? -Infinity : prepared + menu.chill;
  if (finish.length && !load.pack && ready + long(menu.cool) > finish[0][0]) problems.push('packed before it is cool');
  const finishMinutes = (parts) => parts.reduce((sum, { variantId, units }) => sum + units * (menu.variants?.find((one) => one.id === variantId)?.finishPerUnit ?? menu.finishPerUnit), 0);
  const left = finishMinutes(load.for) - finishMinutes((before.sittings ?? []).flatMap((sitting) => sitting.for));
  if (lengthOf(finish) !== long(left)) problems.push('wrong length');
  for (const part of load.for) {
    const target = wanted.find((one) => one.key === part.key);
    if (!target) continue; // an order that let go of something it had begun
    if (rest.some(([, end]) => end > target.due)) problems.push('late');
    if (target.inPackage && rest.some(([, end]) => end > (packedFrom.get(target.inPackage) ?? Infinity))) problems.push('part after its package');
    if (rest.some(([start]) => dayOf(start) < target.day - menu.earliestDaysBefore)) problems.push('made too early');
  }
  return problems;
}

/** Decorating that takes days: whole units a day, and exactly the units of the load. */
function isByUnit(load, menu, long) {
  const days = [...new Set(load.finish.map(([start]) => dayOf(start)))];
  if (days.join() !== (load.sittings ?? []).map(({ day }) => day).join()) return false;
  const count = (list) => {
    const units = {};
    for (const part of list) if (part.units) units[part.variantId ?? ''] = (units[part.variantId ?? ''] ?? 0) + part.units;
    return JSON.stringify(Object.entries(units).sort());
  };
  if (count(load.sittings.flatMap((sitting) => sitting.for)) !== count(load.for)) return false;
  let work = 0;
  return load.sittings.every((sitting) => {
    for (const { variantId, units } of sitting.for) work += units * (menu.variants?.find((one) => one.id === variantId)?.finishPerUnit ?? menu.finishPerUnit);
    return lengthOf(load.finish.filter(([start]) => dayOf(start) <= sitting.day)) === long(work);
  });
}

/** Packing that is still to come, fixed or new: what goes into it is on the table by then, also what had begun before. */
function lacksParts(load, plan, wanted, leaveOut) {
  const at = Math.min(...load.finish.map(([start]) => start));
  return load.for.some(({ key }) => {
    const unitsIn = (loads, wantedKey) => loads.flatMap((one) => one.for).reduce((sum, part) => sum + (part.key === wantedKey ? part.units : 0), 0);
    const boxes = unitsIn(plan.loads.filter((one) => one.pack && one.finish.some(([start]) => start <= at)), key);
    return wanted.filter((one) => one.inPackage === key).some((part) => {
      const done = unitsIn(plan.loads.filter((one) => !one.pack && [...one.prep, ...(one.tool ? [one.tool] : []), ...one.finish].every(([, end]) => end <= at)), part.key);
      const shelf = plan.usedReady.reduce((sum, used) => sum + (used.key === part.key ? used.units : 0), 0);
      return done + shelf + (leaveOut.get(part.key)?.units ?? 0) < Math.min(boxes * part.each, part.units);
    });
  });
}

function wantedUnits(orders, menuOf, settings) {
  return orders.flatMap((order) => {
    const pickup = momentOf(order.pickDate, order.pickMinute);
    const when = { due: pickup - settings.prepareBefore, day: dayOf(pickup) };
    return order.items.flatMap((item) => {
      const menu = menuOf(item.menuId);
      const key = `${order.id}/${item.id}`;
      const parts = (menu.parts ?? []).map((part) => ({
        ...when, key: `${key}/${part.id}`, menuId: part.menuId, variantId: part.variantId, units: part.units * item.units, each: part.units, inPackage: key,
      }));
      return [{ ...when, key, menuId: menu.id, variantId: item.variantId, units: item.units }, ...parts];
    });
  });
}

function hoursOn(settings, day) {
  const own = settings.days?.[dateOfDay(day)];
  const week = settings.week[weekdayOf(day)];
  if (own?.closed) return null;
  if (!week.open && own?.start === undefined) return null;
  return {
    start: own?.start ?? week.start,
    stop: (own?.end ?? week.end) - settings.tidyMinutes,
    people: own?.people ?? settings.people,
    rest: [week.breakStart, week.breakEnd],
    away: [...(week.away ?? []), ...(own?.away ?? [])],
  };
}

function isOpen(settings, [from, to], needsHands) {
  const hours = hoursOn(settings, dayOf(from));
  if (!hours) return false;
  const start = from - dayOf(from) * DAY;
  const end = start + to - from;
  const meets = ([a, b]) => b > a && start < b && end > a;
  return start >= hours.start && end <= hours.stop && !hours.away.some(meets) && !(needsHands && meets(hours.rest));
}
