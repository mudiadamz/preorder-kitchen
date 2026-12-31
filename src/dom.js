// Small helpers for building the page. Text goes in as text, never as HTML: names come from other people's chats.
import { clockText, shortDate } from './dates.js';
import { readRupiah, rupiah } from './money.js';
import { HORIZON_DAYS } from './planner.js';
import { fit, orderForm, problems } from './words.js';

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  if (tag === 'ul' || tag === 'ol') node.setAttribute('role', 'list'); // Safari does not call a list without bullets a list
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name === 'value' || name === 'selected' || name === 'disabled' || name === 'hidden') node[name] = value;
    else node.setAttribute(name, value !== true ? value : name.startsWith('aria-') ? 'true' : '');
  }
  node.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

export const button = (label, onclick, className = '') => el('button', { type: 'button', class: className, onclick }, label);

/** A line drawing beside words that say the same, so a screen reader skips it. */
export function icon(shape) {
  const make = (tag, props) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(props)) node.setAttribute(name, value);
    return node;
  };
  const svg = make('svg', { class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  svg.append(make('path', { d: shape }));
  return svg;
}

let ids = 0;
export const newId = (name) => `${name}-${++ids}`;

/** What is wrong with a field stands under it and is read out; no text: nothing is. An empty aria-invalid would mean "fine". */
export function sayWrong(input, problem, text) {
  if (problem.textContent !== text) problem.textContent = text; // the same again is not read out at every letter
  problem.hidden = !text;
  if (text) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
}

const placeOf = (node) => {
  const id = node.closest('[data-id]')?.getAttribute('data-id'); // what a row says may change with the tap
  const name = id ?? node.getAttribute('aria-label') ?? node.textContent;
  return name && `${node.tagName} ${name}`; // without a name there is no telling it from another
};

const likeIt = (root, place) => (place ? [...root.querySelectorAll('button, input, select, summary')].find((node) => !node.disabled && placeOf(node) === place) : undefined);

/** The title of a screen or a sheet, ready to take the focus. */
function titleOf(root) {
  const title = root?.querySelector('h1') ?? root?.querySelector('h2');
  title?.setAttribute('tabindex', '-1');
  return title;
}

/**
 * Draws a part of the page anew without throwing her back to its top: the focus goes to the same button or box as
 * before (in a row with data-id: the one of that row), or to what otherwise() gives when that is gone.
 */
export function keepingFocus(root, draw, otherwise) {
  const had = document.activeElement;
  const place = had && root.contains(had) ? placeOf(had) : null;
  draw();
  if (place === null || root.contains(document.activeElement)) return;
  (likeIt(root, place) ?? otherwise())?.focus({ preventScroll: true });
}

/** Where she goes on after an answer: the next question in this part of the page, or else the title of the screen (in a sheet: no tab). */
export const nextQuestion = (root, tab) => root.querySelector('.ask button') ?? titleOf(tab ? document.querySelector(`#${tab}`) : root);

/**
 * What had the focus is gone (a sheet closed, a message went): back to the same button of the sheet or screen that is
 * on top now, or to its title. A browser does this by itself only while that very button is still on the page.
 */
export function comeBackTo(place) {
  const at = document.activeElement;
  if (at && at !== document.body && !at.closest('#toast[hidden]')) return;
  const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? [...document.querySelector('main').children].find((one) => !one.hidden);
  (likeIt(root, place) ?? titleOf(root))?.focus({ preventScroll: true });
}

/** A question with its answers. A screen reader says the question on the way to them: "Udah" alone tells nothing. */
export function question(text, ...answers) {
  const id = newId('question');
  return el('div', { class: 'ask', role: 'group', 'aria-labelledby': id }, el('p', { id }, text), el('div', { class: 'actions' }, answers));
}

/**
 * A line with a whole number in it: "Oven muat [2] loyang". onvalue gets the number, or null while it cannot be used;
 * then the reason stands under the field. optional: it may stay empty, onvalue gets undefined.
 */
export function numberLine({ label, value, unit = '', low = 1, high = 999, hint, placeholder, optional = false, onvalue }) {
  const id = newId('number');
  const problem = el('p', { class: 'problem', id: `${id}-problem`, role: 'alert', hidden: true });
  const input = el('input', { id, class: 'number', inputmode: 'numeric', autocomplete: 'off', placeholder, value: String(value), 'aria-describedby': `${id}-problem` });
  input.addEventListener('focus', () => input.select());
  input.addEventListener('input', () => {
    const text = input.value.trim();
    const isLeft = optional && !text;
    const number = /^\d+$/.test(text) ? Number(text) : null;
    const wrong = isLeft ? '' : number === null ? problems.number : number < low || number > high ? problems.range(low, high) : '';
    sayWrong(input, problem, wrong);
    onvalue(isLeft ? undefined : wrong ? null : number);
  });
  const line = el('div', { class: 'line' },
    el('label', { for: id }, label, hint && el('small', {}, hint)),
    el('span', { class: 'value' }, input, unit && el('span', { class: 'unit' }, unit)),
    problem);
  line.input = input;
  return line;
}

/** A line for money: "75.000", "75rb" and "75000" are the same, empty is nothing. onvalue gets null for what is no amount. */
export function moneyLine({ label, value, onvalue }) {
  const id = newId('money');
  const problem = el('p', { class: 'problem', id: `${id}-problem`, role: 'alert', hidden: true });
  const shownAs = (amount) => (amount ? rupiah(amount).replace('Rp', '') : '');
  const input = el('input', { id, class: 'money', inputmode: 'numeric', autocomplete: 'off', placeholder: '0', value: shownAs(value), 'aria-describedby': `${id}-problem` });
  input.addEventListener('focus', () => input.select());
  const read = () => (input.value.trim() ? readRupiah(input.value) : 0);
  input.addEventListener('input', () => {
    const amount = read();
    sayWrong(input, problem, amount === null ? orderForm.money : '');
    onvalue(amount);
  });
  input.addEventListener('blur', () => { if (read() !== null) input.value = shownAs(read()); });
  return el('div', { class: 'line' }, el('label', { for: id }, label), el('span', { class: 'value' }, el('span', {}, 'Rp'), input), problem);
}

/** Options for the days that can be planned; `chosen` stays in the list when it is over already. */
export function dateOptions(today, chosen, empty) {
  const days = Array.from({ length: HORIZON_DAYS }, (_, ahead) => today + ahead);
  if (chosen !== null && chosen < today) days.unshift(chosen);
  return [
    ...(empty ? [el('option', { value: '', selected: chosen === null }, empty)] : []),
    ...days.map((day) => el('option', { value: String(day), selected: day === chosen }, day === today ? fit.today : shortDate(day))),
  ];
}

/** Times as "16.00" in every half hour; a time in between that was kept stays in the list. */
export function timeSelect({ value, label, id, onchange }) {
  const times = new Set(Array.from({ length: 48 }, (_, half) => half * 30));
  times.add(value);
  return el('select', { id, 'aria-label': label, class: 'time', onchange: (event) => onchange(Number(event.target.value)) },
    [...times].sort((a, b) => a - b).map((minute) => el('option', { value: String(minute), selected: minute === value }, clockText(minute))));
}

/** A sheet from the bottom; the back gesture and Escape close it. stays: a tap beside it does not, something is being written. */
export function openSheet(title, content, closeLabel, { stays = false, onclose } = {}) {
  const id = newId('sheet');
  const from = document.activeElement;
  const place = from && from !== document.body ? placeOf(from) : null; // none: she did not come by a button that has the focus
  const sheet = el('dialog', { class: 'sheet', 'aria-labelledby': id },
    el('header', {}, el('h2', { id }, title), button(closeLabel, () => sheet.close(), 'quiet')),
    content);
  if (!stays) sheet.addEventListener('click', (event) => event.target === sheet && sheet.close());
  sheet.addEventListener('close', () => {
    sheet.remove();
    onclose?.();
    if (place !== null) comeBackTo(place);
  });
  document.body.append(sheet);
  sheet.showModal();
  return sheet;
}

let closing;
export function hideToast() {
  clearTimeout(closing);
  document.querySelector('#toast').hidden = true;
}

export const UNDO_TIME = 8000; // ms

/** One message at a time, for 8 seconds, with something to tap when it can be undone. It waits for who is on its button. */
export function toast(text, action) {
  const box = document.querySelector('#toast');
  clearTimeout(closing);
  const hide = () => { box.hidden = true; };
  const hideLater = () => {
    if (action && box.contains(document.activeElement)) closing = setTimeout(hideLater, 1000);
    else hide();
  };
  box.replaceChildren(el('span', {}, text), ...(action ? [button(action.label, () => { hide(); action.run(); comeBackTo(null); })] : []));
  box.hidden = false;
  closing = setTimeout(hideLater, action ? UNDO_TIME : 3000);
}
