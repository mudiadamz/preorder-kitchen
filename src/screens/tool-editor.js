// S7, one oven or steamer: its name, what it holds, how many there are of it, and the menus that are made in it.
import { button, el, newId, numberLine, openSheet, toast } from '../dom.js';
import { tidyName } from '../menus.js';
import { MOST_TOOLS, movableTo, movedTo, stays, toolNameProblem, usersOf, withTool } from '../tools.js';
import { common, kitchen as kitchenWords, menus as menuWords, orderForm, tools as words } from '../words.js';

/** tool: one of hers, or a new one to start from; draft: what was filled in before the form was closed. */
export function toolEditor(app, tool, { draft } = {}) {
  const { data } = app;
  const isNew = !data.tools.some((one) => one.id === tool.id);
  const one = { moved: [], ...tool, ...draft };
  const broken = new Set();
  let touched = Boolean(draft);
  let closed = false; // on purpose: saved or deleted
  const set = (field, value) => {
    one[field] = value;
    touched = true;
  };

  const nameId = newId('name');
  const problem = el('p', { class: 'problem', id: `${nameId}-problem`, role: 'alert', hidden: true });
  const name = el('input', { id: nameId, value: one.name, maxlength: 24, autocomplete: 'off', 'aria-describedby': `${nameId}-problem`, oninput: () => { problem.hidden = true; set('name', name.value); } });
  const line = (field, options) => numberLine({
    ...options,
    value: one[field],
    onvalue(value) {
      touched = true;
      wrong.hidden = true;
      if (value === null) return void broken.add(field);
      broken.delete(field);
      one[field] = value;
    },
  });

  const users = usersOf(tool.id, data.menus);
  const movable = movableTo(tool, data);
  const chip = (menu) => {
    const node = el('button', { type: 'button', 'aria-pressed': String(one.moved.includes(menu.id)), onclick: () => {
      const on = !one.moved.includes(menu.id);
      set('moved', on ? [...one.moved, menu.id] : one.moved.filter((id) => id !== menu.id));
      node.setAttribute('aria-pressed', String(on));
    } }, menu.name);
    return node;
  };

  const wrong = el('p', { class: 'problem', role: 'alert', hidden: true }, menuWords.checkNumbers);
  function save() {
    const nameWrong = toolNameProblem(one.name, data.tools, tool.id);
    problem.textContent = words.nameProblems[nameWrong] ?? '';
    problem.hidden = !nameWrong;
    wrong.hidden = !broken.size;
    if (nameWrong) return name.focus();
    if (broken.size) return form.querySelector('[aria-invalid]')?.focus();
    const { moved, ...rest } = one;
    const kept = { ...rest, name: tidyName(rest.name) };
    leave();
    const undo = app.setKitchen({
      tools: withTool(data.tools, kept),
      settings: { ...data.settings, isExample: false },
      ...(moved.length && { menus: movedTo(kept.id, moved, data.menus) }),
    });
    toast(menuWords.saved(kept.name), { label: common.undo, run: undo });
  }

  function leave() {
    closed = true;
    sheet.close();
  }

  function remove() {
    leave();
    const undo = app.setKitchen({ tools: data.tools.filter((other) => other.id !== tool.id) });
    toast(menuWords.removed(tool.name), { label: common.undo, run: undo });
  }

  function wayOut() {
    if (isNew) return null;
    const why = stays(tool, data);
    return el('div', { class: 'way-out' }, why ? el('p', { class: 'quiet-text' }, words.stays[why]) : el('div', { class: 'actions' }, button(words.remove, remove)));
  }

  const form = el('form', { novalidate: true, onsubmit: (event) => { event.preventDefault(); save(); } },
    el('div', { class: 'line' }, el('label', { for: nameId }, words.name), el('span', { class: 'value wide' }, name)), problem,
    line('trays', { label: words.traysEach, unit: kitchenWords.trays, high: 40 }),
    line('count', { label: words.count, hint: words.countHint, unit: words.piece, high: MOST_TOOLS }),
    users.length > 0 && el('p', { class: 'quiet-text' }, words.usedBy(users.map((menu) => menu.name), 0), '.'),
    movable.length > 0 && el('div', { role: 'group', 'aria-label': words.moveHere },
      el('p', { class: 'small-title' }, words.moveHere),
      el('p', { class: 'quiet-text' }, words.oneToolEach),
      el('div', { class: 'choices' }, movable.map(chip))),
    !users.length && !movable.length && el('p', { class: 'quiet-text' }, words.chooseInMenu),
    wrong,
    el('div', { class: 'actions save-actions' }, el('button', { type: 'submit', class: 'main' }, orderForm.save)),
    wayOut());

  const sheet = openSheet(isNew ? words.newTitle[tool.kind] : tool.name, form, common.close, {
    stays: true,
    onclose() {
      if (!closed && touched) toast(words.unsaved, { label: orderForm.openAgain, run: () => toolEditor(app, tool, { draft: one }) });
    },
  });
}
