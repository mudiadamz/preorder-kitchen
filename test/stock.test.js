import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rearrange } from '../src/answer.js';
import { backupOf, readBackup } from '../src/backup.js';
import { DAY, dayOf } from '../src/dates.js';
import { nastarRecipe } from '../src/examples.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { answerDough, recount } from '../src/late.js';
import { newOrder } from '../src/orders.js';
import { SAFE } from '../src/planner.js';
import { clearedAway, planRecord, stateFor } from '../src/progress.js';
import { readQuantity } from '../src/quantities.js';
import { doughsOn, shoppingOf, toBuyFirst } from '../src/shopping.js';
import { bought, canUnbuy, counted, notBought, putBack, settle } from '../src/stock.js';
import { partsOf, tick, untick } from '../src/ticks.js';
import { MON8, at, dateAt } from './helpers.js';

let ids = 0;
const newId = () => `new-${++ids}`;
const settled = (data, now) => ({ ...data, ...settle(data, now) });
const stockOf = (data) => Object.fromEntries(data.ingredients.map(({ id, stock }) => [id, stock]));
const buyAll = (data, now, until) => {
  const { items, goods } = shoppingOf(data, now, until);
  return { ...data, ...bought(data, now, { items, goods }, newId) };
};
const planned = (data, now, state = stateFor(data, now)) => ({ ...data, plan: planRecord(data, rearrange(openKitchen(data), state).plan.loads, now, newId) });
const ordered = (id, what, day, hour, more) => newOrder({
  id, buyer: id, pickDate: dateAt(day), pickMinute: hour * 60, slack: SAFE, createdAt: MON8, ...more,
  items: what.map(([menuId, units], index) => ({ id: `i${index}`, menuId, menuName: menuId, units, price: 1000, note: '' })),
});
const notMade = (data, now, isUndone) => {
  const undone = new Set(data.plan.loads.flatMap((load) => partsOf(load).filter(({ start }) => start < now).map(({ kind }) => ({ load, kind })))
    .filter(isUndone).map(({ load, kind }) => `${load.id}/${kind}`));
  const { plan, state } = recount(data, now, undone);
  return planned({ ...data, plan }, now, state);
};

const shopped = () => buyAll(settled(filled('case-a', MON8), MON8), MON8);
const AFTER_SHOPPING = { flour: 2300, margarine: 800, sugar: 500, jam: 2000, eggs: 12, jars: 12 };
const TUESDAY_EVENING = { flour: 1300, margarine: 300, sugar: 300, jam: 1000, eggs: 4, jars: 12 };
const TUE17 = at(1, 17);

test('case B: Tuesday took two doughs, and nothing has to be bought any more', () => {
  assert.deepEqual(stockOf(shopped()), AFTER_SHOPPING);
  const evening = settled(shopped(), TUE17);
  assert.deepEqual(stockOf(evening), TUESDAY_EVENING);
  assert.deepEqual(shoppingOf(evening, TUE17).items, []);
  assert.equal(settle(evening, TUE17), null, 'it is settled');
  const done = settled(evening, at(2, 16));
  assert.deepEqual(stockOf(done), { flour: 800, margarine: 50, sugar: 200, jam: 500, eggs: 0, jars: 0 });
});

test('case C: four more jars for Thursday cost Rp35.000', () => {
  const evening = settled(shopped(), TUE17);
  const more = settled(planned({ ...evening, orders: [...evening.orders, ordered('Dewi', [['nastar', 4]], 3, 16)] }, TUE17), TUE17);
  const list = shoppingOf(more, TUE17);
  assert.deepEqual(Object.fromEntries(list.items.map(({ ingredient, packs }) => [ingredient.id, packs])), { margarine: 1, eggs: 4, jars: 4 });
  assert.equal(list.cost, 35000);
});

test('case E: "belum" for all of Tuesday gives back exactly what it took', () => {
  const evening = settled(shopped(), TUE17);
  const back = settled(notMade(evening, TUE17, () => true), TUE17);
  assert.deepEqual(stockOf(back), AFTER_SHOPPING);
  assert.equal(back.stockMoves.filter(({ cause, qty }) => cause === 'make' && qty !== 0).length, 0);
  assert.deepEqual(stockOf(settled({ ...back, plan: evening.plan }, TUE17)), TUESDAY_EVENING, 'and the way back takes it again');
});

