// "Harusnya udah beres": what is asked, and the schedule after "belum", step by step.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, rearrange } from '../src/answer.js';
import { DAY, dayOf } from '../src/dates.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { answerDough, askedNow, doughToAsk, outcomeOf, recount, stepsBehind } from '../src/late.js';
import { SAFE, activeOrders, startOf } from '../src/planner.js';
import { clashingOrders, isComplete, planRecord, stateFor } from '../src/progress.js';
import { behindText, doughText, outcomeLines } from '../src/screens/late.js';
import { partsOf, tick } from '../src/ticks.js';
import { MON8, WED16, at, dateAt, kitchen, order, problemsOf, said } from './helpers.js';

let ids = 0;
const newId = () => `load-${++ids}`;
const keep = (data, { plan, squeezed = [] }, now) => {
  const next = { ...data, orders: data.orders.map((one) => (squeezed.includes(one.id) ? { ...one, slack: 1 } : one)) };
  return { ...next, plan: planRecord(next, plan.loads, now, newId) };
};
/** Orders planned together, as the app keeps them. */
function planned(orders, { now = MON8, where = kitchen() } = {}) {
  const data = { ...where.data, plan: undefined, orders: orders.map((one) => ({ status: 'confirmed', slack: SAFE, buyer: one.id, ...one })) };
  return keep(data, rearrange(openKitchen(data), stateFor(data, now)), now);
}
const nastar = (units) => planned([order([['nastar', units]], WED16, { id: 'rina', buyer: 'Rina' })]);
const text = (data, now) => behindText(openKitchen(data), askedNow(data, now));

/** She says these steps are not made: the new data, proved. */
const notMade = (data, now, undone) => replanned(data, now, recount(data, now, new Set(undone)));
function replanned(data, now, { plan, state }) {
  const found = rearrange(openKitchen(data), state);
  const next = keep({ ...data, plan }, found, now);
  const inPlan = new Set(found.plan.loads);
  const fixed = [...state.begun, ...state.firm, ...state.saved].filter((load) => load.unfinished || inPlan.has(load));
  const proof = problemsOf(openKitchen(data), activeOrders(next.orders, now), found.plan, now, { begun: fixed });
  return { data: next, found, state, proof, say: found.clashes.length ? 'no' : found.squeezed.length ? 'tight' : 'fits' };
}
const onDay = (data, now) => data.plan.loads.filter((load) => dayOf(startOf(load)) === dayOf(now)).sort((a, b) => startOf(a) - startOf(b));

test('what should be ready is named by the steps that are over: packing is not, so nothing is called done', () => {
  const data = filled('case-a', MON8);
  assert.deepEqual(askedNow(data, MON8), []);
  assert.equal(text(data, at(2, 8)), 'siapin dan panggang 6 Nastar');
  assert.equal(text(data, at(2, 10, 5)), 'siapin dan panggang 6 Nastar, siapin 2 Nastar');
  assert.equal(text(data, at(1, 12)), 'siapin 2 Nastar');
  assert.deepEqual(askedNow(data, at(2, 16)), [], 'picked up: nobody waits for it any more');
});

test('asked once a day; the list stays open for what is late after that', () => {
  const data = filled('case-a', MON8);
  const told = (toldAt) => ({ ...data, plan: { ...data.plan, toldAt } });
  assert.deepEqual(askedNow(told(at(1, 17)), at(1, 18)), []);
  assert.deepEqual(askedNow(told(at(1, 17)), at(2, 8)), [], 'nothing new since');
  assert.equal(text(told(at(1, 17)), at(2, 9, 50)), 'siapin 2 Nastar');
  assert.deepEqual(askedNow(told(at(2, 8)), at(2, 10, 5)), []);
  const steps = stepsBehind(told(at(2, 8)), at(2, 10, 5)).filter((one) => dayOf(one.start) === dayOf(WED16));
  assert.deepEqual(steps.map(({ step, isOver }) => [step, isOver]), [['prep', true], ['tool', false], ['prep', false]]);
});

