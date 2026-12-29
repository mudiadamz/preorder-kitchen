// "Lihat hitungannya": the sums behind an answer, and the hours it was planned in. From the same schedule as the answer.
import { clockText, dayAndClock, dayOf, duration, minuteOf, shortDate } from '../dates.js';
import { el } from '../dom.js';
import { openKitchen, unitOf } from '../kitchen.js';
import { toolIdOf } from '../planner.js';
import { rowsOf } from '../tasks.js';
import { byMenu, groupText, variantOf } from '../choices.js';
import { amountText, numbers as words, rows as rowWords } from '../words.js';

const minutesOf = (steps) => steps.reduce((sum, [start, end]) => sum + end - start, 0);

/** [title, content] for openSheet */
export function numbersSheet(app, order, result) {
  const kitchen = openKitchen(app.data);
  const { need, tools, hands, due, others } = result.numbers;
  const { swapMinutes } = kitchen.settings;
  const own = result.plan.loads.filter((load) => load.for.some((part) => part.orderId === order.id));
  const until = dayAndClock(due, app.clock.now());
  const from = (open) => (open > app.clock.now() ? shortDate(dayOf(open)) : ''); // when it may not be made any earlier
  const nameOf = (menuId) => (need.menus.length > 1 ? `${kitchen.menu(menuId).name} ` : ''); // a mix says which is which
  const room = (planned) => (result.say === 'fits' ? `${words.withRoom(duration(planned))} ` : '');

  const toolLines = tools.map(({ toolId, need: minutes, free, open }) => {
    const tool = kitchen.tool(toolId);
    const sums = need.menus
      .filter(({ menuId }) => kitchen.menu(menuId).toolId === toolId)
      .map(({ menuId, loads, bake }) => nameOf(menuId) + words.sum(loads, bake + swapMinutes, bake, tool.kind, swapMinutes))
      .join(' + ');
    const planned = minutesOf(own.filter((load) => load.tool && toolIdOf(kitchen.menu(load.menuId), load) === toolId).map((load) => load.tool));
    return `${words.tool(tool.count > 1 ? words.several(tool.name, tool.count) : tool.name, sums, duration(minutes))} ${room(planned)}${words.free(until, duration(free), from(open))}`;
  });

  const handSums = [
    ...need.menus.map(({ menuId, trays, prep }) => words.prep(nameOf(menuId), trays, prep)),
    ...tools.map(({ toolId, loads }) => words.swap(kitchen.tool(toolId).name, loads, swapMinutes)),
    need.packing > 0 && words.finish(packingText(kitchen, order, need)),
  ].filter(Boolean).join(' + ');
  const planned = own.reduce((sum, load) => sum + minutesOf([...load.prep, ...load.finish]) + (load.tool ? swapMinutes : 0), 0);

  return [words.title, el('div', { class: 'sums' },
    toolLines.map((line) => el('p', {}, line)),
    el('p', {}, `${words.hands(handSums, duration(hands.need))} ${room(planned)}${words.free(until, duration(hands.free), from(hands.open))}`),
    others > 0 && el('p', {}, words.others(others)),
    result.say !== 'no' && [el('h3', {}, words.schedule), scheduleOf(kitchen, own)],
    el('p', { class: 'quiet-text' }, words.closing[result.say]))];
}

/** "12 x 5 menit" for one menu, the sum in minutes for a mix */
function packingText(kitchen, order, need) {
  const [item] = order.items;
  const menu = kitchen.menu(item.menuId);
  if (order.items.length > 1 || menu.kind === 'package') return duration(need.packing);
  return `${item.units} x ${duration(unitOf(menu, item.variantId).finish)}`;
}

export function rowText(kitchen, row) {
  const menu = kitchen.menu(row.menuId);
  if (row.goesOn) return rowWords.goesOn[row.kind === 'prep' && !row.toolId ? 'make' : row.kind](menu.name);
  const amount = amountText(row.units, menu.unit, menu.name);
  if (row.kind === 'pack') return rowWords.pack(amount);
  if (row.kind === 'finish') return rowWords.finish(menu.variants?.length ? packedText(menu, row) : amount);
  if (row.kind === 'tool') {
    const tool = kitchen.tool(row.toolId);
    return rowWords.tool(tool?.name ?? rowWords.goneTool, menu.name, row.trays, row.bake, tool?.kind);
  }
  if (row.toolId) return rowWords.prep(row.trays, menu.name);
  return menu.units === 1 ? rowWords.make(amount) : rowWords.prepWithoutTool(row.trays, menu.name); // one by one is no "adonan"
}

/** "4 loyang Brownies (keju 2, almond 1, polos 1)": what goes on top, or into which jar */
function packedText(menu, { units, packed }) {
  const parts = packed.filter((part) => part.units);
  const [group] = byMenu(parts.map((part) => ({ menuId: menu.id, menuName: menu.name, variantId: part.variantId, variantName: variantOf(menu, part.variantId)?.name, units: part.units })));
  return groupText({ menuName: menu.name, choices: [], ...group, units }, menu.unit);
}

function scheduleOf(kitchen, loads) {
  const byDay = new Map();
  for (const row of rowsOf(kitchen, loads)) {
    const day = dayOf(row.start);
    byDay.set(day, [...(byDay.get(day) ?? []), row]);
  }
  return [...byDay].map(([day, rows]) => el('div', { class: 'day' },
    el('h4', {}, shortDate(day)),
    el('ul', {}, rows.map((row) => rowItem(kitchen, row)))));
}

/** An oven row never says its end: that hour has room to spare in it, and the cake would burn. */
export function rowTime(row) {
  const start = clockText(minuteOf(row.start));
  return row.kind === 'tool' ? start : `${start}-${clockText(minuteOf(row.end - 1) + 1)}`;
}

export const rowItem = (kitchen, row) => el('li', {}, el('span', { class: 'when' }, rowTime(row)), el('span', {}, rowText(kitchen, row)));
