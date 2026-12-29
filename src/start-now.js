// "Mulai sekarang": the work of today that has not begun goes to the front of the free hours and keeps its place there.
// Of work that she ticked in part, what is left comes forward as well: the dough is ready, the oven need not wait.
// Pure: the moment "now" is always given. Nothing is ever put later than it was, so every order stays in time.
import { DAY, dayOf } from './dates.js';
import { openKitchen } from './kitchen.js';
import { isUntouched } from './pins.js';
import { openBench, sizesOf, startOf, stepsOf, toolIdOf } from './planner.js';
import { isCurrent, unmadeNeeds } from './progress.js';
import { nextPart, partsOf, withRest } from './ticks.js';

const HOUR = 12; // slots
const lengthOf = (steps) => steps.reduce((sum, [start, end]) => sum + end - start, 0);

/**
 * { loads, startsAt }: every load of the schedule, those of today moved and pinned, and when the first of them starts.
 * Null when nothing can begin earlier. Dough and oven go first, packing after them: packed at once, it would hold the
 * hands that the next tray needs. What is packed on a later day is still packed then.
 */
export function startNow(data, now) {
  if (!isCurrent(data)) return null;
  const kitchen = openKitchen(data);
  const today = dayOf(now);
  const isInItsTool = (load, menu) => toolIdOf(menu, load) === (menu.toolId ?? null);
  const startsAt = (load) => (load.ticks ? nextPart(load).start : startOf(load));
  const waits = (load) => (load.ticks ? hasWholeSteps(load) : isUntouched(load, now))
    && startsAt(load) >= now && dayOf(startsAt(load)) === today && isInItsTool(load, kitchen.menu(load.menuId));

  const bench = openBench(kitchen, now);
  const loads = [...data.plan.loads];
  for (const load of loads) bench.book(load);
  const waiting = [...loads.keys()].filter((index) => waits(loads[index]));
  const unmade = new Set(unmadeNeeds(data, now).map(({ key }) => key)); // moving work changes its hours, never this

  /** Moves each load that finds an earlier place; true when one did. */
  const pull = (place, orderOf) => {
    let isMoved = false;
    for (const index of waiting.toSorted((a, b) => orderOf(loads[a]) - orderOf(loads[b]))) {
      const load = loads[index];
      bench.book(load, -1);
      const steps = place(load, bench, loads, unmade);
      const moved = steps && (load.ticks ? withRest(load, steps, waitsOf(load, bench)) : { ...load, ...steps });
      if (moved) loads[index] = moved;
      bench.book(loads[index]);
      isMoved ||= Boolean(moved);
    }
    return isMoved;
  };

  // A load that moves leaves room for another one. It ends: every move is to an earlier hour.
  let isMoved = false;
  for (;;) {
    const made = pull(makeEarlier, startsAt);
    const packed = pull(packEarlier, (load) => load.finish[0]?.[0] ?? 0);
    if (!made && !packed) break;
    isMoved = true;
  }
  if (!isMoved) return null;
  for (const index of waiting) if (!loads[index].ticks) loads[index] = { ...loads[index], pinned: true }; // a tick holds by itself
  return { loads, startsAt: Math.min(...waiting.map((index) => startsAt(loads[index]))) };
}

/** Ticked work with something left, and nothing in it that is done by half: that stays where it is. */
function hasWholeSteps(load) {
  const next = nextPart(load);
  if (!next || load.unfinished || next.kind === 'prep') return false;
  return partsOf(load).find(({ kind }) => kind === next.kind).start === next.start;
}

function waitsOf(load, bench) {
  const { chill, cool } = sizesOf(load, bench);
  return { chill: chill * bench.grid, cool: cool * bench.grid };
}

/** Hour by hour first; a step of more than an hour may also use what is left before a break. */
const orInGaps = (total, place) => place(false) ?? (total > HOUR ? place(true) : null);

