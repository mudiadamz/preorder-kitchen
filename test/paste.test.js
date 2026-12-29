// From what was read in a chat to the orders that are kept. Monday 28 December 2026, 08.00, the example kitchen.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rearrange } from '../src/answer.js';
import { exampleKitchen, exampleMenus } from '../src/examples.js';
import { openKitchen } from '../src/kitchen.js';
import { readOrder } from '../src/reading.js';
import { apart, changedOrder, corrected, draftsFrom, missingIn, notMeant, ordersFrom, replacing, reviewed, totalOf, twinOf, withMenu, withOrders } from '../src/paste.js';
import { answerList } from '../src/fit-list.js';
import { startOf } from '../src/planner.js';
import { planRecord, stateFor } from '../src/progress.js';
import { MON8 } from './helpers.js';

const kitchen = openKitchen(exampleKitchen());
let ids = 0;
const newId = () => `id-${++ids}`;

const names = { nastar: 'Nastar', kastengel: 'Kastengel', brownies: 'Brownies' };
const reading = (buyer, what, more = {}) => ({
  buyer, phone: '', pickDate: '2026-12-30', pickMinute: 960, delivery: false, address: '', unknown: [], unread: [], doubts: [],
  items: Object.entries(what).map(([menuId, units]) => ({ menuId, menuName: names[menuId], units, price: 1000, doubts: [] })),
  ...more,
});
const draftsOf = (...readings) => draftsFrom(readings, newId).drafts;
const review = (drafts, orders = []) => reviewed(drafts, { kitchen, now: MON8, orders });
const kept = (drafts, orders = []) => ordersFrom(drafts, { orders, now: MON8 });
const three = () => draftsOf(reading('Rina', { nastar: 2, kastengel: 1 }), reading('Bu Sari', { brownies: 1 }, { pickMinute: 600 }), reading('Dewi', { nastar: 3 }));

test('three buyers become three orders, numbered on, and all of them get a place', () => {
  const drafts = three();
  assert.deepEqual(totalOf(drafts).map(({ menuName, units }) => `${menuName} ${units}`), ['Nastar 5', 'Kastengel 1', 'Brownies 1']);
  assert.ok(review(drafts).every(({ ready }) => ready));
  const orders = kept(drafts, [{ no: 7 }]);
  assert.deepEqual(orders.map(({ no, buyer, status, holdsSlot }) => [no, buyer, status, holdsSlot]), [[8, 'Rina', 'confirmed', true], [9, 'Bu Sari', 'confirmed', true], [10, 'Dewi', 'confirmed', true]]);
  assert.equal(new Set(orders.flatMap(({ id, items }) => [id, ...items.map((item) => item.id)])).size, 7, 'every id is its own');
  assert.deepEqual(rearrange(kitchen, { orders, now: MON8 }).clashes, []);
});

test('what is missing keeps a card back, and only that card', () => {
  const missing = (...args) => missingIn(draftsOf(reading(...args))[0], kitchen, MON8);
  assert.deepEqual(missing('Rina', { nastar: 2 }), []);
  assert.deepEqual(missing('Rina', { nastar: 2 }, { pickDate: '' }), ['date']);
  assert.deepEqual(missing('', { nastar: 2 }), ['name']);
  assert.deepEqual(missing('', { nastar: 2 }, { unread: ['yang kemarin'] }), ['name'], 'words nobody understood are no name');
  assert.deepEqual(missing('Rina', {}, { unknown: [{ name: 'lidah kucing', units: 3 }] }), ['items']);
  assert.deepEqual(missing('Rina', { nastar: 2 }, { pickDate: '2026-12-28', pickMinute: 420 }), ['past']);
  assert.deepEqual(missing('Rina', { nastar: 2 }, { pickDate: '2027-06-01' }), ['far']);
  assert.deepEqual(review(draftsOf(reading('Rina', { nastar: 2 }), reading('Dewi', { nastar: 1 }, { pickDate: '' }))).map(({ ready }) => ready), [true, false]);
});

