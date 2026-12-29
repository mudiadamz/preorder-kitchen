// "Masih muat" under a date of the calendar: what can still be ordered for it, and the text for her WhatsApp status.
import { byMenu, groupText } from '../choices.js';
import { clockText, dateOfDay, shortDate } from '../dates.js';
import { button, el, toast } from '../dom.js';
import { stateFor } from '../progress.js';
import { roomQuestions } from '../room.js';
import { roomStatus } from '../texts.js';
import { common, fit as fitWords, problems, room as words } from '../words.js';
import { shareSheet } from './share-sheet.js';

const FRESH = 5; // minutes; after that the hours that went by count

/** { node, refresh(day) }: day is null when nothing can be asked about the date on screen. */
export function roomBox(app) {
  const { data, clock, desk } = app;
  const node = el('section', { class: 'room', 'aria-live': 'polite' });
  let askedWith = null; // what the answer on screen was made from

  function refresh(day) {
    node.hidden = day === null;
    if (day === null || app.isPlanning()) { // the calendar says that a schedule is being made; it asks again after that
      forget();
      node.replaceChildren();
      return;
    }
    const now = clock.now();
    const { settings, tools, menus, orders, plan } = data;
    const made = [day, Math.floor(now / FRESH), settings, settings.usualPickMinute, tools, menus, orders, plan];
    if (askedWith?.every((one, index) => one === made[index])) return;
    forget();
    askedWith = made;
    ask(day, now);
  }

  function forget() {
    askedWith = null;
    desk.forget('room');
  }

  function ask(day, now) {
    const questions = roomQuestions(data, day, now);
    node.hidden = !questions.orders.length && !questions.problem;
    if (!questions.orders.length) {
      node.removeAttribute('aria-busy');
      node.replaceChildren(...(questions.problem === 'past' ? [el('p', { class: 'quiet-text' }, words.past(clockText(data.settings.usualPickMinute)))] : []));
      return;
    }
    const found = [];
    const { settings, tools, menus } = data;
    node.setAttribute('aria-busy', 'true');
    draw(day, questions.orders, found);
    desk.ask('room', { data: { settings, tools, menus }, state: stateFor(data, now), orders: questions.orders }, {
      room(one) {
        if (one.units) found.push(one);
        draw(day, questions.orders, found);
      },
      done(reason) {
        node.removeAttribute('aria-busy');
        draw(day, questions.orders, found, { reason });
      },
      failed() {
        askedWith = null;
        node.removeAttribute('aria-busy');
        node.replaceChildren(el('p', {}, problems.failed));
      },
    });
  }

  /** end: when all is known; { reason } says why there is nothing. */
  function draw(day, orders, found, end) {
    const date = shortDate(day);
    const menuOf = ({ index }) => data.menus.find((menu) => menu.id === orders[index].items[0].menuId);
    const amounts = found.map((one) => groupText(byMenu([{ ...orders[one.index].items[0], units: one.units }])[0], menuOf(one).unit));
    if (end && !found.length) {
      node.replaceChildren(el('p', {}, ['time', 'closed'].includes(end.reason) ? words.tooLate(date) : words.full(date)));
      return;
    }
    const more = found.filter((one) => one.isMost).map((one) => menuOf(one).name).join(', ');
    const isExample = data.settings.isExample || found.some((one) => menuOf(one).isExample);
    node.replaceChildren(...[
      found.length > 0 && el('p', {}, words.fits(date, amounts), end ? '.' : ' ...'),
      !end && el('p', { class: 'quiet-text' }, found.length ? words.lookingOn : fitWords.loading),
      end && el('p', { class: 'quiet-text' }, [words.pickup(clockText(data.settings.usualPickMinute)), more && words.maybeMore(more)].filter(Boolean).join(' ')),
      end && el('div', { class: 'actions' }, button(words.copy, () => copy(roomStatus({ pickDate: dateOfDay(day), amounts })))),
      end && isExample && el('p', { class: 'quiet-text' }, fitWords.replyFromExample),
    ].filter(Boolean));
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast(common.copied);
    } catch {
      shareSheet(words.copy, text);
    }
  }

  return { node, refresh };
}
