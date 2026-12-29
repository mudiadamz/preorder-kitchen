// S6: what to buy for the work up to a day, in whole packs, with what the sum leaves out said in so many words.
import { dayOf, shortDate } from '../dates.js';
import { button, el, newId, toast } from '../dom.js';
import { rupiah } from '../money.js';
import { numberText, packText, quantityText } from '../quantities.js';
import { shoppingOf } from '../shopping.js';
import { shoppingText } from '../texts.js';
import { common, fit as fitWords, schedule as scheduleWords, shopping as words } from '../words.js';
import { ingredientEditor } from './ingredients.js';
import { labelOf } from './labels.js';
import { menuEditor } from './menu-editor.js';
import { shareSheet } from './share-sheet.js';

/** { onScreen, sent }: "2 bungkus (1 kg)" and "2 x 1 kg"; "7" and "7" for what is bought by the piece */
export function buyText({ ingredient: { base, packSize }, packs, buy }) {
  if (packs === null) return { onScreen: quantityText(buy, base), sent: quantityText(buy, base) };
  if (base === 'piece' && packSize === 1) return { onScreen: numberText(packs), sent: numberText(packs) };
  const pack = base === 'piece' ? words.holds(numberText(packSize)) : packText(packSize, base);
  return { onScreen: words.packs(packs, pack), sent: words.times(packs, pack) };
}

/** "butuh 1.500 g, punya 300 g, sisa 800 g" */
export function whyText({ ingredient: { base, stock }, need, packs, left }) {
  return [
    words.need(quantityText(need, base)),
    stock > 0 && words.have(quantityText(stock, base)),
    packs === null ? words.noPack : left > 0 && words.left(quantityText(left, base)),
  ].filter(Boolean).join(', ');
}

/** The whole list as she sends it. No names of buyers, no menus: who buys needs neither. */
export const listToSend = (list, extras) => shoppingText({
  date: shortDate(list.until),
  lines: [
    ...list.items.map((item) => `${item.ingredient.name} ${buyText(item).sent}`),
    ...list.goods.map(({ name, units }) => `${name} ${numberText(units)}`),
    ...extras.filter(({ done }) => !done).map(({ text }) => text),
  ],
  cost: list.cost,
  unpriced: [...list.unpriced, ...list.goods.map(({ name }) => name)],
});

