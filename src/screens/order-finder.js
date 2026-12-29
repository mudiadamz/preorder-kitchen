// S2: finding an order by a word, or only those that want something. One node that stays: a list drawn anew must not take
// the field away while she types.
import { el, newId } from '../dom.js';
import { filterNames, findOrders } from '../recap.js';
import { finder as words } from '../words.js';

const MANY = 8; // up to here the list itself is quicker

export function orderFinder({ data }, onchange) {
  let query = '';
  let filter = null;
  const id = newId('find');
  const input = el('input', { id, type: 'search', autocomplete: 'off', enterkeyhint: 'search', maxlength: 60, placeholder: words.example, oninput: () => { query = input.value; onchange(); } });
  const choices = filterNames.map((name) => el('button', { type: 'button', 'aria-pressed': 'false', onclick: () => set(query, filter === name ? null : name) }, words.filters[name]));
  const count = el('span', { role: 'status' });
  const all = el('button', { type: 'button', class: 'link', onclick: () => { set('', null); input.focus(); } }, words.showAll);
  const result = el('p', { class: 'found', hidden: true }, count, ' ', all);
  const node = el('div', { class: 'finder', hidden: true },
    el('div', { class: 'field' }, el('label', { for: id }, words.label), input),
    el('div', { class: 'choices', role: 'group', 'aria-label': words.only }, choices),
    result);

  const isFinding = () => Boolean(query.trim() || filter);

  function set(nextQuery, nextFilter) {
    query = nextQuery;
    filter = nextFilter;
    if (input.value !== query) input.value = query;
    choices.forEach((choice, index) => choice.setAttribute('aria-pressed', String(filterNames[index] === filter)));
    onchange();
  }

  /** The orders she looks for, or null when she looks for none in particular. */
  function find(clashes) {
    node.hidden = data.orders.length <= MANY && !isFinding();
    result.hidden = !isFinding();
    if (!isFinding()) return null;
    const orders = findOrders(data.orders, { query, filter, clashes, menus: data.menus });
    const text = orders.length ? words.found(orders.length, data.orders.length) : words.none;
    if (count.textContent !== text) count.textContent = text; // said once, not at every drawing
    return orders;
  }

  return { node, find, isFinding, only: (name) => set('', name) };
}
