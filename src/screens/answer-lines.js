// An answer in sentences: the same words on the first screen and under an order that is being written.
import { DAY, clockText, dayAndClock, dayFromDate, dayOf, duration, shortDate } from '../dates.js';
import { toolIdOf } from '../planner.js';
import { labelOf } from './labels.js';
import { fit as words, problems, reasons } from '../words.js';

const menuIn = (data, id) => data.menus.find((menu) => menu.id === id);

/** What problemWith() found, in words. */
export const problemText = ({ kind, minutes = 0, tool, unit, name, wait = 0 }) => {
  if (kind === 'longStep') return problems.longStep(duration(minutes), tool, unit);
  return kind === 'rest' ? problems.rest(name, duration(wait)) : problems[kind];
};

/** "Mulai paling lambat Sel 11.00. 6 kali panggang. ..." Counts this order's loads, not the whole kitchen's. */
export function promise({ data, clock }, order, { say, startsAt, plan }) {
  const now = clock.now();
  const start = startsAt === null ? words.begun : startsAt - now <= 10 ? words.startNow : words.startBy(dayAndClock(startsAt, now));
  if (say === 'tight') return `${words.tight} ${start} ${words.tightWhy}`;
  const kinds = new Map();
  for (const load of plan.loads) {
    if (load.pack || !load.for.some((part) => part.orderId === order.id)) continue;
    const kind = data.tools.find((tool) => tool.id === toolIdOf(menuIn(data, load.menuId), load))?.kind ?? 'none';
    kinds.set(kind, (kinds.get(kind) ?? 0) + (kind === 'none' ? load.trays : 1)); // without a tool a load is some batches in a row
  }
  return [start, ...[...kinds].map(([kind, count]) => words.bakes(count, kind)), words.roomy].join(' ');
}

export function reasonText({ data, clock }, order, { reason, numbers }) {
  const tool = data.tools.find((one) => one.id === reason.toolId)?.name;
  if (reason.kind === 'time') return reasons.time(duration(numbers.oneLoad));
  if (reason.kind === 'closed') return reasons.closed;
  if (reason.kind === 'both') return reasons.both(tool);
  if (reason.kind === 'tool') return reasons.tool(tool, duration(reason.need), duration(reason.free));
  if (reason.kind === 'hands') return reasons.hands(duration(reason.need), duration(reason.free), numbers.hands.open > clock.now() ? shortDate(dayOf(numbers.hands.open)) : '');
  const menus = order.items.map((item) => menuIn(data, item.menuId));
  const cool = Math.max(...menus.flatMap((menu) => (menu.kind === 'package' ? menu.parts.map((part) => menuIn(data, part.menuId).cool) : menu.cool)));
  const early = Math.min(...menus.map((menu) => menu.earliestDaysBefore));
  return reasons.order(cool ? duration(cool) : '', (dayFromDate(order.pickDate) - early) * DAY > clock.now() ? early : null);
}

/** What a new order does to the others: [{ text, orderId }], orderId when there is one to look at. */
export function sideNotes({ data, clock }, { say, startedAt, kitchenStartsAt, squeezed, clashes }) {
  const now = clock.now();
  const find = (id) => data.orders.find((order) => order.id === id);
  const names = squeezed.map(find).filter(Boolean).map(labelOf);
  return [
    say !== 'no' && startedAt !== null && kitchenStartsAt !== null && kitchenStartsAt < startedAt && { text: words.movesUp(dayAndClock(startedAt, now), dayAndClock(kitchenStartsAt, now)) },
    names.length > 0 && { text: words.squeezed(names.join(', ')) },
    ...clashes.map(find).filter(Boolean).map((order) => ({
      text: words.clash(labelOf(order), `${shortDate(dayFromDate(order.pickDate))} ${clockText(order.pickMinute)}`), orderId: order.id,
    })),
  ].filter(Boolean);
}
