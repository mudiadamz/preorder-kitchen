// What she ticked in the kitchen. Pure: the moment is always given.
//
// A ticked load keeps the hours it was planned for in `planned`; its prep, tool and finish say when it was really done.
// ticks: [{ id, start, at }], start is the planned start of the part that is done, at when she said so, id the tap:
// one tap can stand for many loads. A tick that is taken back gives exactly the load from before.
import { DAY, dayOf } from './dates.js';
import { GRID, startOf, stepsOf } from './planner.js';

/** The load at the hours it was planned for, ticked or not: her list does not jump while she works through it. */
export const asPlanned = (load) => (load.planned ? { ...load, ...load.planned } : load);

export const isTicked = (load, start) => Boolean(load.ticks?.some((tick) => tick.start === start));

/** Pieces that follow on, as one. */
export function joined(steps) {
  const whole = [];
  for (const [start, end] of steps) {
    if (whole.at(-1)?.[1] === start) whole.at(-1)[1] = end;
    else whole.push([start, end]);
  }
  return whole;
}

/** What of a load can be ticked by itself, in the order of the work: { kind, start, end }, as planned. */
export function partsOf(load) {
  const { prep, tool, finish } = asPlanned(load);
  const as = (kind) => ([start, end]) => ({ kind, start, end });
  return [...joined(prep).map(as('prep')), ...(tool ? [as('tool')(tool)] : []), ...joined(finish).map(as('finish'))];
}

/**
 * These parts are done: [{ loadId, start }]. So is what comes before them in the same load (nothing is baked that was
 * not prepared), and what goes into a package that is put together. Hours that were still planned for them are free.
 */
export function tick(kitchen, loads, parts, at, id) {
  const doneTo = new Map(); // load id -> the last part of it that is done
  for (const { loadId, start } of parts) doneTo.set(loadId, Math.max(start, doneTo.get(loadId) ?? start));
  for (const load of insideOf(kitchen, loads, doneTo, at)) doneTo.set(load.id, Infinity);
  return loads.map((load) => {
    if (!doneTo.has(load.id)) return load;
    const fresh = partsOf(load).filter(({ start }) => start <= doneTo.get(load.id) && !isTicked(load, start));
    return fresh.length ? withTicks(load, [...(load.ticks ?? []), ...fresh.map(({ start }) => ({ id, start, at }))]) : load;
  });
}

/**
 * These parts are not done after all. A tap is taken back whole, with all it stood for; so is every later one that
 * cannot be true without it.
 */
export function untick(loads, parts) {
  const byId = new Map(loads.map((load) => [load.id, load]));
  const gone = new Set(parts.flatMap(({ loadId, start }) => (byId.get(loadId)?.ticks ?? []).filter((one) => one.start === start).map(({ id }) => id)));
  const ticked = loads.filter((load) => load.ticks);
  for (let before = -1; before !== gone.size;) {
    before = gone.size;
    for (const load of ticked) {
      let isOpen = false;
      for (const { start } of partsOf(load)) {
        const one = load.ticks.find((other) => other.start === start);
        if (!one || gone.has(one.id)) isOpen = true;
        else if (isOpen) gone.add(one.id);
      }
    }
  }
  return loads.map((load) => (load.ticks?.some(({ id }) => gone.has(id)) ? withTicks(load, load.ticks.filter(({ id }) => !gone.has(id))) : load));
}

/** The load with these ticks and no others. */
export function withTicks({ ticks: old, planned, ...load }, ticks) {
  if (!ticks.length) return { ...load, ...planned };
  const plan = planned ?? { prep: load.prep, tool: load.tool, finish: load.finish };
  const real = (steps) => joined(steps).flatMap(([start, end]) => {
    const pieces = steps.filter((step) => step[0] >= start && step[1] <= end);
    const one = ticks.find((other) => other.start === start);
    return one ? doneBy(pieces, one.at) : pieces;
  });
  return { ...load, prep: real(plan.prep), tool: plan.tool && real([plan.tool])[0], finish: real(plan.finish), planned: plan, ticks };
}

