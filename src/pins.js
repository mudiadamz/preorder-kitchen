// Work with a fixed hour that has not begun yet. Begun work is a fact; a pin is only a wish: it holds as long as somebody
// still asks for that work and she can still do it at that hour. Pure: the moment "now" is always given.
import { contentsReady } from './package-timing.js';
import { activeOrders, needsOf, openBench, sizesOf, startOf, stepsOf, toolIdOf } from './planner.js';

const TINY = 1e-6;

/** Nothing of it is made: its hour is still to come, and she did not say that she did any of it. */
export const isUntouched = (load, now) => startOf(load) >= now && !load.ticks && !load.unfinished;

const lengthOf = (steps) => steps.reduce((sum, [start, end]) => sum + end - start, 0);

/**
 * The loads that these orders still ask for, no more than they ask and in time. begun: work that is done for them
 * already. isUsable(need, left) can refuse a part; left: Map of key -> what is still asked for.
 */
export function stillAsked(kitchen, loads, orders, now, begun, isUsable = () => true) {
  const active = activeOrders(orders, now);
  const contents = contentsReady(kitchen.menu, active, begun);
  const left = new Map(needsOf(kitchen, active, { begun }).needs.map((need) => [need.key, { ...need }]));
  const suits = (load) => {
    const end = Math.max(...stepsOf(load).map(([, until]) => until));
    const first = Math.min(...[...(load.tool ? [load.tool] : load.prep), ...load.finish].map(([start]) => start));
    return load.for.every((part) => {
      const need = left.get(part.key);
      return need && need.menuId === load.menuId && (need.variantId ?? null) === (part.variantId ?? null)
        && part.units <= need.units && part.share <= need.share + TINY && end <= need.due && first >= need.open
        && !(load.pack && first < contents.get(part.key)) // what was begun for a package is ready later
        && isUsable(need, left);
    });
  };
  return loads.toSorted((a, b) => Number(b.pack) - Number(a.pack)).filter((load) => {
    if (!suits(load)) return false;
    for (const part of load.for) {
      const need = left.get(part.key);
      need.units -= part.units;
      need.share -= part.share;
    }
    return true;
  });
}

/** The pins that hold; the others are planned like any work. */
export function pinsThatHold(kitchen, pins, orders, now, begun) {
  if (!pins.length) return [];
  const bench = openBench(kitchen, now);
  for (const load of begun) bench.book(load);
  return stillAsked(kitchen, pins, orders, now, begun).filter((load) => {
    if (!hasRoom(load, bench)) return false;
    bench.book(load);
    return true;
  });
}

/** Its hours are still open and free, and each step still takes as long. */
function hasRoom(load, bench) {
  const menu = bench.kitchen.menu(load.menuId);
  const { hands, swap } = bench;
  const [prep, finish] = [load.prep, load.finish].map(bench.toSlots);
  const size = sizesOf(load, bench);
  if (![...prep, ...finish].every(([start, end]) => hands.isFree(start, end))) return false;
  if (lengthOf(finish) !== size.finish || (!load.pack && lengthOf(prep) !== size.prep)) return false;
  if (load.pack) return true;
  if (toolIdOf(menu, load) !== (menu.toolId ?? null)) return false;
  if (!load.tool) return true;
  const [[start, end]] = bench.toSlots([load.tool]);
  return end - start === size.tool && hands.isFree(start, start + swap) && bench.toolOf(menu).isFree(start, end);
}
