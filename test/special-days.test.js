import assert from 'node:assert/strict';
import test from 'node:test';
import { answer, problemWith, rearrange } from '../src/answer.js';
import { advising } from '../src/advice.js';
import { backupOf, readBackup } from '../src/backup.js';
import { DAY, dateOfDay, dayOf } from '../src/dates.js';
import { effectOf } from '../src/effects.js';
import { exampleKitchen } from '../src/examples.js';
import { openKitchen, withDays } from '../src/kitchen.js';
import { SAFE } from '../src/planner.js';
import { planRecord, stateFor } from '../src/progress.js';
import { changeLines } from '../src/screens/change-notice.js';
import { daysWith, daysWithout, draftOf, draftProblem, movedTo, rangeText, specialDays, specialSummary, specialText, writtenOver } from '../src/special-days.js';
import { emptyStores } from '../src/store.js';
import { MON8, WED16, at, dateAt, kitchen, order, problemsOf, said } from './helpers.js';

const TODAY = dayOf(MON8);
const settings = (more = {}) => ({ ...exampleKitchen().settings, ...more });
/** The draft of a date with these fields changed; day 1 is Tuesday 29 December. */
const draft = (kept, day, fields, last = day) => ({ ...draftOf(kept, { from: TODAY + day, to: TODAY + last }), ...fields });
const sundayOff = () => settings({ week: settings().week.map((day, weekday) => ({ ...day, open: weekday !== 6 })) });
const ask = (kept, units, menu, pickup, now = MON8) => {
  const where = kitchen({ settings: kept });
  return { where, got: answer(where, { orders: [], now, begun: [], saved: [] }, order([[menu, units]], pickup)) };
};

test('a record holds only what differs from the week', () => {
  const kept = settings();
  assert.deepEqual(daysWith(kept, draft(kept, 1, { closed: true, isAway: true })), { [dateAt(1)]: { closed: true } });
  assert.deepEqual(daysWith(kept, draft(kept, 2, { hasHours: true, end: 1080 })), { [dateAt(2)]: { end: 1080 } });
  assert.deepEqual(daysWith(kept, draft(kept, 2, { isAway: true })), { [dateAt(2)]: { away: [[540, 720]] } });
  assert.deepEqual(daysWith(kept, draft(kept, 2, { hasPeople: true })), { [dateAt(2)]: { people: 2 } });
  assert.deepEqual(daysWith(kept, draft(kept, 2, { isAway: true, away: [[780, 840], [540, 660], [600, 720]] })), { [dateAt(2)]: { away: [[540, 720], [780, 840]] } });
});

test('in words: each kind, more than one at once, and who is there when two always work', () => {
  const text = (kept, fields) => specialText({ ...kept, days: daysWith(kept, draft(kept, 2, fields)) }, TODAY + 2);
  const one = settings();
  assert.equal(text(one, { closed: true }), 'libur');
  assert.equal(text(one, { hasHours: true, end: 1080 }), 'kerja 08.00-18.00');
  assert.equal(text(one, { hasHours: true, start: 720, isAway: true, away: [[840, 900], [780, 810]], hasPeople: true, people: 3 }), 'kerja 12.00-17.00, pergi 13.00-13.30 dan 14.00-15.00, dibantu 2 orang');
  const two = settings({ people: 2 });
  assert.equal(text(two, { hasPeople: true, people: 1 }), 'yang kerja 1 orang');
  assert.equal(text(two, { hasPeople: true, people: 3 }), 'dibantu 1 orang');
  assert.equal(specialText(one, TODAY), '');
});

test('dates in a row are one line; what is over is not in the list', () => {
  const kept = settings();
  kept.days = daysWith(kept, draft(kept, 3, { closed: true }, 8));
  kept.days = daysWith(kept, draft(kept, 1, { hasPeople: true }));
  assert.deepEqual(specialDays(kept, TODAY), [{ from: TODAY + 1, to: TODAY + 1, text: 'dibantu 1 orang' }, { from: TODAY + 3, to: TODAY + 8, text: 'libur' }]);
  assert.equal(rangeText(specialDays(kept, TODAY)[1]), 'Kam 31 Des sampai Sel 5 Jan');
  assert.deepEqual(specialDays(kept, TODAY + 7), [{ from: TODAY + 7, to: TODAY + 8, text: 'libur' }]);
  assert.equal(specialSummary(kept, TODAY), 'Sel 29 Des dibantu 1 orang, Kam 31 Des sampai Sel 5 Jan libur');
  assert.equal(specialSummary(kept, TODAY, 1), 'Sel 29 Des dibantu 1 orang, dan 1 lagi');
  assert.equal(specialSummary(settings(), TODAY), '');
});

