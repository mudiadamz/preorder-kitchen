import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer } from '../src/answer.js';
import { backupOf, readBackup } from '../src/backup.js';
import { exampleMenus, plainMenu } from '../src/examples.js';
import { filled } from '../src/fills.js';
import { examplesLeft, isLastShown, isUsed, menuToKeep, nameProblem, packingOf, shortNamesIn, takenShortName, withKept } from '../src/menus.js';
import { readOrder } from '../src/reading.js';
import { MON8, WED16, kitchen, order } from './helpers.js';

const menus = exampleMenus();
const nastar = menus[0];
const without = (...ids) => menus.filter((menu) => !ids.includes(menu.id));

test('a name is there, and only once, also beside a menu that is hidden', () => {
  assert.equal(nameProblem('  ', menus), 'empty');
  assert.equal(nameProblem(' putri   SALJU ', menus), 'taken');
  assert.equal(nameProblem('Nastar', menus, 'nastar'), null);
  assert.equal(nameProblem('Kastengel', menus, 'nastar'), 'taken');
  assert.equal(nameProblem('nastar', [{ ...nastar, hidden: true }]), 'hidden');
  assert.equal(nameProblem('Sus kering', menus), null);
});

test('short names: split, tidied, each once, and never one of another menu', () => {
  assert.deepEqual(shortNamesIn(' nas,  nstr ;NAS,, nas  tar '), ['nas', 'nstr', 'nas tar']);
  assert.deepEqual(shortNamesIn(''), []);
  assert.equal(takenShortName(['nas', 'KAST'], menus, 'nastar').menu.id, 'kastengel');
  assert.equal(takenShortName(['brownies'], menus, 'nastar').menu.id, 'brownies');
  assert.equal(takenShortName(['kast'], menus, 'kastengel'), null);
});

test('a short name she adds is read in a chat', () => {
  const changed = withKept(menus, menuToKeep({ ...nastar, shortNames: shortNamesIn('nstr') }, nastar));
  const { items } = readOrder('kak mau nstr 3 ya', { menus: changed, now: MON8 });
  assert.deepEqual(items.map(({ menuId, units }) => [menuId, units]), [['nastar', 3]]);
});

test('examples that are left: not by id, not by name, and a package only with what is in it', () => {
  const ids = (list) => examplesLeft(list).map(({ id }) => id);
  assert.deepEqual(ids(menus), []);
  assert.deepEqual(ids(without('risol', 'hampers')), ['risol', 'hampers']);
  assert.deepEqual(ids(without('nastar', 'hampers')), ['nastar']);
  assert.deepEqual(ids([...without('nastar'), { ...plainMenu, id: 'own', name: 'nastar' }]), []);
  assert.deepEqual(ids(menus.map((menu) => (menu.id === 'risol' ? { ...menu, hidden: true } : menu))), []);
});

test('an example stays one until a number is changed or she says it is right', () => {
  assert.equal(menuToKeep({ ...nastar, name: ' Nastar  keju ', price: 90000 }, nastar).name, 'Nastar keju');
  assert.equal(menuToKeep({ ...nastar, price: 90000 }, nastar).isExample, true);
  assert.equal(menuToKeep({ ...nastar, bake: 30 }, nastar).isExample, false);
  assert.equal(menuToKeep({ ...nastar, toolId: null }, nastar).isExample, false);
  assert.equal(menuToKeep({ ...nastar, isExample: false }, nastar).isExample, false);
  assert.equal(menuToKeep({ ...nastar, unit: ' ' }, nastar).unit, 'toples');
});

test('without a tool there are no trays, no baking and no resting; cooling stays', () => {
  const pudding = menuToKeep({ ...nastar, toolId: null, trays: 3, chill: 30, cool: 120 }, nastar);
  assert.deepEqual([pudding.trays, pudding.bake, pudding.chill, pudding.cool], [1, 0, 0, 120]);
});

test('what is kept can be planned, and comes back from a backup', () => {
  const kept = menuToKeep({ ...plainMenu, id: 'own', name: 'Puding', unit: 'pcs', units: 12, prepPerTray: 30, cool: 180, toolId: null, finishPerUnit: packingOf('pcs') }, plainMenu);
  assert.equal(kept.finishPerUnit, 1);
  const where = kitchen({ menus: [kept] });
  assert.equal(answer(where, { orders: [], now: MON8 }, order([['own', 24]], WED16)).say, 'fits');
  const stores = filled('example', MON8);
  const found = readBackup(JSON.stringify(backupOf({ ...stores, menus: withKept(stores.menus, kept) }, MON8)));
  assert.deepEqual(found.stores.menus.at(-1), kept);
});

test('a changed menu keeps its place, a new one comes last', () => {
  assert.deepEqual(withKept(menus, { ...menus[2], price: 1 }).map(({ id }) => id), menus.map(({ id }) => id));
  assert.equal(withKept(menus, { ...plainMenu, id: 'own' }).at(-1).id, 'own');
});

test('used by an order, a package, the schedule or what is ready: never deleted', () => {
  const data = { menus, orders: [], plan: undefined };
  assert.equal(isUsed('brownies', data), false);
  assert.equal(isUsed('nastar', data), true); // in the package
  assert.equal(isUsed('nastar', { ...data, menus: without('hampers') }), false);
  assert.equal(isUsed('brownies', { ...data, orders: [{ status: 'cancelled', items: [{ menuId: 'brownies' }] }] }), true);
  assert.equal(isUsed('brownies', { ...data, plan: { loads: [{ menuId: 'brownies' }] } }), true);
  assert.equal(isUsed('brownies', { ...data, ready: [{ menuId: 'brownies' }] }), true);
});

test('the last menu that can be chosen stays; a package does not count as one', () => {
  const only = menus.map((menu) => ({ ...menu, hidden: !['nastar', 'hampers'].includes(menu.id) }));
  assert.equal(isLastShown('nastar', only), true);
  assert.equal(isLastShown('nastar', menus), false);
  assert.equal(isLastShown('hampers', only), false);
});
