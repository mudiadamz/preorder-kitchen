// S7, the recipe within the form of one menu: what goes into a dough, and what one unit is packed in. Only for shopping.
import { button, el, newId, numberLine } from '../dom.js';
import { tidyName } from '../menus.js';
import { hasRecipe, newIngredient, newRecipe, recipeProblem } from '../recipes.js';
import { choicesOf } from '../variants.js';
import { recipe as words } from '../words.js';
import { ingredientEditor } from './ingredients.js';
import { quantityField } from './quantity-field.js';

const NEW = 'new';

/**
 * menu: the draft, changed in place. ontouch(): something was filled in. isOpen: she came here to fill in the recipe.
 * update(): the unit or a choice of the menu changed. check(): true, or it says what is wrong and goes there.
 */
export function recipeLines({ app, menu, unitName, ontouch, isOpen = false }) {
  const { data } = app;
  const isKnown = (line) => !line.ingredientId || data.ingredients.some(({ id }) => id === line.ingredientId);
  menu.recipe ??= newRecipe(menu);
  menu.recipe.items = menu.recipe.items.filter(isKnown);
  menu.perUnit = (menu.perUnit ?? []).filter(isKnown);
  let makesIsRight = true;
  const rows = new Map(); // line -> { node, field }

  const problem = el('p', { class: 'problem', role: 'alert', hidden: true });
  function touched() {
    problem.hidden = true;
    ontouch();
  }

  /** The rows of one list, with a button for one more. lines(): the list; it may be made only when it gets its first row. */
  function listOf(lines, addLabel) {
    const list = el('div', { class: 'items' });
    const more = button(addLabel, () => {
      if (data.ingredients.some(({ id }) => !lines().some((line) => line.ingredientId === id))) addLine({ ingredientId: '', qty: undefined });
      else askNew((ingredient) => addLine({ ingredientId: ingredient.id, qty: undefined }));
    });

    function addLine(line) {
      lines(true).push(line);
      touched();
      draw();
      rows.get(line).focus();
    }

    const askNew = (then) => ingredientEditor(app, newIngredient(app.newId()), { onkept: (ingredient) => {
      then(ingredient);
      drawAll(); // the other rows can choose it too
    } });

    function rowOf(line) {
      const ingredient = data.ingredients.find(({ id }) => id === line.ingredientId);
      const others = lines().filter((one) => one !== line).map(({ ingredientId }) => ingredientId);
      const select = el('select', { 'aria-label': words.ingredient, onchange: () => {
        const chosen = select.value;
        if (chosen === NEW) {
          select.value = line.ingredientId;
          return askNew((made) => use(made.id));
        }
        use(chosen);
      } },
        el('option', { value: '', selected: !line.ingredientId }, words.choose),
        data.ingredients.filter(({ id }) => !others.includes(id)).map(({ id, name }) => el('option', { value: id, selected: id === line.ingredientId }, name)),
        el('option', { value: NEW }, words.newIngredient));
      function use(id) {
        const base = data.ingredients.find((one) => one.id === id)?.base;
        if (base !== ingredient?.base) line.qty = undefined; // 500 g is not 500 eggs
        line.ingredientId = id;
        touched();
        draw();
        rows.get(line).focus();
      }
      const amount = ingredient && quantityField({ value: line.qty, base: ingredient.base, label: words.amount(ingredient.name), onvalue: (qty) => { line.qty = qty; touched(); } });
      const node = el('div', { class: 'item' }, select,
        el('div', { class: 'amount' }, amount?.input, amount?.unit,
          button(words.remove, () => {
            const own = lines();
            own.splice(own.indexOf(line), 1);
            rows.delete(line);
            touched();
            draw();
            more.focus();
          }, 'link'), amount?.problem));
      rows.set(line, { node, focus: () => (amount?.input ?? select).focus() });
      return node;
    }

    function draw() {
      list.replaceChildren(...lines().map(rowOf));
    }
    return { node: el('div', {}, list, more), draw };
  }

  const dough = listOf(() => menu.recipe.items, words.addIngredient);
  const packing = listOf(() => menu.perUnit, words.addPacking);
  const packingTitle = el('h4', {});
  const ofChoices = el('div');
  let choiceLists = [];
  let choicesDrawn = '';

  function drawChoices() {
    choiceLists = choicesOf(menu).filter(({ name }) => tidyName(name)).map((variant) => {
      const own = listOf((isMade) => (isMade ? variant.perUnit ??= [] : variant.perUnit ?? []), words.addPacking);
      own.draw();
      return { ...own, title: el('p', { class: 'small-title' }, words.packingOf(tidyName(variant.name))) };
    });
    ofChoices.replaceChildren(...(choiceLists.length ? [el('p', { class: 'quiet-text' }, words.packingWhy)] : []), ...choiceLists.flatMap(({ title, node }) => [title, node]));
  }

  const makes = el('div');
  let makesDrawn = '';
  /** The size that a dough is counted in, when there are several. */
  function sizeName() {
    const sizes = choicesOf(menu);
    if (!sizes.some(({ factor }) => (factor ?? 1) !== 1)) return '';
    return tidyName(sizes.find(({ factor }) => (factor ?? 1) === 1)?.name ?? '') || words.usualSize;
  }
  function drawMakes() {
    makes.replaceChildren(numberLine({ label: words.makes, hint: sizeName() && words.makesSize(sizeName()), unit: unitName(), high: 500, value: menu.recipe.makes, onvalue(value) {
      makesIsRight = value !== null;
      if (makesIsRight) menu.recipe.makes = value;
      touched();
    } }));
  }

  function tickLine(field, label, hint) {
    const id = newId(field);
    const box = el('input', { type: 'checkbox', id, checked: menu.recipe[field], onchange: () => { menu.recipe[field] = box.checked; touched(); } });
    return el('div', { class: 'tick' }, box, el('label', { for: id }, label, hint && el('small', {}, hint)));
  }

  function drawAll() {
    dough.draw();
    packing.draw();
    for (const one of choiceLists) one.draw();
  }

  /** Her unit and the names of her choices stand in the words here. */
  function update() {
    if (makesDrawn !== `${unitName()}/${sizeName()}`) {
      makesDrawn = `${unitName()}/${sizeName()}`;
      if (makesIsRight) drawMakes();
      packingTitle.textContent = words.packing(unitName());
    }
    const names = JSON.stringify(choicesOf(menu).map(({ id, name }) => [id, tidyName(name)]));
    if (names === choicesDrawn) return;
    choicesDrawn = names;
    drawChoices();
  }

  const node = el('details', { class: 'more recipe', open: isOpen },
    el('summary', {}, hasRecipe(menu) ? words.summary(menu.recipe.items.length) : words.none),
    el('p', { class: 'quiet-text' }, words.why),
    makes, dough.node,
    tickLine('half', words.half), tickLine('doughKeeps', words.keeps, words.keepsHint),
    packingTitle, packing.node, ofChoices, problem);
  dough.draw();
  packing.draw();
  update();

  return {
    node,
    update,
    check() {
      const refuse = (text, after, focus) => {
        node.open = true;
        problem.textContent = text;
        problem.hidden = false;
        after.append(problem);
        focus();
        return false;
      };
      if (!makesIsRight) {
        node.open = true;
        makes.querySelector('input').focus();
        return false;
      }
      const wrong = recipeProblem(menu);
      return !wrong || refuse(words.problems[wrong.kind], rows.get(wrong.line).node, rows.get(wrong.line).focus);
    },
  };
}
