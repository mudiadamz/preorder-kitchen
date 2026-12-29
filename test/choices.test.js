// Sizes and toppings: what is chosen, how it reads in a sentence and in a recap, and what the kitchen makes of it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer } from '../src/answer.js';
import { menusWithChoices } from '../src/fills.js';
import { listed, newOrder } from '../src/orders.js';
import { draftsFrom, reviewed, totalOf, unchosen, withVariant } from '../src/paste.js';
import { readList } from '../src/reading-list.js';
import { perItem, recapByMenu } from '../src/recap.js';
import { dayRecap } from '../src/texts.js';
import { byMenu, chosen, groupText, isOffered, nextChoice, recapInline, recapLine, rowsFor, unsureOf, withChoice } from '../src/choices.js';
import { MON8, WED16, dateAt, kitchen, order } from './helpers.js';

const menus = menusWithChoices();
const menuOf = (id) => menus.find((menu) => menu.id === id);
const [brownies, nastar, kastengel] = ['brownies', 'nastar', 'kastengel'].map(menuOf);
let ids = 0;
const item = (menu, units, variantId) => ({ id: `item-${++ids}`, ...chosen(menu, variantId), units, note: '' });
const made = (buyer, items, more) => newOrder({ id: buyer, buyer, items, pickDate: dateAt(2), pickMinute: 960, createdAt: MON8, ...more });
const mixed = () => [item(brownies, 2, 'cheese'), item(brownies, 1, 'almond'), item(brownies, 1, 'plain')];

test('what was chosen is written into the item; a price of its own wins, none follows the menu', () => {
  assert.deepEqual(chosen(brownies, 'cheese'), { menuId: 'brownies', menuName: 'Brownies', variantId: 'cheese', variantName: 'Keju', price: 60000 });
  assert.deepEqual([chosen(brownies, 'almond').price, chosen(nastar, 'small').price], [50000, 40000]);
  assert.deepEqual(chosen(kastengel), { menuId: 'kastengel', menuName: 'Kastengel', price: 80000 });
  const changed = withChoice({ ...item(brownies, 3, 'cheese'), id: 'a', note: 'pita' }, brownies, 'almond');
  assert.deepEqual(changed, { id: 'a', note: 'pita', units: 3, menuId: 'brownies', menuName: 'Brownies', variantId: 'almond', variantName: 'Almond', price: 50000 });
  assert.ok(!('variantId' in withChoice(item(brownies, 3, 'cheese'), brownies, 'gone')));
});

test('the rows of the question follow the menu: each choice once, never none, nothing asked twice', () => {
  const rows = (menu, list) => rowsFor(menu, list.map(([variantId, units]) => ({ variantId, units }))).map(({ variantId, units }) => [variantId, units]);
  assert.deepEqual(rows(brownies, [[undefined, 12]]), [['cheese', 12]]);
  assert.deepEqual(rows(brownies, [['cheese', 2], ['almond', 1]]), [['cheese', 2], ['almond', 1]]);
  assert.deepEqual(rows(brownies, [['cheese', 2], ['cheese', 9], ['gone', 1]]), [['cheese', 2]]);
  assert.deepEqual(rows(kastengel, [['cheese', 2], ['almond', 1]]), [[undefined, 3]], 'a menu without choices takes the sum');
  assert.deepEqual(rows(kastengel, [['cheese', 2], ['almond', null]]), [[undefined, null]]);
  assert.deepEqual([nextChoice(brownies, ['cheese']), nextChoice(nastar, ['big', 'small']), nextChoice(kastengel)], ['almond', undefined, undefined]);
});

test('several choices are one line, in a sentence and in a recap', () => {
  const [all] = byMenu(mixed());
  assert.equal(recapLine(all, 'loyang'), 'Brownies 4 loyang: keju 2, almond 1, polos 1');
  assert.equal(recapInline(all), 'Brownies 4 (keju 2, almond 1, polos 1)');
  assert.equal(groupText(all, 'loyang'), '4 loyang Brownies (keju 2, almond 1, polos 1)');
  const [one] = byMenu([item(brownies, 2, 'cheese')]);
  assert.deepEqual([recapLine(one, 'loyang'), groupText(one, 'loyang'), groupText(one)], ['Brownies 2 loyang: keju', '2 loyang Brownies keju', '2 Brownies keju']);
  const [plain] = byMenu([item(kastengel, 3)]);
  assert.deepEqual([recapLine(plain, 'toples'), recapInline(plain), groupText(plain, 'toples')], ['Kastengel 3 toples', 'Kastengel 3', '3 toples Kastengel']);
});

