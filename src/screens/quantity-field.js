// A field for an amount of an ingredient: "500", "0,5 kg" and "1 kg" are all fine.
import { el, newId } from '../dom.js';
import { isSpoons, numberText, readQuantity } from '../quantities.js';
import { ingredients as words } from '../words.js';

/**
 * { input, unit, problem, isEmpty() }. onvalue gets the amount in the base, undefined when the field is empty, or null
 * for what cannot be used; then the reason stands in `problem`. low: 0 when none is an answer too.
 */
export function quantityField({ value, base, label, low = 0.01, onvalue }) {
  const id = newId('quantity');
  const problem = el('p', { class: 'problem', id: `${id}-problem`, hidden: true });
  const input = el('input', { id, class: 'number', autocomplete: 'off', inputmode: base === 'piece' ? 'decimal' : 'text', 'aria-label': label, 'aria-describedby': `${id}-problem`, value: value === undefined || value === null ? '' : numberText(value) });
  input.addEventListener('focus', () => input.select());
  input.addEventListener('input', () => {
    const isEmpty = !input.value.trim();
    const amount = readQuantity(input.value, base);
    const wrong = !isEmpty && (amount === null || amount < low);
    problem.textContent = !wrong ? '' : base === 'g' && isSpoons(input.value) ? words.spoons : words.cannotRead[base];
    problem.hidden = !wrong;
    input.toggleAttribute('aria-invalid', wrong);
    onvalue(isEmpty ? undefined : wrong ? null : amount);
  });
  // "1 kg" with "g" behind it would read wrong: once she is done it says 1.000.
  input.addEventListener('blur', () => {
    const amount = readQuantity(input.value, base);
    if (amount !== null) input.value = numberText(amount);
  });
  return { input, problem, unit: words.units[base] && el('span', { class: 'unit' }, words.units[base]) };
}

/** The same as a line of a form, with its label before it. */
export function quantityLine({ label, hint, ...options }) {
  const { input, unit, problem } = quantityField(options);
  return el('div', { class: 'line' }, el('label', { for: input.id }, label, hint && el('small', {}, hint)), el('span', { class: 'value' }, input, unit), problem);
}