test('a line without any food is no order, but its words are not lost', () => {
  const { drafts, unread } = draftsFrom([reading('Rina', { nastar: 1 }), reading('', {}, { unread: ['makasih semuanya'] })], newId);
  assert.equal(drafts.length, 1);
  assert.deepEqual(unread, ['makasih semuanya']);
});

test('the same list pasted twice is asked about, card by card', () => {
  const orders = kept(three());
  const again = three();
  assert.deepEqual(review(again, orders).map(({ twin, ready }) => [twin, ready]), [['saved', false], ['saved', false], ['saved', false]]);
  const added = { ...again[0], choice: 'add' };
  assert.deepEqual(review([added], orders).map(({ twin, ready }) => [twin, ready]), [[null, true]]);

  const twin = (draft, list = orders) => twinOf(draft, [draft], list);
  assert.equal(twin(draftsOf(reading(' RINA ', { kastengel: 1, nastar: 2 }))[0]), 'saved', 'capitals and the order of the items do not matter');
  assert.equal(twin(draftsOf(reading('Rina', { nastar: 3, kastengel: 1 }))[0]), null, 'another amount');
  assert.equal(twin(draftsOf(reading('Rina', { nastar: 2, kastengel: 1 }, { pickDate: '2026-12-31' }))[0]), null, 'another day');
  assert.equal(twin(again[0], orders.map((order) => ({ ...order, status: 'cancelled' }))), null, 'cancelled is gone');
  assert.equal(twin(again[0], orders.map((order) => ({ ...order, isExample: true }))), null, 'an example is nobody');
  const nameless = draftsOf(reading('', { nastar: 2 }), reading('', { nastar: 2 }));
  assert.equal(twinOf(nameless[1], nameless, []), null, 'two without a name are two');
});

test('pasted again after an amount changed: asked about, and replaced it stays one order', () => {
  const saved = kept(three()).map((order, index) => (index ? order : {
    ...order, note: 'pita merah', pickMinute: 600, status: 'waiting', payments: [{ at: 1, amount: 500, kind: 'dp', note: '' }], items: order.items.map((item) => ({ ...item, price: 900 })),
  }));
  const again = draftsOf(reading('rina', { nastar: 3 }, { unread: ['cepet ya'] }), reading('Bu Sari', { brownies: 1 }, { pickMinute: 600 }), reading('Yuni', { kastengel: 1 }));
  const seen = review(again, saved);
  assert.deepEqual(seen.map(({ twin, ready }) => [twin, ready]), [['changed', false], ['saved', false], [null, true]]);
  assert.equal(seen[0].old, saved[0]);

  const draft = replacing(again[0], saved[0]);
  assert.deepEqual(review([draft], saved).map(({ twin, ready }) => [twin, ready]), [[null, true]]);
  const [order] = kept([draft], saved);
  assert.deepEqual([order.id, order.no, order.buyer, order.status, order.pickMinute, order.note], [saved[0].id, saved[0].no, 'Rina', 'waiting', 600, 'pita merah. cepet ya']);
  assert.deepEqual(order.items, [{ ...saved[0].items[0], units: 3 }], 'its id and its price stay, the kastengel is gone');
  assert.deepEqual(order.payments, saved[0].payments);
  const all = withOrders(saved, kept([draft, again[2]], saved));
  assert.deepEqual(all.map(({ no, buyer }) => [no, buyer]), [[1, 'Rina'], [2, 'Bu Sari'], [3, 'Dewi'], [4, 'Yuni']]);
  assert.equal(replacing({ ...again[0], hasTime: true }, saved[0]).order.pickMinute, 960, 'an hour that was said counts');

  const own = apart(draft, newId);
  assert.deepEqual(review([own], saved).map(({ twin }) => twin), ['changed'], 'she is asked again');
  assert.notEqual(own.order.id, saved[0].id);
  assert.deepEqual([own.order.payments, own.paid], [[], 0]);
});