export function shoppingScreen(root, app) {
  const { data, clock } = app;
  let until; // a day she chose; nothing is the coming week
  const top = el('div');
  const below = el('div', { class: 'shopping' });

  // ---- what she adds herself: this part is not drawn anew, she may be typing in it
  const extraId = newId('extra');
  const text = el('input', { id: extraId, maxlength: 60, autocomplete: 'off', placeholder: words.extraExample });
  const extraList = el('ul', { class: 'extras' });
  const clear = button(words.clearExtras, () => {
    const undo = app.keep({ shoppingExtras: data.shoppingExtras.filter(({ done }) => !done) });
    toast(words.extrasCleared, { label: common.undo, run: undo });
  }, 'link');
  const extras = el('form', { class: 'field', novalidate: true, onsubmit: (event) => {
    event.preventDefault();
    const written = text.value.trim().replace(/\s+/g, ' ');
    if (!written) return text.focus();
    text.value = '';
    app.keep({ shoppingExtras: [...data.shoppingExtras, { id: app.newId(), text: written, done: false }] });
    text.focus();
  } },
    el('label', { for: extraId }, words.extra), extraList, clear,
    el('div', { class: 'amount' }, text, el('button', { type: 'submit' }, words.addExtra)));
  root.replaceChildren(top, extras, below);

  function drawExtras() {
    extraList.replaceChildren(...data.shoppingExtras.map((one) => {
      const id = newId('extra');
      const box = el('input', { type: 'checkbox', id, checked: one.done, onchange: () => {
        const place = data.shoppingExtras.indexOf(one);
        app.keep({ shoppingExtras: data.shoppingExtras.map((other) => (other === one ? { ...one, done: box.checked } : other)) });
        extraList.querySelectorAll('input')[place]?.focus();
      } });
      return el('li', { class: one.done ? 'tick done' : 'tick' }, box, el('label', { for: id }, one.text));
    }));
    clear.hidden = !data.shoppingExtras.some(({ done }) => done);
  }

  // ---- the list
  function untilRow(list) {
    const id = newId('until');
    const today = dayOf(clock.now());
    const select = el('select', { id, onchange: () => { until = Number(select.value); refresh(); root.querySelector('.until select').focus(); } },
      list.days.map((day) => el('option', { value: String(day), selected: day === list.until }, day === today ? fitWords.today : shortDate(day))));
    return el('div', { class: 'line until' }, el('label', { for: id }, words.until), el('span', { class: 'value' }, select));
  }

  const itemRow = (item) => el('li', {}, el('button', { type: 'button', class: 'order', onclick: () => ingredientEditor(app, item.ingredient) },
    el('strong', { class: 'who' }, item.ingredient.name),
    el('strong', { class: 'state' }, buyText(item).onScreen),
    el('span', { class: 'what' }, whyText(item))));
  const goodRow = ({ name, units }) => el('li', {}, el('div', { class: 'order plain' }, el('strong', { class: 'who' }, name), el('strong', { class: 'state' }, numberText(units)), el('span', { class: 'what' }, words.forPackages)));

  const lacksRecipe = (id) => {
    const menu = data.menus.find((one) => one.id === id);
    return el('div', { class: 'ask' }, el('p', {}, words.noRecipe(menu.name)), button(words.fillRecipe, () => menuEditor(app, menu, { showRecipe: true }), 'link'));
  };

  const doughLine = (dough) => {
    const menu = data.menus.find((one) => one.id === dough.menuId);
    const left = dough.left > 0.05 && words[menu.recipe.doughKeeps ? 'doughStays' : 'doughOver'](`${numberText(Math.round(dough.left * 10) / 10)} ${menu.unit}`);
    return el('li', {}, words.dough(shortDate(dough.day), numberText(dough.toMix), menu.name), left && `, ${left}`);
  };

  function refresh() {
    drawExtras();
    const now = clock.now();
    if (app.isPlanning()) {
      top.replaceChildren(el('p', { role: 'status' }, scheduleWords.planning));
      return below.replaceChildren(); // days and amounts may change in a moment
    }
    const list = shoppingOf(data, now, until);
    if (list.until !== until) until = undefined; // that day has gone by, or has no work any more
    const nothing = !list.items.length && !list.goods.length;
    const names = (orders) => orders.map(labelOf).join(', ');
    top.replaceChildren(...(list.days.length ? [
      untilRow(list),
      ...list.noRecipe.map(lacksRecipe),
      list.clashing.length > 0 && el('p', { class: 'quiet-text' }, words.clashing(names(list.clashing))),
      nothing
        ? !list.noRecipe.length && el('p', {}, words.nothing(shortDate(list.until)))
        : el('ul', { class: 'orders shop-list' }, list.items.map(itemRow), list.goods.map(goodRow)),
      list.cost > 0 && el('p', { class: 'total' }, words.cost(rupiah(list.cost))),
      list.cost > 0 && list.unpriced.length > 0 && el('p', { class: 'quiet-text' }, words.unpriced(list.unpriced.join(', '))),
    ] : [
      el('p', {}, data.orders.length ? words.nothingAhead : words.empty),
      el('div', { class: 'actions' }, button(scheduleWords.toOrders, () => { location.hash = 'orders'; }, 'main')),
    ]).filter(Boolean));

    const canSend = !nothing || data.shoppingExtras.some(({ done }) => !done);
    below.replaceChildren(...[
      canSend && el('div', { class: 'actions' }, button(words.send, () => shareSheet(words.sendTitle, listToSend(list, data.shoppingExtras)), 'main')),
      list.enough.length > 0 && el('p', { class: 'quiet-text' }, words.enough(list.enough.map(({ ingredient }) => ingredient.name).join(', '))),
      list.waiting.length > 0 && el('p', { class: 'quiet-text' }, words.waiting(names(list.waiting))),
      list.hasLater && el('p', { class: 'quiet-text' }, words.later(shortDate(list.until))),
      list.doughs.length > 0 && el('details', { class: 'more' }, el('summary', {}, words.doughs), el('ul', {}, list.doughs.map(doughLine))),
    ].filter(Boolean));
  }
  return { refresh };
}
