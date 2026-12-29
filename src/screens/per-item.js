// S2, by item: how many of each menu in all, on which days, and for whom.
import { clockText, shortDate } from '../dates.js';
import { button, el } from '../dom.js';
import { addUp, goodsText, listText } from '../packages.js';
import { perItem } from '../recap.js';
import { itemsRecap } from '../texts.js';
import { choicesText, recapLine } from '../choices.js';
import { packages as packageWords, perItem as words } from '../words.js';
import { labelOf, stateOf } from './labels.js';
import { shareSheet } from './share-sheet.js';

const amount = ({ units, packages = [], choices }, unit) => `${units}${unit && ` ${unit}`}${words.packages(packages)}${choices.length ? `: ${choicesText(choices)}` : ''}`;

/** days: as listed() gives them; opened: the days she opened, kept from one drawing to the next. */
export function perItemView({ days, menus, opened, openOrder }) {
  const items = perItem(days, menus);
  if (!items.length) return [el('p', {}, words.none)];
  const asked = items.flatMap((item) => item.days.map(({ day }) => day));
  const [first, last] = [Math.min(...asked), Math.max(...asked)].map(shortDate);

  const goods = addUp(items.flatMap((item) => item.goods)); // for all packages together: she buys them once

  const title = (item) => recapLine({ ...item, menuName: item.name }, item.unit, words.packages(item.packages));
  const text = () => itemsRecap({
    first,
    last,
    goods: goodsText(goods),
    items: items.map((item) => ({ title: title(item), unsure: item.unsure, days: item.days.map(({ day, units, choices }) => ({ date: shortDate(day), units: choices.length ? `${units} (${choicesText(choices)})` : units })) })),
  });

  function dayOfItem(item, { day, units, unsure, choices, orders }) {
    const key = `${item.menuId}/${day}`;
    const fold = el('details', { class: 'more item-day', open: opened.has(key) },
      el('summary', {}, el('span', {}, shortDate(day)), el('strong', {}, amount({ units, choices }, item.unit)), unsure > 0 && el('span', { class: 'quiet-text' }, words.unsure(unsure))),
      el('ul', { class: 'orders' }, orders.map((one) => el('li', {},
        el('button', { type: 'button', class: 'order', onclick: () => openOrder(one.order.id) },
          el('span', { class: 'when' }, clockText(one.order.pickMinute)),
          el('span', { class: 'who' }, el('strong', {}, labelOf(one.order)), el('span', { class: 'what' }, amount(one, item.unit))),
          el('span', { class: 'state' }, stateOf(one.order)))))));
    fold.addEventListener('toggle', () => (fold.open ? opened.add(key) : opened.delete(key)));
    return fold;
  }

  return [
    el('p', { class: 'quiet-text' }, words.range(first, last)),
    el('div', { class: 'actions' }, button(words.share, () => shareSheet(words.shareTitle, text()))),
    ...items.map((item) => el('section', { class: 'day-orders' },
      el('h2', {}, title(item)),
      item.isPackage && el('p', { class: 'quiet-text' }, words.packageNote),
      item.days.map((onDay) => dayOfItem(item, onDay)))),
    goods.length > 0 && el('section', { class: 'day-orders' }, el('h2', {}, packageWords.goodsTitle), el('p', {}, listText(goods))),
  ].filter(Boolean);
}