test('who counts as the same buyer, and which of her orders', () => {
  const old = (buyer, what, more) => kept(draftsOf(reading(buyer, what, more)))[0];
  const asks = (draft, ...orders) => Boolean(changedOrder(draft, [draft], orders));
  const [rina] = draftsOf(reading('Rina', { nastar: 3 }));
  assert.equal(asks(rina, old('Rina', { nastar: 2 })), true);
  assert.equal(asks(rina, old('Rina', { nastar: 2 }, { pickDate: '2026-12-31' })), false, 'another day');
  assert.equal(asks(rina, { ...old('Rina', { nastar: 2 }), status: 'cancelled' }), false);
  assert.equal(asks(rina, { ...old('Rina', { nastar: 2 }), isExample: true }), false);
  const [home] = draftsOf(reading('Rina', { nastar: 3 }, { address: 'blok B5' }));
  assert.equal(asks(home, old('Rina', { nastar: 2 }, { address: 'Blok b5' })), true);
  assert.equal(asks(home, old('Rina', { nastar: 2 }, { address: 'blok C7' })), false, 'another house');
  const [called] = draftsOf(reading('Rina', { nastar: 3 }, { phone: '0812-3456-7890' }));
  assert.equal(asks(called, old('Rina', { nastar: 2 }, { phone: '081111111111' })), false, 'another number');
  assert.equal(asks(called, old('Bu Rina', { nastar: 2 }, { phone: '+62 812 3456 7890' })), true, 'the same number');

  const orders = [old('Rina', { nastar: 2 }), old('Rina', { kastengel: 1 })];
  const drafts = draftsOf(reading('Rina', { nastar: 2 }), reading('Rina', { kastengel: 3 }), reading('Rina', { brownies: 1 }));
  assert.deepEqual(review(drafts, orders).map(({ twin, old: before }) => [twin, before?.id]), [['saved', undefined], ['changed', orders[1].id], ['changed', orders[1].id]]);
  drafts[1] = replacing(drafts[1], orders[1]);
  assert.deepEqual(review(drafts, orders).map(({ twin }) => twin), ['saved', null, null], 'an order is replaced once');
});

test('replacing: the old one takes no place in the answer, and what is made of it counts', () => {
  const data = { ...exampleKitchen(), orders: [], plan: null };
  const at = (orders, now, inHand) => stateFor({ ...data, orders, plan }, now, inHand);
  let plan = null;
  const saved = kept(draftsOf(reading('Rina', { nastar: 24 })));
  const made = rearrange(kitchen, { orders: saved, now: MON8 }).plan;
  plan = planRecord({ ...data, orders: saved }, made.loads, MON8, newId);
  const draft = replacing(draftsOf(reading('Rina', { nastar: 26 }))[0], saved[0]);
  const list = kept([draft], saved);
  assert.equal(answerList(kitchen, at(saved, MON8), list).say, 'some', 'beside the old one there is no place');
  assert.notEqual(answerList(kitchen, at(saved, MON8, [saved[0].id]), list).say, 'some', 'in its place there is');
  const later = Math.min(...plan.loads.map(startOf)) + 1;
  const state = at(saved, later, [saved[0].id]);
  assert.ok(state.begun.length > 0 && state.begun[0].for[0].key === `${list[0].id}/${list[0].items[0].id}`);
});

test('twice in one paste: the second is asked about, until the first is skipped', () => {
  const [first, second] = draftsOf(reading('Rina', { nastar: 2 }), reading('Rina', { nastar: 2 }));
  assert.deepEqual(review([first, second]).map(({ twin }) => twin), [null, 'above']);
  const skipped = review([{ ...first, choice: 'skip' }, second]);
  assert.deepEqual(skipped.map(({ twin, ready }) => [twin, ready]), [[null, false], [null, true]]);
  assert.deepEqual(totalOf([{ ...first, choice: 'skip' }, second]).map(({ menuName, units }) => [menuName, units]), [['Nastar', 2]], 'skipped is not counted');
});

