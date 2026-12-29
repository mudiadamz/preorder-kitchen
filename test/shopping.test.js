import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rearrange } from '../src/answer.js';
import { dayOf } from '../src/dates.js';
import { caseIngredients, nastarRecipe } from '../src/examples.js';
import { filled, menusWithChoices } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { newOrder } from '../src/orders.js';
import { SAFE } from '../src/planner.js';
import { planRecord, stateFor } from '../src/progress.js';
import { listToSend, whyText } from '../src/screens/shopping.js';
import { shoppingOf } from '../src/shopping.js';
import { tick } from '../src/ticks.js';
import { MON8, at, dateAt } from './helpers.js';

const caseA = () => filled('case-a', MON8);
const planned = (data, now) => {
  let made = 0;
  const { plan } = rearrange(openKitchen(data), stateFor(data, now));
  return { ...data, plan: planRecord(data, plan.loads, now, () => `new-${now}-${++made}`) };
};
const withMenu = (data, id, fields) => ({ ...data, menus: data.menus.map((menu) => (menu.id === id ? { ...menu, ...fields } : menu)) });
const withStock = (data, stock) => ({ ...data, ingredients: data.ingredients.map((one) => ({ ...one, stock: stock[one.id] ?? one.stock })) });
const ordered = (id, what, day, hour, more) => newOrder({
  id, buyer: id, pickDate: dateAt(day), pickMinute: hour * 60, slack: SAFE, createdAt: MON8, ...more,
  items: what.map(([menuId, units, variantId], index) => ({ id: `i${index}`, menuId, menuName: menuId, units, price: 1000, note: '', ...(variantId && { variantId }) })),
});
const bought = ({ items }) => Object.fromEntries(items.map(({ ingredient, packs }) => [ingredient.id, packs]));
const doughs = ({ doughs: list }) => list.map(({ day, toMix, left }) => [day - dayOf(MON8), toMix, left]);

test('case A: 12 jars for Wednesday are 3 doughs, less what she has, in whole packs', () => {
  const list = shoppingOf(caseA(), MON8);
  assert.equal(list.until, dayOf(at(2, 0)));
  assert.deepEqual(doughs(list), [[1, 2, 2], [2, 1, 0]]);
  const rows = list.items.map(({ ingredient, need, packs, left }) => [ingredient.name, need, packs, left]);
  assert.deepEqual(rows, [
    ['Tepung terigu', 1500, 2, 800], ['Margarin', 750, 4, 50], ['Gula halus', 300, 2, 200],
    ['Selai nanas', 1500, 2, 500], ['Telur', 12, 7, 0], ['Toples', 12, 12, 0],
  ]);
  assert.equal(list.cost, 233500);
  assert.equal(whyText(list.items[0]), 'butuh 1.500 g, punya 300 g, sisa 800 g');
  assert.equal(listToSend(list, []), [
    '*Belanja PO, sampai Rab 30 Des*', '- Tepung terigu 2 x 1 kg', '- Margarin 4 x 200 g', '- Gula halus 2 x 250 g',
    '- Selai nanas 2 x 1 kg', '- Telur 7', '- Toples 12', 'Kira-kira Rp233.500',
  ].join('\n'));
});

test('case A up to Tuesday: 2 doughs, and no jars, which are only filled on Wednesday', () => {
  const list = shoppingOf(caseA(), MON8, dayOf(at(1, 0)));
  assert.deepEqual(doughs(list), [[1, 2, 2]]);
  assert.deepEqual(bought(list), { flour: 1, margarine: 3, sugar: 1, jam: 1, eggs: 3 });
  assert.ok(list.hasLater);
});

test('cases B and C: what is mixed is not bought again, and its left-over dough goes into the next day', () => {
  const stock = { flour: 1300, margarine: 300, sugar: 300, jam: 1000, eggs: 4, jars: 12 };
  const evening = withStock(caseA(), stock);
  const now = at(1, 17);
  const list = shoppingOf(evening, now);
  assert.deepEqual(doughs(list), [[2, 1, 0]]);
  assert.deepEqual([list.items, list.cost], [[], 0]);
  assert.equal(list.enough.length, 6);

  const more = planned({ ...evening, orders: [...evening.orders, ordered('Dewi', [['nastar', 4]], 3, 16)] }, now);
  const next = shoppingOf(more, now);
  assert.equal(next.doughs.reduce((sum, { toMix }) => sum + toMix, 0), 2);
  assert.deepEqual(bought(next), { margarine: 1, eggs: 4, jars: 4 });
  assert.equal(next.items.find(({ ingredient }) => ingredient.id === 'margarine').left, 0);
  assert.equal(next.cost, 35000);
});

