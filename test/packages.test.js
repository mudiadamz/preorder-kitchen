import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, needMinutes } from '../src/answer.js';
import { backupOf, readBackup } from '../src/backup.js';
import { exampleMenus } from '../src/examples.js';
import { filled, menusWithChoices } from '../src/fills.js';
import { listed, newOrder } from '../src/orders.js';
import { addUp, contentsProblem, goodsText, newPackage, nextPart, partOptions, partsText, priceApart, withContents } from '../src/packages.js';
import { SAFE } from '../src/planner.js';
import { perItem } from '../src/recap.js';
import { itemsRecap } from '../src/texts.js';
import { MON8, WED16, dateAt, kitchen, order, problemsOf } from './helpers.js';

const menus = menusWithChoices(); // Nastar in 500 g and 250 g, Brownies in three toppings
const hampers = menus.find((menu) => menu.id === 'hampers');
const ids = () => { let last = 0; return () => `new-${++last}`; };
const part = (id, menuId, units, variantId) => ({ id, menuId, units, ...(variantId && { variantId }) });
const made = (parts, more) => ({ ...hampers, id: 'mine', name: 'Hampers Lebaran', isExample: false, parts, goods: [], ...more });

test('what can go in: each size by itself, never a package, nothing hidden and nothing twice', () => {
  const some = menus.map((menu) => (menu.id === 'risol' ? { ...menu, hidden: true } : menu));
  const labels = partOptions(some, [part('a', 'kastengel', 1), part('b', 'nastar', 1, 'big')]).map(({ label }) => label);
  assert.deepEqual(labels, ['Nastar 250 g', 'Putri salju', 'Brownies Keju', 'Brownies Almond', 'Brownies Polos', 'Kue ulang tahun 20 cm', 'Kue ulang tahun 16 cm']);
});

test('what a part is now stays to choose: hidden since, or made before its menu got sizes', () => {
  const hidden = part('a', 'risol', 5);
  assert.equal(partOptions(menus.map((menu) => (menu.id === 'risol' ? { ...menu, hidden: true } : menu)), [hidden], hidden)[0].label, 'Risol frozen');
  assert.equal(partOptions(menus, hampers.parts, hampers.parts[0])[0].label, 'Nastar biasa');
  assert.equal(partsText(hampers, menus), '1 Nastar biasa, 1 Kastengel');
  assert.equal(partsText(hampers, exampleMenus()), '1 Nastar, 1 Kastengel');
});

test('a new package starts with one menu, and there is a next part until all are in', () => {
  const fresh = newPackage(menus, ids());
  assert.deepEqual(fresh.parts, [{ id: 'new-2', menuId: 'nastar', variantId: 'big', units: 1 }]);
  const parts = [];
  for (let next = nextPart(menus, parts, '0'); next; next = nextPart(menus, parts, String(parts.length))) parts.push(next);
  assert.equal(parts.length, 10);
});

test('bought one by one: with the price of each size, and nothing said when a price is missing', () => {
  assert.equal(priceApart(made([part('a', 'nastar', 2, 'small'), part('b', 'kastengel', 1)]), menus), 160000);
  assert.equal(priceApart(made([part('a', 'nastar', 1)]), menus.map((menu) => ({ ...menu, price: 0 }))), null);
  assert.equal(priceApart(made([part('a', 'kastengel', null)]), menus), null);
});

test('what is wrong is said of the row it is in; a row that was only opened is not wrong', () => {
  const parts = [part('a', 'nastar', 1)];
  assert.equal(contentsProblem(made(parts, { goods: [{ id: 'g', name: ' ', units: 1 }] })), null);
  for (const units of [null, 0, 501]) assert.deepEqual(contentsProblem(made([part('a', 'nastar', units)])), { kind: 'units', id: 'a' });
  assert.deepEqual(contentsProblem(made(parts, { goods: [{ id: 'g', name: '', units: 3 }] })), { kind: 'name', id: 'g' });
  assert.deepEqual(contentsProblem(made(parts, { goods: [{ id: 'g', name: 'Pita', units: null }] })), { kind: 'units', id: 'g' });
});

test('kept: the same thing once, blank rows gone, and an id never moves to another menu', () => {
  const draft = made([part('nastar', 'brownies', 1, 'plain'), part('x', 'nastar', 2), part('y', 'nastar', 1), part('kastengel', 'kastengel', 1)],
    { goods: [{ id: 'g', name: 'Pita ', units: 1 }, { id: 'h', name: '', units: 1 }, { id: 'i', name: 'pita', units: 2 }] });
  const kept = withContents(draft, hampers, ids());
  assert.deepEqual(kept.parts, [part('new-1', 'brownies', 1, 'plain'), part('nastar', 'nastar', 3), part('kastengel', 'kastengel', 1)]);
  assert.deepEqual(kept.goods, [{ id: 'g', name: 'Pita', units: 3 }]);
});

