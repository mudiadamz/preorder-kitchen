// "Harusnya udah beres": which steps should be made by now, and the kitchen's work when she says that some are not.
// Pure: the moment "now" is always given. The steps made stay made, only the rest is planned again (rule 10 of the plan).
import { DAY, dayOf } from './dates.js';
import { openKitchen } from './kitchen.js';
import { activeOrders, needsOf } from './planner.js';
import { isUntouched } from './pins.js';
import { canGoOn, isOldDough, stateFor, withLoads, withOldDough } from './progress.js';
import { rowsOf } from './tasks.js';
import { partsOf, withTicks } from './ticks.js';

/**
 * The steps of one load in their order: { id, loadId, step: 'prep' | 'tool' | 'finish', start, end } and what a row says
 * of them. Work cut by a break is one step, ticked when all of it is; decorating that takes days is a step each day.
 */
function stepsIn(kitchen, load) {
  const steps = [];
  for (const row of rowsOf(kitchen, [load])) {
    if (row.goesOn && steps.length) {
      const step = steps.at(-1);
      step.end = row.end;
      step.isTicked &&= row.isTicked;
    } else {
      const step = row.kind === 'pack' ? 'finish' : row.kind;
      steps.push({ ...row, step, loadId: load.id, id: `${load.id}/${step}${load.sittings && step === 'finish' ? `/${dayOf(row.start)}` : ''}` });
    }
  }
  return steps;
}

/**
 * Every step whose hour has come or that she ticked, for orders that are not picked up yet, in the order of the clock.
 * isOver: it should be ready; isAsked: she has not said so. Loads that were ready before today, and were told, are left out.
 */
export function stepsBehind(data, now) {
  if (!data.plan) return [];
  const kitchen = openKitchen(data);
  const on = new Set(activeOrders(data.orders, now).map((order) => order.id));
  const told = data.plan.toldAt ?? -Infinity;
  return data.plan.loads.filter((load) => load.for.some((part) => on.has(part.orderId))).flatMap((load) => {
    const all = stepsIn(kitchen, load);
    const steps = all.filter(({ start, isTicked }) => start < now || isTicked)
      .map((one) => ({ ...one, isOver: one.end <= now || one.isTicked, isAsked: one.end <= now && one.end > told && !one.isTicked }));
    const isOpen = load.unfinished || steps.length < all.length || steps.some((one) => !one.isOver || one.isAsked || dayOf(one.end) >= dayOf(now));
    return isOpen ? steps : [];
  }).sort((a, b) => a.start - b.start || a.end - b.end);
}

/** Once a day, and only when there is something to ask: the steps she has not told about. */
export function askedNow(data, now) {
  const { toldAt } = data.plan ?? {};
  if (toldAt !== undefined && dayOf(toldAt) >= dayOf(now)) return [];
  return stepsBehind(data, now).filter((one) => one.isAsked);
}

/** Those steps in one sentence: [{ menuId, kinds: ['prep', 'tool'], toolId, units, trays }]. What came equally far is one group. */
export function groupsOf(steps) {
  const parts = new Map(); // what is said of one load; a day of decorating counts its own units
  for (const one of steps) {
    const key = one.id === `${one.loadId}/${one.step}` ? one.loadId : one.id;
    const part = parts.get(key) ?? { menuId: one.menuId, toolId: one.toolId, kinds: [], units: one.units, trays: one.trays };
    part.kinds.push(one.kind);
    parts.set(key, part);
  }
  const groups = new Map();
  for (const part of parts.values()) {
    const key = [part.menuId, part.toolId, ...part.kinds].join('|');
    const same = groups.get(key);
    if (same) {
      same.units += part.units;
      same.trays += part.trays;
    } else groups.set(key, { ...part });
  }
  return [...groups.values()];
}

/** The load with the steps that are made and the ticks on them; what follows has no hour any more. days: of finishing. */
function upTo(load, hasTool, days = new Set()) {
  const { pinned, sittings, ticks = [], planned, ...rest } = load;
  const plan = { ...rest, ...planned };
  const part = {
    ...plan,
    tool: hasTool ? plan.tool : null,
    finish: plan.finish.filter(([start]) => days.has(dayOf(start))),
    ...(sittings && days.size && { sittings: sittings.filter(({ day }) => days.has(day)) }),
    unfinished: true,
  };
  const starts = partsOf(part).map(({ start }) => start);
  const left = ticks.filter(({ start }) => starts.includes(start));
  return left.length ? withTicks(part, left) : part;
}

