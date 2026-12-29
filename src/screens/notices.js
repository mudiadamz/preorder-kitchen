// The one line above every screen: about the phone, not about an order. Only the most urgent one is shown.
import { button, el } from '../dom.js';
import { common } from '../words.js';

const URGENT_FIRST = ['changed', 'kept', 'newer', 'install'];
const WARNS = ['changed', 'kept'];

export function noticeLine(root) {
  const notices = new Map();

  function draw() {
    const name = URGENT_FIRST.find((one) => notices.has(one));
    if (!name) return root.replaceChildren();
    const { text, action, onclose } = notices.get(name);
    root.replaceChildren(el('div', { class: `note${WARNS.includes(name) ? ' warns' : ''}` },
      el('p', {}, text),
      action && button(action.label, action.run, 'link'),
      onclose && el('button', { type: 'button', class: 'drop', 'aria-label': common.close, onclick: onclose }, '×')));
  }

  return {
    /** notice: { text, action: { label, run }, onclose }, or nothing to take it away. */
    set(name, notice) {
      if (notice) notices.set(name, notice);
      else if (!notices.delete(name)) return;
      draw();
    },
  };
}