test('case G: an oven that is late leaves the stock alone; dough that is thrown away is taken once more', () => {
  const now = at(1, 14);
  const morning = settled(shopped(), now);
  const first = morning.plan.loads.filter((load) => dayOf(load.prep[0][0]) === dayOf(now)).toSorted((a, b) => a.tool[0] - b.tool[0])[0];
  const waiting = settled(notMade(morning, now, ({ load, kind }) => load === first && kind === 'tool'), now);
  assert.deepEqual(stockOf(waiting), stockOf(morning));

  const dough = waiting.plan.loads.find(({ id }) => id === first.id);
  const { plan, state } = answerDough(waiting, now, { id: dough.id, load: { ...dough, tool: null, finish: [], unfinished: true } }, false);
  const again = settled(planned({ ...waiting, plan }, now, state), now);
  assert.deepEqual(stockOf(again), stockOf(morning), 'nothing is made again yet');
  const evening = settled(again, at(3, 0));
  const normal = settled(morning, at(3, 0));
  assert.equal(stockOf(normal).flour - stockOf(evening).flour, 500);
  assert.equal(stockOf(normal).jars, stockOf(evening).jars);
});

test('a tick takes a dough at once, and off again brings it back', () => {
  const data = shopped();
  const now = at(1, 8);
  const load = data.plan.loads.toSorted((a, b) => a.prep[0][0] - b.prep[0][0])[0];
  const parts = [{ loadId: load.id, start: load.prep[0][0] }];
  const ticked = settled({ ...data, plan: { ...data.plan, loads: tick(openKitchen(data), data.plan.loads, parts, now, 'tap') } }, now);
  assert.equal(stockOf(ticked).flour, 1800);
  assert.equal(shoppingOf(ticked, now).items.length, 0);
  const back = settled({ ...ticked, plan: { ...ticked.plan, loads: untick(ticked.plan.loads, parts) } }, now);
  assert.deepEqual(stockOf(back), AFTER_SHOPPING);
});

test('never below nothing, and what comes back is what was there', () => {
  const data = settled(filled('case-a', MON8), MON8);
  const evening = settled(data, TUE17);
  assert.deepEqual(stockOf(evening), { flour: 0, margarine: 0, sugar: 0, jam: 0, eggs: 0, jars: 0 });
  assert.deepEqual(stockOf(settled(notMade(evening, TUE17, () => true), TUE17)), stockOf(data));
});

test('bought, and not bought after all; a list with everything has one way back', () => {
  const data = settled(filled('case-a', MON8), MON8);
  const flour = shoppingOf(data, MON8).items.filter(({ ingredient }) => ingredient.id === 'flour');
  const one = { ...data, ...bought(data, MON8, { items: flour }, newId) };
  assert.equal(stockOf(one).flour, 2300);
  const [move] = one.stockMoves;
  assert.ok(canUnbuy(one, move));
  assert.deepEqual({ ...one, ...notBought(one, move.id) }, data);
});

test('what she counts wins over everything before it', () => {
  const evening = settled(shopped(), TUE17);
  const looked = { ...evening, ...counted(evening, TUE17 + 5, 'flour', 900, newId) };
  assert.equal(stockOf(looked).flour, 900);
  assert.equal(canUnbuy(looked, looked.stockMoves.find(({ cause, ingredientId }) => cause === 'buy' && ingredientId === 'flour')), false);
  const back = settled(notMade(looked, TUE17 + 5, () => true), TUE17 + 5);
  assert.deepEqual([stockOf(back).flour, stockOf(back).jam], [900, 2000]);
});

test('stock from before the app kept it stays as it is', () => {
  const data = filled('case-a', MON8);
  const old = { ...data, ingredients: data.ingredients.map(({ countedAt, ...one }) => one) };
  assert.deepEqual(stockOf(settled(old, TUE17)), stockOf(data));
});

const ALL_BAKED = { flour: 800, margarine: 50, sugar: 200, jam: 500, eggs: 0, jars: 0 };

