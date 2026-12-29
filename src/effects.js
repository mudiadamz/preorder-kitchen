// What a change of the kitchen or of a menu does to the orders that are planned already, and the way back. No page here:
// the moment "now" is always given.
import { firstStart } from './answer.js';
import { startOf } from './planner.js';
import { clashingOrders, isComplete } from './progress.js';

const CALM = 10_000; // ms: numbers typed closer together are one change, with one way back

const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
const NOT_OF_THE_KITCHEN = ['lastBackupAt', 'shopName', 'payText']; // the schedule does not know them, and no way back touches them
const without = (settings, ...names) => Object.fromEntries(Object.entries(settings).filter(([name]) => !['isExample', ...NOT_OF_THE_KITCHEN, ...names].includes(name)));

/** Which numbers are other ones now: 'dates' (single dates), 'hours', 'tools', or 'numbers' for all the rest. */
export function changedPart(before, data) {
  const isTools = !same(before.tools, data.tools);
  if (!same(before.menus, data.menus)) return 'numbers';
  if (same(without(before.settings), without(data.settings))) return isTools ? 'tools' : 'numbers';
  if (isTools || !same(without(before.settings, 'week', 'days'), without(data.settings, 'week', 'days'))) return 'numbers';
  return same(before.settings.week, data.settings.week) ? 'dates' : 'hours';
}

/** The work still to come, as she would follow it. */
const toCome = (plan, now) => (plan?.loads ?? []).filter((load) => startOf(load) >= now)
  .map(({ menuId, trays, prep, tool, finish }) => JSON.stringify([menuId, trays, prep, tool, finish])).sort().join();

/**
 * before: { settings, tools, menus, plan, slacks }, data: what is kept now, with the schedule made for it.
 * Null when her orders do not notice. Else { part, clashing, squeezed, solved: ids of orders, from, to: the first start }.
 */
export function effectOf(before, data, now) {
  if (!before.plan || !data.plan) return null;
  const old = clashingOrders({ ...before, orders: data.orders }, now);
  const clashes = clashingOrders(data, now);
  const slacks = new Map(before.slacks);
  const ids = data.orders.map((order) => order.id);
  const planned = new Set(data.plan.loads.flatMap((load) => load.for.map((part) => part.orderId)));
  const effect = {
    part: changedPart(before, data),
    clashing: ids.filter((id) => clashes.has(id) && !old.has(id)),
    squeezed: data.orders.filter(({ id, slack }) => planned.has(id) && !clashes.has(id) && slack === 1 && slacks.get(id) > 1).map(({ id }) => id),
    solved: ids.filter((id) => old.has(id) && !clashes.has(id)),
    from: firstStart(before.plan, now),
    to: firstStart(data.plan, now),
  };
  if (effect.clashing.length || effect.squeezed.length || effect.solved.length) return effect;
  if (toCome(before.plan, now) === toCome(data.plan, now)) return null;
  // Another hour on one date is followed at once; she only has to know when she must start earlier for it.
  if (effect.part === 'dates' && !(effect.to < effect.from)) return null;
  return effect;
}

/** Remembers how the kitchen was before a change, for as long as she can still take it back. */
export function openWatch(data) {
  let base = null; // what a change is held against, and what the way back leads to
  let last = null; // as it was when the schedule was last made
  let touchedAt = -Infinity;
  const picture = () => structuredClone({
    settings: data.settings, tools: data.tools, menus: data.menus, plan: data.plan, slacks: data.orders.map(({ id, slack }) => [id, slack]),
  });
  const settle = () => { base = last = picture(); };
  const usePlan = () => {
    const slacks = new Map(base.slacks);
    data.orders = data.orders.map((order) => (slacks.has(order.id) ? { ...order, slack: slacks.get(order.id) } : order));
    data.plan = structuredClone(base.plan);
  };
  return {
    settle,
    /** The orders changed: what was before says nothing any more. */
    forget() { base = last = null; },
    /** A change that is saved in one go stands on its own. */
    begin() { base = last; },
    /** A number was typed, at this ms. */
    touch(ms) {
      if (ms - touchedAt > CALM) base = last;
      touchedAt = ms;
    },
    /** The numbers are the old ones again, or the change means nothing to the schedule: then the old one is back. */
    cameBack(now) {
      if (!base) return false;
      const old = { ...data, plan: base.plan };
      if (!isComplete(old) || clashingOrders(old, now).size) return false;
      usePlan();
      settle();
      return true;
    },
    /** After the schedule was made again. */
    effect(now) {
      const found = base && effectOf(base, data, now);
      if (found) last = picture();
      else settle();
      return found;
    },
    /** Everything as it was. A backup made since then did happen, and how to pay her is no number of the kitchen. */
    goBack() {
      const stays = Object.fromEntries(NOT_OF_THE_KITCHEN.map((name) => [name, data.settings[name]]));
      const { settings, tools, menus } = structuredClone(base);
      Object.assign(data, { settings: { ...settings, ...stays }, tools, menus });
      usePlan();
      settle();
    },
  };
}
