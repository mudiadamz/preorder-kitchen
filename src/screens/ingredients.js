// S7, "Bahan dan harga": what she buys, by the pack, and what she has of it.
import { button, el, moneyLine, newId, openSheet, toast } from '../dom.js';
import { tidyName, withKept } from '../menus.js';
import { rupiah } from '../money.js';
import { BASES, packText, quantityText } from '../quantities.js';
import { ingredientNameProblem, menusWith, newIngredient } from '../recipes.js';
import { counted } from '../stock.js';
import { common, ingredients as words, menus as menuWords, orderForm, tools as toolWords } from '../words.js';
import { quantityLine } from './quantity-field.js';

const NAMED = 2; // menus that are called by name in a row

/**
 * ingredient: one of hers, or a new one to start from; draft: what was filled in before the form was closed.
 * onkept: called with the ingredient once it is in her list, for the recipe that asked for it.
 */
export function ingredientEditor(app, ingredient, { draft, onkept } = {}) {
  const { data } = app;
  const isNew = !data.ingredients.some(({ id }) => id === ingredient.id);
  const users = menusWith(ingredient.id, data.menus);
  const one = { ...ingredient, ...draft };
  const broken = new Set();
  let touched = Boolean(draft);
  let isCounted = isNew || (draft !== undefined && draft.stock !== ingredient.stock); // else the stock may go down while this is open
  let closed = false; // on purpose: saved or deleted
  const set = (field, value) => {
    one[field] = value;
    touched = true;
    wrong.hidden = true;
  };

  const nameId = newId('name');
  const problem = el('p', { class: 'problem', id: `${nameId}-problem`, role: 'alert', hidden: true });
  const name = el('input', { id: nameId, value: one.name, maxlength: 40, autocomplete: 'off', placeholder: words.nameExample, 'aria-describedby': `${nameId}-problem`, oninput: () => { problem.hidden = true; set('name', name.value); } });

  const baseId = newId('base');
  const base = el('select', { id: baseId, onchange: () => {
    set('base', base.value);
    draw();
  } }, BASES.map((value) => el('option', { value, selected: value === one.base }, words.bases[value])));

  const numbers = el('div');
  const use = (field, empty) => (value) => {
    set(field, value === undefined ? empty : value ?? one[field]);
    if (value === null) broken.add(field);
    else broken.delete(field);
  };
  function draw() {
    broken.clear();
    numbers.replaceChildren(
      quantityLine({ label: words.pack[one.base], hint: words.packHint[one.base], base: one.base, value: one.packSize, onvalue: use('packSize', null) }),
      moneyLine({ label: words.price[one.base], value: one.packPrice, onvalue: use('packPrice', 0) }),
      quantityLine({ label: words.stock, hint: words.stockHint, base: one.base, value: one.stock || null, low: 0, onvalue: (value) => { isCounted = true; use('stock', 0)(value); } }));
  }

  const wrong = el('p', { class: 'problem', role: 'alert', hidden: true }, menuWords.checkNumbers);
  function save() {
    const nameWrong = ingredientNameProblem(one.name, data.ingredients, ingredient.id);
    problem.textContent = words.nameProblems[nameWrong] ?? '';
    problem.hidden = !nameWrong;
    wrong.hidden = !broken.size;
    if (nameWrong) return name.focus();
    if (broken.size) return form.querySelector('[aria-invalid]')?.focus();
    const now = app.clock.now();
    const before = data.ingredients.find(({ id }) => id === ingredient.id);
    const kept = { ...one, name: tidyName(one.name), stock: before?.stock ?? 0, countedAt: before?.countedAt ?? now };
    leave();
    const lists = { ingredients: withKept(data.ingredients, kept), stockMoves: data.stockMoves };
    const undo = app.keep(isCounted && one.stock !== kept.stock ? counted(lists, now, kept.id, one.stock, app.newId) : lists);
    // In the middle of a recipe there is no way back: its line would lose what it names.
    toast(menuWords.saved(kept.name), onkept ? undefined : { label: common.undo, run: undo });
    onkept?.(kept);
  }

  function leave() {
    closed = true;
    sheet.close();
  }

  function remove() {
    leave();
    const undo = app.keep({ ingredients: data.ingredients.filter(({ id }) => id !== ingredient.id) });
    toast(menuWords.removed(ingredient.name), { label: common.undo, run: undo });
  }

  const usedBy = users.length > 0 && el('p', { class: 'quiet-text' }, toolWords.usedBy(users.map((menu) => menu.name), 0), '. ', words.stays);
  const form = el('form', { novalidate: true, onsubmit: (event) => { event.preventDefault(); save(); } },
    el('div', { class: 'line' }, el('label', { for: nameId }, words.name), el('span', { class: 'value wide' }, name)), problem,
    // Its amounts in recipes are in this unit, so it stays as long as one of them needs it.
    users.length ? null : el('div', { class: 'line' }, el('label', { for: baseId }, words.base), el('span', { class: 'value wide' }, base)),
    numbers, wrong,
    el('div', { class: 'actions save-actions' }, el('button', { type: 'submit', class: 'main' }, orderForm.save)),
    !isNew && el('div', { class: 'way-out' }, usedBy || el('div', { class: 'actions' }, button(words.remove, remove))));
  draw();

  const sheet = openSheet(isNew ? words.newTitle : ingredient.name, form, common.close, {
    stays: true,
    onclose() {
      if (!closed && touched && !onkept) toast(words.unsaved, { label: orderForm.openAgain, run: () => ingredientEditor(app, ingredient, { draft: one }) });
    },
  });
  if (isNew) name.focus();
}

export function ingredientsPage(app) {
  const { data } = app;
  const empty = el('p', {}, words.empty);
  const list = el('ul', { class: 'orders' });
  const node = el('div', { class: 'menus' },
    el('p', {}, el('a', { class: 'back', href: '#kitchen' }, menuWords.back)),
    el('h2', {}, words.title),
    el('div', { class: 'actions' }, button(words.add, () => ingredientEditor(app, newIngredient(app.newId())), 'main')),
    empty, list);

  function rowOf(ingredient) {
    const { packSize, packPrice, stock, base } = ingredient;
    const users = menusWith(ingredient.id, data.menus).map((menu) => menu.name);
    const what = [
      packSize ? words.packIs[base](packText(packSize, base)) : words.noPack,
      stock > 0 && words.has(quantityText(stock, base)),
      users.length > 0 && toolWords.usedBy(users.slice(0, NAMED), Math.max(0, users.length - NAMED)).toLowerCase().replace(users[0].toLowerCase(), users[0]),
    ].filter(Boolean).join(', ');
    return el('li', { 'data-id': ingredient.id }, el('button', { type: 'button', class: 'order', onclick: () => ingredientEditor(app, ingredient) },
      el('strong', { class: 'who' }, ingredient.name),
      el('span', { class: 'state' }, packPrice ? rupiah(packPrice) : menuWords.noPrice),
      el('span', { class: 'what' }, what)));
  }

  function refresh() {
    empty.hidden = data.ingredients.length > 0;
    list.replaceChildren(...data.ingredients.map(rowOf));
  }
  return { node, refresh };
}
