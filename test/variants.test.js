import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer } from '../src/answer.js';
import { backupOf, readBackup } from '../src/backup.js';
import { exampleMenus } from '../src/examples.js';
import { filled } from '../src/fills.js';
import { menuToKeep, withKept } from '../src/menus.js';
import { readOrder } from '../src/reading.js';
import { choicesOf, isBlank, isVariantUsed, lowestPrice, newVariant, placeOf, priceOf, roomOf, variantProblem, withVariants } from '../src/variants.js';
import { MON8, WED16, kitchen, order, problemsOf } from './helpers.js';

const menus = exampleMenus();
const menuOf = (id) => menus.find((menu) => menu.id === id);
const nastar = menuOf('nastar');
const cake = menuOf('birthday-cake');
const never = () => false;
const always = () => true;
const variant = (name, more = {}) => ({ ...newVariant(name), name, ...more });
const sizes = (...variants) => ({ ...nastar, variantLabel: 'Ukuran', variants });
const kindOf = (menu, isUsed = never) => variantProblem(menu, isUsed)?.kind ?? null;

test('a name for each choice: there, no bare number, and once', () => {
  const big = variant('500 g');
  assert.equal(kindOf(sizes(big, variant('250 g'))), null);
  assert.equal(kindOf(sizes(big, variant(' ', { price: 40000 }))), 'empty');
  assert.equal(kindOf(sizes(big, variant('250'))), 'bare');
  assert.equal(kindOf(sizes(big, variant('250 g', { shortNames: ['250'] }))), 'bare');
  assert.equal(kindOf(sizes(big, variant('500G'))), 'taken');
  assert.equal(kindOf(sizes(big, variant('Nastar'))), 'taken');
  assert.deepEqual(variantProblem(sizes(big, variant('250 g', { shortNames: ['kecil', '500g'] })), never), { kind: 'taken', id: '250 g', name: '500g' });
  assert.equal(kindOf({ ...sizes(big, variant('250 g')), variantLabel: ' ' }), 'label');
});

test('one choice is none: the usual one has to be there too', () => {
  assert.equal(kindOf(sizes(variant('250 g'))), 'alone');
  assert.equal(kindOf(sizes(variant('250 g'), newVariant('blank'))), 'alone');
  assert.equal(kindOf(sizes(variant('250 g'), variant('500 g', { hidden: true })), always), 'alone');
  assert.equal(kindOf(sizes()), null);
  assert.equal(kindOf(sizes(newVariant('one'), newVariant('two'))), null);
});

test('a name of a hidden choice is taken only while something needs that one', () => {
  const menu = sizes(variant('500 g'), variant('1 kg'), { ...variant('250 g'), id: 'old', hidden: true }, variant('250 g'));
  assert.equal(kindOf(menu, always), 'hidden');
  assert.equal(kindOf(menu, never), null);
});

test('blank rows are not kept, removed ones only when they are needed', () => {
  const draft = sizes(variant(' 500  g '), newVariant('blank'), variant('250 g', { hidden: true }), variant('1 kg', { hidden: true }));
  const kept = withVariants(draft, nastar, (id) => id === '250 g');
  assert.deepEqual(kept.variants.map(({ name, hidden = false }) => [name, hidden]), [['500 g', false], ['250 g', true]]);
  assert.deepEqual(choicesOf(kept).map(({ name }) => name), ['500 g']);
  assert.equal(withVariants(sizes(newVariant('blank')), nastar, never).variantLabel, '');
  assert.equal(isBlank(variant('', { factor: 0.5 })), false);
  assert.equal(isBlank(variant('', { finishPerUnit: 0 })), false);
});

test('an example stays one with toppings, not with a room or a packing time of her own', () => {
  const isExample = (...variants) => withVariants(sizes(...variants), nastar, never).isExample;
  assert.equal(isExample(variant('Keju', { price: 90000 }), variant('Polos')), true);
  assert.equal(isExample(variant('500 g'), variant('250 g', { factor: 0.5 })), false);
  assert.equal(isExample(variant('500 g'), variant('250 g', { finishPerUnit: 3 })), false);
  assert.equal(withVariants(cake, cake, never).isExample, true);
  assert.equal(withVariants({ ...cake, variants: cake.variants.map((one) => ({ ...one, factor: 1 })) }, cake, never).isExample, false);
});

test('prices: its own, or that of the menu', () => {
  const menu = sizes(variant('500 g'), variant('250 g', { price: 40000 }));
  assert.deepEqual([priceOf(menu, '500 g'), priceOf(menu, '250 g'), priceOf(menu, undefined)], [75000, 40000, 75000]);
  assert.deepEqual(lowestPrice(menu), { price: 40000, varies: true });
  assert.deepEqual(lowestPrice(sizes(variant('Keju'), variant('Polos'))), { price: 75000, varies: false });
  assert.deepEqual(lowestPrice(nastar), { price: 75000, varies: false });
});

