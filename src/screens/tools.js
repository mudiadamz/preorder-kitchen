// S7, "Alat dan jam kerja": what she bakes with, when she works, and with how many.
import { button, el, numberLine, openSheet, toast } from '../dom.js';
import { MOST_TOOLS, freeName, usersOf, withTool } from '../tools.js';
import { breakText, breaksAreEven, dayText, isEven, lostDays, weekText } from '../week.js';
import { common, days as dayNames, fit as fitWords, kitchen as kitchenWords, menuForm, menus as menuWords, specialDays as dayWords, tools as words } from '../words.js';
import { dayEditor } from './day-editor.js';
import { toolEditor } from './tool-editor.js';

const NAMED = 2; // menus that are called by name in a row

const toolsText = (tools) => tools.map((tool) => kitchenWords.toolShort(tool.name, tool.trays, tool.count)).join(', ');

/** "Oven 2 loyang, 08.00-17.00, 1 orang" */
export function kitchenText({ week, people }, tools) {
  const open = week.find((day) => day.open) ?? week[0];
  return kitchenWords.short(toolsText(tools), isEven(week) ? dayText(open) : words.uneven, people);
}

/** "Oven 2 loyang. Tiap hari 08.00-17.00.", for the first page of the kitchen */
export const toolsSummary = ({ settings, tools }) => `${toolsText(tools)}. ${weekText(settings.week)}.`;

export function toolsPage(app) {
  const { data } = app;
  const example = el('p', { class: 'example-line' }, menuWords.exampleNumbers, ' ',
    button(fitWords.correct, () => app.setKitchen({ settings: { ...data.settings, isExample: false } }), 'link'));
  const tools = el('ul', { class: 'orders' });
  const restNote = el('p', { class: 'quiet-text' });
  const days = el('ul', { class: 'orders' });
  const numbers = el('div');
  const node = el('div', { class: 'tools' },
    el('p', {}, el('a', { class: 'back', href: '#kitchen' }, menuWords.back)),
    el('h2', {}, words.title), example,
    el('h3', {}, words.tools), tools, el('div', { class: 'actions save-actions' }, button(words.add, add)),
    el('h3', {}, words.hours), restNote, days, el('p', {}, el('a', { class: 'back', href: '#kitchen/days' }, dayWords.title)),
    el('h3', {}, words.others), numbers);

  const row = (id, name, state, what, onclick) => el('li', { 'data-id': id }, el('button', { type: 'button', class: 'order', onclick },
    el('strong', { class: 'who' }, name), el('span', { class: 'state' }, state), what && el('span', { class: 'what' }, what)));

  function toolRow(tool) {
    const users = usersOf(tool.id, data.menus).map((menu) => menu.name);
    const used = users.length ? words.usedBy(users.slice(0, NAMED), Math.max(0, users.length - NAMED)) : words.unused;
    return row(tool.id, tool.name, words.holds(tool.trays, tool.count), used, () => toolEditor(app, tool));
  }

  /** One more of the same is a count; anything else is a tool of its own. */
  function add() {
    const choose = (start) => () => { sheet.close(); start(); };
    const another = (tool) => () => {
      const undo = app.setKitchen({ tools: withTool(data.tools, { ...tool, count: tool.count + 1 }), settings: { ...data.settings, isExample: false } });
      toast(words.nowSeveral(tool.name, tool.count + 1), { label: common.undo, run: undo });
    };
    const fresh = (kind) => () => toolEditor(app, { id: app.newId(), kind, name: freeName(menuForm.tools[kind], data.tools), trays: kind === 'oven' ? 2 : 1, count: 1 });
    const same = data.tools.filter((tool) => tool.count < MOST_TOOLS);
    const sheet = openSheet(words.addTitle, el('div', {},
      same.length > 0 && el('p', { class: 'small-title' }, words.sameTitle),
      el('div', { class: 'choices' }, same.map((tool) => button(words.oneMore(tool.name), choose(another(tool))))),
      el('p', { class: 'small-title' }, words.otherTitle),
      el('div', { class: 'choices' }, Object.entries(words.kinds).map(([kind, label]) => button(label, choose(fresh(kind)))))), common.close);
  }

  function drawNumbers() {
    const lost = el('p', { class: 'problem', role: 'alert', hidden: true });
    const line = (field, options, use) => numberLine({ ...options, value: data.settings[field], onvalue: use ?? ((value) => value !== null && keep(field, value)) });
    const keep = (field, value) => {
      data.settings = { ...data.settings, [field]: value, isExample: false };
      example.hidden = true;
      app.save(['settings']);
    };
    const tidy = (minutes) => {
      const [first] = minutes === null ? [] : lostDays(data.settings.week, minutes);
      lost.hidden = first === undefined;
      lost.textContent = lost.hidden ? '' : words.dayLost(dayNames[first].long);
      if (minutes !== null && lost.hidden) keep('tidyMinutes', minutes);
    };
    numbers.replaceChildren(
      line('people', { label: kitchenWords.people, hint: words.peopleHint, unit: kitchenWords.person, high: 3 }),
      line('tidyMinutes', { label: kitchenWords.tidy, hint: words.tidyHint, unit: kitchenWords.minutes, low: 0, high: 240 }, tidy), lost,
      line('prepareBefore', { label: kitchenWords.before, unit: kitchenWords.minutes, low: 0, high: 1440 }));
  }

  function refresh() {
    const { settings } = data;
    example.hidden = !settings.isExample;
    tools.replaceChildren(...data.tools.map(toolRow));
    const even = breaksAreEven(settings.week);
    const open = settings.week.find((day) => day.open);
    restNote.textContent = [even && open && words.sameRest(breakText(open)), words.tapDay].filter(Boolean).join(' ');
    days.replaceChildren(...settings.week.map((day, weekday) =>
      row(`weekday ${weekday}`, dayNames[weekday].long, dayText(day), !even && day.open && breakText(day), () => dayEditor(app, weekday))));
    // S1 changes the same numbers, so they are read anew; but never under her fingers, when a schedule comes in.
    if (!numbers.contains(document.activeElement)) drawNumbers();
  }
  return { node, refresh };
}