test('food that is not in the menu: added on every card that asks for it, or written in the note', () => {
  const unknown = [{ name: 'lidah kucing', units: 3 }];
  const drafts = draftsOf(reading('Rina', { nastar: 2 }, { unknown, unread: ['jangan terlalu manis'] }), reading('Dewi', {}, { unknown: [{ name: 'Lidah Kucing', units: 1 }] }));
  assert.equal(kept([drafts[0]])[0].note, 'jangan terlalu manis. Belum ada di menu: lidah kucing 3');
  const menu = { id: 'cat-tongue', name: 'Lidah kucing', price: 60000 };
  const after = withMenu(drafts, 'lidah kucing', menu, newId);
  assert.deepEqual(after.map(({ order }) => order.items.map(({ menuId, units }) => [menuId, units])), [[['nastar', 2], ['cat-tongue', 3]], [['cat-tongue', 1]]]);
  assert.deepEqual(after.map((draft) => draft.unknown), [[], []]);
  assert.equal(kept([after[0]])[0].note, 'jangan terlalu manis');
  assert.equal(kept([after[0]])[0].items[1].price, 60000);
});

test('food that looks like one menu is not taken before she says so', () => {
  const lapis = { id: 'lapis', name: 'Lapis legit', price: 90000, variants: [] };
  const unknown = (units) => [{ name: 'lapis', units, maybe: 'lapis' }];
  const drafts = draftsOf(reading('Rina', { nastar: 2 }, { unknown: unknown(2) }), reading('Dewi', {}, { unknown: unknown(1) }));
  assert.deepEqual(kept([drafts[0]])[0].items.map(({ menuId }) => menuId), ['nastar']);
  assert.equal(kept([drafts[0]])[0].note, 'Belum ada di menu: lapis 2');
  const itemsOf = (list) => list.map(({ order }) => order.items.map(({ menuId, units }) => [menuId, units]));
  assert.deepEqual(itemsOf(withMenu(drafts, 'lapis', lapis, newId)), [[['nastar', 2], ['lapis', 2]], [['lapis', 1]]]);
  const refused = notMeant(drafts, 'lapis');
  assert.deepEqual(refused.map((draft) => draft.unknown), [[{ name: 'lapis', units: 2 }], [{ name: 'lapis', units: 1 }]]);
  assert.deepEqual(itemsOf(refused), [[['nastar', 2]], []]);

  const sized = { ...lapis, variants: [{ id: 'small', name: 'Kecil' }, { id: 'big', name: 'Besar' }] };
  const [draft] = withMenu(drafts, 'lapis', sized, newId);
  assert.deepEqual(draft.doubts.items[draft.order.items[1].id], ['variant'], 'which size is still asked');
});

test('food she says is a menu that is on the card already is added to that item', () => {
  const lapis = { ...exampleMenus()[0], id: 'lapis', name: 'Lapis legit', price: 90000, shortNames: [], variants: [] };
  const read = readOrder('lapis 2 sama lapis legit 1, nastar 1', { menus: [...exampleMenus(), lapis], now: MON8 });
  const drafts = draftsOf(read, reading('Dewi', { nastar: 3 }));
  const before = structuredClone(drafts);
  const [first, other] = withMenu(drafts, 'lapis', { ...lapis, price: 95000 }, newId);
  const [item, nastar] = drafts[0].order.items;
  assert.deepEqual(first.order.items, [{ ...item, units: 3 }, nastar], 'one line, with its id, price and place');
  assert.deepEqual([item.units, item.price, first.unknown], [1, 90000, []]);
  assert.equal(other, drafts[1]);
  assert.deepEqual(drafts, before, 'what was given stays as it was');
});