test('what she ticked is not asked, and a new schedule remembers that she was asked', () => {
  const data = filled('case-a', MON8);
  const parts = data.plan.loads.flatMap((load) => partsOf(load).filter(({ kind }) => kind === 'tool').map(({ start }) => ({ loadId: load.id, start })));
  const ticked = { ...data, plan: { ...data.plan, loads: tick(openKitchen(data), data.plan.loads, parts, at(2, 8), 'tap') } };
  assert.deepEqual(askedNow(ticked, at(2, 8)), []);
  assert.equal(planRecord({ ...data, plan: { ...data.plan, toldAt: 5 } }, data.plan.loads, MON8, newId).toldAt, 5);
  assert.ok(!('toldAt' in data.plan));
});

for (const units of [6, 8, 12, 16]) {
  test(`${units} Nastar, first dough made, oven late: 09.55 and 10.05 still in time without room to spare, 10.15 not`, () => {
    const data = nastar(units);
    const [first, second] = onDay(data, WED16);
    assert.equal(said(first.tool[0]), 'Rab 09.45');
    const say = (minute) => {
      const now = at(2, 0, minute);
      const late = notMade(data, now, [`${first.id}/tool`, `${second.id}/prep`]);
      assert.deepEqual(late.proof, [], said(now));
      return late.say;
    };
    assert.deepEqual([595, 605, 615].map(say), ['tight', 'tight', 'no']);
  });
}

test('10.05: the dough goes in at once, then 11.00 and 11.55, and the last jar is closed at 15.00', () => {
  const data = nastar(12);
  const now = at(2, 10, 5);
  const [first, second] = onDay(data, now);
  const { data: after } = notMade(data, now, [`${first.id}/tool`, `${second.id}/prep`]);
  const loads = onDay(after, now);
  assert.equal(loads[0].id, first.id);
  assert.deepEqual(loads[0].prep, first.prep);
  assert.deepEqual(loads.map((load) => said(load.tool[0])), ['Rab 10.05', 'Rab 11.00', 'Rab 11.55']);
  assert.equal(said(Math.max(...after.plan.loads.flatMap((load) => load.finish.map(([, end]) => end)))), 'Rab 15.00');
  assert.deepEqual([...clashingOrders(after, now)], []);
  assert.ok(isComplete(after) && after.plan.loads.every((load) => !load.unfinished));
  assert.equal(after.plan.toldAt, now);
});

test('making the dough again would be too late, and so is a second dough that is being made', () => {
  const data = nastar(12);
  const [first, second] = onDay(data, WED16);
  assert.equal(notMade(data, at(2, 9, 55), [`${first.id}/prep`, `${second.id}/prep`]).say, 'no');
  assert.equal(notMade(data, at(2, 10, 5), [`${first.id}/tool`]).say, 'no');
});

test('Tuesday not made at all: Rina is not in time, everything counts as still to do, and Thursday would do', () => {
  const data = filled('case-a', MON8);
  const now = at(2, 8);
  const all = stepsBehind(data, now).map(({ id }) => id);
  assert.equal(all.length, 6);
  const { found, data: after, proof } = notMade(data, now, all);
  assert.deepEqual([found.clashes, proof], [['case-a'], []]);
  assert.deepEqual([...clashingOrders(after, now)], ['case-a']);
  assert.ok(after.plan.loads.every((load) => startOf(load) >= now));
  const outcome = outcomeOf({ before: data.plan, undone: new Set(all), orders: after.orders, ...found });
  assert.deepEqual(outcomeLines(outcome, after.orders, now), ['Nggak keburu: Rina 16.00.']);
  const thursday = { ...after, orders: after.orders.map((one) => ({ ...one, pickDate: dateAt(3), slack: SAFE })) };
  assert.deepEqual(rearrange(openKitchen(thursday), stateFor(thursday, now)).clashes, []);
});

test('the baking that goes on is not touched, and dough she did not begin is planned anew', () => {
  const data = nastar(12);
  const now = at(2, 10);
  const [first, second] = onDay(data, now);
  const { data: after, proof } = notMade(data, now, [`${second.id}/prep`]);
  const same = after.plan.loads.find(({ id }) => id === first.id);
  assert.deepEqual([same.prep, same.tool, proof], [first.prep, first.tool, []]);
  assert.ok(!after.plan.loads.some(({ id }) => id === second.id));
});

