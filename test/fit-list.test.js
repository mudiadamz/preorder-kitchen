// "Muat semua?" for a pasted list. Monday 28 December 2026, 08.00, the example kitchen; picked up on Wednesday 16.00.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, rearrange } from '../src/answer.js';
import { answerList, toKeep } from '../src/fit-list.js';
import { SAFE } from '../src/planner.js';
import { createDesk } from '../src/planner-worker.js';
import { clashingOrders, isComplete, planRecord, stateFor } from '../src/progress.js';
import { MON8, WED16, at, kitchen, order, problemsOf, said } from './helpers.js';

const home = kitchen();
const buyers = (count, units, pickup = WED16) => Array.from({ length: count }, () => order([['nastar', units]], pickup));
const ask = (list, state = {}) => answerList(home, { orders: [], now: MON8, ...state }, list);
const counts = ({ say, fits, tight, no }) => [say, fits.length, tight.length, no.length];
const withSlack = (list, slack) => list.map((one) => ({ ...one, slack }));

test('a list that fits is one answer, with the schedule for everybody', () => {
  const list = [order([['nastar', 2], ['kastengel', 1]], WED16), order([['brownies', 1]], at(2, 10)), order([['nastar', 3]], WED16)];
  const found = ask(list);
  assert.deepEqual(counts(found), ['fits', 3, 0, 0]);
  assert.equal(found.keep.slack, SAFE);
  assert.deepEqual(problemsOf(home, withSlack(list, SAFE), { loads: found.keep.loads, failed: [], usedReady: [] }, MON8), []);
});

test('the golden numbers of the plan: 6 of 12 buyers of 4 Nastar, 6 fit, 7 and 9 are tight', () => {
  const list = buyers(12, 4);
  const found = ask(list);
  assert.equal(found.say, 'some');
  assert.deepEqual(found.fits, list.slice(0, 6).map(({ id }) => id), 'from the top');
  assert.equal(found.tight.length + found.no.length, 6);
  assert.deepEqual([6, 7, 9].map((count) => ask(buyers(count, 4)).say), ['fits', 'tight', 'tight']);
});

test('who is tight can be made beside who fits, and only the rest has no place', () => {
  const list = buyers(12, 4);
  const found = ask(list);
  assert.ok(found.tight.length >= 3, 'nine of twelve can be made without room to spare');
  const sure = list.filter(({ id }) => found.fits.includes(id));
  assert.deepEqual(problemsOf(home, withSlack(sure, SAFE), { loads: found.keep.loads, failed: [], usedReady: [] }, MON8), []);
  const wider = list.filter(({ id }) => !found.no.includes(id));
  assert.deepEqual(problemsOf(home, withSlack(wider, 1), { loads: found.keepAll.loads, failed: [], usedReady: [] }, MON8), []);
  assert.equal(found.keepAll.slack, 1);
});

test('one order that is far too big does not turn away the small ones under it', () => {
  const [big, ...small] = [order([['nastar', 200]], WED16), ...buyers(4, 2)];
  const found = ask([big, ...small]);
  assert.deepEqual([found.say, found.fits, found.no], ['some', small.map(({ id }) => id), [big.id]]);
});

test('put first, an order gets the place', () => {
  const list = buyers(12, 4);
  const last = list.at(-1);
  assert.ok(!ask(list).fits.includes(last.id));
  assert.ok(ask([last, ...list.slice(0, -1)]).fits.includes(last.id));
});

test('a list of one gets the answer that the form gives', () => {
  const words = { fits: 'fits', tight: 'tight', no: 'some' };
  const rina = { ...order([['nastar', 12]], WED16), slack: SAFE };
  for (const units of [1, 8, 12, 20, 24, 28, 34, 38, 44, 60]) {
    for (const orders of [[], [rina]]) {
      const one = order([['nastar', units]], WED16);
      const alone = answer(home, { orders, now: MON8 }, one);
      const listed = ask([one], { orders });
      assert.deepEqual([listed.say, listed.squeezed], [words[alone.say], alone.squeezed], `${units} beside ${orders.length}`);
    }
  }
});

