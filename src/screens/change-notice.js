// Above every screen: what her change does to the orders she has, until she keeps it or takes it back.
import { dayAndClock } from '../dates.js';
import { button, el } from '../dom.js';
import { change as words, common, fit as fitWords } from '../words.js';
import { labelOf } from './labels.js';

const NAMED = 3; // orders that are called by name in a row

/** The lines for an effect (see effects.js); the first one is the worst. */
export function changeLines({ part, clashing, squeezed, solved, from, to }, orders, now) {
  const names = (ids) => {
    const all = ids.map((id) => labelOf(orders.find((order) => order.id === id)));
    return words.names(all.slice(0, NAMED), Math.max(0, all.length - NAMED));
  };
  const when = (moment) => dayAndClock(moment, now);
  const earlier = from !== null && to !== null && to < from;
  const start = from === null || to === null ? words.changed : from === to ? words.sameStart(when(to)) : words.newStart(when(from), when(to));
  const isPlain = !clashing.length && !squeezed.length && !solved.length;
  return [
    clashing.length > 0 && words.clashing(words.parts[part], clashing.length, names(clashing)),
    squeezed.length > 0 && words.squeezed(names(squeezed)),
    solved.length > 0 && words.solved(names(solved)),
    isPlain ? start : earlier && fitWords.movesUp(when(from), when(to)),
  ].filter(Boolean);
}

export function changeNotice(root, { data, clock }, { look, undo }) {
  const hide = () => root.replaceChildren();
  return {
    hide,
    show(effect) {
      const [first, ...more] = changeLines(effect, data.orders, clock.now());
      const isClash = effect.clashing.length > 0;
      root.replaceChildren(el('div', { class: isClash ? 'change no' : 'change' },
        el('p', {}, el('strong', {}, first)), more.map((line) => el('p', {}, line)),
        el('div', { class: 'change-actions' },
          isClash && button(fitWords.look, look, 'link'),
          button(common.undo, () => { hide(); undo(); }, 'link'),
          button(isClash ? words.leave : words.keep, hide, 'link'))));
    },
  };
}