test('a holiday made shorter, moved or taken away gives its dates back', () => {
  const kept = settings();
  kept.days = daysWith(kept, draft(kept, 10, { hasPeople: true }));
  const before = kept.days;
  kept.days = daysWith(kept, draft(kept, 3, { closed: true }, 8));
  const old = { from: TODAY + 3, to: TODAY + 8 };
  assert.deepEqual(Object.keys(daysWith(kept, draft(kept, 3, {}, 5), old)), [3, 4, 5, 10].map(dateAt));
  assert.deepEqual(Object.keys(daysWith(kept, draft(kept, 5, {}, 9), old)), [5, 6, 7, 8, 9, 10].map(dateAt));
  assert.deepEqual(daysWithout(kept, old), before);
});

test('what stood on a date already is named before it is written over', () => {
  const kept = settings();
  kept.days = daysWith(kept, draft(kept, 2, { hasHours: true, end: 1080 }, 4));
  assert.deepEqual(writtenOver(kept, draft(kept, 3, { closed: true })), [{ from: TODAY + 3, to: TODAY + 3, text: 'kerja 08.00-18.00' }]);
  assert.deepEqual(writtenOver(kept, draft(kept, 1, { closed: true }, 3)).map(rangeText), ['Rab 30 Des sampai Kam 31 Des']);
  assert.deepEqual(writtenOver(kept, draft(kept, 2, {}, 4), { from: TODAY + 2, to: TODAY + 4 }), []);
  assert.deepEqual(writtenOver(kept, draft(kept, 8, { closed: true })), []);
});

test('a weekday on which she is closed: opened by its date, left alone in a row', () => {
  const kept = sundayOff();
  const sunday = draft(kept, 6, {});
  assert.equal(sunday.hasHours, true, 'the form starts with hours: she is there to work');
  const days = daysWith(kept, sunday);
  assert.deepEqual(days, { [dateAt(6)]: { start: 480, end: 1020 } });
  assert.equal(draftProblem(sunday, kept), null);
  assert.equal(openKitchen({ settings: { ...kept, days }, tools: [], menus: [] }).hours(TODAY + 6).from, 480);
  assert.deepEqual(Object.keys(daysWith(kept, draft(kept, 5, { hasHours: true, end: 1200 }, 7))), [dateAt(5), dateAt(7)]);
  assert.equal(draftProblem(draft(kept, 6, { closed: true }), kept), 'same');
  assert.equal(draftProblem(draft(kept, 6, { hasHours: false, hasPeople: true }), kept), 'same');
  // A Sunday that was opened stays open when it is changed together with the Monday after it.
  const both = { ...kept, days: { [dateAt(6)]: { start: 480, end: 1200 }, [dateAt(7)]: { end: 1200 } } };
  assert.equal(specialDays(both, TODAY).length, 1);
  assert.deepEqual(daysWith(both, draft(both, 6, { end: 1140 }, 7), { from: TODAY + 6, to: TODAY + 7 }), { [dateAt(6)]: { start: 480, end: 1140 }, [dateAt(7)]: { end: 1140 } });
});

test('another date in the form: the length stays, untouched hours follow the weekday, her own stay', () => {
  const kept = sundayOff();
  kept.week[5] = { ...kept.week[5], end: 720 };
  const moved = movedTo(draft(kept, 1, { closed: true }, 3), kept, TODAY + 5);
  assert.deepEqual([moved.from, moved.to, moved.end, moved.closed], [TODAY + 5, TODAY + 7, 720, true]);
  assert.equal(movedTo(draft(kept, 1, {}), kept, TODAY + 6).hasHours, true);
  assert.equal(movedTo(draft(kept, 1, { hasHours: true, end: 1200, hoursTouched: true }), kept, TODAY + 5).end, 1200);
});

