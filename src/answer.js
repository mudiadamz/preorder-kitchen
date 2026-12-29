// Does this order fit? 'fits' with 15% to spare, 'tight' without it, or 'no' with the reason.
// Written as generators that stop between two schedules, so that the worker can drop a question that is out of date.
import { DAY, dayFromDate, dayOf } from './dates.js';
import { longestDay, neverClosed, unitOf } from './kitchen.js';
import { GRID, HORIZON_DAYS, SAFE, activeOrders, fillingOf, loadsOf, makePlan, needsOf, pickupOf, shuffledWay, sizesOf, startOf, stepsOf, toolIdOf } from './planner.js';

export const SHUFFLES = 12; // of 264 refused orders in made-up weeks, 12 more tries found a place for 20
export const MOST_UNITS = 999;
export const MOST_LOADS = 400;

export function finish(steps) {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

/**
 * The work that is in the kitchen before a new order comes. Planned freely; when that leaves something over, the
 * schedule that was kept (state.saved) stands as it is, and only what it never had room for is a clash: an order that
 * was saved although it did not fit must not push out one that did. An old order that clashes gives up what fails of
 * it (leaveOut): it is told apart, and does not turn other dates into a "no". So does work made in part whose rest has
 * no place (stuck).
 * firm: the begun work with every hour it had, when `begun` lets go of hours still to come to catch up. Then the kept
 * schedule is there to help, and is used only when it makes more.
 */
export function standing(kitchen, state) {
  const { now, begun = [], saved = [], ready = [], firm } = state;
  const orders = activeOrders(state.orders, now);
  const free = makePlan(kitchen, orders, now, { begun, ready });
  const freely = () => {
    const lost = new Set(free.failed.filter((load) => load.unfinished).map((load) => load.id));
    const still = begun.filter((load) => load.unfinished || !free.failed.includes(load)); // a pinned package with nothing in it is let go
    return { orders, plan: free, begun: lost.size ? still.map((load) => (lost.has(load.id) ? { ...load, stuck: true } : load)) : still, leaveOut: unbegun(free.failed), fixed: false };
  };
  if (!free.failed.length || !(saved.length || firm)) return freely();
  const kept = makePlan(kitchen, orders, now, { begun: [...(firm ?? begun), ...saved], ready });
  if (firm && kept.failed.length >= free.failed.length) return freely();
  return { orders, plan: kept, begun: kept.loads.map((load) => (load.unfinished ? { ...load, stuck: true } : load)), leaveOut: unbegun(kept.failed), fixed: true };
}

const unbegun = (failed) => shareOf(failed.filter((load) => !load.unfinished)); // begun work is taken off by itself

export const ordersIn = (loads) => [...new Set(loads.flatMap((load) => load.for.map((part) => part.orderId)))];

/**
 * The schedule after orders or numbers changed, or after "belum". state.unpinned: the same work with its pins let go. It is
 * used when that saves an order, or its room to spare: a pin is only a wish.
 */
export function rearrange(kitchen, { unpinned, ...state }) {
  const kept = arranged(kitchen, state);
  if (!unpinned || !(kept.clashes.length || kept.squeezed.length)) return kept;
  const free = arranged(kitchen, unpinned);
  return (free.clashes.length - kept.clashes.length || free.squeezed.length - kept.squeezed.length) < 0 ? free : kept;
}

/** The schedule for these orders, without a new question. Who does not fit with room to spare is
 * tried without it (squeezed), then everybody; who still does not is a clash. */
function arranged(kitchen, state) {
  const first = standing(kitchen, state).plan;
  const failing = ordersIn(first.failed);
  const roomy = activeOrders(state.orders, state.now).filter((order) => (order.slack ?? 1) > 1).map((order) => order.id);
  let best = { plan: first, squeezed: [], clashes: failing };
  for (const squeezed of [roomy.filter((id) => failing.includes(id)), roomy]) {
    if (!best.clashes.length || !squeezed.length) continue;
    const orders = state.orders.map((order) => (squeezed.includes(order.id) ? { ...order, slack: 1 } : order));
    const { plan } = standing(kitchen, { ...state, orders });
    if (plan.failed.length < best.plan.failed.length) best = { plan, squeezed, clashes: ordersIn(plan.failed) };
  }
  return best;
}

/** state: { orders, now, begun, saved, ready }, what is in the kitchen already. */
export function* answering(kitchen, state, fresh) {
  const { now, ready = [] } = state;
  const { orders, plan: before, begun, leaveOut, fixed } = standing(kitchen, state);
  yield;
  const clashes = ordersIn(before.failed);
  const options = { begun, ready, leaveOut };
  const left = unmade(fresh, begun);
  const numbers = { ...figuresOf(kitchen, left, now, before), roomy: roomyMinutes(kitchen, fresh, begun), oneLoad: oneLoadMinutes(kitchen, fresh) };
  const result = (say, plan, more) => ({
    say, plan, numbers, clashes, leaveOut, squeezed: [],
    startsAt: firstStart(plan, now, fresh.id), kitchenStartsAt: firstStart(plan, now), startedAt: firstStart(before, now), ...more,
  });
  const fits = (list, more) => {
    const plan = makePlan(kitchen, list, now, { ...options, ...more });
    return { plan, ok: !plan.failed.length };
  };

  const roomy = fits([...orders, { ...fresh, slack: SAFE }]);
  if (roomy.ok) return result('fits', roomy.plan);
  yield;
  const all = [...orders, { ...fresh, slack: 1 }];
  const tight = fits(all);
  if (tight.ok) return result('tight', tight.plan);
  yield;
  const loose = orders.filter((order) => (order.slack ?? 1) > 1);
  const flat = all.map((order) => ({ ...order, slack: 1 }));
  if (loose.length && !fixed) {
    const squeezed = fits(flat);
    if (squeezed.ok) return result('tight', squeezed.plan, { squeezed: loose.map((order) => order.id) });
    yield;
  }
  if (!surelyTooMuch(kitchen, left, now) || ready.length) {
    for (let attempt = 1; attempt <= SHUFFLES; attempt++) {
      const shuffled = fits(all, { ways: [shuffledWay(attempt)], quick: true });
      if (shuffled.ok) return result('tight', shuffled.plan);
      yield;
    }
  }

  const fails = (unlimited, where = kitchen) => makePlan(where, flat, now, { ...options, unlimited, quick: true }).failed.length > 0;
  let short;
  if (fails({ hands: true, tools: true })) {
    yield;
    short = fails({ hands: true, tools: true }, neverClosed(kitchen)) ? 'time' : 'closed';
  } else {
    yield;
    const tool = fails({ hands: true });
    yield;
    const hands = fails({ tools: true });
    short = tool && hands ? 'both' : tool ? 'tool' : hands ? 'hands' : 'order';
  }
  return result('no', tight.plan, { reason: reasonFor(short, numbers), short });
}

export const answer = (kitchen, state, fresh) => finish(answering(kitchen, state, fresh));

/** The first step of one order from now on, or of the whole kitchen; null when there is none. */
export function firstStart(plan, now, orderId) {
  const starts = plan.loads
    .filter((load) => orderId === undefined || load.for.some((part) => part.orderId === orderId))
    .map(startOf)
    .filter((start) => start >= now && Number.isFinite(start));
  return starts.length ? Math.min(...starts) : null;
}

/** The order without the units that begun work makes already: only the rest still asks for time. inside: what is
 * made already of the things that go into a package, part id -> units. */
export function unmade(order, begun = []) {
  const made = shareOf(begun.filter((load) => load.menuId !== undefined));
  const items = order.items.map((item) => {
    const same = begun.some((load) => load.menuId === item.menuId && load.for.some((part) => part.key === `${order.id}/${item.id}` && (part.variantId ?? null) === (item.variantId ?? null)));
    const inside = insideOf(order, item, begun);
    const rest = inside.size ? { ...item, all: item.units, inside } : item;
    return same ? { ...rest, units: Math.max(0, item.units - made.get(`${order.id}/${item.id}`).units) } : rest;
  });
  return { ...order, items: items.filter((item) => item.units !== 0 || item.inside) };
}

function insideOf(order, item, begun) {
  const start = `${order.id}/${item.id}/`;
  const inside = new Map();
  for (const load of begun) {
    for (const { key, units, variantId } of load.for) {
      if (!key.startsWith(start)) continue;
      const made = `${key.slice(start.length)}|${load.menuId}|${variantId ?? ''}`;
      inside.set(made, (inside.get(made) ?? 0) + units);
    }
  }
  return inside;
}

export function shareOf(loads) {
  const shares = new Map();
  for (const load of loads) {
    for (const { key, share, units } of load.for) {
      const sum = shares.get(key) ?? { share: 0, units: 0 };
      shares.set(key, { share: sum.share + share, units: sum.units + units });
    }
  }
  return shares;
}

// ---------------------------------------------------------------- the numbers behind the answer

/** Minutes of work and of each tool that an order asks for, without room to spare. handsOpen: the first moment that
 * work can be done; without a tool the making itself may not be earlier than the menu allows. */
export function needMinutes(kitchen, order) {
  const day = dayOf(pickupOf(order));
  const trays = new Map();
  let packing = 0;
  const add = ({ menuId, variantId, all, inside }, units) => {
    if (units <= 0 && !inside) return;
    const menu = kitchen.menu(menuId);
    if (menu.kind === 'package') {
      packing += menu.finishPerUnit * units;
      for (const part of menu.parts) add(part, part.units * (all ?? units) - (inside?.get(`${part.id}|${part.menuId}|${part.variantId ?? ''}`) ?? 0));
      return;
    }
    const unit = unitOf(menu, variantId);
    trays.set(menuId, (trays.get(menuId) ?? 0) + units * unit.trays);
    packing += unit.finish * units;
  };
  for (const item of order.items) add(item, item.units);

  const need = { hands: packing, handsOpen: Infinity, packing, loads: 0, menus: [], tools: new Map() };
  for (const [menuId, share] of trays) {
    const menu = kitchen.menu(menuId);
    const whole = Math.ceil(share - 1e-9);
    const tool = menu.toolId ? kitchen.tool(menu.toolId) : null;
    const loads = Math.ceil(whole / fillingOf(kitchen, menuId));
    const swaps = tool ? loads * kitchen.settings.swapMinutes : 0;
    need.loads += loads;
    need.hands += menu.prepPerTray * whole + swaps;
    need.menus.push({ menuId, trays: whole, loads, prep: menu.prepPerTray, bake: menu.bake });
    const open = (day - menu.earliestDaysBefore) * DAY;
    need.handsOpen = Math.min(need.handsOpen, tool ? 0 : open);
    if (!tool) continue;
    const known = need.tools.get(tool.id) ?? { minutes: 0, loads: 0, open: Infinity };
    need.tools.set(tool.id, {
      minutes: known.minutes + loads * (menu.bake + kitchen.settings.swapMinutes),
      loads: known.loads + loads,
      open: Math.min(known.open, open),
    });
  }
  return need;
}

/** What an order asks for with room to spare, each step rounded as in the schedule. Counted as if it were alone: a baking
 * that it shares holds the work of another order too. */
export function roomyMinutes(kitchen, order, begun = []) {
  const { swapMinutes } = kitchen.settings;
  const swap = Math.ceil(swapMinutes / GRID);
  const roomy = { hands: 0, tools: new Map() };
  for (const load of loadsOf(kitchen, needsOf(kitchen, [{ ...order, slack: SAFE }], { begun }).needs)) {
    const size = sizesOf(load, { kitchen, swap });
    roomy.hands += ((load.pack ? 0 : size.prep) + size.finish) * GRID + (load.toolId ? swapMinutes : 0);
    if (load.toolId) roomy.tools.set(load.toolId, (roomy.tools.get(load.toolId) ?? 0) + size.tool * GRID);
  }
  return roomy;
}

/** Minutes free from now until `due`; what the given loads hold is taken off. */
export function freeMinutes(kitchen, now, due, { toolId, open = 0, handsOpen = 0, loads = [] } = {}) {
  let hands = 0;
  let tool = 0;
  const from = Math.max(now, open);
  const handsFrom = Math.max(now, handsOpen);
  const count = toolId ? kitchen.tool(toolId).count : 0;
  for (let day = dayOf(now); day * DAY < due; day++) {
    const hours = kitchen.hours(day);
    if (!hours) continue;
    for (let start = hours.from; start + GRID <= hours.to; start += GRID) {
      const at = day * DAY + start;
      const meets = ([a, b]) => start < b && start + GRID > a;
      if (at + GRID > due || hours.away.some(meets)) continue;
      if (at >= from) tool += GRID * count;
      if (at >= handsFrom && !hours.breaks.some(meets)) hands += GRID * hours.people;
    }
  }
  const inside = ([start, end], first) => Math.max(0, Math.min(end, due) - Math.max(start, first));
  for (const load of loads) {
    for (const step of [...load.prep, ...load.finish]) hands -= inside(step, handsFrom);
    if (!load.tool) continue;
    hands -= inside([load.tool[0], load.tool[0] + kitchen.settings.swapMinutes], handsFrom);
    if (toolIdOf(kitchen.menu(load.menuId), load) === toolId) tool -= inside(load.tool, from);
  }
  return { hands: Math.max(0, hands), tool: Math.max(0, tool) };
}

/** A sure "no" by adding up alone, without trying a schedule. */
export function surelyTooMuch(kitchen, order, now) {
  const need = needMinutes(kitchen, order);
  const due = pickupOf(order) - kitchen.settings.prepareBefore;
  if (need.hands > freeMinutes(kitchen, now, due, { handsOpen: need.handsOpen }).hands) return true;
  return [...need.tools].some(([toolId, { minutes, open }]) => minutes > freeMinutes(kitchen, now, due, { toolId, open }).tool);
}

/** What the order needs and what is free after the other orders: for the reason and for "Lihat hitungannya". */
export function figuresOf(kitchen, order, now, before) {
  const need = needMinutes(kitchen, order);
  const due = pickupOf(order) - kitchen.settings.prepareBefore;
  const loads = before.loads.filter((load) => stepsOf(load).some(([, end]) => end > now)); // what is over takes nothing
  return {
    due,
    need,
    others: new Set(loads.flatMap((load) => load.for.map((part) => part.orderId))).size,
    hands: { need: need.hands, free: freeMinutes(kitchen, now, due, { handsOpen: need.handsOpen, loads }).hands, open: need.handsOpen },
    tools: [...need.tools].map(([toolId, { minutes, loads: times, open }]) => ({
      toolId, loads: times, need: minutes, free: freeMinutes(kitchen, now, due, { toolId, open, loads }).tool, open,
    })),
  };
}

/** A number is said only when the need is above what is free: the screen never argues against its own answer. */
function reasonFor(short, numbers) {
  if (short === 'time' || short === 'closed') return { kind: short };
  const tool = numbers.tools.find(({ need, free }) => need > free);
  const hands = numbers.hands.need > numbers.hands.free;
  if (tool && hands) return { kind: 'both', toolId: tool.toolId };
  if (tool) return { kind: 'tool', toolId: tool.toolId, need: tool.need, free: tool.free };
  if (hands) return { kind: 'hands', need: numbers.hands.need, free: numbers.hands.free };
  return { kind: 'order' };
}

/** From the first dough to the last lid, for one filling: no order can be done faster than this. */
function oneLoadMinutes(kitchen, order) {
  const chain = ({ menuId, variantId }, units) => {
    const menu = kitchen.menu(menuId);
    if (menu.kind === 'package') return Math.max(...menu.parts.map((part) => chain(part, part.units))) + menu.finishPerUnit;
    const unit = unitOf(menu, variantId);
    const holds = menu.toolId ? fillingOf(kitchen, menuId) : 1;
    const trays = Math.min(holds, Math.ceil(units * unit.trays - 1e-9));
    const inOne = Math.max(1, Math.min(units, Math.floor(trays / unit.trays + 1e-9)));
    const tool = menu.toolId ? kitchen.settings.swapMinutes + menu.bake : 0;
    return menu.prepPerTray * trays + menu.chill + tool + menu.cool + unit.finish * inOne;
  };
  return Math.max(...order.items.map((item) => chain(item, item.units)));
}

// ---------------------------------------------------------------- what cannot be asked

/** Why the question itself is wrong, or null. Checked before a schedule is tried. */
export function problemWith(kitchen, order, now) {
  if (!order.items.length || order.items.some((item) => !Number.isInteger(item.units) || item.units < 1)) return { kind: 'amount' };
  if (order.items.some((item) => item.units > MOST_UNITS)) return { kind: 'tooMany' };
  const pickup = pickupOf(order);
  if (!Number.isFinite(pickup)) return { kind: 'date' };
  if (pickup <= now) return { kind: 'past' };
  if (dayOf(pickup) - dayOf(now) >= HORIZON_DAYS) return { kind: 'far' };
  const open = kitchen.settings.week.filter((day) => day.open);
  if (open.some((day) => day.end <= day.start)) return { kind: 'hours' };
  const need = needMinutes(kitchen, order);
  if (need.loads > MOST_LOADS) return { kind: 'tooManyLoads' };

  // Every step stays on one day, so a step longer than the longest day can never be placed.
  // A date with longer hours of its own counts too, when it comes before the pickup.
  const special = Object.keys(kitchen.settings.days ?? {}).map(dayFromDate).filter((day) => day >= dayOf(now) && day <= dayOf(pickup)).map(kitchen.hours).filter(Boolean);
  const longest = Math.max(longestDay(kitchen.settings),
    ...special.map((day) => day.to - day.from - day.breaks.reduce((sum, [start, end]) => sum + end - start, 0)));
  for (const { menuId, trays, prep } of need.menus) {
    const menu = kitchen.menu(menuId);
    const tool = menu.toolId ? kitchen.tool(menu.toolId) : null;
    const atOnce = tool ? Math.min(trays, fillingOf(kitchen, menuId)) : 1;
    if (open.length && prep * atOnce > longest) return { kind: 'longStep', minutes: prep * atOnce, tool: tool?.kind ?? 'none' };
    if (restsTooShort(kitchen, menu, prep * atOnce, now, pickup)) return { kind: 'rest', name: menu.name, wait: menu.doughWait };
  }
  const asked = order.items.flatMap((item) => [item, ...(kitchen.menu(item.menuId).parts ?? [])]);
  for (const { menuId, variantId } of asked) {
    const menu = kitchen.menu(menuId);
    const minutes = menu.kind === 'package' ? menu.finishPerUnit : unitOf(menu, variantId).finish;
    if (open.length && minutes > longest) return { kind: 'longStep', minutes, tool: menu.kind === 'package' ? 'pack' : 'finish', unit: menu.unit };
  }
  return null;
}

/** Dough that is ready in the middle of the night and too old by the morning can never be baked, whatever the date.
 * True only when letting it stand for the night would help: that is what she can change. */
function restsTooShort(kitchen, menu, prep, now, pickup) {
  if (!menu.toolId || !menu.chill || menu.doughWait >= DAY) return false;
  const days = [];
  for (let day = dayOf(now); day <= dayOf(pickup); day++) {
    const hours = kitchen.hours(day);
    if (hours) days.push({ from: Math.max(now, day * DAY + hours.from), to: day * DAY + hours.to });
  }
  const bakes = (wait) => days.some((made) => made.from + prep <= made.to && days.some((baked) => {
    const last = baked.to - kitchen.settings.swapMinutes - menu.bake;
    return baked.from <= last && made.from + prep + menu.chill <= last && made.to + menu.chill + wait >= baked.from;
  }));
  return !bakes(menu.doughWait) && bakes(DAY);
}
