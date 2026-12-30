// S6, "Stok bahan": what there is of each ingredient, and what went in and out lately.
import { dayOf, shortDate } from '../dates.js';
import { button, el, toast } from '../dom.js';
import { quantityText } from '../quantities.js';
import { newIngredient } from '../recipes.js';
import { canUnbuy } from '../stock.js';
import { common, ingredients as ingredientWords, stock as words } from '../words.js';
import { ingredientEditor } from './ingredients.js';

const SHOWN = 20; // moves, the newest first

/** She did not buy it after all. Says so, and gives the way back. */
export function takeOut(app, { id, ingredientId }) {
  const { name } = app.data.ingredients.find((one) => one.id === ingredientId);
  const undo = app.notBought(id);
  toast(words.takenOut(name), { label: common.undo, run: undo });
  return undo;
}

export function stockView(app) {
  const { data } = app;
  const node = el('div', { class: 'menus' });
  let isOpen = false;

  const row = (ingredient) => el('li', { 'data-id': ingredient.id }, el('button', { type: 'button', class: 'order', onclick: () => ingredientEditor(app, ingredient) },
    el('strong', { class: 'who' }, ingredient.name), ' ',
    el('strong', { class: 'state' }, ingredient.stock > 0 ? quantityText(ingredient.stock, ingredient.base) : words.none)));

  function moveLine(move) {
    const ingredient = data.ingredients.find(({ id }) => id === move.ingredientId);
    const amount = (qty) => quantityText(Math.abs(qty), ingredient.base);
    const text = {
      buy: () => words.bought(ingredient.name, amount(move.qty)),
      fix: () => words.counted(ingredient.name, amount(move.left)),
      make: () => words.used(data.menus.find(({ id }) => id === move.menuId)?.name ?? '', ingredient.name, amount(move.qty)),
    }[move.cause]();
    return el('li', {}, `${shortDate(dayOf(move.at))}: ${text} `, canUnbuy(data, move) && button(common.undo, () => takeOut(app, move), 'link'));
  }

  function refresh() {
    const known = new Set(data.ingredients.map(({ id }) => id));
    const moves = data.stockMoves.filter(({ ingredientId, qty, cause }) => known.has(ingredientId) && (qty || cause === 'fix')).sort((a, b) => b.at - a.at).slice(0, SHOWN);
    const history = el('details', { class: 'more', open: isOpen }, el('summary', {}, words.history), el('ul', {}, moves.map(moveLine)));
    history.addEventListener('toggle', () => { isOpen = history.open; });
    node.replaceChildren(...[
      data.ingredients.length ? el('ul', { class: 'orders' }, data.ingredients.map(row)) : el('p', {}, ingredientWords.empty),
      el('div', { class: 'actions' }, button(ingredientWords.add, () => ingredientEditor(app, newIngredient(app.newId())))),
      moves.length > 0 && history,
    ].filter(Boolean));
  }
  return { node, refresh };
}