test('what cannot be kept says why', () => {
  const kept = settings();
  const why = (fields) => draftProblem(draft(kept, 2, fields), kept);
  assert.equal(why({}), 'choose');
  assert.equal(why({ hasHours: true }), 'same');
  assert.equal(why({ hasPeople: true, people: 1 }), 'same');
  assert.equal(why({ hasHours: true, end: 480 }), 'hours');
  assert.equal(why({ isAway: true, away: [[540, 720], [900, 840]] }), 'trip');
  assert.equal(why({ isAway: true, away: [[1080, 1200]] }), 'outside');
  assert.equal(why({ isAway: true, away: [[480, 1020]] }), 'nothing');
  assert.equal(why({ hasHours: true, start: 720, end: 810 }), 'nothing', 'the break and tidying up take it all');
  assert.equal(why({ hasPeople: true, people: null }), 'people');
  assert.equal(why({ isAway: true, away: [[480, 720]] }), null);
  assert.equal(why({ closed: true, end: 0 }), null, 'what is behind "libur" does not matter');
});

test('plan: closed on Tuesday, 4 brownies for Wednesday 10.00', () => {
  const kept = settings();
  kept.days = daysWith(kept, draft(kept, 1, { closed: true }));
  assert.deepEqual(ask(kept, 4, 'brownies', at(2, 10)).got.reason, { kind: 'closed' });
});

test('plan: away on Wednesday from 09.00 to 12.00, asked on Tuesday 13.00', () => {
  const kept = settings();
  const now = at(1, 13);
  kept.days = daysWith(kept, draft(kept, 2, { isAway: true }));
  assert.equal(ask(kept, 6, 'nastar', WED16, now).got.say, 'tight');
  const { where, got } = ask(kept, 10, 'nastar', WED16, now);
  assert.equal(got.say, 'no');
  const [first] = [...advising(where, { orders: [], now, begun: [], saved: [] }, order([['nastar', 10]], WED16))].filter(Boolean);
  assert.deepEqual(first, { kind: 'amount', units: 5, say: 'fits' });
  kept.days = daysWithout(kept, { from: TODAY + 2, to: TODAY + 2 });
  assert.equal(ask(kept, 10, 'nastar', WED16, now).got.say, 'fits');
});

test('plan: 40 nastar with one helper on Tuesday and Wednesday', () => {
  const kept = settings();
  kept.days = daysWith(kept, draft(kept, 1, { hasPeople: true }, 2));
  const { got } = ask(kept, 40, 'nastar', WED16);
  assert.equal(got.say, 'tight');
  assert.equal(said(got.startsAt), 'Sen 11.10');
});

test('overtime that was taken stands in the list, and can be changed there', () => {
  const kept = settings();
  const where = kitchen({ settings: kept });
  const wanted = order([['nastar', 40]], WED16);
  const hours = [...advising(where, { orders: [], now: MON8, begun: [], saved: [] }, wanted)].find((one) => one?.kind === 'hours');
  kept.days = withDays(where, hours.days).settings.days;
  const groups = specialDays(kept, TODAY);
  assert.ok(groups.length && groups.every(({ text }) => text === 'kerja 08.00-18.00'), JSON.stringify(groups));
  assert.equal(ask(kept, 40, 'nastar', WED16).got.say, hours.say);
  // Away on the same date: the longer hours stay.
  const [{ from }] = groups;
  const changed = daysWith(kept, { ...draftOf(kept, { from }), isAway: true }, { from, to: from });
  assert.deepEqual(changed[dateOfDay(from)], { end: 1080, away: [[540, 720]] });
});

test('a step longer than every weekday can be done on a date with longer hours', () => {
  const kept = settings();
  const menus = [{ ...exampleKitchen().menus[0], id: 'tier', name: 'Kue susun', prepPerTray: 480 }];
  const wanted = order([['tier', 1]], at(3, 16));
  assert.equal(problemWith(kitchen({ settings: kept, menus }), wanted, MON8).kind, 'longStep');
  kept.days = daysWith(kept, draft(kept, 2, { hasHours: true, start: 360, end: 1320 }));
  assert.equal(problemWith(kitchen({ settings: kept, menus }), wanted, MON8), null);
  assert.equal(problemWith(kitchen({ settings: kept, menus }), order([['tier', 1]], at(1, 16)), MON8).kind, 'longStep', 'too late to help');
});

