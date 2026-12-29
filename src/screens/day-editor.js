// S7, the hours of one weekday, and of the other days that are to be like it.
import { el, openSheet, timeSelect, toast } from '../dom.js';
import { dayProblem, hasBreak, hoursToKeep, usualBreak, withHours } from '../week.js';
import { common, days as dayNames, kitchen as kitchenWords, orderForm, problems, tools as words } from '../words.js';

/** weekday: 0 is Monday; draft: what was filled in before the form was closed. */
export function dayEditor(app, weekday, { draft } = {}) {
  const { data } = app;
  const kept = data.settings.week[weekday];
  const rests = hasBreak(kept);
  const one = draft ?? { ...kept, ...(!rests && usualBreak), rests, also: [] };
  let touched = Boolean(draft);
  let closed = false; // on purpose
  const set = (field, value) => {
    one[field] = value;
    touched = true;
    show();
  };

  const tick = (field, label) => el('label', { class: 'tick' },
    el('input', { type: 'checkbox', checked: one[field], onchange: (event) => set(field, event.target.checked) }), el('span', {}, label));
  const span = (label, from, to) => el('div', { class: 'line hours', role: 'group', 'aria-label': label }, el('span', {}, label), el('span', { class: 'value' },
    timeSelect({ value: one[from], label, onchange: (minute) => set(from, minute) }),
    el('span', {}, kitchenWords.until),
    timeSelect({ value: one[to], label: `${label} ${kitchenWords.until}`, onchange: (minute) => set(to, minute) })));

  const breakSpan = span(kitchenWords.rest, 'breakStart', 'breakEnd');
  const whenOpen = el('div', {}, span(kitchenWords.work, 'start', 'end'), tick('rests', words.hasRest), breakSpan);
  const problem = el('p', { class: 'problem', role: 'alert', hidden: true });
  function show() {
    whenOpen.hidden = !one.open;
    breakSpan.hidden = !one.rests;
    problem.hidden = true;
  }
  show();

  const chips = dayNames.map(({ short, long }, other) => {
    if (other === weekday) return null;
    const node = el('button', { type: 'button', 'aria-label': long, 'aria-pressed': String(one.also.includes(other)), onclick: () => {
      const on = !one.also.includes(other);
      set('also', on ? [...one.also, other] : one.also.filter((day) => day !== other));
      node.setAttribute('aria-pressed', String(on));
    } }, short);
    return node;
  });

  function save() {
    const chosen = [weekday, ...one.also].sort((a, b) => a - b);
    const week = withHours(data.settings.week, chosen, hoursToKeep(one));
    const wrong = dayProblem(one, data.settings.tidyMinutes) ?? (week.some((day) => day.open) ? null : 'allClosed');
    if (wrong) {
      problem.textContent = wrong === 'hours' ? problems.hours : words.dayProblems[wrong];
      problem.hidden = false;
      return;
    }
    closed = true;
    sheet.close();
    const undo = app.setKitchen({ settings: { ...data.settings, week, isExample: false } });
    toast(words.hoursSaved(chosen.map((day) => dayNames[day][chosen.length > 1 ? 'short' : 'long']).join(', ')), { label: common.undo, run: undo });
  }

  const sheet = openSheet(words.hoursOf(dayNames[weekday].long), el('form', { novalidate: true, onsubmit: (event) => { event.preventDefault(); save(); } },
    tick('open', words.works(dayNames[weekday].long)), whenOpen,
    el('div', { role: 'group', 'aria-label': words.alsoFor }, el('p', { class: 'small-title' }, words.alsoFor), el('div', { class: 'choices' }, chips.filter(Boolean))),
    problem,
    el('div', { class: 'actions save-actions' }, el('button', { type: 'submit', class: 'main' }, orderForm.save))), common.close, {
    stays: true,
    onclose() {
      if (!closed && touched) toast(words.hoursUnsaved, { label: orderForm.openAgain, run: () => dayEditor(app, weekday, { draft: one }) });
    },
  });
}