test('a size never runs into its amount, and what nobody chose is said', () => {
  const [sizes] = byMenu([item(nastar, 2, 'big'), item(nastar, 3, 'small')]);
  assert.equal(recapLine(sizes, 'toples'), 'Nastar 5 toples: 2 x 500 g, 3 x 250 g');
  const [some] = byMenu([item(brownies, 1), item(brownies, 2, 'cheese')]);
  assert.equal(recapLine(some, 'loyang'), 'Brownies 3 loyang: keju 2, belum dipilih 1');
  assert.equal(recapLine(byMenu([item(brownies, 3)])[0], 'loyang'), 'Brownies 3 loyang');
});

test('the recap of a day: choices of all orders together, most first, and what is not sure', () => {
  const orders = [
    made('rina', [item(brownies, 1, 'plain'), item(nastar, 2, 'small')]),
    made('dewi', [item(brownies, 3, 'cheese')], { status: 'waiting' }),
    made('sari', [item(brownies, 1, 'plain'), item(kastengel, 4)]),
    made('gone', [item(brownies, 9, 'almond')], { status: 'cancelled' }),
  ];
  const recap = recapByMenu(orders);
  const items = recap.map((one) => recapLine(one, menuOf(one.menuId).unit));
  assert.deepEqual(items, ['Brownies 5 loyang: keju 3, polos 2', 'Kastengel 4 toples', 'Nastar 2 toples: 250 g']);
  assert.equal(unsureOf(recap).map(recapInline).join(', '), 'Brownies 3 (keju)');
  assert.equal(dayRecap({ date: 'Rab 30 Des', items, count: 3 }), 'Rekap Rab 30 Des (3 order):\n- Brownies 5 loyang: keju 3, polos 2\n- Kastengel 4 toples\n- Nastar 2 toples: 250 g');
});

test('by item: the choices in all, on each day, and for each buyer; a package brings its own', () => {
  const box = { ...menuOf('hampers'), parts: [{ id: 'n', menuId: 'nastar', variantId: 'small', units: 2 }] };
  const known = menus.map((menu) => (menu.id === 'hampers' ? box : menu));
  const orders = [made('rina', [item(nastar, 5, 'big'), item(nastar, 1, 'small')]), made('dewi', [item(box, 2)], { pickDate: dateAt(3) })];
  const [one] = perItem(listed(orders, MON8).days, known);
  const short = ({ choices }) => choices.map(({ variantId, units }) => [variantId, units]);
  assert.deepEqual([one.units, short(one), one.days.map(short), one.days[0].orders.map(short)], [10, [['big', 5], ['small', 5]], [[['big', 5], ['small', 1]], [['small', 4]]], [[['big', 5], ['small', 1]]]]);
});

test('the plan: 2 cheese, 1 almond and 1 plain are baked twice; two jars of 250 g take one tray', () => {
  const where = kitchen({ variants: { brownies: brownies.variants, nastar: nastar.variants } });
  const ask = (items) => answer(where, { orders: [], now: MON8 }, order(items, WED16));
  const loads = ({ plan }) => plan.loads.map((load) => load.trays);
  const mix = ask([['brownies', 2, 'cheese'], ['brownies', 1, 'almond'], ['brownies', 1, 'plain']]);
  assert.deepEqual([mix.say, loads(mix)], ['fits', [2, 2]]);
  const jars = ask([['nastar', 2, 'big'], ['nastar', 2, 'small']]);
  assert.deepEqual([jars.say, loads(jars).reduce((sum, trays) => sum + trays, 0)], ['fits', 3]);
});