// ---------------------------------------------------------------- what it does to the orders

test('plan: 12 nastar on Wednesday, then away from 09.00 to 12.00, said on Tuesday 09.00', () => {
  const now = at(1, 9);
  const withPlan = (data, moment) => {
    const { plan, squeezed } = rearrange(openKitchen(data), stateFor(data, moment));
    const orders = data.orders.map((one) => (squeezed.includes(one.id) ? { ...one, slack: 1 } : one));
    return { ...data, orders, plan: planRecord({ ...data, orders }, plan.loads, moment, () => `load-${Math.random()}`) };
  };
  const rina = order([['nastar', 12]], WED16, { buyer: 'Rina', status: 'confirmed', slack: SAFE });
  const before = withPlan({ ...exampleKitchen(), orders: [rina], plan: undefined }, MON8);
  const days = daysWith(before.settings, draft(before.settings, 2, { isAway: true }));
  const after = withPlan({ ...before, settings: { ...before.settings, days } }, now);
  const effect = effectOf({ ...before, slacks: before.orders.map(({ id, slack }) => [id, slack]) }, after, now);
  assert.equal(effect.part, 'dates');
  assert.deepEqual(changeLines(effect, after.orders, now), ['Rina masih muat, tapi mepet.', 'Mulainya maju: Sel 11.00 jadi Sel 09.20.']);
});

test('300 dates filled in at random: kept as said, planned by the rules, and back from a backup', () => {
  let seed = 7;
  const roll = (below) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * below); };
  let done = 0;
  const refused = new Set();
  while (done < 300) {
    const kept = roll(2) ? settings({ people: 1 + roll(2) }) : { ...sundayOff(), people: 1 + roll(2) };
    const from = roll(7);
    const half = (low, count) => low + 30 * roll(count);
    const one = draft(kept, from, {
      closed: !roll(6), hasHours: Boolean(roll(2)), start: half(300, 16), end: half(720, 24),
      isAway: Boolean(roll(2)), away: Array.from({ length: 1 + roll(3) }, () => { const start = half(420, 20); return [start, start + half(0, 8)]; }),
      hasPeople: Boolean(roll(2)), people: 1 + roll(4),
    }, from + roll(4));
    const problem = draftProblem(one, kept);
    if (problem) { refused.add(problem); continue; }
    done++;
    const changed = { ...kept, days: daysWith(kept, one) };
    const where = kitchen({ settings: changed });
    for (const [date, record] of Object.entries(changed.days)) {
      const day = [...Array(12).keys()].map((ahead) => TODAY + ahead).find((ahead) => dateOfDay(ahead) === date);
      const hours = where.hours(day);
      if (record.closed) { assert.equal(hours, null); continue; }
      if (one.hasHours) assert.deepEqual([hours.from, hours.end], [one.start, one.end]);
      if (one.hasPeople) assert.equal(hours.people, one.people);
      if (one.isAway) for (const [start, end] of one.away) assert.ok(hours.away.some(([a, b]) => a <= start && b >= end));
      assert.ok(specialText(changed, day));
      const again = draftOf(changed, { from: day });
      assert.deepEqual(daysWith(changed, again, { from: day, to: day }), changed.days, 'opened and saved untouched');
    }
    const wanted = [order([['nastar', 4 + roll(12)], ['brownies', 1 + roll(4)]], (TODAY + 3 + roll(4)) * DAY + 960, { slack: 1 })];
    const { plan } = rearrange(where, { orders: wanted, now: MON8, begun: [], saved: [] });
    if (!plan.failed.length) assert.deepEqual([...problemsOf(where, wanted, plan, MON8)], []);
    const stores = { ...emptyStores(), ...exampleKitchen(), settings: changed, orders: [] };
    assert.deepEqual(readBackup(JSON.stringify(backupOf(stores, MON8))).stores.settings.days, changed.days);
  }
  assert.deepEqual([...refused].sort(), ['choose', 'hours', 'nothing', 'outside', 'same', 'trip']);
});

test('a backup with a date that is none of ours is refused', () => {
  const stores = { ...emptyStores(), ...exampleKitchen(), orders: [] };
  stores.settings.days = { [dateAt(2)]: { people: 'dua' } };
  assert.equal(readBackup(JSON.stringify(backupOf(stores, MON8))).problem, 'broken');
});