test('the room of a choice, as she counts it', () => {
  assert.deepEqual([placeOf(), placeOf(1), placeOf(0.5), placeOf(0.75)], ['same', 'same', 'half', 'own']);
  assert.deepEqual(roomOf({ trays: 1, units: 1 }, 0.5), { units: 2 });
  assert.deepEqual(roomOf({ trays: 1, units: 1 }, 2), { trays: 2 });
  assert.deepEqual(roomOf({ trays: 3, units: 2 }, 0.5), { units: 1.3 });
  assert.deepEqual(roomOf({ trays: 1, units: 4 }, 2), { units: 2 });
});

test('used by an order, a package, the schedule or what is ready', () => {
  const data = { menus, orders: [], plan: undefined };
  const used = (more) => isVariantUsed('nastar', 'small', { ...data, ...more });
  const item = { menuId: 'nastar', variantId: 'small' };
  assert.equal(used({}), false);
  assert.equal(used({ orders: [{ status: 'cancelled', items: [item] }] }), true);
  assert.equal(used({ orders: [{ items: [{ menuId: 'nastar' }, { menuId: 'brownies', variantId: 'small' }] }] }), false);
  assert.equal(used({ menus: [{ id: 'box', parts: [item] }] }), true);
  assert.equal(used({ plan: { loads: [{ menuId: 'nastar', for: [{ variantId: 'small' }] }] } }), true);
  assert.equal(used({ ready: [item] }), true);
});

test('a hidden choice keeps its room in the plan, and is not read in a chat any more', () => {
  const menu = withVariants(sizes(variant('500 g'), variant('1 kg', { factor: 2 }), variant('250 g', { factor: 0.5, hidden: true })), nastar, always);
  const where = kitchen({ variants: { nastar: menu.variants } });
  const asked = order([['nastar', 4, '250 g']], WED16);
  const found = answer(where, { orders: [], now: MON8 }, asked);
  assert.equal(found.say, 'fits');
  assert.equal(found.plan.loads.reduce((sum, load) => sum + load.trays, 0), 2); // four halves, not four trays
  assert.deepEqual(problemsOf(where, [asked], found.plan, MON8), []);

  const { items } = readOrder('nastar 250gr 3, nastar 1kg 1', { menus: withKept(menus, menu), now: MON8 });
  assert.deepEqual(items.map(({ variantId }) => variantId), [undefined, '1 kg']);
});

test('when all choices are hidden there is nothing to ask about', () => {
  const plain = sizes(variant('500 g', { hidden: true }), variant('250 g', { hidden: true }));
  assert.deepEqual(readOrder('nastar 3', { menus: withKept(menus, plain), now: MON8 }).items[0].doubts, []);
});

test('the example with choices: sizes that a chat can name, with their price', () => {
  const read = (text) => readOrder(text, { menus, now: MON8 }).items.map(({ variantName, units, price, doubts }) => [variantName, units, price, doubts]);
  assert.deepEqual(read('kue ultah 16 cm 2'), [['16 cm', 2, 175000, []]]);
  assert.deepEqual(read('kue ultah 1 diameter 20cm'), [['20 cm', 1, 250000, []]]);
  assert.deepEqual(read('kue ultah 1'), [[undefined, 1, 250000, ['variant']]]);
  assert.equal(kindOf(cake), null);
  assert.equal(menus.filter((menu) => choicesOf(menu).length).length, 1);
});

test('what is kept comes back from a backup; a room that is no number does not', () => {
  const kept = withVariants(menuToKeep({ ...sizes(variant('500 g'), variant('250 g', { factor: 0.35, price: 40000, finishPerUnit: 3 })) }, nastar), nastar, never);
  const stores = filled('example', MON8);
  const restored = (menu) => readBackup(JSON.stringify(backupOf({ ...stores, menus: withKept(stores.menus, menu) }, MON8)));
  assert.deepEqual(restored(kept).stores.menus.find(({ id }) => id === 'nastar'), kept);
  for (const wrong of [{ factor: '0.5' }, { factor: 0 }, { factor: -1 }, { price: '40rb' }, { finishPerUnit: -3 }, { shortNames: 'kecil' }]) {
    const broken = { ...kept, variants: [kept.variants[0], { ...kept.variants[1], ...wrong }] };
    assert.equal(restored(broken).stores, undefined, JSON.stringify(wrong));
  }
});

test('any room she fills in can be planned: 5 to 1000 percent of the usual', () => {
  for (const percent of [5, 15, 33, 35, 70, 110, 250, 1000]) {
    const where = kitchen({ variants: { nastar: [variant('usual'), variant('own', { factor: percent / 100 })] } });
    for (const units of [1, 3, 7]) {
      const asked = order([['nastar', units, 'own'], ['nastar', 1, 'usual']], WED16);
      const { plan, say } = answer(where, { orders: [], now: MON8 }, asked);
      if (say === 'no') continue;
      assert.deepEqual(problemsOf(where, [asked], plan, MON8), [], `${units} at ${percent}%`);
      const trays = plan.loads.reduce((sum, load) => sum + load.trays, 0);
      assert.equal(trays, Math.ceil((units * percent) / 100 + 1 - 1e-6), `${units} at ${percent}%`);
    }
  }
});