test('dough whose rest has no place is kept: it is a clash today, and is used when the order moves', () => {
  const where = kitchen({ settings: { days: { [dateAt(1)]: { closed: true } } } });
  const data = planned([order([['brownies', 2]], at(0, 16), { id: 'dewi', buyer: 'Dewi' })], { where });
  const [load] = data.plan.loads;
  const now = load.tool[0] + 60;
  const { data: after, found, proof } = notMade(data, now, [`${load.id}/tool`]);
  assert.deepEqual([found.clashes, proof], [['dewi'], []]);
  const [kept] = after.plan.loads;
  assert.deepEqual([kept.id, kept.prep, kept.tool, kept.unfinished], [load.id, load.prep, null, true]);
  assert.deepEqual([...clashingOrders(after, now)], ['dewi']);

  const other = answer(openKitchen(after), stateFor(after, now), order([['nastar', 2]], at(5, 16)));
  assert.deepEqual([other.say, other.clashes], ['fits', ['dewi']], 'it does not turn other dates into a no');

  const later = { ...after, orders: after.orders.map((one) => ({ ...one, pickMinute: 1140 })) };
  const again = rearrange(openKitchen(later), stateFor(later, now));
  assert.deepEqual(again.clashes, []);
  assert.deepEqual(again.plan.loads.map(({ id, prep }) => [id, prep]), [[load.id, load.prep]]);
});

test('dough that has waited too long counts as not made, so nothing is promised too soon', () => {
  const data = nastar(4);
  const [first] = [...data.plan.loads].sort((a, b) => startOf(a) - startOf(b));
  const now = first.prep.at(-1)[1] + 125;
  const { state, plan } = recount(data, now, new Set([`${first.id}/tool`]));
  assert.ok(!plan.loads.some(({ id }) => id === first.id));
  assert.ok(!state.begun.some(({ id }) => id === first.id));
  assert.deepEqual(plan.oldDough.map(({ id, prep, tool }) => [id, prep, tool]), [[first.id, first.prep, null]], 'kept apart: she may still use it');
});

/** 4 Nastar for Thursday, baked on Wednesday: the first dough never went into the oven, and `waited` minutes have gone by. */
function withOldDough(waited) {
  const last = planned([order([['nastar', 4]], at(3, 16), { id: 'rina', buyer: 'Rina' })]);
  const dayBefore = ([start, end]) => [start - DAY, end - DAY];
  const data = { ...last, plan: { ...last.plan, loads: last.plan.loads.map((load) => ({ ...load, prep: load.prep.map(dayBefore), tool: dayBefore(load.tool) })) } };
  const [first] = [...data.plan.loads].sort((a, b) => startOf(a) - startOf(b));
  const now = first.prep.at(-1)[1] + waited;
  return { first, now, ...notMade(data, now, [`${first.id}/tool`]) };
}
const ovens = (data) => data.plan.loads.filter((load) => load.tool).length;

test('old dough is asked about: how long it waited, and until she answers it is made again', () => {
  const { data, now, first, proof } = withOldDough(140);
  assert.deepEqual(proof, []);
  const asked = doughToAsk(data, now);
  assert.equal(doughText(openKitchen(data), asked), 'Adonan Nastar ini udah nunggu 2 jam 20 menit, lebih lama dari 2 jam yang kamu isi.');
  assert.ok(ovens(data) === 2 && data.plan.loads.every((load) => load.id !== first.id), 'the same two loads');
  assert.ok(data.plan.loads.some((load) => startOf(load) >= now), 'one of them from the beginning');
  const fresh = withOldDough(120);
  assert.deepEqual(doughToAsk(fresh.data, fresh.now), [], 'two hours are fine: it is used and not asked about');
  assert.ok(fresh.data.plan.loads.some(({ id }) => id === fresh.first.id));
});