test('the app was not opened for weeks: what was baked in the meantime is off the stock, once', () => {
  for (const day of [13, 15, 17, 33, 61, 200]) {
    assert.deepEqual(stockOf(settled(shopped(), at(day, 9))), ALL_BAKED, `after ${day} days`);
    const twice = settled(settled(shopped(), TUE17), at(day, 9));
    assert.deepEqual(stockOf(twice), ALL_BAKED, `Tuesday, and after ${day} days`);
    assert.deepEqual(stockOf(settled(settled(twice, at(day + 3, 9)), at(day + 70, 9))), ALL_BAKED, `${day} days, and later again`);
  }
});

test('last opened in the very minute a dough begins, then not for weeks: that dough is off the stock too', () => {
  const start = Math.min(...shopped().plan.loads.map((load) => load.prep[0][0]));
  for (const minute of [start - 1, start, start + 1]) {
    const seen = settled(shopped(), minute);
    for (const days of [13, 15, 61, 200]) assert.deepEqual(stockOf(settled(seen, minute + days * DAY)), ALL_BAKED, `seen at ${minute - start}, after ${days} days`);
  }
});

test('ticked or counted in the very minute a dough begins, then not opened for weeks: nothing goes out twice', () => {
  const data = shopped();
  const load = data.plan.loads.toSorted((a, b) => a.prep[0][0] - b.prep[0][0])[0];
  const start = load.prep[0][0];
  const flourAfter = (seen, days) => stockOf(settled(seen, start + days * DAY)).flour;
  for (const now of [at(1, 8), start]) {
    const loads = tick(openKitchen(data), data.plan.loads, [{ loadId: load.id, start }], now, 'tap');
    const ticked = settled({ ...data, plan: { ...data.plan, loads } }, now);
    assert.equal(stockOf(ticked).flour, 1800, 'a tick takes it at once');
    const looked = { ...ticked, ...counted(ticked, now, 'flour', 1700, newId) };
    for (const days of [13, 15, 61, 200]) {
      assert.equal(flourAfter(ticked, days), 800, `ticked at ${now - start}, after ${days} days`);
      assert.equal(flourAfter(looked, days), 700, `ticked and counted at ${now - start}, after ${days} days`);
    }
  }
  const seen = settled(data, start);
  const looked = { ...seen, ...counted(seen, start, 'flour', 2200, newId) };
  for (const days of [13, 15, 61, 200]) assert.equal(flourAfter(looked, days), 700, `counted before it began, after ${days} days`);
});

test('a recipe that is filled in later: two weeks back it counts, before that her stock is what it is', () => {
  const full = shopped();
  const without = { ...full, menus: full.menus.map((menu) => (menu.id === 'nastar' ? { ...menu, recipe: undefined, perUnit: [] } : menu)) };
  const filledIn = (day) => {
    let data = without;
    for (let one = 1; one <= day; one++) data = settled(data, at(one, 20));
    return stockOf(settled({ ...data, menus: full.menus }, at(day, 21)));
  };
  assert.deepEqual(filledIn(10), ALL_BAKED);
  assert.deepEqual(filledIn(30), AFTER_SHOPPING);
});

test('"belum" and the way back are exact when the stock ran short before, also when she bought or changed the recipe since', () => {
  const start = settled(filled('case-a', MON8), MON8);
  const evening = buyAll(settled(start, TUE17), TUE17);
  assert.deepEqual(stockOf(evening), { flour: 1000, margarine: 400, sugar: 250, jam: 1000, eggs: 4, jars: 12 });
  const back = settled(notMade(evening, TUE17, () => true), TUE17);
  assert.equal(stockOf(back).flour, 1300);
  assert.deepEqual(stockOf(settled({ ...back, plan: evening.plan }, TUE17)), stockOf(evening));

  const more = buyAll(back, TUE17);
  const flour = stockOf(more).flour - stockOf(back).flour;
  assert.ok(flour > 0);
  assert.equal(stockOf(settled({ ...more, plan: evening.plan }, TUE17)).flour, 1000 + flour, 'what she bought in the meantime stays');

  const other = { ...back, plan: evening.plan, menus: back.menus.map((menu) => (menu.id === 'nastar' ? { ...menu, recipe: { ...menu.recipe, items: menu.recipe.items.map((item) => ({ ...item, qty: item.qty * 2 })) } } : menu)) };
  assert.deepEqual(stockOf(settled(other, TUE17)), stockOf(evening), 'work that was there takes what it took');
  const text = JSON.stringify(backupOf({ ...filled('empty', MON8), ...back }, TUE17));
  assert.deepEqual(readBackup(text).stores.stockMoves, back.stockMoves, 'a backup knows it too');
});

