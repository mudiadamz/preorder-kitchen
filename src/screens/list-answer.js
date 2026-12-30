// "Muat semua?" above the cards of a pasted list. Asks by itself, again only when something changed that the kitchen
// notices, and puts the word for each order on its card without drawing the cards anew.
import { dayAndClock } from '../dates.js';
import { button, el } from '../dom.js';
import { stateFor } from '../progress.js';
import { common, fit as fitWords, paste, problems } from '../words.js';
import { sideNotes } from './answer-lines.js';
import { labelOf } from './labels.js';

const words = paste.fit;
const WAIT = 250; // ms after a change
const MOST_NAMES = 6;

/** onanswer: the buttons under the cards depend on the answer. onfirst(id): this order goes to the top of the list. */
export function listAnswer(app, { onanswer, onfirst }) {
  const { data, clock, desk } = app;
  const node = el('section', { class: 'answer small', 'aria-live': 'polite', hidden: true });
  const marks = new Map(); // order id -> its place on the card
  let asked = '';
  let list = [];
  let found = null;
  let failed = false;
  let timer;

  /** The orders that can be saved now, from the top down. */
  function ask(orders) {
    list = orders;
    const question = JSON.stringify(orders.map(({ id, pickDate, pickMinute, status, holdsSlot, items }) =>
      [id, pickDate, pickMinute, status, holdsSlot, items.map(({ menuId, variantId, units }) => [menuId, variantId, units])]));
    if (question === asked) return found && draw(); // a name may have been written
    stop();
    asked = question;
    draw();
    if (orders.length) timer = setTimeout(askNow, WAIT);
  }

  function askNow() {
    const kitchen = { settings: data.settings, tools: data.tools, menus: data.menus };
    desk.ask('list', { data: kitchen, state: stateFor(data, clock.now(), list), orders: structuredClone(list) }, {
      answer(result) {
        found = result;
        draw();
        onanswer();
      },
      failed() {
        failed = true;
        draw();
        onanswer();
      },
    });
  }

  /** What was answered no longer holds: orders were saved, or the sheet closes. */
  function stop() {
    clearTimeout(timer);
    desk.forget('list');
    asked = '';
    found = null;
    failed = false;
  }

  const wordFor = (id) => ['fits', 'tight', 'no'].find((say) => found?.[say].includes(id));

  function draw() {
    node.hidden = !list.length;
    if (found || failed) node.removeAttribute('aria-busy');
    else node.setAttribute('aria-busy', 'true');
    node.className = `answer small ${found ? colour() : ''}`;
    node.replaceChildren(el('h3', {}, words.title), ...lines().map((text) => el('p', {}, text)));
    for (const [id, mark] of marks) drawMark(id, mark);
  }

  const colour = () => (found.say !== 'some' ? found.say : found.fits.length ? 'tight' : 'no');

  function lines() {
    if (failed) return [problems.failed];
    if (!found) return [fitWords.loading];
    const { say, fits, tight, no, keep } = found;
    const count = fits.length + tight.length + no.length;
    const now = clock.now();
    const notes = sideNotes(app, { ...found, kitchenStartsAt: keep.kitchenStartsAt }).map(({ text }) => text);
    if (!count) return [words.takesNoTime, ...notes];
    if (say !== 'some') {
      const start = keep.startsAt - now <= 10 ? fitWords.startNow : fitWords.startBy(dayAndClock(keep.startsAt, now));
      return [say === 'fits' ? words.all(count) : words.allTight(count), `${start} ${say === 'fits' ? fitWords.roomy : fitWords.tightWhy}`, ...notes];
    }
    return [
      words.some(fits.length, count),
      tight.length > 0 && words.tight(namesOf(tight)),
      found.keepAll.squeezed.length > 0 && words.squeezed(shortened(found.keepAll.squeezed.map((id) => data.orders.find((order) => order.id === id)).filter(Boolean).map(labelOf))),
      no.length > 0 && count > 1 && words.no(namesOf(no)),
      count > 1 ? words.helpMany : words.help,
      ...notes,
    ].filter(Boolean);
  }

  const namesOf = (ids) => shortened(ids.map((id) => list.find((order) => order.id === id)).map((order) => order.buyer || paste.noName));

  function shortened(names) {
    return (names.length > MOST_NAMES ? [...names.slice(0, MOST_NAMES - 1), words.more(names.length - MOST_NAMES + 1)] : names).join(', ');
  }

  function drawMark(id, mark) {
    const say = wordFor(id);
    const goesFirst = say && say !== 'fits' && found.say === 'some' && list[0].id !== id;
    mark.replaceChildren(...[
      say && el('span', { class: `say ${say}` }, words.say[say]),
      goesFirst && button(words.first, () => onfirst(id), 'link'),
    ].filter(Boolean));
  }

  return {
    node,
    ask,
    stop,
    /** The cards are drawn anew: the old places are gone. */
    clearMarks: () => marks.clear(),
    markFor(id) {
      const mark = el('p', { class: 'mark' });
      marks.set(id, mark);
      drawMark(id, mark);
      return mark;
    },
    get found() { return found; },
    get failed() { return failed; },
    /** The others on the list that have a place: the form of one card counts them too. */
    beside: (id) => (found ? list.filter((order) => order.id !== id && found.fits.includes(order.id)).map((order) => ({ ...order, slack: found.keep.slack })) : []),
  };
}