test('"Masih dipakai": the dough goes into the oven at once, and is not made a second time', () => {
  const { data, now, first } = withOldDough(140);
  const [dough] = doughToAsk(data, now);
  const { data: after, proof, say } = replanned(data, now, answerDough(data, now, dough, true));
  assert.deepEqual([proof, say], [[], 'fits']);
  const used = after.plan.loads.find(({ id }) => id === first.id);
  assert.deepEqual([used.prep, used.unfinished], [first.prep, undefined]);
  assert.ok(used.tool[0] >= now && used.tool[0] < now + 15, said(used.tool[0]));
  assert.equal(ovens(after), 2);
  assert.equal(after.plan.loads.reduce((sum, load) => sum + load.units, 0), 4);
  assert.deepEqual(doughToAsk(after, now), []);
  // The oven was late once more: what she said still holds, for as long as dough may wait.
  assert.ok(notMade(after, now + 60, [`${first.id}/tool`]).data.plan.loads.some(({ id }) => id === first.id));
  assert.equal(doughToAsk(notMade(after, now + 150, [`${first.id}/tool`]).data, now + 150).length, 1);
});

test('"Bikin lagi": the schedule stays as it was, she is not asked again, and the dough that is gone is remembered', () => {
  const { data, now, first } = withOldDough(140);
  const [dough] = doughToAsk(data, now);
  const { data: after, proof } = replanned(data, now, answerDough(data, now, dough, false));
  assert.deepEqual(proof, []);
  assert.deepEqual(after.plan.loads.map(({ prep, tool }) => [prep, tool]).sort(), data.plan.loads.map(({ prep, tool }) => [prep, tool]).sort());
  assert.deepEqual(doughToAsk(after, now), []);
  assert.deepEqual(after.plan.oldDough.map(({ id, thrownAt }) => [id, thrownAt]), [[first.id, now]]);
});

test('old dough is not asked about when other dough was begun for it, its order is gone, its menu is gone, or a day later', () => {
  const { data, now, first } = withOldDough(140);
  const ticked = { ...data, plan: { ...data.plan, loads: tick(openKitchen(data), data.plan.loads, data.plan.loads.map((load) => ({ loadId: load.id, start: startOf(load) })), now, 'tap') } };
  assert.deepEqual(doughToAsk(ticked, now), []);
  assert.deepEqual(doughToAsk({ ...data, orders: [] }, now), []);
  assert.deepEqual(doughToAsk(data, now + DAY), [], 'the hour of the new dough has come');
  const unplanned = { ...data, plan: { ...data.plan, loads: [] } };
  const ready = first.prep.at(-1)[1];
  assert.deepEqual([ready + 1559, ready + 1560].map((when) => doughToAsk({ ...unplanned, orders: data.orders.map((one) => ({ ...one, pickDate: dateAt(6) })) }, when).length), [1, 0]);
  const without = { ...data, menus: data.menus.filter(({ id }) => id !== 'nastar'), orders: [], plan: { ...data.plan, loads: [] } };
  assert.deepEqual(doughToAsk(without, now), []);
});

test('two doughs of one menu: the hour says which one is meant', () => {
  const data = planned([order([['nastar', 4]], at(3, 16), { id: 'rina', buyer: 'Rina' })]);
  const loads = [...data.plan.loads].sort((a, b) => startOf(a) - startOf(b));
  const now = loads[1].prep.at(-1)[1] + 125;
  const { data: after } = notMade(data, now, loads.map(({ id }) => `${id}/tool`));
  const asked = doughToAsk(after, now);
  assert.deepEqual(asked.map(({ id }) => id), loads.map(({ id }) => id));
  assert.match(doughText(openKitchen(after), asked), /^Adonan Nastar yang jadi jam \d\d\.\d\d udah nunggu/);
  const { data: one } = replanned(after, now, answerDough(after, now, asked[0], true));
  assert.deepEqual(doughToAsk(one, now).map(({ id }) => id), [loads[1].id]);
});

