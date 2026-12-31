// "+ Menu lain": her own menu in a minute. Asks what decides the answer; the rest starts from numbers that are shown.
import { el, newId, numberLine, openSheet } from '../dom.js';
import { plainMenu } from '../examples.js';
import { nameProblem, packingOf, tidyName } from '../menus.js';
import { common, kitchen as kitchenWords, menuForm as words, menus as menuWords } from '../words.js';

const OWN = 'own';

/** use gets the id of the new menu; called: a name to start from. */
export function menuForm(app, use, { called = '' } = {}) {
  const { data } = app;
  const values = { units: 1, bake: 30, prepPerTray: 25, earliestDaysBefore: 1, steamerTrays: 1 };
  const broken = new Set();
  let packing = null; // until she fills it in, it follows the unit
  let kind = 'oven';

  const nameId = newId('name');
  const name = el('input', { id: nameId, value: called.slice(0, 40), maxlength: 40, placeholder: words.namePlaceholder, autocomplete: 'off', 'aria-describedby': `${nameId}-problem`, oninput: () => { problem.hidden = true; } });
  const problem = el('p', { class: 'problem', id: `${nameId}-problem`, hidden: true });
  const unitId = newId('unit');
  const unit = el('select', { id: unitId, onchange: () => { ownUnit.hidden = unit.value !== OWN; draw(); } },
    words.units.map((one) => el('option', { value: one }, one)), el('option', { value: OWN }, words.otherUnit));
  const ownUnit = el('input', { maxlength: 12, hidden: true, 'aria-label': words.unit, autocomplete: 'off', oninput: () => draw() });
  const toolId = newId('tool');
  const tool = el('select', { id: toolId, onchange: () => { kind = tool.value; draw(); } },
    Object.entries(words.tools).map(([value, label]) => el('option', { value }, label)));
  const numbers = el('div');
  const unitName = () => (unit.value === OWN ? ownUnit.value.trim() : unit.value) || plainMenu.unit;
  const packingNow = () => packing ?? packingOf(unitName());

  const line = (field, options, set = (value) => { values[field] = value; }) => numberLine({
    value: values[field],
    ...options,
    onvalue(value) {
      if (value === null) broken.add(field);
      else {
        broken.delete(field);
        set(value);
      }
    },
  });

  function draw() {
    broken.clear();
    const steamer = data.tools.find((one) => one.kind === 'steamer');
    const minutes = kitchenWords.minutes;
    numbers.replaceChildren(...[
      kind === 'steamer' && !steamer && line('steamerTrays', { label: words.toolHolds, unit: kitchenWords.trays, high: 40 }),
      line('units', { label: kind === 'none' ? kitchenWords.makesWithoutTool : kitchenWords.makes(1), unit: unitName(), high: 500 }),
      kind !== 'none' && line('bake', { label: kitchenWords.bake[kind], unit: minutes, high: 600 }),
      line('prepPerTray', { label: kind === 'none' ? kitchenWords.prepWithoutTool : kitchenWords.prep(1), hint: kind !== 'none' && kitchenWords.prepHint, unit: minutes, low: kind === 'none' ? 1 : 0, high: 600 }),
      line('finishPerUnit', { label: kitchenWords.finish(unitName()), value: packingNow(), unit: minutes, low: 0, high: 240 }, (value) => { packing = value; }),
      line('earliestDaysBefore', { label: words.early, hint: words.earlyHint, low: 0, high: 60 }),
    ].filter(Boolean));
  }
  draw();

  function add() {
    const title = tidyName(name.value);
    problem.textContent = menuWords.nameProblems[nameProblem(title, data.menus)] ?? '';
    problem.hidden = !problem.textContent;
    if (problem.textContent) return name.focus();
    if (broken.size) return numbers.querySelector('[aria-invalid]')?.focus();

    let used = null;
    if (kind !== 'none') {
      used = data.tools.find((one) => one.kind === kind);
      if (!used) {
        used = { id: crypto.randomUUID?.() ?? `${kind}-${Date.now()}`, kind, name: words.tools[kind], trays: values.steamerTrays, count: 1 };
        data.tools.push(used);
      }
    }
    const { steamerTrays, ...numbersOfMenu } = values;
    const menu = {
      ...plainMenu,
      ...numbersOfMenu,
      finishPerUnit: packingNow(),
      id: crypto.randomUUID?.() ?? `menu-${Date.now()}`,
      name: title,
      unit: unitName(),
      toolId: used?.id ?? null,
      ...(!used && { bake: 0, cool: 0 }),
    };
    data.menus.push(menu);
    app.save(['menus', 'tools']);
    sheet.close();
    use(menu.id);
  }

  const field = (id, label, ...inputs) => el('div', { class: 'line' }, el('label', { for: id }, label), el('span', { class: 'value wide' }, inputs));
  const sheet = openSheet(words.title, el('form', { onsubmit: (event) => { event.preventDefault(); add(); } },
    field(nameId, words.name, name), problem,
    field(unitId, words.unit, unit, ownUnit),
    field(toolId, words.uses, tool),
    numbers,
    el('div', { class: 'actions' }, el('button', { class: 'main', type: 'submit' }, words.add))), common.close);
  name.focus();
}