test('a wrong tap on what she bought, when a part of it is used: exact both ways, and nothing comes from nowhere', () => {
  const evening = settled(shopped(), TUE17);
  const { id } = evening.stockMoves.find(({ cause, ingredientId }) => cause === 'buy' && ingredientId === 'margarine');
  const off = { ...evening, ...notBought(evening, id) };
  assert.equal(stockOf(off).margarine, 0);
  assert.equal(settle(off, TUE17), null);
  assert.equal(stockOf(settled(notMade(off, TUE17, () => true), TUE17)).margarine, 0, 'never bought, so nothing to bring back');

  assert.deepEqual({ ...off, ...putBack(off, evening, 'margarine') }, evening);
  const asked = shoppingOf(off, TUE17).items.filter(({ ingredient }) => ingredient.id === 'margarine');
  assert.equal(asked.length, 1, 'it is asked for again');
  const counted5 = { ...off, ...counted(off, TUE17, 'sugar', 5, newId) };
  const both = { ...counted5, ...putBack(counted5, evening, 'margarine') };
  assert.deepEqual([stockOf(both).margarine, stockOf(both).sugar, both.stockMoves.at(-1).cause], [300, 5, 'fix']);
});

test('cakes that are decorated on more than one day: a box for each, on the list and off the stock', () => {
  const base = filled('case-a', MON8);
  const box = { ...base.ingredients.find(({ id }) => id === 'jars'), id: 'box', name: 'Dus kue', stock: 0, packSize: 1, place: 9 };
  const menus = base.menus.map((menu) => (menu.id === 'birthday-cake' ? { ...menu, recipe: { makes: 1, half: false, doughKeeps: false, items: [{ ingredientId: 'flour', qty: 200 }] }, perUnit: [{ ingredientId: 'box', qty: 1 }] } : menu));
  let split = 0;
  for (const units of [1, 4, 6, 8]) {
    const orders = [ordered('Sari', [['birthday-cake', units - 1 || 1]], 3, 16), ...(units > 1 ? [ordered('Dewi', [['birthday-cake', 1]], 3, 16)] : [])];
    const plan = planned({ ...base, ingredients: [...base.ingredients, box], menus, orders, plan: undefined }, MON8);
    const list = shoppingOf(plan, MON8, shoppingOf(plan, MON8).days.at(-1));
    split += plan.plan.loads.filter(({ sittings }) => sittings).length;
    assert.equal(list.items.find(({ ingredient }) => ingredient.id === 'box').need, units, `${units} cakes`);
    const start = buyAll(plan, MON8, list.until);
    assert.equal(stockOf(start).box, units);
    if (!list.clashing.length) assert.equal(stockOf(settled(start, at(4, 0))).box, 0, `${units} cakes are packed`);
  }
  assert.ok(split > 0, 'some are decorated on two days');
});

test('an order that is cleared away: its work comes back before the pickup, and stays used after it', () => {
  const without = (data, now) => ({ ...data, orders: [], plan: clearedAway(data.plan, data.orders, now) });
  assert.deepEqual(stockOf(settled(without(settled(shopped(), TUE17), TUE17), TUE17)), AFTER_SHOPPING);
  const now = at(2, 17);
  const over = settled(shopped(), now);
  assert.deepEqual(stockOf(settled(without(over, now), now)), stockOf(over));
  const example = { ...over, orders: over.orders.map((order) => ({ ...order, isExample: true })) };
  assert.deepEqual(stockOf(settled(without(example, now), now)), AFTER_SHOPPING);
});

test('a cancelled order fills no more jars, and those that were filled stay used', () => {
  const cancelled = (data) => ({ ...data, orders: data.orders.map((order) => ({ ...order, status: 'cancelled' })) });
  assert.equal(stockOf(settled(cancelled(settled(shopped(), at(2, 13))), at(2, 15, 30))).jars, 12);
  const packed = settled(shopped(), at(2, 15, 30));
  assert.equal(stockOf(packed).jars, 0);
  assert.equal(stockOf(settled(cancelled(packed), at(2, 15, 40))).jars, 0);
});

