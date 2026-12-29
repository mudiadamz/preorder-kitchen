// What goes into a package, and when it has to be ready. Hampers are put together from things that are made first, so
// the plan of a package has two halves: the packing, placed first, and what is in it, due before the packing starts.

import { isPackage } from './packages.js';

/** A package cannot be put together before the day on which the last thing in it may be made. */
export const earliestFor = (menu, menuOf) =>
  (isPackage(menu) ? Math.min(menu.earliestDaysBefore, ...menu.parts.map((part) => menuOf(part.menuId).earliestDaysBefore)) : menu.earliestDaysBefore);

/** key of a package in an order -> { units, from }: how many these loads put together, and when the first of them starts. */
export function packedIn(loads) {
  const packed = new Map();
  for (const load of loads) {
    if (!load.pack) continue;
    const from = Math.min(...load.finish.map(([start]) => start));
    for (const { key, units } of load.for) {
      const known = packed.get(key) ?? { units: 0, from: Infinity };
      packed.set(key, { units: known.units + units, from: Math.min(known.from, from) });
    }
  }
  return packed;
}

/**
 * Each need with the moment it has to be ready. What goes into a package is due before the first one is put together.
 * begun: packages with a fixed time. They ask only for what they still lack; what belongs to the rest of the order
 * (more boxes were asked for later) waits for the rest of the packing.
 */
export function dueBeforePacking(needs, begun, placed) {
  return needs.flatMap((need) => {
    if (!need.before) return [need];
    const until = (packed) => Math.min(need.due, packed.get(need.before)?.from ?? Infinity);
    const fixed = begun.get(need.before);
    const lacking = fixed ? Math.min(need.units, Math.max(0, fixed.units * need.each - need.made)) : 0;
    if (!lacking) return [{ ...need, due: until(placed) }];
    const early = { ...need, due: until(begun) };
    const rest = need.units - lacking;
    if (!rest) return [early];
    const share = rest * need.traysPerUnit; // a unit that is baked in part belongs to the boxes that are packed first
    return [{ ...early, units: lacking, share: need.share - share }, { ...need, units: rest, share, due: until(placed) }];
  });
}
