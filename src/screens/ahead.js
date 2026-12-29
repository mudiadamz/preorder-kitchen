// "Nyicil bikin" on S5: the offer under today, and what she put into today already, with the way out.
import { aheadToday, offerAhead } from '../ahead.js';
import { clockText, minuteOf, shortDate } from '../dates.js';
import { button, el, toast } from '../dom.js';
import { openKitchen } from '../kitchen.js';
import { ahead as words, common } from '../words.js';
import { labelOf } from './labels.js';

/** "8 Nastar dan 4 Kastengel" */
const makesText = (kitchen, makes) => words.listed(makes.map(({ menuId, units }) => (units ? `${units} ` : '') + kitchen.menu(menuId).name));

/** What these boxes say, to see whether the clock changed it. */
export function aheadKey(app, now) {
  if (app.isPlanning()) return '';
  const offer = offerAhead(app.data, now);
  return JSON.stringify([offer && [offer.day, offer.makes, offer.endsAt], aheadToday(app.data, now)]);
}

/** isEmpty: nothing is made today yet. */
export function aheadBoxes(app, { isEmpty }) {
  if (app.isPlanning()) return [];
  const { data, clock } = app;
  const now = clock.now();
  const kitchen = openKitchen(data);
  const offer = offerAhead(data, now);

  function accept() {
    const fresh = app.isPlanning() ? null : offerAhead(data, clock.now());
    if (!fresh || fresh.endsAt !== offer.endsAt) return app.redraw(); // the minute has gone by: she has not seen this one
    const undo = app.moveWork(fresh.loads);
    toast(words.added(makesText(kitchen, fresh.makes)), { label: common.undo, run: () => {
      undo();
      toast(words.takenOut);
    } });
  }

  const takeOut = (ids) => app.letGoOf(ids, (isStillToday) => toast(isStillToday ? words.noOtherPlace : words.takenOut));

  return [
    ...aheadToday(data, now).map(({ day, makes, ids }) => el('div', { class: 'ahead' },
      el('p', {}, words.inToday(makesText(kitchen, makes), shortDate(day))),
      button(words.takeOut, () => takeOut(ids), 'link'))),
    offer && el('div', { class: 'ahead' },
      el('p', {}, [
        isEmpty ? words.empty : words.someRoom,
        words.offer(makesText(kitchen, offer.makes), shortDate(offer.day)),
        words.ends(clockText(minuteOf(offer.endsAt))),
        offer.unpaid.length > 0 && words.unpaid(words.listed(offer.unpaid.map(labelOf))),
      ].filter(Boolean).join(' ')),
      button(words.add, accept)),
  ].filter(Boolean);
}