test('what a package needs ready made goes into the stock, and out when it is put together', () => {
  const data = filled('case-a', MON8);
  const menus = data.menus.map((menu) => (menu.id === 'hampers' ? { ...menu, goods: [{ id: 'g1', name: 'Kotak hampers', units: 1 }] } : menu));
  const start = buyAll(settled(planned({ ...data, menus, plan: undefined, orders: [ordered('Sari', [['hampers', 3]], 4, 10)] }, MON8), MON8), MON8);
  const box = (one) => one.ingredients.find(({ name }) => name === 'Kotak hampers').stock;
  assert.equal(box(start), 3);
  assert.deepEqual(shoppingOf(start, MON8).goods, []);
  assert.equal(box(settled(start, at(4, 10))), 0);
});

test('what to weigh today, and what to buy before a new order', () => {
  const data = shopped();
  const [dough] = doughsOn(data, at(1, 9), dayOf(at(1, 0)));
  assert.deepEqual([dough.menu.id, dough.batches, dough.lines[0].qty, dough.lines[0].each], ['nastar', 2, 1000, 500]);

  const order = { id: 'asked', pickDate: dateAt(2), pickMinute: 960, items: [{ id: 'item', menuId: 'nastar', units: 12 }], slack: SAFE };
  const empty = { ...settled(filled('case-a', MON8), MON8), orders: [], plan: undefined };
  const loads = rearrange(openKitchen(empty), { ...stateFor(empty, MON8), orders: [order] }).plan.loads;
  const first = toBuyFirst(empty, MON8, order, loads);
  assert.equal(first.before, at(1, 11));
  assert.equal(first.names.length, 6);
  const full = { ...empty, ingredients: empty.ingredients.map((one) => ({ ...one, stock: 100000 })) };
  assert.equal(toBuyFirst(full, MON8, order, loads), null);
});

test('a backup carries the moves; damaged ones cost her neither the orders nor the stock', () => {
  const evening = settled(shopped(), TUE17);
  const stores = { ...filled('empty', MON8), ...evening };
  const text = JSON.stringify(backupOf(stores, TUE17));
  assert.deepEqual(readBackup(text).stores.stockMoves, evening.stockMoves);
  const broken = readBackup(text.replace(/"cause":"make"/, '"cause":"bake"')).stores;
  assert.deepEqual(broken.stockMoves, []);
  assert.deepEqual(stockOf(settled({ ...broken, buyers: [] }, TUE17)), TUESDAY_EVENING);
});

test('fractions as in a home recipe; spoons only of what is poured', () => {
  assert.deepEqual(['1/2 kg', '1 1/2 kg', '\u00bd kg', '1\u00bc kg', '3/0 kg', '2 sdm'].map((text) => readQuantity(text, 'g')), [500, 1500, 500, 1250, null, null]);
  assert.deepEqual(['2 sdm', '1/2 sdt'].map((text) => readQuantity(text, 'ml')), [30, 2.5]);
});

test('made-up weeks: she buys the list once, and the stock lasts exactly to the end, however often she looks', () => {
  let seed = 604;
  const random = (most) => { seed = (seed * 48271) % 2147483647; return seed % most; };
  let compared = 0;
  for (let week = 0; week < 40; week++) {
    const recipe = { ...nastarRecipe().recipe, makes: 1 + random(6), doughKeeps: random(2) === 1, half: random(3) === 0 };
    const base = filled('case-a', MON8);
    const orders = Array.from({ length: 1 + random(5) }, (_, index) => ordered(`o${index}`, [['nastar', 1 + random(6)], ...(random(3) ? [] : [['hampers', 1 + random(3)]])], 1 + random(6), 10 + random(7)));
    const plain = planned({ ...base, plan: undefined, orders, menus: base.menus.map((menu) => (menu.id === 'nastar' ? { ...menu, recipe } : menu)) }, MON8);
    const all = shoppingOf(plain, MON8);
    if (shoppingOf(plain, MON8, all.days.at(-1)).clashing.length) continue;
    const list = shoppingOf(plain, MON8, all.days.at(-1));
    const start = buyAll(plain, MON8, all.days.at(-1));
    const left = Object.fromEntries([...list.items, ...list.enough].map(({ ingredient, left: rest }) => [ingredient.id, rest]));

    let stepped = start;
    for (let now = MON8; now < MON8 + 8 * DAY; now += 35 + random(200)) {
      stepped = settled(stepped, now);
      const next = shoppingOf(stepped, now);
      assert.deepEqual(shoppingOf(stepped, now, next.days.at(-1)).items, [], `week ${week}: short at ${now - MON8}`);
      const back = settled(notMade(stepped, now, () => random(2) === 0), now);
      const again = settled({ ...back, plan: stepped.plan }, now);
      assert.deepEqual(stockOf(again), stockOf(stepped), `week ${week}: not the same after the way back`);
    }
    const end = MON8 + 8 * DAY;
    assert.deepEqual(stockOf(settled(stepped, end)), { ...stockOf(start), ...left }, `week ${week}: what is left`);
    assert.deepEqual(stockOf(settled(start, end)), stockOf(settled(stepped, end)), `week ${week}: looked at once`);
    compared++;
  }
  assert.ok(compared > 20, `${compared} weeks`);
});