/** The oven for dough that is ready. Its place was found with the dough of then: earlier is never too late for it. */
function bakeEarlier(load, bench) {
  if (nextPart(load).kind !== 'tool') return null;
  const size = sizesOf(load, bench);
  const [[, ready], [oldBake]] = bench.toSlots([load.prep.at(-1), load.tool]);
  const lane = bench.toolOf(bench.kitchen.menu(load.menuId));
  for (let bake = Math.max(ready + size.chill, bench.now, bench.slotFrom(load.openAt)); bake < oldBake; bake++) {
    if (bench.hands.isFree(bake, bake + bench.swap) && lane.isFree(bake, bake + size.tool)) return { tool: bench.toMoments([[bake, bake + size.tool]])[0] };
  }
  return null;
}

/** Dough and tool, or the making itself without a tool. The packing stays where it is. */
export function makeEarlier(load, bench) {
  if (load.pack) return null;
  if (load.ticks) return bakeEarlier(load, bench);
  const { hands } = bench;
  const size = sizesOf(load, bench);
  const open = Math.max(bench.now, bench.slotFrom(load.openAt));
  const endOfDay = DAY / bench.grid;
  const oldPrep = bench.toSlots(load.prep);

  if (!load.tool) {
    if (!oldPrep.length) return null;
    return orInGaps(size.prep, (inGaps) => {
      const prep = hands.earliestPieces(size.prep, open, endOfDay, inGaps);
      return isEarlier(prep, oldPrep) ? { prep: bench.toMoments(prep) } : null;
    });
  }

  const lane = bench.toolOf(bench.kitchen.menu(load.menuId));
  const [[oldBake]] = bench.toSlots([load.tool]);
  const oldStart = oldPrep[0]?.[0] ?? oldBake;
  return orInGaps(size.prep, (inGaps) => {
    for (let from = bench.now; ;) {
      const prep = hands.earliestPieces(size.prep, from, endOfDay, inGaps);
      const start = prep?.[0]?.[0] ?? from;
      if (!prep || start > oldStart) return null;
      const rested = (prep.at(-1)?.[1] ?? from) + size.chill;
      for (let bake = Math.max(rested, open); bake <= Math.min(rested + size.wait, oldBake); bake++) {
        if (!hands.isFree(bake, bake + bench.swap) || !lane.isFree(bake, bake + size.tool)) continue;
        if (start === oldStart && bake === oldBake) return null;
        const [tool] = bench.toMoments([[bake, bake + size.tool]]);
        return { prep: bench.toMoments(prep), tool };
      }
      from = start + 1; // no room in the oven before this dough is too old: make it later
    }
  });
}

/** Packing that is all today, as soon as things are cool; a package as soon as everything in it is there. */
function packEarlier(load, bench, loads, unmade) {
  if (!load.finish.length || load.finish.some(([start]) => bench.slotBy(start) >= DAY / bench.grid)) return null;
  const size = sizesOf(load, bench);
  const old = bench.toSlots(load.finish);
  const total = lengthOf(old);
  const made = () => {
    if (load.tool) return bench.slotFrom(load.tool[1]) + size.cool;
    return (load.prep.length ? bench.slotFrom(load.prep.at(-1)[1]) : bench.now) + size.chill + size.cool;
  };
  const ready = load.pack ? bench.slotFrom(insideReady(load, loads, unmade)) : made();
  const from = Math.max(bench.now, bench.slotFrom(load.openAt), ready);
  return orInGaps(total, (inGaps) => {
    const finish = bench.hands.earliestPieces(total, from, DAY / bench.grid, inGaps);
    return isEarlier(finish, old) ? { finish: bench.toMoments(finish) } : null;
  });
}

/**
 * When the last thing that goes into these packages is ready; never, while one of them is made in part, or is still
 * asked for and has no place in the schedule. unmade: the keys of what has none.
 */
export function insideReady(pack, loads, unmade = new Set()) {
  const goesIn = (key) => pack.for.some((part) => key.startsWith(`${part.key}/`));
  if ([...unmade].some(goesIn)) return Infinity;
  const inside = loads.filter((load) => load.for.some(({ key }) => goesIn(key)));
  if (inside.some((load) => load.unfinished)) return Infinity;
  return Math.max(0, ...inside.flatMap(stepsOf).map(([, end]) => end));
}

/** Not later at either end, and earlier at one of them. */
function isEarlier(steps, old) {
  if (!steps) return false;
  const start = steps[0][0] - old[0][0];
  const end = steps.at(-1)[1] - old.at(-1)[1];
  return start <= 0 && end <= 0 && start + end < 0;
}