const read = (text) => {
  const { orders, unread } = readList(text, { menus, now: MON8, usualMinute: 960 });
  return { unread, orders: orders.map(({ buyer, items }) => `${buyer}: ${items.map(({ menuId, variantId, units, doubts }) => `${menuId}${variantId ? `/${variantId}` : ''} ${units}${doubts.map((doubt) => ` ${doubt}?`).join('')}`).join(', ')}`) };
};
const lists = [
  ['List PO Rabu 30 Des\n1. Rina brownies keju 2, almond 1\n2. Bu Sari nastar 250gr 3\n3. Dewi - brownies polos 1, kastengel 2', ['Rina: brownies/cheese 2, brownies/almond 1', 'Bu Sari: nastar/small 3', 'Dewi: brownies/plain 1, kastengel 2']],
  ['PO Rabu 30 Des\nRina nastar 2\nDewi nastar 500 gr 1', ['Rina: nastar 2 variant?', 'Dewi: nastar/big 1']],
  ['PO BROWNIES Rabu 30 Des\n1. Rina keju 2\n2. Dewi almond 1\n3. Bu Sari 2 polos', ['Rina: brownies/cheese 2', 'Dewi: brownies/almond 1', 'Bu Sari: brownies/plain 2']],
  ['OPEN PO NASTAR\nRabu 30 Des\n1. Rina 250gr 2\n2. Dewi 500gr 1', ['Rina: nastar/small 2', 'Dewi: nastar/big 1']],
  // The topping or the size stands above them: in the title, or over a part of the list
  ['PO BROWNIES KEJU Rabu 30 Des\nRina 2\nDewi almond 1', ['Rina: brownies/cheese 2', 'Dewi: brownies/almond 1']],
  ['PO NASTAR 250gr\nRabu 30 Des\n1. Rina 2\n2. Dewi 3', ['Rina: nastar/small 2', 'Dewi: nastar/small 3']],
  ['OPEN PO NASTAR 250gr & 500gr Rabu 30 Des\n1. Rina 250gr 2\n2. Dewi 3', ['Rina: nastar/small 2', 'Dewi: nastar 3 variant?']],
  ['PO BROWNIES Rabu 30 Des\nKeju:\n1. Rina 2\n2. Dewi 1\nAlmond:\n1. Ani 3\n2. Rina 1', ['Rina: brownies/cheese 2, brownies/almond 1', 'Dewi: brownies/cheese 1', 'Ani: brownies/almond 3']],
  ['PO NASTAR\n500 gr\nRina 2\nDewi 1\n250 gr\nAni 3\nPak Budi 4', ['Rina: nastar/big 2', 'Dewi: nastar/big 1', 'Ani: nastar/small 3', 'Pak Budi: nastar/small 4']],
  // Each buyer has it below her own line
  ['PO Rabu 30 Des\n1. Rina brownies 2\nkeju\n2. Dewi brownies 1\nalmond', ['Rina: brownies/cheese 2', 'Dewi: brownies/almond 1']],
];
for (const [text, wanted] of lists) test(`a list with choices: ${text.replace(/\n/g, ' / ')}`, () => assert.deepEqual(read(text).orders, wanted));

for (const [text, wanted] of [
  ['brownies keju almond masing-masing 2. Rina', 'brownies/cheese 2, brownies/almond 2'],
  ['brownies keju, almond masing2 2. Rina', 'brownies/cheese 2, brownies/almond 2'],
  ['brownies keju, nastar 250gr masing-masing 3. Rina', 'brownies/cheese 3, nastar/small 3'],
  ['Kak mau brownies 4 loyang ya, 2 keju 1 almond 1 polos. buat rabu. Rina', 'brownies/cheese 2, brownies/almond 1, brownies/plain 1'],
  ['mau nastar yang 250gr 2 sama yang 500gr 1. Rina', 'nastar/small 2, nastar/big 1'],
  ['brownies 2 loyang, keju. Rina', 'brownies/cheese 2'],
  ['brownies 2, kastengel 1. Rina', 'brownies 2 variant?, kastengel 1'],
  ['brownies 3, keju, almond, polos. Rina', 'brownies/cheese 1 units?, brownies/almond 1 units?, brownies/plain 1 units?'],
]) test(`one buyer, several choices: ${text}`, () => assert.deepEqual(read(text).orders, [`Rina: ${wanted}`]));