test('dough that had no place and got old by the clock alone: asked, and it no longer stands in the schedule', () => {
  const where = kitchen({ settings: { days: { [dateAt(1)]: { closed: true } } } });
  const data = planned([order([['brownies', 2]], at(0, 16), { id: 'dewi', buyer: 'Dewi' })], { where });
  const [load] = data.plan.loads;
  const { data: stuck } = notMade(data, load.tool[0] + 60, [`${load.id}/tool`]);
  const later = load.prep.at(-1)[1] + 125;
  if (later >= at(0, 16)) return assert.fail('picked up by then');
  assert.deepEqual(doughToAsk(stuck, later).map(({ id }) => id), [load.id]);
  const again = keep(stuck, rearrange(openKitchen(stuck), stateFor(stuck, later)), later);
  assert.ok(!again.plan.loads.some(({ id }) => id === load.id));
  assert.deepEqual(again.plan.oldDough.map(({ id }) => id), [load.id]);
  assert.deepEqual(doughToAsk(again, later).map(({ id }) => id), [load.id]);
});

test('made by hand, and a package: only what is not made comes back', () => {
  const fried = planned([order([['risol', 20]], at(1, 16), { id: 'ana' })]);
  const batch = [...fried.plan.loads].sort((a, b) => startOf(a) - startOf(b))[0];
  const packing = batch.finish[0][0] + 5;
  const packed = notMade(fried, packing, [`${batch.id}/finish`]);
  assert.deepEqual([packed.proof, packed.data.plan.loads.find(({ id }) => id === batch.id).prep], [[], batch.prep]);

  const hampers = planned([order([['hampers', 6]], at(3, 16), { id: 'sari' })]);
  const pack = hampers.plan.loads.find((load) => load.pack);
  const late = notMade(hampers, pack.finish[0][0] + 5, [`${pack.id}/finish`]);
  assert.deepEqual(late.proof, []);
  if (!late.found.clashes.length) assert.equal(late.data.plan.loads.filter((load) => load.pack).reduce((sum, load) => sum + load.units, 0), 6);
});

test('cakes decorated over days: the day that did not happen comes back, the day before stays', () => {
  const slow = { ...kitchen().menu('birthday-cake'), id: 'slow', name: 'Kue hias', finishPerUnit: 90, earliestDaysBefore: 5 };
  const where = kitchen({ menus: [slow], tools: [{ id: 'oven', kind: 'oven', name: 'Oven', trays: 8, count: 1 }] });
  const cakes = planned([order([['slow', 8]], at(4, 16), { id: 'tuti' })], { where });
  const long = cakes.plan.loads.find((load) => load.sittings);
  assert.ok(long, 'decorated over days');
  const [day1, day2] = long.sittings;
  const now = long.finish.find(([from]) => dayOf(from) === day2.day)[0] + 30;
  const { data: after, proof } = notMade(cakes, now, [`${long.id}/finish/${day2.day}`]);
  assert.deepEqual(proof, []);
  const again = after.plan.loads.find(({ id }) => id === long.id);
  assert.deepEqual(again.sittings[0], day1);
  if (!again.unfinished) assert.equal(again.sittings.flatMap((sitting) => sitting.for).reduce((sum, { units }) => sum + units, 0), 8);
});

test('steps in words: by hand, steamed, a package, less than one whole unit, and many groups', () => {
  const where = kitchen();
  const one = (menuId, kind, units, trays = 1) => ({ id: `${menuId}/${kind}`, loadId: menuId, step: kind === 'pack' ? 'finish' : kind, menuId, toolId: where.menu(menuId).toolId ?? null, kind, units, trays });
  assert.equal(behindText(where, [one('risol', 'prep', 20)]), 'bikin 20 Risol frozen');
  assert.equal(behindText(where, [one('lapis', 'prep', 2), one('lapis', 'tool', 2), one('lapis', 'finish', 2)]), 'siapin, kukus dan kemas 2 Lapis');
  assert.match(behindText(where, [one('hampers', 'pack', 3)]), /^rakit 3 Hampers/);
  assert.equal(behindText(where, [one('nastar', 'prep', 0, 2)]), 'siapin 2 loyang Nastar');
  assert.match(behindText(where, ['nastar', 'kastengel', 'brownies', 'lapis', 'risol'].map((id) => one(id, 'prep', 1))), /, dan 2 lagi$/);
});