test('made-up weeks with too little in the cupboard: she buys, cancels and says "belum"; every way back is exact, every move adds up', () => {
  let seed = 7129;
  const random = (most) => { seed = (seed * 48271) % 2147483647; return seed % most; };
  let compared = 0;
  let short = 0;
  for (let week = 0; week < 40; week++) {
    const base = filled('case-a', MON8);
    const recipe = { ...nastarRecipe().recipe, makes: 1 + random(6), doughKeeps: random(2) === 1, half: random(3) === 0 };
    const cake = { recipe: { makes: 1 + random(2), half: false, doughKeeps: false, items: [{ ingredientId: 'flour', qty: 200 }, { ingredientId: 'eggs', qty: 3 }] }, perUnit: [{ ingredientId: 'jars', qty: 1 }] };
    const menus = base.menus.map((menu) => (menu.id === 'nastar' ? { ...menu, recipe } : menu.id === 'birthday-cake' ? { ...menu, ...cake } : menu));
    const orders = Array.from({ length: 2 + random(4) }, (_, index) => ordered(`o${index}`, [random(3) ? ['nastar', 1 + random(6)] : ['birthday-cake', 1 + random(4)]], 1 + random(5), 10 + random(7)));
    const first = Object.fromEntries(base.ingredients.map(({ id }) => [id, random(3) * random(900)]));
    let data = planned({ ...base, plan: undefined, orders, menus, ingredients: base.ingredients.map((one) => ({ ...one, stock: first[one.id] })) }, MON8);
    for (let now = MON8; now < MON8 + 7 * DAY; now += 120 + random(400)) {
      data = settled(data, now);
      const what = random(5);
      if (what === 0) data = { ...data, ...bought(data, now, { items: shoppingOf(data, now).items.filter(() => random(2)) }, newId) };
      if (what === 1) {
        const buys = data.stockMoves.filter((move) => canUnbuy(data, move));
        if (buys.length) {
          const move = buys[random(buys.length)];
          const off = settled({ ...data, ...notBought(data, move.id) }, now);
          assert.deepEqual(settled({ ...off, ...putBack(off, data, move.ingredientId) }, now), data, `week ${week}: a wrong tap`);
          data = off;
        }
      }
      if (what === 2 && random(3) === 0) data = settled({ ...data, orders: data.orders.map((order, index) => (index === 0 ? { ...order, status: 'cancelled' } : order)) }, now);
      if (what > 2) {
        const back = settled(notMade(data, now, () => random(2) === 0), now);
        const again = settled({ ...back, plan: data.plan }, now);
        assert.deepEqual(stockOf(again), stockOf(data), `week ${week}: the way back`);
        compared++;
        if (random(2)) data = back;
      }
      for (const { id, stock } of data.ingredients) {
        const moved = data.stockMoves.filter(({ ingredientId }) => ingredientId === id).reduce((total, { qty }) => total + qty, 0);
        assert.ok(stock >= 0 && Math.abs(first[id] + moved - stock) < 0.01, `week ${week}: ${id} ${first[id]} ${moved} ${stock}`);
        if (stock === 0) short++;
      }
    }
  }
  assert.ok(compared > 100 && short > 100, `${compared} ways back, ${short} times nothing left`);
});
