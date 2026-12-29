import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asideFor, backupOf, readBackup } from '../src/backup.js';
import { caseIngredients } from '../src/examples.js';
import { filled } from '../src/fills.js';
import { printOf } from '../src/migrations.js';
import { packText, quantityText, readQuantity } from '../src/quantities.js';
import { ingredientNameProblem, menusWith, recipeProblem, withRecipe } from '../src/recipes.js';
import { emptyStores } from '../src/store.js';
import { MON8 } from './helpers.js';

test('amounts are read the way they are written', () => {
  const grams = { 500: 500, '1.500': 1500, '1 kg': 1000, '1,5kg': 1500, '0.5 kg': 500, '2 ons': 200, '62,5': 62.5, '1.000 g': 1000, '1 liter': null, abc: null, '': null, '-5': null, '2 kg 1': null, '9999 kg': null };
  for (const [text, amount] of Object.entries(grams)) assert.equal(readQuantity(text, 'g'), amount, text);
  assert.deepEqual(['1 liter', '250ml', '1 kg'].map((text) => readQuantity(text, 'ml')), [1000, 250, null]);
  assert.deepEqual(['12', '2 lusin', '10 butir', '5 g'].map((text) => readQuantity(text, 'piece')), [12, 24, 10, null]);
});

test('and written the way they are read', () => {
  assert.deepEqual([[1500, 'g'], [62.5, 'g'], [7, 'piece'], [0.1 + 0.2, 'ml']].map((one) => quantityText(...one)), ['1.500 g', '62,5 g', '7', '0,3 ml']);
  assert.deepEqual([[1000, 'g'], [200, 'g'], [1500, 'ml'], [1000, 'piece']].map((one) => packText(...one)), ['1 kg', '200 g', '1,5 liter', '1.000']);
});

test('a recipe is kept without its blank rows, and not at all without ingredients', () => {
  const blank = { ingredientId: '', qty: undefined };
  const eggs = { ingredientId: 'eggs', qty: 4 };
  const recipe = { makes: 4, half: false, doughKeeps: true, items: [eggs, blank] };
  const menu = { name: 'Nastar', recipe, perUnit: [blank], variants: [{ id: 'a', perUnit: [blank] }, { id: 'b', perUnit: [eggs] }] };
  assert.deepEqual(withRecipe(menu), { name: 'Nastar', recipe: { ...recipe, items: [eggs] }, variants: [{ id: 'a' }, { id: 'b', perUnit: [eggs] }] });
  assert.deepEqual(withRecipe({ name: 'Nastar', recipe: { ...recipe, items: [] }, perUnit: [] }), { name: 'Nastar' });
  assert.equal(recipeProblem(menu), null);
  assert.equal(recipeProblem({ ...menu, perUnit: [{ ingredientId: 'eggs', qty: null }] }).kind, 'amount');
  assert.equal(recipeProblem({ ...menu, variants: [{ id: 'a', perUnit: [{ ingredientId: '', qty: 2 }] }] }).kind, 'ingredient');
});

test('an ingredient: its name once, and who needs it', () => {
  const list = caseIngredients();
  assert.deepEqual([' ', ' TELUR', 'Vanili'].map((name) => ingredientNameProblem(name, list, 'new')), ['empty', 'taken', null]);
  assert.equal(ingredientNameProblem('Telur', list, 'eggs'), null);
  const { menus } = filled('case-a', MON8);
  assert.deepEqual(['jars', 'flour', 'vanilla'].map((id) => menusWith(id, menus).map((menu) => menu.id)), [['nastar'], ['nastar'], []]);
});

test('a backup carries ingredients and recipes; a damaged one is refused before anything is touched', () => {
  const stores = { ...filled('case-a', MON8), shoppingExtras: [{ id: 'x', text: 'tisu, 2', done: false }] };
  const file = JSON.stringify(backupOf(stores, MON8));
  const { stores: again } = readBackup(file);
  assert.deepEqual([again.ingredients, again.menus, again.shoppingExtras], [stores.ingredients, stores.menus, stores.shoppingExtras]);
  const damaged = (change) => {
    const copy = JSON.parse(file);
    change(copy.stores);
    return readBackup(JSON.stringify(copy)).problem;
  };
  assert.equal(damaged((one) => { one.ingredients[0].base = 'spoon'; }), 'broken');
  assert.equal(damaged((one) => { one.ingredients[0].packSize = 0; }), 'broken');
  assert.equal(damaged((one) => { one.ingredients[0].stock = 'x'; }), 'broken');
  assert.equal(damaged((one) => { one.menus[0].recipe.makes = 0; }), 'broken');
  assert.equal(damaged((one) => { one.menus[0].recipe.items[0].qty = null; }), 'broken');
  assert.equal(damaged((one) => { delete one.menus[0].recipe; delete one.menus[0].perUnit; }), undefined);
});

test('ingredients count as hers: after them, a restore sets this data aside', () => {
  const plain = filled('example', MON8);
  assert.equal(printOf(plain), printOf({ ...plain, ingredients: undefined, shoppingExtras: undefined }));
  const before = { at: MON8, stores: emptyStores(), print: printOf(plain) };
  const now = { ...plain, ingredients: caseIngredients() };
  assert.equal(asideFor(plain, now, before, MON8 + 5).stores, now);
});
