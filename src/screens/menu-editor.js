// S7, one menu with all its numbers. Nothing changes until it is saved: orders may stand on these numbers.
import { duration } from '../dates.js';
import { button, el, moneyLine, newId, numberLine, openSheet, toast } from '../dom.js';
import { isLastShown, isUsed, menuToKeep, nameProblem, packingOf, shortNamesIn, takenShortName, withKept } from '../menus.js';
import { withContents } from '../packages.js';
import { withRecipe } from '../recipes.js';
import { isVariantUsed, withVariants } from '../variants.js';
import { common, fit as fitWords, kitchen as kitchenWords, menuForm as formWords, menus as words, orderForm, packages as packageWords } from '../words.js';
import { packageLines } from './package-lines.js';
import { recipeLines } from './recipe-lines.js';
import { variantLines } from './variant-lines.js';

const OWN = 'own';
const NEW_STEAMER = 'new-steamer';
const NO_TOOL = 'none';
const WAITS = [120, 1440]; // minutes the dough may stand: a while, or the night

/** menu: one of hers, or a new one to start from; draft: what was filled in before the form was closed; showRecipe: open at the recipe. */
export function menuEditor(app, menu, { draft: filledIn, showRecipe = false } = {}) {
  const { data } = app;
  const isNew = !data.menus.some((one) => one.id === menu.id);
  const isPackage = menu.kind === 'package';
  const one = structuredClone(filledIn ?? { ...menu, shortNames: menu.shortNames ?? [] });
  const steamer = data.tools.find((tool) => tool.kind === 'steamer');
  let steamerTrays = 1;
  let tool = one.toolId ?? NO_TOOL;
  let coolWithTool = one.cool || 60;
  let packingFollows = isNew && !isPackage && !one.isExample && !filledIn;
  let touched = Boolean(filledIn);
  let closed = false; // on purpose: saved, hidden or deleted
  let choices; // its sizes or toppings; a package has none
  let recipe; // nor a recipe
  const broken = new Set();

  const set = (field, value) => {
    one[field] = value;
    touched = true;
    choices?.update();
    recipe?.update();
  };
  const line = (field, options, use = (value) => set(field, value)) => {
    const { value = one[field], low = 1, high = 999 } = options;
    const node = numberLine({
      ...options,
      value,
      onvalue(number) {
        touched = true;
        if (number === null) return void broken.add(field);
        broken.delete(field);
        use(number);
      },
    });
    if (value < low || value > high) node.input.dispatchEvent(new Event('input')); // right before, not any more: say so
    return node;
  };
  const row = (id, label, hint, ...fields) => el('div', { class: 'line' }, el('label', { for: id }, label, hint && el('small', {}, hint)), el('span', { class: 'value wide' }, fields));

  // ---- what it is called and sold by
  const nameId = newId('name');
  const problem = el('p', { class: 'problem', id: `${nameId}-problem`, role: 'alert', hidden: true });
  const name = el('input', { id: nameId, value: one.name, maxlength: 40, autocomplete: 'off', placeholder: isPackage ? packageWords.namePlaceholder : formWords.namePlaceholder, 'aria-describedby': `${nameId}-problem`, oninput: () => set('name', name.value) });

  const unitId = newId('unit');
  const units = [...new Set([...(isPackage ? packageWords.units : []), ...formWords.units, menu.unit])];
  const ownUnit = el('input', { maxlength: 12, hidden: units.includes(one.unit), value: units.includes(one.unit) ? '' : one.unit, 'aria-label': formWords.unit, autocomplete: 'off', oninput: () => useUnit(ownUnit.value) });
  const unit = el('select', { id: unitId, onchange: () => {
    ownUnit.hidden = unit.value !== OWN;
    useUnit(unit.value === OWN ? ownUnit.value : unit.value);
    if (unit.value === OWN) ownUnit.focus();
  } }, units.map((value) => el('option', { value, selected: value === one.unit }, value)), el('option', { value: OWN, selected: !units.includes(one.unit) }, formWords.otherUnit));
  const unitName = () => one.unit.trim() || menu.unit;
  function useUnit(value) {
    set('unit', value);
    if (packingFollows) one.finishPerUnit = packingOf(unitName());
    draw();
  }

  // ---- what it is made with
  const toolId = newId('tool');
  const toolSelect = el('select', { id: toolId, onchange: () => {
    const before = tool;
    tool = toolSelect.value;
    touched = true;
    if (tool === NO_TOOL) {
      coolWithTool = one.cool;
      one.cool = 0;
    } else if (before === NO_TOOL) {
      one.cool ||= coolWithTool;
      one.bake ||= 30;
    }
    draw();
  } },
    data.tools.map(({ id, name: label }) => el('option', { value: id, selected: id === tool }, label)),
    !steamer && el('option', { value: NEW_STEAMER }, formWords.tools.steamer),
    el('option', { value: NO_TOOL, selected: tool === NO_TOOL }, formWords.tools.none));

  // ---- its numbers, drawn again when the unit or the tool changes how they are asked
  const numbers = el('div');
  const rare = el('details', { class: 'more', open: one.trays > 1 || one.chill > 0 || one.doughWait > WAITS[0] }, el('summary', {}, words.more));
  const rareLines = el('div');
  rare.append(rareLines);

  const toolKind = () => (tool === NEW_STEAMER ? 'steamer' : data.tools.find(({ id }) => id === tool)?.kind);

  function shortNamesRow() {
    const shortId = newId('short');
    const short = el('input', { id: shortId, value: one.shortNames.join(', '), maxlength: 80, autocomplete: 'off', placeholder: words.shortNamesExample, oninput: () => set('shortNames', shortNamesIn(short.value)) });
    return row(shortId, words.shortNames, words.shortNamesHint, short);
  }

  function draw() {
    broken.clear();
    choices?.update();
    recipe?.update();
    const { minutes } = kitchenWords;
    const withTool = tool !== NO_TOOL;
    const kind = toolKind();
    const price = moneyLine({
      label: orderForm.price(unitName()),
      value: one.price,
      onvalue(amount) {
        touched = true;
        if (amount === null) return void broken.add('price');
        broken.delete('price');
        set('price', amount);
      },
    });
    const early = line('earliestDaysBefore', { label: formWords.early, hint: formWords.earlyHint, low: 0, high: 60 });
    if (isPackage) {
      numbers.replaceChildren(price,
        line('finishPerUnit', { label: kitchenWords.assemble(unitName()), unit: minutes, low: 0, high: 240 }), early);
      rareLines.replaceChildren(shortNamesRow());
      return;
    }
    const makes = line('units', { label: withTool ? kitchenWords.makes(one.trays) : kitchenWords.makesWithoutTool, unit: unitName(), high: 500 });
    numbers.replaceChildren(...[
      price,
      tool === NEW_STEAMER && line('steamerTrays', { label: formWords.toolHolds, value: steamerTrays, unit: kitchenWords.trays, high: 40 }, (value) => { steamerTrays = value; }),
      makes,
      line('prepPerTray', { label: withTool ? kitchenWords.prep(1) : kitchenWords.prepWithoutTool, hint: withTool && kitchenWords.prepHint, unit: minutes, low: withTool ? 0 : 1, high: 600 }),
      withTool && line('bake', { label: kitchenWords.bake[kind] ?? kitchenWords.bake.oven, unit: minutes, high: 600 }),
      line('cool', { label: kitchenWords.cool, unit: minutes, low: 0, high: 1440 }),
      line('finishPerUnit', { label: words.finish(unitName()), unit: minutes, low: 0, high: 240 }, (value) => { packingFollows = false; set('finishPerUnit', value); }),
      early,
    ].filter(Boolean));

    const waitId = newId('wait');
    const wait = el('select', { id: waitId, onchange: () => set('doughWait', Number(wait.value)) },
      [...new Set([...WAITS, one.doughWait])].sort((a, b) => a - b).map((value) => el('option', { value: String(value), selected: value === one.doughWait }, value === WAITS[1] ? words.overnight : duration(value))));
    rareLines.replaceChildren(...[
      shortNamesRow(),
      withTool && line('trays', { label: words.countedPer, hint: words.countedPerHint, unit: kitchenWords.trays, high: 40 }, (value) => {
        set('trays', value);
        makes.querySelector('label').textContent = kitchenWords.makes(value);
      }),
      withTool && line('chill', { label: words.chill, unit: minutes, low: 0, high: 1440 }),
      withTool && row(waitId, words.doughWait, '', wait),
    ].filter(Boolean));
  }
  draw();

  const isInUse = (id) => isVariantUsed(menu.id, id, data);
  if (!isPackage) choices = variantLines({ menu: one, newVariantId: app.newId, isUsed: isInUse, toolKind, unitName, ontouch: () => { touched = true; recipe?.update(); } });
  if (!isPackage) recipe = recipeLines({ app, menu: one, unitName, ontouch: () => { touched = true; }, isOpen: showRecipe });

  const contents = isPackage && packageLines({ menu: one, menus: data.menus, newPartId: app.newId, ontouch: () => { touched = true; } });
  const isOrdered = isPackage && data.orders.some((order) => order.items.some((item) => item.menuId === menu.id));

  // ---- saving
  const wrong = el('p', { class: 'problem', role: 'alert', hidden: true });
  function refuse(node, text, field) {
    node.textContent = text;
    node.hidden = false;
    field?.focus();
  }

  function save() {
    problem.hidden = true;
    wrong.hidden = true;
    const nameWrong = nameProblem(one.name, data.menus, one.id);
    if (nameWrong) return refuse(problem, words.nameProblems[nameWrong], name);
    if (broken.size) {
      const field = form.querySelector('[aria-invalid]');
      if (field?.closest('details')) rare.open = true;
      return refuse(wrong, words.checkNumbers, field);
    }
    const taken = takenShortName(one.shortNames, data.menus, one.id);
    if (taken) {
      rare.open = true;
      return refuse(wrong, words.shortNameTaken(taken.name, taken.menu.name), rareLines.querySelector('input'));
    }
    if ((choices && !choices.check()) || (recipe && !recipe.check()) || (contents && !contents.check())) return;
    if (!isPackage) one.toolId = tool === NO_TOOL ? null : tool === NEW_STEAMER ? app.addTool('steamer', formWords.tools.steamer, steamerTrays).id : tool;
    const tidied = menuToKeep(one, menu);
    const kept = isPackage ? withContents(tidied, menu, app.newId) : withRecipe(withVariants(tidied, menu, isInUse));
    leave();
    const undo = app.setMenus(withKept(data.menus, kept));
    toast(words.saved(kept.name), { label: common.undo, run: undo });
  }

  function leave() {
    closed = true;
    sheet.close();
  }

  // ---- out of the list
  const setHidden = (hidden) => app.setMenus(data.menus.map((other) => (other.id === menu.id ? { ...other, hidden } : other)));
  function hide() {
    leave();
    setHidden(true);
    toast(words.isHidden(menu.name), { label: common.undo, run: () => setHidden(false) });
  }
  function remove() {
    leave();
    const at = data.menus.findIndex((other) => other.id === menu.id);
    app.setMenus(data.menus.filter((other) => other.id !== menu.id));
    toast(words.removed(menu.name), { label: common.undo, run: () => app.setMenus(data.menus.toSpliced(at, 0, menu)) });
  }
  function wayOut() {
    if (isNew) return null;
    const used = isUsed(menu.id, data);
    if (!menu.hidden && isLastShown(menu.id, data.menus)) return el('p', { class: 'quiet-text' }, words.lastOne);
    return el('div', { class: 'way-out' },
      used && el('p', { class: 'quiet-text' }, words.stillUsed),
      el('div', { class: 'actions' },
        menu.hidden ? button(words.show, () => { one.hidden = false; save(); }) : button(words.hide, hide),
        !used && button(isPackage ? packageWords.removeAll : words.remove, remove)));
  }

  const exampleLine = one.isExample && el('p', { class: 'example-line' }, words.exampleNumbers, ' ',
    button(fitWords.correct, () => { set('isExample', false); exampleLine.remove(); }, 'link'));
  const form = el('form', { class: 'menu-editor', novalidate: true, onsubmit: (event) => { event.preventDefault(); save(); } },
    exampleLine,
    row(nameId, formWords.name, '', name), problem,
    row(unitId, formWords.unit, '', unit, ownUnit),
    !isPackage && row(toolId, formWords.uses, '', toolSelect),
    contents && contents.node,
    isOrdered && el('p', { class: 'quiet-text' }, packageWords.follows),
    numbers,
    choices?.node,
    recipe?.node,
    rare,
    wrong,
    el('div', { class: 'actions' }, el('button', { type: 'submit', class: 'main' }, orderForm.save)),
    wayOut());

  const sheet = openSheet(!isNew ? menu.name : isPackage ? packageWords.newTitle : words.newTitle, form, common.close, {
    stays: true,
    onclose() {
      if (closed || !touched) return;
      toast(isPackage ? packageWords.unsaved : words.unsaved, { label: orderForm.openAgain, run: () => menuEditor(app, menu, { draft: { ...one, toolId: [NO_TOOL, NEW_STEAMER].includes(tool) ? null : tool } }) });
    },
  });
  if (!one.name) name.focus();
  else if (showRecipe) recipe.node.querySelector('summary').focus();
}