test('food she says is a menu stays a line of its own when joining would lose or guess something', () => {
  const lapis = { id: 'lapis', name: 'Lapis legit', price: 90000, variants: [] };
  const sized = { ...lapis, variants: [{ id: 'small', name: 'Kecil' }, { id: 'big', name: 'Besar' }] };
  /** The card with this item of the menu on it, after "lapis 2" was said to be that menu: [units, doubts] of every line. */
  const lines = (menu, { note = '', ...item } = {}) => {
    const [draft] = draftsOf(reading('Rina', {}, { items: [{ menuId: 'lapis', menuName: 'Lapis legit', units: 1, price: 90000, doubts: [], ...item }], unknown: [{ name: 'lapis', units: 2, maybe: 'lapis' }] }));
    draft.order.items[0].note = note;
    const [{ order, doubts }] = withMenu([draft], 'lapis', menu, newId);
    assert.deepEqual(order.items[0], { ...draft.order.items[0], units: order.items[0].units });
    return order.items.map(({ id, units }) => [units, doubts.items[id] ?? []]);
  };
  assert.deepEqual(lines(lapis), [[3, []]]);
  assert.deepEqual(lines(sized, { variantId: 'small', variantName: 'Kecil' }), [[1, []], [2, ['variant']]], 'a size was chosen there');
  assert.deepEqual(lines(sized), [[1, []], [2, ['variant']]], 'the size is not asked there');
  assert.deepEqual(lines(lapis, { units: null }), [[null, []], [2, []]], 'no amount');
  assert.deepEqual(lines(lapis, { doubts: ['units'] }), [[1, ['units']], [2, []]], 'an unsure amount');
  assert.deepEqual(lines(lapis, { doubts: ['menu'] }), [[1, ['menu']], [2, []]], 'an unsure menu');
  assert.deepEqual(lines(lapis, { note: 'tanpa kismis' }), [[1, []], [2, []]], 'a note of its own');
  assert.deepEqual(lines(sized, { doubts: ['variant'] }), [[3, ['variant']]], 'the size is asked once for all');
  assert.deepEqual(lines(sized, { doubts: ['units', 'variant'] }), [[1, ['units', 'variant']], [2, ['variant']]]);
});

test('a sum above the most of one item keeps the card back, it does not slip by as two lines', () => {
  const nastar = kitchen.menu('nastar');
  const [draft] = withMenu(draftsOf(reading('Rina', { nastar: 600 }, { unknown: [{ name: 'nas', units: 600, maybe: 'nastar' }] })), 'nas', nastar, newId);
  assert.deepEqual(draft.order.items.map(({ units }) => units), [1200]);
  assert.deepEqual(missingIn(draft, kitchen, MON8), ['tooMany']);
});

test('doubts stand beside the order, are not kept with it, and go once the card was corrected', () => {
  const [draft] = draftsOf(reading('Rina', { nastar: 1 }, { doubts: ['time'], items: [{ menuId: 'nastar', menuName: 'Nastar', units: 1, price: 0, doubts: ['units'] }] }));
  const [item] = draft.order.items;
  assert.equal(draft.doubts.time, true);
  assert.deepEqual(draft.doubts.items[item.id], ['units']);
  assert.ok(!('doubts' in kept([draft])[0].items[0]));
  const fixed = corrected(draft, { ...draft.order, items: [{ ...item, units: 4 }, { ...item, id: 'empty-line', units: null }] }, 50000);
  assert.deepEqual(fixed.doubts, { items: {} });
  assert.deepEqual(fixed.order.items.map(({ units }) => units), [4]);
  const [order] = kept([fixed]);
  assert.deepEqual(order.payments.map(({ amount, kind }) => [amount, kind]), [[50000, 'pay']]);
});

test('an amount that was emptied keeps the card back and breaks nothing', () => {
  const [draft] = draftsOf(reading('Rina', { nastar: 2 }));
  const emptied = corrected(draft, { ...draft.order, items: [{ ...draft.order.items[0], units: null }] }, 0);
  assert.deepEqual(missingIn(emptied, kitchen, MON8), ['amount']);
  assert.deepEqual(totalOf([emptied]), []);
});