/** The load as far as it is made, or null when nothing is. undone: ids of steps; what follows one is undone too. */
function madeOf(kitchen, load, undone) {
  const steps = stepsIn(kitchen, load);
  const first = steps.findIndex(({ id }) => undone.has(id));
  if (first < 0) return load;
  const made = steps.slice(0, first);
  if (!made.length) return null;
  const days = new Set(made.filter(({ step }) => step === 'finish').map(({ start }) => dayOf(start)));
  return upTo(load, made.some(({ step }) => step === 'tool'), days);
}

/** Work in hand, free to catch up: steps that have not begun may go to another hour. What goes on now stays. */
function loosened(kitchen, load, now) {
  if (load.unfinished || load.pack || !load.finish.length || load.finish.some(([start]) => start < now)) return load;
  const isBaking = Boolean(load.tool) && load.tool[0] < now;
  if (!isBaking && !(load.prep.length && load.prep[0][0] < now)) return load;
  const free = upTo(load, isBaking);
  return canGoOn(kitchen, free, now) ? free : load;
}

/**
 * She said which steps are not made. plan: the kept schedule without them; state: what the planner has to know to go on
 * from now (see answer.js, standing, for firm; rearrange, for unpinned).
 */
export function recount(data, now, undone) {
  const kitchen = openKitchen(data);
  const made = data.plan.loads.map((load) => madeOf(kitchen, load, undone)).filter(Boolean);
  const old = made.filter((load) => load.unfinished && isOldDough(kitchen, load, now));
  const loads = made.filter((load) => !load.unfinished || canGoOn(kitchen, load, now));
  const oldDough = withOldDough(data.plan.oldDough ?? [], old);
  const plan = { ...withLoads(data, loads), ...(oldDough.length && { oldDough }), toldAt: now };
  const stateOf = (kept) => {
    const state = stateFor({ ...data, plan: kept }, now);
    return { ...state, firm: state.begun, begun: state.begun.map((load) => loosened(kitchen, load, now)) };
  };
  const isPin = (load) => load.pinned && isUntouched(load, now);
  const unpinned = loads.some(isPin) && stateOf({ ...plan, loads: loads.map((load) => (isPin(load) ? { ...load, pinned: false } : load)) });
  return { plan, state: { ...stateOf(plan), ...(unpinned && { unpinned }) } };
}

/**
 * Dough that waited longer than its menu allows, and that somebody still waits for: [{ id, menuId, readyAt, waited, load }],
 * the oldest first. Until she answers it counts as not made. Not asked: when other dough was begun for it, or a day later.
 */
export function doughToAsk(data, now) {
  const { plan } = data;
  const kitchen = openKitchen(data);
  const kept = [...(plan?.oldDough ?? []).filter((load) => !load.thrownAt), ...(plan?.loads ?? []).filter((load) => load.unfinished)]
    .filter((load) => isOldDough(kitchen, load, now));
  if (!kept.length) return [];
  const begun = plan.loads.filter((load) => !load.unfinished && !isUntouched(load, now));
  const open = new Set(needsOf(kitchen, activeOrders(data.orders, now), { begun }).needs.map(({ key }) => key));
  return kept.filter((load) => load.for.some(({ key }) => open.has(key))).map((load) => {
    const readyAt = load.prep.at(-1)[1] + kitchen.menu(load.menuId).chill;
    return { id: load.id, menuId: load.menuId, readyAt, waited: now - readyAt, load };
  }).filter(({ menuId, waited }) => waited < kitchen.menu(menuId).doughWait + DAY).sort((a, b) => a.readyAt - b.readyAt);
}

/** She uses the old dough all the same, or makes it again. As recount: the kept schedule, and what the planner has to know. */
export function answerDough(data, now, { id, load }, isUsed) {
  const without = (loads = []) => loads.filter((one) => one.id !== id);
  const { stuck, ...dough } = load;
  const loads = without(data.plan.loads);
  const plan = isUsed
    ? { ...withLoads(data, [...loads, { ...dough, usedAt: now }]), oldDough: without(data.plan.oldDough) }
    : { ...withLoads(data, loads), oldDough: [...without(data.plan.oldDough), { ...dough, thrownAt: now }] };
  return recount({ ...data, plan }, now, new Set());
}

/** What became of the orders whose work was late, and of the others: ids. tight: in time, without room to spare. */
export function outcomeOf({ before, undone, orders, clashes, squeezed }) {
  const isLate = (load) => [...undone].some((id) => id.startsWith(`${load.id}/`));
  const late = new Set(before.loads.filter(isLate).flatMap((load) => load.for.map((part) => part.orderId)));
  const idsOf = (list) => list.map(({ id }) => id);
  return {
    lost: idsOf(orders.filter(({ id }) => clashes.includes(id))),
    tight: idsOf(orders.filter(({ id, slack }) => (late.has(id) || squeezed.includes(id)) && !clashes.includes(id) && (slack ?? 1) === 1)),
  };
}