test('orders that are there already keep their place', () => {
  const rina = { ...order([['nastar', 12]], WED16), slack: SAFE };
  const alone = ask(buyers(12, 4));
  const found = ask(buyers(12, 4), { orders: [rina] });
  assert.ok(found.fits.length < alone.fits.length);
  for (const { loads } of [found.keep, found.keepAll]) {
    const made = loads.flatMap((load) => load.for).filter((part) => part.orderId === rina.id).reduce((sum, part) => sum + part.units, 0);
    assert.equal(made, 12);
  }
});

test('an old order that clashes does not turn the whole list into a no', () => {
  const forced = { ...order([['nastar', 100]], WED16), slack: 1 };
  const found = ask(buyers(2, 2, at(5, 16)), { orders: [forced] });
  assert.equal(found.say, 'fits');
  assert.deepEqual(found.clashes, [forced.id]);
});

test('an order that holds no place is not in the count', () => {
  const waiting = { ...order([['nastar', 200]], WED16), status: 'waiting', holdsSlot: false };
  assert.deepEqual(counts(ask([waiting, ...buyers(2, 2)])), ['fits', 2, 0, 0]);
  assert.deepEqual(counts(ask([waiting])), ['fits', 0, 0, 0]);
});

test('kept as answered: who fits keeps the place, and the clash is with who has none', () => {
  let ids = 0;
  const newId = () => `load-${++ids}`;
  const list = buyers(12, 4);
  const found = ask(list);

  const sure = toKeep(found, list, true);
  assert.deepEqual([sure.placed.length, sure.others.length, sure.placed[0].slack], [6, 0, SAFE]);
  const six = { ...home.data, orders: sure.placed };
  six.plan = planRecord(six, sure.loads, MON8, newId);
  assert.deepEqual([...clashingOrders(six, MON8)], []);
  assert.ok(isComplete(six), 'nothing has to be planned again');

  const all = toKeep(found, list);
  assert.deepEqual([all.placed.length, all.others.map(({ id }) => id)], [12 - found.no.length, found.no]);
  const twelve = { ...home.data, orders: all.placed };
  twelve.plan = planRecord(twelve, all.loads, MON8, newId);
  twelve.orders = [...all.placed, ...all.others];
  const again = rearrange(home, stateFor(twelve, MON8));
  twelve.plan = planRecord(twelve, again.plan.loads, MON8, newId);
  const clashes = [...clashingOrders(twelve, MON8)];
  assert.ok(clashes.length > 0 && clashes.every((id) => found.no.includes(id)), 'who had a place still has it');
});

test('once the six are kept, the ones that were tight still are, and it says who gives up room', () => {
  const list = buyers(12, 4);
  const found = ask(list);
  const kept = toKeep(found, list, true).placed;
  const rest = ask(list.slice(6), { orders: kept });
  assert.deepEqual([rest.fits, rest.tight, rest.no], [[], found.tight, found.no]);
  assert.deepEqual(rest.keepAll.squeezed, kept.map(({ id }) => id));
  assert.deepEqual(rest.keep.squeezed, []);
  const everyone = [...withSlack(kept, 1), ...withSlack(list.filter(({ id }) => rest.tight.includes(id)), 1)];
  assert.deepEqual(problemsOf(home, everyone, { loads: rest.keepAll.loads, failed: [], usedReady: [] }, MON8), []);
});

test('the start that is said is the one of this list, not of the whole kitchen', () => {
  const rina = { ...order([['nastar', 12]], WED16), slack: SAFE };
  const { keep } = ask(buyers(1, 2, at(5, 16)), { orders: [rina] });
  assert.deepEqual([said(keep.startsAt), said(keep.kitchenStartsAt)], ['Sab 10.55', 'Sel 11.00']);
});

test('the worker answers for a list, and drops it when the cards change', async () => {
  const heard = [];
  let turns = 0;
  const desk = createDesk((message) => heard.push(message), () => { turns++; return Promise.resolve(); });
  const question = (list) => ({ kind: 'list', data: home.data, state: { orders: [], now: MON8 }, orders: list });
  const old = desk({ id: 1, ...question(buyers(12, 4)) });
  const fresh = desk({ id: 2, ...question(buyers(2, 4)) });
  await Promise.all([old, fresh]);
  assert.deepEqual(heard.map(({ id, type }) => [id, type]), [[2, 'answer'], [2, 'done']]);
  assert.equal(heard[0].result.say, 'fits');
  assert.ok(turns < 6, 'the old question stopped early');
});
