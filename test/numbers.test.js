// "Lihat hitungannya": the numbers on it are about the order that is asked, also when it shares a baking with another one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer } from '../src/answer.js';
import { SAFE, toolIdOf } from '../src/planner.js';
import { numbersSheet } from '../src/screens/numbers.js';
import { MON8, WED16, at, kitchen, order } from './helpers.js';

const plain = kitchen();
const THU16 = at(3, 16);

/** The lines of the sheet, on a page that only keeps text. */
function linesOf(where, asked, result) {
  const page = globalThis.document;
  globalThis.document = { createElement: () => ({ children: [], setAttribute() {}, append(...more) { this.children.push(...more); } }) };
  try {
    const textOf = (node) => (typeof node === 'object' ? node.children.map(textOf).join('') : String(node));
    const [, sheet] = numbersSheet({ data: where.data, clock: { now: () => MON8 } }, asked, result);
    return sheet.children.map(textOf);
  } finally {
    globalThis.document = page;
  }
}
const sumsOf = (where, orders, asked) => {
  const result = answer(where, { orders, now: MON8 }, asked);
  assert.equal(result.say, 'fits');
  return linesOf(where, asked, result).filter((line) => /^(Oven|Kerja)/.test(line)).map((line) => line.split(' Yang kosong')[0]);
};

test('an order that shares a baking is counted by its own work, the same as when it is alone', () => {
  const alone = [
    'Oven: 1 kali x 40 menit (35 panggang + 5 keluar-masuk) = 40 menit. Dilonggarin jadi 50 menit.',
    'Kerja: siapin 1 x 25 menit + oven 1 x 5 menit + kemas 1 x 5 menit = 35 menit. Dilonggarin jadi 45 menit.',
  ];
  assert.deepEqual(sumsOf(plain, [], order([['nastar', 1]], THU16)), alone);
  const eleven = order([['nastar', 11]], WED16, { slack: SAFE });
  for (const pickup of [WED16, THU16]) {
    const one = order([['nastar', 1]], pickup);
    const { plan } = answer(plain, { orders: [eleven], now: MON8 }, one);
    assert.ok(plan.loads.some((load) => new Set(load.for.map(({ orderId }) => orderId)).size > 1), 'they share a baking');
    assert.deepEqual(sumsOf(plain, [eleven], one), alone);
  }
});

test('an order that shares nothing: the numbers are the minutes of its schedule', () => {
  const variants = { brownies: [{ id: 'cheese', name: 'Keju', factor: 1, finishPerUnit: 12 }, { id: 'half', name: 'Half', factor: 0.5, finishPerUnit: 7 }] };
  const where = kitchen({ variants });
  const minutes = (steps) => steps.reduce((sum, [start, end]) => sum + end - start, 0);
  const wishes = [
    [['nastar', 1]], [['nastar', 7]], [['brownies', 3, 'cheese'], ['brownies', 3, 'half']], [['risol', 25]], [['lapis', 3]],
    [['hampers', 5]], [['hampers', 2], ['nastar', 3]], [['kastengel', 4], ['putri-salju', 5], ['risol', 10]],
  ];
  for (const wish of wishes) {
    const asked = order(wish, at(4, 16));
    const { say, plan, numbers: { roomy } } = answer(where, { orders: [], now: MON8 }, asked);
    assert.equal(say, 'fits', JSON.stringify(wish));
    const tools = new Map();
    let hands = 0;
    for (const load of plan.loads) {
      hands += minutes([...load.prep, ...load.finish]) + (load.tool ? where.settings.swapMinutes : 0);
      const id = toolIdOf(where.menu(load.menuId), load);
      if (load.tool) tools.set(id, (tools.get(id) ?? 0) + minutes([load.tool]));
    }
    assert.deepEqual([roomy.hands, [...roomy.tools].sort()], [hands, [...tools].sort()], JSON.stringify(wish));
  }
});

test('work that has begun is in neither number', () => {
  const asked = order([['nastar', 4]], WED16, { id: 'asked' });
  const { plan } = answer(plain, { orders: [], now: MON8 }, asked);
  const begun = plan.loads.slice(0, 1);
  const { numbers } = answer(plain, { orders: [], now: MON8, begun }, asked);
  const whole = answer(plain, { orders: [], now: MON8 }, asked).numbers;
  assert.ok(numbers.roomy.hands < whole.roomy.hands && numbers.roomy.hands >= numbers.hands.need, `${numbers.roomy.hands} for ${numbers.hands.need}`);
});
