// Dates that are not like the others: the page in the kitchen, and the form that every date opens.
import { clockText, dayFromDate, dayOf, duration, shortDate } from '../dates.js';
import { button, dateOptions, el, numberLine, openSheet, timeSelect, toast } from '../dom.js';
import { openKitchen, withDays } from '../kitchen.js';
import { HORIZON_DAYS } from '../planner.js';
import { LONGEST, daysWith, daysWithout, draftOf, draftProblem, movedTo, rangeText, specialDays, specialText, writtenOver } from '../special-days.js';
import { common, fit as fitWords, kitchen as kitchenWords, menus as menuWords, orderForm, problems, specialDays as words } from '../words.js';

/** These records from now on, with a way back. What they do to the orders is told above the screen (change-notice.js). */
export function keepDays(app, days, said) {
  const { data } = app;
  const before = data.settings.days;
  const keep = (records) => app.setKitchen({ settings: { ...data.settings, days: records } });
  keep(days);
  toast(said, { label: common.undo, run: () => keep(before) }); // the dates alone: what else she changed since then stays
}

/** A suggestion of longer hours (see advice.js): "Kerja sampai 18.00" */
export function longerText({ days, extra }) {
  const ends = new Set(Object.values(days).map(({ end }) => end));
  return ends.size === 1 ? fitWords.workUntil(clockText([...ends][0])) : fitWords.overtime(duration(extra));
}

/** Those hours from now on, on those dates alone. */
export function workLonger(app, changes) {
  const dates = Object.keys(changes).sort().map((date) => shortDate(dayFromDate(date))).join(', ');
  keepDays(app, withDays(openKitchen(app.data), changes).settings.days, kitchenWords.overtimeSet(dates));
}

export function specialDaysPage(app) {
  const { data, clock } = app;
  const list = el('ul', { class: 'orders' });
  const none = el('p', { class: 'quiet-text' }, words.none);
  const node = el('div', { class: 'special-days' },
    el('p', {}, el('a', { class: 'back', href: '#kitchen' }, menuWords.back)),
    el('h2', {}, words.title),
    none, list,
    el('div', { class: 'actions save-actions' }, button(words.add, add, 'main')));

  /** From tomorrow, the first date that is still like the others. */
  function add() {
    let day = dayOf(clock.now()) + 1;
    while (specialText(data.settings, day)) day++;
    specialDayEditor(app, { from: day });
  }

  function refresh() {
    const groups = specialDays(data.settings, dayOf(clock.now()));
    none.hidden = groups.length > 0;
    list.replaceChildren(...groups.map((group) => el('li', { 'data-id': `from ${group.from}` }, el('button', { type: 'button', class: 'order', onclick: () => specialDayEditor(app, group) },
      el('strong', { class: 'who' }, rangeText(group)), el('span', { class: 'what' }, group.text)))));
  }
  return { node, refresh };
}

/** Under a date in a list: what is different about it, or the way to say so. */
export function dayLink(app, day) {
  if (day - dayOf(app.clock.now()) >= HORIZON_DAYS) return null;
  const text = specialText(app.data.settings, day);
  const node = button(text ? words.isSpecial(text) : words.ask, () => specialDayEditor(app, { from: day }), 'link');
  node.setAttribute('data-id', `day ${day}`);
  node.setAttribute('aria-label', `${shortDate(day)}: ${node.textContent}`);
  return node;
}