/** Whether what is still to do comes before what follows it: a bake that was moved when its dough was done early may not. */
export function isInOrder(kitchen, load) {
  const { chill, cool } = kitchen.menu(load.menuId);
  const isOpen = (kind) => partsOf(load).some((part) => part.kind === kind && !isTicked(load, part.start));
  const made = isOpen('prep') ? load.prep.at(-1)[1] + chill : -Infinity;
  const ready = load.tool ? (isOpen('tool') ? load.tool[1] + cool : -Infinity) : made + cool;
  return (!load.tool || made <= load.tool[0]) && (!load.finish.length || ready <= load.finish[0][0]);
}

/** The real hours of work that was over at that moment, which counts as the end of its 5 minutes. */
function doneBy(pieces, at) {
  const end = Math.ceil(at / GRID) * GRID;
  const first = pieces[0][0];
  const last = pieces.at(-1)[1];
  if (last <= end) return pieces;
  if (first < at) return pieces.filter(([start]) => start < end).map(([start, until]) => [start, Math.min(until, end)]);
  // Done before its hour came: nobody knows when, only that it took its time and is over.
  const today = dayOf(at) * DAY;
  return [[Math.max(end - (last - first), today < end ? today : -Infinity), end]];
}

/** The part of a ticked load that comes next, or undefined when all of it is done. */
export const nextPart = (load) => partsOf(load).find(({ start }) => !isTicked(load, start));

/**
 * The same ticked load with other hours for what is left of it: { tool, finish }, only those that change. Her list would
 * show the oven before its dough if that stayed at the hour it was planned for, so what is done moves on it to the hour
 * when it was over, at its full length: a tick that is taken back later gives work that is whole and in order.
 * chill, cool: minutes between dough and tool, and between tool and packing. Null when it would begin on another day.
 */
export function withRest(load, { tool = load.tool, finish = load.finish }, { chill, cool }) {
  const parts = partsOf(load);
  const gapBetween = (before, after) => {
    if (before.kind === after.kind) return GRID; // apart: each keeps its own tick
    return (before.kind === 'prep' ? chill : 0) + (after.kind === 'finish' ? cool : 0);
  };
  const earlier = new Map(); // start of a part that is done -> minutes
  let last = Infinity;
  for (let index = parts.length - 1; index >= 0; index--) {
    const { start, end } = parts[index];
    const done = load.ticks.find((one) => one.start === start);
    if (!done) continue;
    const by = end - Math.min(end, last, Math.ceil(done.at / GRID) * GRID);
    if (dayOf(start - by) !== dayOf(start)) return null;
    earlier.set(start, by);
    if (index) last = start - by - gapBetween(parts[index - 1], parts[index]);
  }
  const moved = (steps) => steps.map(([start, end]) => {
    const part = parts.find((one) => one.start <= start && end <= one.end);
    const by = earlier.get(part.start) ?? 0;
    return [start - by, end - by];
  });
  const old = asPlanned(load);
  const isDone = (steps) => steps.some(([start]) => earlier.has(start));
  const planned = {
    prep: moved(old.prep),
    tool: old.tool && isDone([old.tool]) ? moved([old.tool])[0] : tool,
    finish: isDone(old.finish) ? moved(old.finish) : finish,
  };
  return { ...load, ...planned, planned, ticks: load.ticks.map((one) => ({ ...one, start: one.start - (earlier.get(one.start) ?? 0) })) };
}

/** Loads with what is in the packages that are ticked now: as many as those packages took. */
function insideOf(kitchen, loads, doneTo, at) {
  const endOf = (load) => Math.max(...stepsOf(load).map(([, end]) => end));
  const packed = new Map(); // key of what goes into a package -> units
  const packs = loads.filter((load) => load.pack);
  const asked = new Set(packs.filter((load) => doneTo.has(load.id)).flatMap((load) => load.for.map(({ key }) => key)));
  for (const load of packs) {
    if (!doneTo.has(load.id) && startOf(load) >= at) continue;
    for (const { key, units } of load.for) {
      if (!asked.has(key)) continue;
      for (const part of kitchen.menu(load.menuId)?.parts ?? []) packed.set(`${key}/${part.id}`, (packed.get(`${key}/${part.id}`) ?? 0) + units * part.units);
    }
  }
  const inside = [];
  for (const load of loads.filter((one) => !one.pack).sort((a, b) => endOf(a) - endOf(b))) {
    const own = load.for.filter(({ key }) => packed.get(key) > 0);
    if (!own.length) continue;
    for (const { key, units } of own) packed.set(key, packed.get(key) - units);
    if (endOf(load) > at) inside.push(load);
  }
  return inside;
}