test('what came out: lost with day and hour, tight by name, or all in time', () => {
  const orders = [{ id: 'a', buyer: 'Rina', pickDate: dateAt(2), pickMinute: 960, slack: 1 }, { id: 'b', buyer: 'Dewi', pickDate: dateAt(3), pickMinute: 720, slack: 1 }];
  const now = at(2, 10);
  assert.deepEqual(outcomeLines({ lost: ['a', 'b'], tight: [] }, orders, now), ['Nggak keburu: Rina 16.00, Dewi Kam 12.00.']);
  assert.deepEqual(outcomeLines({ lost: [], tight: ['a'] }, orders, now), ['Rina tetap keburu, tapi mepet.']);
  assert.equal(outcomeLines({ lost: [], tight: [] }, orders, now).length, 1);
});

test('made-up weeks, 200 loads made in part: every new schedule holds, and what was made is not made again', () => {
  let state = 11;
  const roll = (sides) => (state = (state * 48271) % 2147483647) % sides;
  const menuIds = kitchen().data.menus.map((menu) => menu.id);
  const seen = { late: 0, fits: 0, tight: 0, no: 0, inPart: 0 };
  for (let round = 0; seen.inPart < 200; round++) {
    assert.ok(round < 1000, JSON.stringify(seen));
    let now = MON8;
    const where = kitchen({
      settings: { people: 1 + roll(2), days: roll(2) ? { [dateAt(2)]: { away: [[540, 660]] }, [dateAt(3)]: { people: 3 } } : {} },
      tools: [{ id: 'oven', kind: 'oven', name: 'Oven', trays: 1 + roll(4), count: 1 + roll(2) }],
    });
    let data = planned(Array.from({ length: 1 + roll(3) }, (_, index) => order(
      Array.from({ length: 1 + roll(2) }, () => [menuIds[roll(menuIds.length)], 1 + roll(6)]), (dayOf(now) + 1 + roll(5)) * DAY + (9 + roll(9)) * 60, { id: `o${round}-${index}` })), { where });
    if (clashingOrders(data, now).size) continue; // too full before anything is late
    for (let turn = 0; turn < 6; turn++) {
      now += 60 + roll(8) * 45 + roll(3) * 5;
      if (now % DAY > 1080) now = (dayOf(now) + 1) * DAY + 500 + roll(20) * 5;
      const steps = stepsBehind(data, now);
      if (!steps.length) continue;
      const recent = steps.filter(({ step, start }) => step !== 'prep' && start > now - 300); // dough or cakes that are there
      const from = recent.length && roll(5) ? recent : steps;
      const undone = [...new Set(Array.from({ length: 1 + roll(2) }, () => from[roll(from.length)].id))];
      const late = notMade(data, now, undone);
      const when = `week ${round}, turn ${turn}, ${said(now)}`;
      assert.deepEqual(late.proof, [], when);
      for (const load of late.state.firm) {
        const after = late.data.plan.loads.find(({ id }) => id === load.id);
        assert.ok(after, `begun work was lost: ${when}`);
        if (!load.unfinished) continue;
        seen.inPart++;
        assert.deepEqual([after.prep, after.for], [load.prep, load.for], when);
        if (load.tool) assert.deepEqual(after.tool, load.tool, when);
      }
      assert.deepEqual([...clashingOrders(late.data, now)].sort(), [...late.found.clashes].sort(), when);
      seen.late++;
      seen[late.say]++;
      data = late.data;
      for (let asked = doughToAsk(data, now), count = 0; asked.length; asked = doughToAsk(data, now)) {
        assert.ok(++count < 20, `asked for ever: ${when}`);
        const [dough] = asked;
        const isUsed = roll(3) > 0;
        const next = replanned(data, now, answerDough(data, now, dough, isUsed));
        assert.deepEqual(next.proof, [], `dough, ${when}`);
        assert.equal(next.data.plan.loads.some(({ id }) => id === dough.id), isUsed, when);
        assert.ok(!doughToAsk(next.data, now).some(({ id }) => id === dough.id), when);
        seen[isUsed ? 'used' : 'again'] = (seen[isUsed ? 'used' : 'again'] ?? 0) + 1;
        data = next.data;
      }
      if (late.say === 'no') break;
    }
  }
  assert.ok(seen.fits > 10 && seen.tight > 20 && seen.no > 20, JSON.stringify(seen));
});
