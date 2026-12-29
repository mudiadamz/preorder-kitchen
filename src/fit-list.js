// "Muat semua?" for a pasted list: does all of it fit, and if not, who does, from the top down.
// A generator like answering(): it stops between two schedules, so that a question that is out of date can be dropped.
import { SHUFFLES, finish, firstStart, ordersIn, standing } from './answer.js';
import { SAFE, activeOrders, makePlan, shuffledWay } from './planner.js';

const withSlack = (list, slack) => list.map((order) => ({ ...order, slack }));
const idsOf = (list) => list.map((order) => order.id);

/**
 * state: as answering() takes it. list: the orders in the order of their cards.
 * Gives { say, fits, tight, no, keep, keepAll, squeezed (when the whole list is tight), clashes, startedAt }:
 * - say: 'fits' and 'tight' hold for the whole list, 'some' when a part of it finds no place with room to spare;
 * - fits, tight, no: ids. In 'some', who is tight has a place only when nobody has room to spare;
 * - keep is the schedule for `fits` alone (for everybody when all of it fits), keepAll the one for the whole list, in
 *   which only `no` has no place: { loads, slack, startsAt (of this list), kitchenStartsAt, squeezed
 *   (older orders that lose their room to spare) }.
 * An order that takes no time in the kitchen is in none of the three.
 */
export function* answeringList(kitchen, state, list) {
  const { now, ready = [] } = state;
  const { orders, plan: before, begun, leaveOut, fixed } = standing(kitchen, state);
  yield;
  const asked = activeOrders(list, now);
  const planFor = (fresh, { old = orders, ...more } = {}) => {
    const plan = makePlan(kitchen, [...old, ...fresh], now, { begun, ready, leaveOut, quick: true, ...more });
    return plan.failed.length ? null : plan;
  };
  const kept = (plan, slack, squeezed = []) => {
    const starts = asked.map((order) => firstStart(plan, now, order.id)).filter((start) => start !== null);
    return { loads: plan.loads, slack, squeezed, startsAt: starts.length ? Math.min(...starts) : null, kitchenStartsAt: firstStart(plan, now) };
  };
  const result = (fields) => ({ fits: [], tight: [], no: [], squeezed: [], clashes: ordersIn(before.failed), startedAt: firstStart(before, now), ...fields });
  const whole = (say, plan, squeezed = []) => {
    const keep = kept(plan, say === 'fits' ? SAFE : 1, squeezed);
    return result({ say, [say]: idsOf(asked), keep, keepAll: keep, squeezed });
  };
  if (!asked.length) return whole('fits', before);

  // The same steps as for one order, so that a list of one gets the answer that the form gives.
  const roomy = planFor(withSlack(asked, SAFE));
  if (roomy) return whole('fits', roomy);
  yield;
  const flat = withSlack(asked, 1);
  const tight = planFor(flat);
  if (tight) return whole('tight', tight);
  yield;
  const loose = fixed ? [] : orders.filter((order) => (order.slack ?? 1) > 1);
  if (loose.length) {
    const squeezed = planFor(flat, { old: withSlack(orders, 1) });
    if (squeezed) return whole('tight', squeezed, idsOf(loose));
    yield;
  }
  for (let attempt = 1; attempt <= SHUFFLES; attempt++) {
    const shuffled = planFor(flat, { ways: [shuffledWay(attempt)] });
    if (shuffled) return whole('tight', shuffled);
    yield;
  }

  const first = yield* fromTheTop(asked, (some) => planFor(withSlack(some, SAFE)));
  const beside = (some, more) => planFor(withSlack([...first.taken, ...some], 1), more);
  let second = yield* fromTheTop(first.refused, (some) => beside(some));
  let squeezed = [];
  if (loose.length && second.refused.length) {
    const wider = yield* fromTheTop(first.refused, (some) => beside(some, { old: withSlack(orders, 1) }));
    if (wider.taken.length > second.taken.length) [second, squeezed] = [wider, idsOf(loose)];
  }
  const keep = kept(first.plan ?? before, SAFE);
  return result({
    say: 'some',
    fits: idsOf(first.taken),
    tight: idsOf(second.taken),
    no: idsOf(second.refused),
    keep,
    keepAll: second.plan ? kept(second.plan, 1, squeezed) : keep,
  });
}

export const answerList = (kitchen, state, list) => finish(answeringList(kitchen, state, list));

/**
 * What to keep of a list that was answered: { placed, others, loads, squeezed }. onlyFitting: who has no place, or a
 * tight one, stays behind. `others` are saved after `placed` and planned around it, so that the clash is theirs.
 */
export function toKeep(found, orders, onlyFitting = false) {
  const { loads, slack, squeezed } = onlyFitting ? found.keep : found.keepAll;
  const wanted = onlyFitting ? orders.filter(({ id }) => !found.tight.includes(id) && !found.no.includes(id)) : orders;
  return {
    placed: withSlack(wanted.filter(({ id }) => !found.no.includes(id)), slack),
    others: withSlack(wanted.filter(({ id }) => found.no.includes(id)), 1),
    loads,
    squeezed,
  };
}

/**
 * Who is higher on the list goes first; who finds no place is passed over, and the ones below are still tried: one
 * order of 100 at the top must not turn away eleven small ones. Runs are taken at once (1, 2, 4, ... then halving),
 * so that a long list does not need a schedule for each of its orders.
 */
function* fromTheTop(list, planFor) {
  const taken = [];
  const refused = [];
  let plan = null;
  let at = 0;
  while (at < list.length) {
    const left = list.length - at;
    let fits = 0;
    let fails = left + 1; // not seen to fail yet
    let size = 1;
    while (fails - fits > 1) {
      const found = planFor([...taken, ...list.slice(at, at + size)]);
      yield;
      if (found) {
        fits = size;
        plan = found;
      } else {
        fails = size;
      }
      size = fails > left ? Math.min(size * 2, left) : (fits + fails) >> 1;
    }
    taken.push(...list.slice(at, at + fits));
    at += fits;
    if (at < list.length) refused.push(list[at++]);
  }
  return { taken, refused, plan };
}