test('case D: dough that does not keep makes 4, and says what is over', () => {
  const data = withMenu(caseA(), 'nastar', { recipe: { ...nastarRecipe().recipe, doughKeeps: false } });
  assert.deepEqual(doughs(shoppingOf(data, MON8)), [[1, 2, 2], [2, 2, 2]]);
  const half = withMenu(caseA(), 'nastar', { recipe: { ...nastarRecipe().recipe, doughKeeps: false, half: true } });
  assert.deepEqual(doughs(shoppingOf(half, MON8)), [[1, 1.5, 0], [2, 1.5, 0]]);
});

test('case F: sizes share one dough, and each has its own jar', () => {
  const small = { id: 'small-jars', name: 'Toples kecil', base: 'piece', packSize: 1, packPrice: 3000, stock: 0 };
  const menus = menusWithChoices().map((menu) => (menu.id !== 'nastar' ? menu : {
    ...menu, ...nastarRecipe(), variants: menu.variants.map((one) => (one.id === 'small' ? { ...one, perUnit: [{ ingredientId: 'small-jars', qty: 1 }] } : one)),
  }));
  const data = planned({ ...caseA(), menus, ingredients: [...caseIngredients(), small], plan: undefined, orders: [ordered('Rina', [['nastar', 2, 'big'], ['nastar', 2, 'small']], 2, 16)] }, MON8);
  const list = shoppingOf(data, MON8);
  assert.deepEqual(doughs(list), [[2, 1, 1]]);
  const needs = Object.fromEntries([...list.items, ...list.enough].map(({ ingredient, need }) => [ingredient.id, need]));
  assert.deepEqual([needs.flour, needs.jars, needs['small-jars']], [500, 2, 2]);
});

test('a dough that is begun is left out at once, by the clock and by a tick', () => {
  const data = caseA();
  const noon = shoppingOf(data, at(1, 11, 30));
  assert.deepEqual(doughs(noon), [[1, 1, 2], [2, 1, 0]]);
  const first = data.plan.loads.toSorted((a, b) => a.prep[0][0] - b.prep[0][0])[0];
  const loads = tick(openKitchen(data), data.plan.loads, [{ loadId: first.id, start: first.prep[0][0] }], at(1, 8), 'tap');
  assert.deepEqual(doughs(shoppingOf({ ...data, plan: { ...data.plan, loads } }, at(1, 8))), [[1, 1, 2], [2, 1, 0]]);
});

test('an order that is cancelled while it bakes asks for nothing more, not even its jars', () => {
  const data = caseA();
  const now = at(1, 17);
  const jars = (one) => { const { items, enough } = shoppingOf(one, now); return [...items, ...enough].find(({ ingredient }) => ingredient.id === 'jars')?.need ?? 0; };
  assert.equal(jars(data), 12);
  const unfinished = data.plan.loads.map((load) => (load.prep[0][0] < now ? { ...load, finish: [], unfinished: true } : load));
  assert.equal(jars({ ...data, plan: { ...data.plan, loads: unfinished } }), 12);
  const orders = data.orders.map((order) => ({ ...order, status: 'cancelled' }));
  for (const loads of [data.plan.loads, unfinished]) {
    const begun = loads.filter((load) => load.prep[0][0] < now);
    assert.equal(jars({ ...data, orders, plan: { ...data.plan, loads: begun } }), 0);
  }
});

test('left-over dough waits two days, no longer', () => {
  const orders = [ordered('a', [['nastar', 1]], 1, 10), ordered('b', [['nastar', 1]], 3, 10), ordered('c', [['nastar', 1]], 6, 10)];
  const fresh = withMenu({ ...caseA(), plan: undefined, orders }, 'nastar', { earliestDaysBefore: 0 });
  const list = shoppingOf(planned(fresh, MON8), MON8);
  assert.deepEqual(list.doughs.map(({ day, toMix }) => [day - dayOf(MON8), toMix]), [[1, 1], [6, 1]]);
});

test('packages: their menus by recipe, what is bought ready by name, and a menu without a recipe is said', () => {
  const goods = [{ id: 'g1', name: 'Kotak hampers', units: 1 }, { id: 'g2', name: ' toples', units: 2 }];
  const data = planned(withMenu({ ...caseA(), plan: undefined, orders: [ordered('Sari', [['hampers', 3]], 4, 10)] }, 'hampers', { goods }), MON8);
  const list = shoppingOf(data, MON8);
  assert.deepEqual(list.noRecipe, ['kastengel']);
  assert.deepEqual(list.goods, [{ name: 'Kotak hampers', units: 3 }]);
  assert.equal([...list.items, ...list.enough].find(({ ingredient }) => ingredient.id === 'jars').need, 3 + 6);
  assert.match(listToSend(list, [{ text: 'tisu, 2', done: false }, { text: 'plastik', done: true }]), /- Kotak hampers 3\n- tisu, 2\nKira-kira Rp[\d.]+, belum termasuk Kotak hampers$/);
});