test('cards that do not say the size: chosen on one card, or once for all of them', () => {
  const found = readList('PO Rabu 30 Des\nRina nastar 2\nDewi nastar 1, brownies 1\nAni nastar 250gr 1', { menus, now: MON8, usualMinute: 960 });
  const { drafts } = draftsFrom(found.orders, () => `id-${++ids}`);
  const [asked, ...none] = unchosen(drafts);
  assert.deepEqual([asked.menuId, asked.asked.map(({ draft }) => draft.order.buyer), none], ['nastar', ['Rina', 'Dewi'], []], 'one order alone is asked on its own card');
  const { draft, itemIds: [itemId] } = asked.asked[0];
  const next = withVariant(draft, itemId, nastar, 'small');
  assert.deepEqual([next.order.items[0].variantName, next.order.items[0].price, next.doubts.items], ['250 g', 40000, {}]);
  assert.deepEqual([draft.order.items[0].variantId, unchosen([next, ...drafts.slice(1)])], [undefined, []]);
  assert.equal(totalOf([next, ...drafts.slice(1)]).map(recapInline).join(', '), 'Nastar 4 (3 x 250 g, 1 x belum dipilih), Brownies 1');
  assert.ok(reviewed([next], { kitchen: kitchen({ variants: { nastar: nastar.variants } }), now: MON8, orders: [] })[0].ready);
});

test('a hidden size is not offered any more, not in a chat either; an order that has it keeps it', () => {
  const menu = { ...nastar, variants: [...nastar.variants, { id: 'jumbo', name: '1 kg', price: 140000, factor: 2, hidden: true }] };
  assert.deepEqual([nextChoice(menu, ['big', 'small']), isOffered(menu, 'jumbo'), isOffered(menu, 'big')], [undefined, false, true]);
  assert.deepEqual(rowsFor(menu, [{ variantId: 'jumbo', units: 4 }]), [{ variantId: 'big', units: 4 }]);
  assert.deepEqual(chosen(menu, 'jumbo'), { menuId: 'nastar', menuName: 'Nastar', variantId: 'jumbo', variantName: '1 kg', price: 140000 });
  const shown = menus.map((one) => (one.id === 'nastar' ? menu : one));
  const [rina, dewi] = readList('PO NASTAR\nRabu 30 Des\n1 kg\nRina 2\n250 gr\nDewi 3', { menus: shown, now: MON8, usualMinute: 960 }).orders;
  assert.deepEqual([rina.items[0].variantId, rina.items[0].doubts, dewi.items[0].variantId], [undefined, ['variant'], 'small']);
});

test('a menu whose sizes are all hidden asks for none', () => {
  const menu = { ...nastar, variants: nastar.variants.map((one) => ({ ...one, hidden: true })) };
  assert.deepEqual(rowsFor(menu, [{ variantId: 'big', units: 4 }]), [{ variantId: undefined, units: 4 }]);
  assert.deepEqual(chosen(menu, nextChoice(menu)), { menuId: 'nastar', menuName: 'Nastar', price: 75000 });
});

for (const [text, wanted] of [
  ['PO BROWNIES Rabu 30 Des\nKeju:\nRina 2\nAni 1\nCoklat:\nDewi 3\nBudi almond 1', ['Rina cheese', 'Ani cheese', 'Dewi ? Coklat', 'Budi almond']],
  ['PO BROWNIES Rabu 30 Des\nCoklat:\nRina 2\nKeju:\nDewi 3', ['Rina ? Coklat', 'Dewi cheese']],
  ['PO BROWNIES Rabu 30 Des\nKeju\nRina 2\nCoklat\nDewi 3', ['Rina cheese', 'Dewi ? Coklat']],
  ['PO NASTAR\nRabu 30 Des\n250 gr\nRina 2\n1 kg\nDewi 3', ['Rina small', 'Dewi ? 1 kg']],
  ['PO NASTAR 250gr\nRabu 30 Des\n1 kg\nRina 2\nDewi 1', ['Rina ? 1 kg', 'Dewi ? 1 kg']],
  ['PO BROWNIES KEJU Rabu 30 Des\nLunas:\nRina 2\nBelum bayar:\nDewi 3', ['Rina cheese', 'Dewi cheese']],
]) {
  test(`a heading she does not offer gives nobody the choice above it: ${text.replace(/\n/g, ' / ')}`, () => {
    const { orders } = readList(text, { menus, now: MON8, usualMinute: 960 });
    const brief = ({ buyer, items: [{ variantId, doubts }], unread }) => `${buyer} ${doubts.includes('variant') ? `? ${unread.join()}` : variantId}`;
    assert.deepEqual(orders.map(brief), wanted);
  });
}