test('an example stays one with a box added, not with other contents', () => {
  const box = [{ id: 'g', name: 'Kotak', units: 1 }];
  assert.equal(withContents({ ...hampers, goods: box }, hampers, ids()).isExample, true);
  assert.equal(withContents({ ...hampers, parts: [part('nastar', 'nastar', 2), hampers.parts[1]] }, hampers, ids()).isExample, false);
});

test('a size in a package takes the room of that size', () => {
  const where = kitchen({ menus: [made([part('a', 'nastar', 1, 'small'), part('b', 'kastengel', 1)])], variants: { nastar: menus[0].variants } });
  const need = needMinutes(where, order([['mine', 4]], WED16));
  // 2 trays of Nastar and 4 of Kastengel in 3 loads; 8 jars to close and 4 packages to put together
  assert.deepEqual([need.loads, need.hands], [3, 2 * 25 + 4 * 15 + 3 * 5 + 8 * 5 + 4 * 10]);
});

test('25 packages of anything: every schedule holds, and what goes in is ready before it is put together', () => {
  let seed = 7;
  const roll = (most) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * most); };
  let fits = 0;
  for (let round = 0; round < 25; round += 1) {
    const parts = [];
    for (let count = 1 + roll(4); count; count -= 1) {
      const free = partOptions([...menus, ...kitchen().data.menus.filter(({ id }) => id === 'lapis')], parts);
      const { menuId, variantId } = free[roll(free.length)];
      parts.push(part(`p${count}`, menuId, menuId === 'risol' ? 5 : 1 + roll(2), variantId));
    }
    const variants = Object.fromEntries(menus.filter((menu) => menu.variants?.length).map((menu) => [menu.id, menu.variants]));
    const where = kitchen({ menus: [made(parts, { finishPerUnit: roll(20) })], variants });
    const fresh = order([['mine', 1 + roll(5)]], WED16);
    const got = answer(where, { orders: [], now: MON8 }, fresh);
    if (got.say === 'no') continue;
    fits += 1;
    assert.deepEqual(problemsOf(where, [{ ...fresh, slack: got.say === 'fits' ? SAFE : 1 }], got.plan, MON8), [], JSON.stringify(parts));
  }
  assert.ok(fits > 12, `only ${fits} fit`);
});

test('recap: what to buy ready is added up over the packages, and closes the text for the group', () => {
  const one = made([part('a', 'nastar', 1, 'small')], { goods: [{ id: 'g', name: 'Kotak', units: 1 }, { id: 'h', name: 'Pita', units: 2 }] });
  const other = { ...one, id: 'other', name: 'Snack box', goods: [{ id: 'g', name: 'kotak', units: 1 }] };
  const items = [['mine', 3, one.name], ['other', 2, other.name]].map(([menuId, units, menuName]) => ({ id: menuId, menuId, menuName, units, price: 0, note: '' }));
  const { days } = listed([newOrder({ id: 'rina', buyer: 'Rina', items, pickDate: dateAt(2), pickMinute: 960, createdAt: MON8 })], MON8);
  const seen = perItem(days, [...menus, one, other]);
  const goods = goodsText(addUp(seen.flatMap((item) => item.goods)));
  assert.equal(goods, 'Beli jadi: 5 Kotak, 6 Pita.');
  assert.equal(seen[0].choices[0].name, '250 g');
  assert.equal(itemsRecap({ first: 'a', last: 'a', items: [], goods }).split('\n').at(-1), goods);
  assert.equal(goodsText([]), '');
});

test('a backup keeps the contents, and one with a broken package is refused', () => {
  const data = filled('example', MON8);
  const goods = [{ id: 'g', name: 'Kotak', units: 1 }];
  const copy = (change) => ({ ...data, menus: data.menus.map((menu) => (menu.id === 'hampers' ? { ...menu, ...change } : menu)) });
  const read = (stores) => readBackup(typeof backupOf(stores, MON8) === 'string' ? backupOf(stores, MON8) : JSON.stringify(backupOf(stores, MON8)));
  const isFine = (stores) => JSON.stringify(read(stores)).includes('"Kotak"');
  assert.ok(isFine(copy({ goods })));
  assert.ok(!isFine(copy({ goods, parts: [] })));
  assert.ok(!isFine(copy({ goods: [{ ...goods[0], units: 0 }] })));
});