/** from, to: the dates it is opened with; draft: what was filled in before the form was closed. */
export function specialDayEditor(app, { from, to = from, draft }) {
  const { data, clock } = app;
  const today = dayOf(clock.now());
  const last = today + HORIZON_DAYS - 1;
  const isKept = specialDays(data.settings, from).some((group) => group.from <= to);
  const old = isKept ? { from, to } : null;
  const usual = data.settings.people;
  let one = draft ?? draftOf(data.settings, { from, to });
  let touched = Boolean(draft);
  let done = false; // on purpose

  const set = (fields) => {
    one = { ...one, ...fields };
    touched = true;
    show();
  };

  // ---- which dates
  const fromSelect = el('select', { 'aria-label': words.date, onchange: () => {
    set(movedTo(one, data.settings, Number(fromSelect.value)));
    if (one.to > last) set({ to: last });
    drawTo();
    drawHours();
  } }, dateOptions(today, one.from));
  const toSelect = el('select', { 'aria-label': words.until, onchange: () => set({ to: Number(toSelect.value) }) });
  function drawTo() {
    const days = Array.from({ length: Math.min(LONGEST, last - one.from + 1) }, (_, ahead) => one.from + ahead);
    toSelect.replaceChildren(...days.map((day) => el('option', { value: String(day), selected: day === one.to }, day === one.from ? words.onlyThat : shortDate(day))));
  }

  // ---- what is different
  const tick = (field, label, extra = {}) => el('label', { class: 'tick' },
    el('input', { type: 'checkbox', checked: one[field], onchange: (event) => set({ [field]: event.target.checked, ...extra }) }), el('span', {}, label));
  const times = (label, [start, end], onstart, onend) => el('span', { class: 'value', role: 'group', 'aria-label': label },
    timeSelect({ value: start, label, onchange: onstart }),
    el('span', {}, kitchenWords.until),
    timeSelect({ value: end, label: `${label} ${kitchenWords.until}`, onchange: onend }));

  const hoursBox = el('div', { class: 'line hours' });
  const hoursTick = tick('hasHours', words.hours, { hoursTouched: true });
  function drawHours() {
    hoursTick.querySelector('input').checked = one.hasHours;
    hoursBox.replaceChildren(times(words.hours, [one.start, one.end],
      (start) => set({ start, hoursTouched: true }), (end) => set({ end, hoursTouched: true })));
  }

  const trips = el('div');
  function drawTrips() {
    const change = (index, trip) => set({ away: one.away.with(index, trip) });
    trips.replaceChildren(
      ...one.away.map((trip, index) => el('div', { class: 'line hours trip' },
        times(words.away, trip, (start) => change(index, [start, one.away[index][1]]), (end) => change(index, [one.away[index][0], end])),
        one.away.length > 1 && button(words.dropTrip, () => { set({ away: one.away.toSpliced(index, 1) }); drawTrips(); }, 'link'))),
      button(words.anotherTrip, () => { set({ away: [...one.away, [780, 900]] }); drawTrips(); }, 'link'),
      el('p', { class: 'quiet-text' }, words.awayMeans));
  }

  // Alone she is helped; where two always work, it can also be one less.
  const alone = usual === 1;
  const people = numberLine({
    label: alone ? words.helpers : words.workers, value: alone ? one.people - 1 : one.people, unit: kitchenWords.person, high: alone ? 3 : 6,
    onvalue: (value) => set({ people: value === null ? null : alone ? value + 1 : value }),
  });

  const whenOpen = el('div', {},
    hoursTick, hoursBox,
    tick('isAway', words.away), trips,
    tick('hasPeople', alone ? words.isHelped : words.otherPeople), people);

  const note = el('p', { class: 'quiet-text' });
  const over = el('p', { class: 'quiet-text' });
  const problem = el('p', { class: 'problem', role: 'alert', hidden: true });

  function show() {
    whenOpen.hidden = one.closed;
    hoursBox.hidden = !one.hasHours;
    trips.hidden = !one.isAway;
    people.hidden = !one.hasPeople;
    note.textContent = words.onlyFor(one.to - one.from + 1);
    const others = writtenOver(data.settings, one, old);
    over.hidden = !others.length;
    over.textContent = others.length ? words.replaces(others.map((group) => `${rangeText(group)} (${group.text})`).join(', ')) : '';
    problem.hidden = true;
  }
  drawTo();
  drawHours();
  drawTrips();
  show();

  function finish(days, said) {
    done = true;
    sheet.close();
    keepDays(app, days, said);
  }

  function save() {
    const wrong = draftProblem(one, data.settings, old);
    if (wrong) {
      problem.textContent = wrong === 'hours' ? problems.hours : words.problems[wrong];
      problem.hidden = false;
      return;
    }
    const days = daysWith(data.settings, one, old);
    const said = Object.keys(days).length ? specialText({ ...data.settings, days }, firstChanged(days)) : '';
    finish(days, words.saved(rangeText(one), said));
  }

  /** The first date of the draft that has a record: in a row, a closed weekday has none. */
  function firstChanged(days) {
    for (let day = one.from; day < one.to; day++) if (specialText({ ...data.settings, days }, day)) return day;
    return one.to;
  }

  const sheet = openSheet(isKept ? words.titleOf(rangeText({ from, to })) : words.addTitle, el('form', { novalidate: true, onsubmit: (event) => { event.preventDefault(); save(); } },
    el('div', { class: 'line' }, el('span', {}, words.date), el('span', { class: 'value' }, fromSelect)),
    el('div', { class: 'line' }, el('span', {}, words.until), el('span', { class: 'value' }, toSelect)),
    tick('closed', words.off), whenOpen, note, over, problem,
    el('div', { class: 'actions save-actions' },
      el('button', { type: 'submit', class: 'main' }, orderForm.save),
      isKept && button(words.remove, () => finish(daysWithout(data.settings, old), words.removed(rangeText(old)))))), common.close, {
    stays: true,
    onclose() {
      if (!done && touched) toast(words.unsaved, { label: orderForm.openAgain, run: () => specialDayEditor(app, { from, to, draft: one }) });
    },
  });
}