test('an order that clashes is bought for too, and an unpaid one is named', () => {
  const data = caseA();
  const forced = planned({ ...data, orders: [...data.orders, ordered('Dewi', [['nastar', 40]], 2, 16, { slack: 1, status: 'waiting' })] }, MON8);
  const list = shoppingOf(forced, MON8);
  const jars = [...list.items, ...list.enough].find(({ ingredient }) => ingredient.id === 'jars');
  assert.equal(jars.need, 52);
  assert.deepEqual(list.clashing.map(({ id }) => id), ['Dewi']);
  assert.deepEqual(list.waiting.map(({ id }) => id), ['Dewi']);
});

test('no pack size, no price, nothing to do: said, never guessed', () => {
  const data = caseA();
  const ingredients = data.ingredients.map((one) => (one.id === 'jam' ? { ...one, packSize: null } : one.id === 'sugar' ? { ...one, packPrice: 0 } : one));
  const list = shoppingOf({ ...data, ingredients }, MON8);
  const jam = list.items.find(({ ingredient }) => ingredient.id === 'jam');
  assert.deepEqual([jam.packs, jam.buy], [null, 1500]);
  assert.equal(whyText(jam), 'butuh 1.500 g, isi bungkusnya belum ada');
  assert.deepEqual(list.unpriced, ['Gula halus', 'Selai nanas']);
  assert.equal(list.cost, 233500 - 90000 - 16000);
  const idle = shoppingOf({ ...data, orders: [], plan: undefined }, MON8);
  assert.deepEqual([idle.days, idle.items, idle.cost], [[], [], 0]);
});

test('the coming week by itself; a day that is chosen as long as it has work', () => {
  const data = caseA();
  const both = planned({ ...data, orders: [...data.orders, ordered('Tia', [['nastar', 2]], 14, 16)] }, MON8);
  const list = shoppingOf(both, MON8);
  assert.equal(list.until, dayOf(at(2, 0)));
  assert.ok(list.hasLater);
  assert.equal(shoppingOf(both, MON8, list.days.at(-1)).hasLater, false);
  assert.equal(shoppingOf(both, MON8, dayOf(at(5, 0))).until, list.until);
});

test('made-up weeks: a recount from the orders finds the same packing, and no day short of dough or with one too many', () => {
  let seed = 20261229;
  const random = (most) => { seed = (seed * 48271) % 2147483647; return seed % most; };
  let days = 0;
  for (let week = 0; week < 30; week++) {
    const makes = 1 + random(6);
    const recipe = { ...nastarRecipe().recipe, makes, doughKeeps: random(2) === 1, half: random(3) === 0 };
    const orders = Array.from({ length: 1 + random(5) }, (_, index) => ordered(`o${index}`, [['nastar', 1 + random(6)], ...(random(3) ? [] : [['hampers', 1 + random(3)]])], 1 + random(6), 10 + random(7)));
    const data = planned(withMenu({ ...caseA(), plan: undefined, orders }, 'nastar', { recipe }), MON8);
    const all = shoppingOf(data, MON8);
    const list = shoppingOf(data, MON8, all.days.at(-1));
    const units = orders.flatMap(({ items }) => items).reduce((sum, item) => sum + item.units, 0); // a package holds one Nastar
    assert.equal([...list.items, ...list.enough].find(({ ingredient }) => ingredient.id === 'jars').need, units, `week ${week}`);

    const asked = new Map();
    for (const load of data.plan.loads.filter(({ menuId }) => menuId === 'nastar')) {
      const day = dayOf(load.prep[0][0]);
      asked.set(day, (asked.get(day) ?? 0) + load.for.reduce((sum, { share }) => sum + share, 0));
    }
    if (list.clashing.length) continue; // work without hours has no day in the schedule to hold it against
    const mixed = new Map(list.doughs.map(({ day, toMix }) => [day, toMix]));
    const size = recipe.half ? makes / 2 : makes;
    const shelf = [];
    for (const [day, need] of [...asked].sort(([a], [b]) => a - b)) {
      const fromShelf = shelf.filter((one) => recipe.doughKeeps && day - one.day <= 2).reduce((sum, one) => sum + one.units, 0);
      const fresh = (mixed.get(day) ?? 0) * makes;
      assert.ok(fromShelf + fresh > need - 1e-6, `week ${week}: short of dough`);
      assert.ok(!fresh || fromShelf + fresh - size < need - 1e-6, `week ${week}: one dough too many`);
      shelf.push({ day, units: fresh });
      let used = need;
      for (const one of shelf) {
        if (!(one.day === day || (recipe.doughKeeps && day - one.day <= 2))) continue;
        const taken = Math.min(one.units, used);
        one.units -= taken;
        used -= taken;
      }
      days++;
    }
  }
  assert.ok(days > 40, `${days} days of baking`);
});
