import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockText, dayFromDate, shortDate } from '../src/dates.js';
import { exampleMenus } from '../src/examples.js';
import { readList } from '../src/reading-list.js';
import { MON8 } from './helpers.js';

const menus = exampleMenus();
const read = (text, more) => readList(text, { menus, now: MON8, usualMinute: 960, ...more });

/** "Rina: Nastar 2, Kastengel 1 | Rab 30 Des 16.00", with ? where it is unsure and + before food she does not make */
const line = ({ buyer, items, unknown, pickDate, pickMinute, doubts }) => {
  const food = [
    ...items.map((item) => `${item.menuName} ${item.units}${item.doubts.length ? '?' : ''}`),
    ...unknown.map(({ name, units }) => `+${name} ${units}`),
  ].join(', ');
  const day = pickDate ? shortDate(dayFromDate(pickDate)) : '-';
  return `${buyer || '-'}: ${food} | ${day}${doubts.includes('date') ? '?' : ''} ${clockText(pickMinute)}${doubts.includes('time') ? '?' : ''}`;
};

// name of the case: [what is pasted, the orders in it, what else is checked]
const chats = {
  'the list of the plan': [
    `List PO Rabu 30 Des
1. Rina nastar 2, kastengel 1
2. Bu Sari brownies 1 (jam 10)
3. Dewi - nastar 3`,
    ['Rina: Nastar 2, Kastengel 1 | Rab 30 Des 16.00', 'Bu Sari: Brownies 1 | Rab 30 Des 10.00', 'Dewi: Nastar 3 | Rab 30 Des 16.00'],
  ],
  'a title for each date': [
    `*Rabu 30 Des*
1. Rina nastar 2
2. Dewi brownies 1

*Kamis 31 Des, jam 10.00*
1. Ani kastengel 3
2. Budi nastar 1 ambil jam 13.00`,
    ['Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Brownies 1 | Rab 30 Des 16.00', 'Ani: Kastengel 3 | Kam 31 Des 10.00', 'Budi: Nastar 1 | Kam 31 Des 13.00'],
  ],
  'names above their things': [
    `Rabu 30 Des

Rina
- nastar 2
- kastengel 1

Bu Sari:
- brownies 1
- lidah kucing 2`,
    ['Rina: Nastar 2, Kastengel 1 | Rab 30 Des 16.00', 'Bu Sari: Brownies 1, +lidah kucing 2 | Rab 30 Des 16.00'],
  ],
  'numbered names, and a date of their own': [
    `1. Rina
- nastar 2
ambil kamis jam 10.00
2. Dewi
- brownies 1
ambil jumat jam 13.00`,
    ['Rina: Nastar 2 | Kam 31 Des 10.00', 'Dewi: Brownies 1 | Jum 1 Jan 13.00'],
  ],
  'phone numbers, prices and line numbers are no amounts': [
    `PO 30/12
1. Rina 0812-3456-7890 nastar 2 @75.000 = 150rb
2. Dewi 08987654321 kastengel 3 240.000
12. Ani nastar 1`,
    ['Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Kastengel 3 | Rab 30 Des 16.00', 'Ani: Nastar 1 | Rab 30 Des 16.00'],
    ({ orders }) => assert.deepEqual(orders.map((order) => order.phone), ['0812-3456-7890', '08987654321', '']),
  ],
  'plain lines without numbers': [
    `Rina nastar 4
Dewi nastar 4
bu ani kastengel 2`,
    ['Rina: Nastar 4 | - 16.00', 'Dewi: Nastar 4 | - 16.00', 'Bu Ani: Kastengel 2 | - 16.00'],
  ],
  'the menu stands in the title': [
    `List nastar Rabu 30 Des
1. Rina 2
2. Siti Aminah 3
3. Dewi 1`,
    ['Rina: Nastar 2 | Rab 30 Des 16.00', 'Siti Aminah: Nastar 3 | Rab 30 Des 16.00', 'Dewi: Nastar 1 | Rab 30 Des 16.00'],
  ],
  'a total under the list belongs to nobody': [
    `1. Rina nastar 2
2. Dewi nastar 3, brownies 1

Total: nastar 5, brownies 1
Ambil semua rabu jam 13.00`,
    ['Rina: Nastar 2 | Rab 30 Des 13.00', 'Dewi: Nastar 3, Brownies 1 | Rab 30 Des 13.00'],
  ],
  'filled-in forms': [
    `Nama: Rina
Pesanan: nastar 2
Ambil: rabu jam 10.00

Nama: Dewi
Pesanan: kastengel 1, brownies 1
Ambil: kamis jam 13.00`,
    ['Rina: Nastar 2 | Rab 30 Des 10.00', 'Dewi: Kastengel 1, Brownies 1 | Kam 31 Des 13.00'],
  ],
  'names below their things': [
    `nastar 2
kastengel 1
Rina

brownies 1
Dewi`,
    ['Rina: Nastar 2, Kastengel 1 | - 16.00', 'Dewi: Brownies 1 | - 16.00'],
  ],
  'one buyer who numbers her things': [
    `Kak mau pesan:
1. nastar 2
2. kastengel 1
3. lidah kucing 1
ambil rabu jam 10.00
Rina`,
    ['Rina: Nastar 2, Kastengel 1, +lidah kucing 1 | Rab 30 Des 10.00'],
  ],
  'one buyer in one line': [
    'Kak mau nastar 2 toples sama kastengel 1, ambil rabu jam 4 sore. Rina',
    ['Rina: Nastar 2, Kastengel 1 | Rab 30 Des 16.00'],
  ],
  'stamps in brackets, two messages of one buyer': [
    `[28/12, 07.10] Rina: Kak mau nastar 2
[28/12, 07.11] Dewi: brownies 1 buat besok jam 10.00
[28/12, 07.12] Rina: ambil rabu ya`,
    ['Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Brownies 1 | Sel 29 Des 10.00'],
  ],
  'an exported file: notices go, "besok" counts from the day it was said': [
    `27/12/26 19.02 - Pesan dan panggilan dienkripsi secara end-to-end.
27/12/26 19.05 - +62 812-3456-7890: Halo kak, nastar 3 buat lusa. Rina
27/12/26 19.06 - Dewi 🌸: <Media tidak disertakan>
27/12/26 19.07 - Dewi 🌸: kastengel 2 lusa jam 13.00`,
    ['Rina: Nastar 3 | Sel 29 Des 16.00', 'Dewi: Kastengel 2 | Sel 29 Des 13.00'],
    ({ orders }) => assert.deepEqual(orders.map((order) => order.phone), ['+62 812-3456-7890', '']),
  ],
  'the seller repeats the order': [
    `[28/12/26 07.10.32] Rina: nastar 2 kastengel 1 rabu kak
[28/12/26 07.12.01] Dapur Ani: Siap kak, nastar 2 kastengel 1 ya, total 230rb
[28/12/26 07.13.40] Rina: oke makasih`,
    ['Rina: Nastar 2, Kastengel 1 | Rab 30 Des 16.00'],
    ({ silent }) => assert.deepEqual(silent, ['Dapur Ani']),
  ],
  'a list that is copied and grows in a group': [
    `[07.10, 28/12/2026] Ani: List PO Rabu 30 Des
1. Ani nastar 1
2. Rina nastar 2
[07.15, 28/12/2026] Dewi: List PO Rabu 30 Des
1. Ani nastar 1
2. Rina nastar 3
3. Dewi brownies 1`,
    ['Ani: Nastar 1 | Rab 30 Des 16.00', 'Rina: Nastar 3 | Rab 30 Des 16.00', 'Dewi: Brownies 1 | Rab 30 Des 16.00'],
  ],
  'a buyer with the name of a menu, food that is not in it, an empty line': [
    `Rabu 30 Des
1. Putri nastar 2
2. Dewi lidah kucing 2
3. Rina putri salju 1
4.`,
    ['Putri: Nastar 2 | Rab 30 Des 16.00', 'Dewi: +lidah kucing 2 | Rab 30 Des 16.00', 'Rina: Putri salju 1 | Rab 30 Des 16.00'],
  ],
  'a title a menu, and one buyer under both': [
    `Nastar
1. Rina 2
2. Dewi 1

Kastengel
1. Rina 1
2. Ani 4`,
    ['Rina: Nastar 2, Kastengel 1 | - 16.00', 'Dewi: Nastar 1 | - 16.00', 'Ani: Kastengel 4 | - 16.00'],
  ],
  'a misspelled menu and unknown food stay with their own buyer': [
    `Rina nastar 2
Dewi kastangel 1
Ani lidah kucing 3
Budi brownies 1`,
    ['Rina: Nastar 2 | - 16.00', 'Dewi: Kastengel 1? | - 16.00', 'Ani: +lidah kucing 3 | - 16.00', 'Budi: Brownies 1 | - 16.00'],
  ],
  'only food that is not in her menu': [
    `1. Rina: sagu keju 2
2. Bu RT: lidah kucing 1`,
    ['Rina: +sagu keju 2 | - 16.00', 'Bu RT: +lidah kucing 1 | - 16.00'],
  ],
  'a neighbour without a name is not lost': [
    `1. Bu RT nastar 2
2. Pak Budi 3 nastar`,
    ['Bu RT: Nastar 2 | - 16.00', 'Pak Budi: Nastar 3 | - 16.00'],
  ],
  'the seller says more than the order, between two people': [
    `[28/12, 07.10] Rina: nastar 2 rabu
[28/12, 07.12] Toko: siap kak, nastar 2 buat rabu ya, sisa slot nastar 5`,
    ['Rina: Nastar 2 | Rab 30 Des 16.00'],
    ({ silent }) => assert.deepEqual(silent, ['Toko']),
  ],
  'in a group, somebody else who begins with "siap" is a buyer': [
    `[28/12, 07.10] Rina: nastar 2 rabu
[28/12, 07.11] Ani: kastengel 1 rabu
[28/12, 07.12] Dewi: siap, aku nastar 3 rabu`,
    ['Rina: Nastar 2 | Rab 30 Des 16.00', 'Ani: Kastengel 1 | Rab 30 Des 16.00', 'Dewi: Nastar 3 | Rab 30 Des 16.00'],
  ],
  'names behind their things, and amounts in one word': [
    `1. nastar 2 Rina
2. kastengel 1 toples (Dewi)`,
    ['Rina: Nastar 2 | - 16.00', 'Dewi: Kastengel 1 | - 16.00'],
  ],
  'a dozen is no surname, and a long name stays whole': [
    `1. Rina selusin nastar
2. Dewi setoples kastengel
3. Siti Nurhaliza Binti Tarudin Raya nastar 2`,
    ['Rina: Nastar 12 | - 16.00', 'Dewi: Kastengel 1 | - 16.00', 'Siti Nurhaliza Binti Tarudin Raya: Nastar 2 | - 16.00'],
  ],
  'menu titles without a line between them': [
    `List PO Rabu
Nastar:
Rina 2
Dewi 1
Kastengel:
Ani 4`,
    ['Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Nastar 1 | Rab 30 Des 16.00', 'Ani: Kastengel 4 | Rab 30 Des 16.00'],
  ],
  'an announcement is no order': [
    'Halo semua, PO buka lagi buat Rabu 30 Des ya. Tutup besok malam.',
    [],
    ({ unread }) => assert.equal(unread.length, 1),
  ],
  'without an amount it is one, and unsure': [
    `Rabu 30 Des
- Rina: nastar
- Dewi: brownies 2 yang kemarin`,
    ['Rina: Nastar 1? | Rab 30 Des 16.00', 'Dewi: Brownies 2 | Rab 30 Des 16.00'],
    ({ orders }) => assert.deepEqual(orders[1].unread, ['yang kemarin']),
  ],
};

for (const [name, [text, wanted, more]] of Object.entries(chats)) {
  test(`list: ${name}`, () => {
    const found = read(text);
    assert.deepEqual(found.orders.map(line), wanted);
    more?.(found);
  });
}

// Each pair has to stay two buyers with their own amounts.
const estates = [
  ['Mama Kira RT 5 nastar 1', 'Mama Azka RT 03 brownies 2', 'Mama Kira: Nastar 1 @RT 5', 'Mama Azka: Brownies 2 @RT 03'],
  ['Bu Rina blok B5 nastar 2', 'Bu Sri blok A10 nastar 3', 'Bu Rina: Nastar 2 @blok B5', 'Bu Sri: Nastar 3 @blok A10'],
  ['Bu Rina blok B 5 nastar 2', 'Bu Sri blok A/10 3 nastar', 'Bu Rina: Nastar 2 @blok B 5', 'Bu Sri: Nastar 3 @blok A/10'],
  ['Mama Kira RT 5/RW 2 kastangel 1', 'Mama Azka RT 03 lidah kucing 2', 'Mama Kira: Kastengel 1? @RT 5/RW 2', 'Mama Azka: +lidah kucing 2 @RT 03'],
  ['Rina nastar 2 blok B5', 'Sri nastar 3 RT 3', 'Rina: Nastar 2 @blok B5', 'Sri: Nastar 3 @RT 3'],
  ['Bu Tuti C12 nastar 2', 'Bu Rina C7 kastengel 1', 'Bu Tuti C12: Nastar 2', 'Bu Rina C7: Kastengel 1'],
  ['Bu Tuti C12 nastar', 'Bu Rina c7 kastengel', 'Bu Tuti C12: Nastar 1?', 'Bu Rina C7: Kastengel 1?'],
  ['Tuti/C12/nastar 2', 'Rina (B5) nastar 2', 'Tuti C12: Nastar 2', 'Rina B5: Nastar 2'],
  ['Bu Tuti C-12 : 2 nastar', 'Bu Rina A/10 - kastengel 1', 'Bu Tuti C-12: Nastar 2', 'Bu Rina A/10: Kastengel 1'],
  ['Tuti C12 2 nastar', 'Dewi Ayu 3 nastar', 'Tuti C12: Nastar 2', 'Dewi Ayu: Nastar 3'],
  ['Bu Ani 2 nastar 3', 'Bu Ani 1 nastar 1', 'Bu Ani: Nastar 3?', 'Bu Ani: Nastar 1?'],
  ['Ani 3 nastar', 'Budi 2 kastengel 1 brownies', 'Ani: Nastar 3', 'Budi: Kastengel 2, Brownies 1'],
];
for (const [first, second, ...wanted] of estates) {
  for (const [shape, text] of [['plain', `${first}\n${second}`], ['numbered', `1. ${first}\n2. ${second}`]]) {
    test(`list: a house beside the name, ${shape}: ${first} / ${second}`, () => {
      const orders = read(`PO Rabu 30 Des\n${text}`).orders.map((order) => line(order).replace(' | Rab 30 Des 16.00', order.address && ` @${order.address}`));
      assert.deepEqual(orders, wanted);
    });
  }
}

test('list: names behind their things keep the house, and the words of a line come back as written', () => {
  const { orders } = read('1. nastar 2 Bu Tuti C12\n2. kastengel 1 (Rina B5)');
  assert.deepEqual(orders.map(({ buyer, items, source }) => [buyer, items[0].units, source]), [['Bu Tuti C12', 2, '1. nastar 2 Bu Tuti C12'], ['Rina B5', 1, '2. kastengel 1 (Rina B5)']]);
});

// The food first and the buyer behind it. A line with its own food and its own name is an order.
const behind = [
  ...['- Bu Tuti|- Bu Rina', '(Bu Tuti)|(Bu Rina)', ', Bu Tuti|, Bu Rina', ': Bu Tuti|: Bu Rina', 'a.n Bu Tuti|a.n Bu Rina', 'buat Bu Tuti|buat Bu Rina', 'Bu Tuti|Bu Rina', '- Bu Tuti lunas|- Bu Rina 80rb']
    .map((names) => names.split('|')).flatMap(([first, second]) => [['', ''], ['- ', '- '], ['1. ', '2. ']].map((mark) => [`${mark[0]}nastar 2 ${first}\n${mark[1]}kastengel 1 ${second}`, 'Bu Tuti: Nastar 2', 'Bu Rina: Kastengel 1'])),
  ['nastar 2 - Tuti\nkastengel 1 - Rina\nnastar 3 - Dewi', 'Tuti: Nastar 2', 'Rina: Kastengel 1', 'Dewi: Nastar 3'],
  ['nastar 2 - Bu Tuti C12\nkastengel 1 (Bu Rina C7)', 'Bu Tuti C12: Nastar 2', 'Bu Rina C7: Kastengel 1'],
  ['2 nastar Tuti\n1 kastengel Rina', 'Tuti?: Nastar 2', 'Rina?: Kastengel 1'],
  ['nastar 2 - tuti\nkastengel 1 - rina', 'Tuti?: Nastar 2', 'Rina?: Kastengel 1'],
  ['nastar 2 - Tuti\nbrownies 1 - Rina\nkastengel 1 - Tuti', 'Tuti: Nastar 2, Kastengel 1', 'Rina: Brownies 1'],
  ['nastar 2 - Tuti\nkastengel 1\nbrownies 1 - Rina', 'Tuti: Nastar 2', '-: Kastengel 1', 'Rina: Brownies 1'],
  ['Rina nastar 2\nkastengel 1 - Dewi', 'Rina: Nastar 2', 'Dewi: Kastengel 1'],
  ['kastengel 1 - Dewi\nRina\n- nastar 2', 'Dewi: Kastengel 1', 'Rina: Nastar 2'],
  ['nastar 1 - Bu Rina\nlidah kucing 2 - Bu Tuti\nkastengel 1 - Dewi', 'Bu Rina: Nastar 1', 'Bu Tuti: +lidah kucing 2', 'Dewi: Kastengel 1'],
  // nobody can tell: the card asks for the name
  ['nastar 2 - Tuti, kastengel 1 - Rina', '-: Nastar 2, Kastengel 1'],
  ['nastar - Bu Tuti\nkastengel - Bu Rina', '-: Nastar 1?, Kastengel 1?'],
  // one buyer, and words that are no name
  ['Rina\n- nastar 2 (Budi)\n- kastengel 1', 'Rina: Nastar 2, Kastengel 1'],
  ['nastar 2 (Pedas)\nkastengel 1 (Gurih)\nSinta', 'Sinta: Nastar 2, Kastengel 1'],
  ['nastar 2 toples Kaca\nkastengel 1 toples Mika\nSinta', 'Sinta: Nastar 2, Kastengel 1'],
  ['kue ultah 1 tulisan Rina\nbrownies 1 tulisan Dewi', '-: Kue ulang tahun 1?, Brownies 1'],
  ['Bu Sari, mau nastar 2\nkastengel 1 - Rina', 'Rina: Nastar 2, Kastengel 1'],
];
for (const [text, ...wanted] of behind) {
  test(`list: the name behind the food: ${text.replace(/\n/g, ' / ')}`, () => {
    const { orders } = read(`PO Rabu 30 Des\n${text}`);
    assert.deepEqual(orders.map((order) => line({ ...order, buyer: order.buyer + (order.doubts.includes('buyer') ? '?' : '') }).replace(' | Rab 30 Des 16.00', '')), wanted);
  });
}

// A buyer whose name is a word of a menu, "Putri" beside "Putri salju". Rina is above and keeps only her own.
const named = [
  ['Bu Putri nastar 2', 'Bu Putri: Nastar 2'],
  ['Mbak Putri nastar 2', 'Mbak Putri: Nastar 2'],
  ['Kak Putri: nastar 2', 'Putri: Nastar 2'],
  ['Mama Putri nastar 2', 'Mama Putri: Nastar 2'],
  ['Mama Putri 2 nastar', 'Mama Putri: Nastar 2'],
  ['Bu Putri 2 nastar', 'Bu Putri: Nastar 2'],
  ['bu putri 2 nastar 1 brownies', 'Bu Putri: Nastar 2, Brownies 1'],
  ['Bu Putri C12 nastar 2', 'Bu Putri C12: Nastar 2'],
  ['Bu Putri RT 5 nastar 2', 'Bu Putri: Nastar 2'],
  ['Bu Putri\n- nastar 2', 'Bu Putri: Nastar 2'],
  ['Bu Putri putri salju 2', 'Bu Putri: Putri salju 2'],
  ['nastar 2 - Bu Putri', 'Bu Putri: Nastar 2'],
  ['Putri nastar 2', 'Putri: Nastar 2'],
  ['Putri 2 nastar', 'Putri?: Nastar 2'], // two "putri" and a nastar? The card asks
];
for (const [text, wanted] of named) {
  test(`list: a buyer called like a menu: ${text.replace(/\n/g, ' / ')}`, () => {
    const cards = (list) => read(`PO Rabu 30 Des\n${list}`).orders.map((order) => line({ ...order, buyer: order.buyer + (order.doubts.includes('buyer') ? '?' : '') }).replace(' | Rab 30 Des 16.00', ''));
    assert.deepEqual(cards(`Rina kastengel 1\n${text}\nDewi brownies 1`), ['Rina: Kastengel 1', wanted, 'Dewi: Brownies 1']);
    assert.deepEqual(cards(`${text}\nRina kastengel 1`), [wanted, 'Rina: Kastengel 1']);
  });
}

test('list: a menu that is called by its first word stays a menu', () => {
  const buyers = (text, more) => read(text, more).orders.map(({ buyer }) => buyer);
  for (const text of ['kak putri 2 nastar 1 rabu', 'kak putri 2, nastar 1 rabu', 'putri 2 sama nastar 1 rabu', 'putri 2 toples, nastar 1 toples rabu']) assert.deepEqual(buyers(text), [''], text);
  assert.deepEqual(read('PO Rabu 30 Des\nRina\n- kastengel 1\n- putri 2\nDewi\n- nastar 1').orders.map(line), ['Rina: Kastengel 1, +putri 2 | Rab 30 Des 16.00', 'Dewi: Nastar 1 | Rab 30 Des 16.00']);
});

test('list: the names of her own menus, and a short name, can be buyers too', () => {
  const like = (id, name, shortNames = []) => ({ ...menus[0], id, name, shortNames });
  const own = [...menus.map((menu) => (menu.id === 'putri-salju' ? { ...menu, shortNames: ['putri'] } : menu)), like('a', 'Bolu Melati'), like('b', 'Sari Roti'), like('c', 'Mawar')];
  const { orders } = read('PO Rabu 30 Des\nRina nastar 1\nBu Melati nastar 2\nBu Sari nastar 3\nBu Putri nastar 4\nBu Mawar nastar 5\nDewi putri 6', { menus: own });
  assert.deepEqual(orders.map((order) => `${order.buyer} ${order.items.map(({ menuName, units }) => `${menuName} ${units}`)} ${order.doubts}`),
    ['Rina Nastar 1 ', 'Bu Melati Nastar 2 ', 'Bu Sari Nastar 3 ', 'Bu Putri Nastar 4 ', 'Bu Mawar Nastar 5 buyer', 'Dewi Putri salju 6 ']);
});

test('list: under the name of one menu, a buyer called like a menu is a buyer', () => {
  for (const text of ['Nastar\nRina 2\nBu Putri 1\nDewi 3', 'Nastar\n1. Rina 2\n2. Bu Putri 1\n3. Dewi 3']) {
    assert.deepEqual(read(text).orders.map(({ buyer, items }) => `${buyer} ${items[0].units}`), ['Rina 2', 'Bu Putri 1', 'Dewi 3'], text);
  }
});

test('list: food she does not make, right below a name, does not join two buyers', () => {
  const { orders } = read('PO Rabu 30 Des\nRina\nlemper 2\nnastar 1\nDewi\nnastar 3');
  assert.deepEqual(orders.map(line), ['Rina: Nastar 1, +lemper 2 | Rab 30 Des 16.00', 'Dewi: Nastar 3 | Rab 30 Des 16.00']);
});

/** "Rina 0812.. @Jl. Mawar 5: nastar 1 {lunas}", with "?" behind a name that has to be asked about. */
const whole = ({ buyer, phone, address, items, unknown, unread, doubts }) => `${buyer}${doubts.includes('buyer') ? '?' : ''}${phone && ` ${phone}`}${address && ` @${address}`}: ${
  [...items.map(({ menuName, units }) => `${menuName} ${units}`), ...unknown.map(({ name, units }) => `+${name} ${units}`)].join(', ')}${unread.length ? ` {${unread}}` : ''}`;
const [HERS, DEWIS] = ['081234567890', '081311112222'];

const ownLines = [
  // between the name and the food, whatever it is
  [`Rina\n${HERS}\nnastar 1\nDewi\n${DEWIS}\nkastengel 2`, [`Rina ${HERS}: Nastar 1`, `Dewi ${DEWIS}: Kastengel 2`]],
  [`Rina\nHP: ${HERS}\nnastar 1\n\nDewi\nHP: ${DEWIS}\nkastengel 2`, [`Rina ${HERS}: Nastar 1`, `Dewi ${DEWIS}: Kastengel 2`]],
  [`1. Rina\n${HERS}\nnastar 1\n2. Dewi\n${DEWIS}\nkastengel 2`, [`Rina ${HERS}: Nastar 1`, `Dewi ${DEWIS}: Kastengel 2`]],
  [`- Rina\n${HERS}\nnastar 1\n- Dewi\n${DEWIS}\nkastengel 2`, [`Rina ${HERS}: Nastar 1`, `Dewi ${DEWIS}: Kastengel 2`]],
  [`Rina\n${HERS}\nJl. Melati 5\nlunas\nPesanan:\nnastar 1\nputri salju 2\nDewi\nBlok C2 no 5\ndp 50rb\nkastengel 2`, [`Rina ${HERS} @Jl. Melati 5: Nastar 1, Putri salju 2 {lunas}`, 'Dewi @Blok C2 no 5: Kastengel 2 {dp 50rb}']],
  [`Rina\nnastar 1\nDewi\n${DEWIS}\nkastengel 2`, ['Rina: Nastar 1', `Dewi ${DEWIS}: Kastengel 2`]],
  ['Rina\nnastar 1\nDewi\nkastengel 2\nYuni\nBelum bayar\nbrownies 3', ['Rina: Nastar 1', 'Dewi: Kastengel 2', 'Yuni: Brownies 3 {Belum bayar}']],
  ['Rina\nC12\nnastar 1\nDewi\nA/10\nkastengel 2', ['Rina: Nastar 1 {C12}', 'Dewi: Kastengel 2 {A/10}']],
  ['Rina\nnastar 1\nC12\nDewi\nkastengel 2', ['Rina: Nastar 1 {C12}', 'Dewi: Kastengel 2']],
  // on the line of the name
  [`Rina ${HERS}\nnastar 1\nPutri - ${DEWIS}\nkastengel 2`, [`Rina ${HERS}: Nastar 1`, `Putri ${DEWIS}: Kastengel 2`]],
  ['Rina\nnastar 1\nDewi Jl. Mawar 5\nkastengel 2', ['Rina: Nastar 1', 'Dewi @Jl. Mawar 5: Kastengel 2']],
  // above every name, or below every name that stands behind the food
  [`${HERS}\nRina\nnastar 1\n${DEWIS}\nDewi\nkastengel 2`, [`Rina ${HERS}: Nastar 1`, `Dewi ${DEWIS}: Kastengel 2`]],
  [`nastar 1\nRina\n${HERS}\nkastengel 2\nDewi\n${DEWIS}`, [`Rina ${HERS}: Nastar 1`, `Dewi ${DEWIS}: Kastengel 2`]],
  // nothing tells whose it is
  [`Rina nastar 1\n${HERS}\nDewi kastengel 2`, [`Rina? ${HERS}: Nastar 1`, 'Dewi?: Kastengel 2']],
  ['Rina\npos depan\nnastar 1\nDewi\nkastengel 2', ['Rina?: Nastar 1 {pos depan}', 'Dewi: Kastengel 2']],
  // food she does not make
  [`Rina\n${HERS}\nlemper 2\nsus 3\nnastar 1\nDewi\nkastengel 2`, [`Rina ${HERS}: Nastar 1, +lemper 2, +sus 3`, 'Dewi: Kastengel 2']],
  ['Rina\nlemper 2\nDewi\nkastengel 2', ['Rina?: +lemper 2', 'Dewi: Kastengel 2']],
  ['Rina\nlemper 2\nnastar 1\nDewi\nlemper 1', ['Rina: Nastar 1, +lemper 2', 'Dewi?: +lemper 1']],
  ['nastar 1\nRina\nlemper 2\nDewi\nkastengel 1\nYuni', ['Rina: Nastar 1', 'Dewi?: +lemper 2', 'Yuni: Kastengel 1']],
];
for (const [text, wanted] of ownLines) {
  test(`list: a line about a buyer stays with her: ${text.replace(/\n/g, ' / ')}`, () => {
    assert.deepEqual(read(text).orders.map(whole), wanted);
    assert.deepEqual(read(`PO Rabu 30 Des\n${text}`).orders.map(whole), wanted);
  });
}

test('list: the phone of the shop above a list is told, and is nobody\'s', () => {
  for (const text of [`Order ke ${HERS}\nRina nastar 1\nDewi kastengel 2`, `Dapur Ani\n${HERS}\nNastar\nRina 1\nDewi 2`, `WA ${HERS}\nRina\n${DEWIS}\nnastar 1\nYuni\n085799991234\nkastengel 2`]) {
    const { orders, unread } = read(text);
    assert.equal(orders.length, 2, text);
    assert.ok(orders.every(({ phone, doubts }) => phone !== HERS && !doubts.includes('buyer')), text);
    assert.ok(unread.some((one) => one.includes(HERS)), text);
  }
});

test('list: a line of the buyer\'s own, above, between or below, never moves an order or a phone', () => {
  let seed = 11;
  const next = (most) => (seed = (seed * 48271) % 2147483647) % most;
  const pick = (all) => all[next(all.length)];
  const people = ['Rina', 'Dewi', 'Yuni', 'Bu Tuti', 'Mama Kira', 'Pak Budi', 'Sinta', 'Mbak Lia', 'Putri', 'Bu Sari'];
  const foods = [['nastar', 'Nastar'], ['kastengel', 'Kastengel'], ['brownies', 'Brownies'], ['putri salju', 'Putri salju']];
  const about = {
    phone: () => `08${11111111 + next(88888888)}`,
    house: () => pick(['Blok C2 no 5', 'RT 5', 'Jl. Mawar 5']),
    paid: () => pick(['lunas', 'belum bayar', 'dp 50rb']),
    hour: () => pick(['jam 4 sore', 'ambil jam 10']),
    note: () => pick(['buat arisan', 'titip satpam', 'jangan terlalu manis']),
  };
  const shapes = {
    'name / X / food': (name, x, food) => [name, x, ...food],
    'name / food / X': (name, x, food) => [name, ...food, x],
    'name X / food': (name, x, food) => [`${name} ${x}`.trim(), ...food],
    'name - X / food': (name, x, food) => [x ? `${name} - ${x}` : name, ...food],
    'name (X) / food': (name, x, food) => [x ? `${name} (${x})` : name, ...food],
    'name / X / - food': (name, x, food) => [name, x, ...food.map((one) => `- ${one}`)],
    '1. name / X / food': (name, x, food, index) => [`${index + 1}. ${name}`, x, ...food],
    'name: / X / food': (name, x, food) => [`${name}:`, x, ...food],
    'X / name / food': (name, x, food) => [x, name, ...food],
    'food / name / X': (name, x, food) => [...food, name, x],
  };
  for (const [shape, write] of Object.entries(shapes)) {
    for (const [kind, make] of Object.entries(about)) {
      for (const [some, gap] of [[1, '\n'], [2, '\n'], [1, '\n\n']]) {
        for (let round = 0; round < 8; round++) {
          const from = next(people.length);
          const list = Array.from({ length: 2 + next(4) }, (_, index) => ({ name: people[(from + index * 3) % people.length], x: next(some) ? '' : make(), food: foods.filter((_, place) => place === index % 4 || !next(4)).map(([word, menu]) => [word, menu, 1 + next(9)]) }));
          const text = `PO Rabu 30 Des\n${list.map(({ name, x, food }, index) => write(name, x, food.map(([word, , units]) => `${word} ${units}`), index).filter(Boolean).join('\n')).join(gap)}`;
          const { orders } = read(text);
          const brief = ({ buyer, items }) => `${buyer}: ${items.map(({ menuName, units }) => `${menuName} ${units}`).join(', ')}`;
          assert.deepEqual(orders.map(brief), list.map(({ name, food }) => `${name}: ${food.map(([, menu, units]) => `${menu} ${units}`).join(', ')}`), `${shape}, ${kind}:\n${text}`);
          if (kind === 'phone') orders.forEach((order, index) => assert.ok(order.doubts.includes('buyer') || order.phone === list[index].x, `${shape}, a phone in silence:\n${text}`));
        }
      }
    }
  }
});

test('list: a buyer whose line has no food in it is always told, and never in the note of somebody else', () => {
  const others = [[], ['Dewi nastar 3'], ['Dewi nastar 3', 'Yuni kastengel 1'], ['nastar 3 - Dewi', 'kastengel 1 - Yuni'], ['1. Dewi nastar 3', '2. Yuni kastengel 1']];
  for (const lost of ['Rina N2 K1', 'Rina P2', 'Bu Tuti A2', 'Rina N2, K1', 'Rina ns2 kt1', 'Rina N 2 K 1', 'Bu Tuti C12']) {
    for (const lines of others) {
      for (let at = 0; at <= lines.length; at++) {
        for (const title of ['PO Rabu 30 Des\n', '']) {
          const text = title + [...lines.slice(0, at), lost, ...lines.slice(at)].join('\n');
          const { orders, unread } = read(text);
          assert.ok(unread.some((one) => one.includes(lost)), `not told: ${text}`);
          assert.deepEqual(orders.map(({ buyer }) => buyer), ['Dewi', 'Yuni'].slice(0, lines.length), text);
          assert.ok(orders.every((order) => !order.unread.length), `in a note: ${text}`);
        }
      }
    }
  }
});

test('list: twelve lines of the plan, with the date above them', () => {
  const names = ['Rina', 'Dewi', 'Ani', 'Budi', 'Sari', 'Tono', 'Wati', 'Yuni', 'Joko', 'Lia', 'Mega', 'Nina'];
  const { orders } = read(`Rabu 30 Des\n${names.map((name) => `${name} nastar 4`).join('\n')}`);
  assert.deepEqual(orders.map(({ buyer, items, pickDate }) => [buyer, items[0].units, pickDate]), names.map((name) => [name, 4, '2026-12-30']));
});

test('list: her own messages are left out when her name is known, a list she sent is not', () => {
  const chat = `[28/12, 07.10] Toko Ani: nastar 5 ready kak
[28/12, 07.11] Rina: nastar 2 rabu`;
  assert.deepEqual(read(chat, { sellers: ['toko ani'] }).orders.map(line), ['Rina: Nastar 2 | Rab 30 Des 16.00']);
  const own = '[28/12, 07.10] Toko Ani: Rabu 30 Des\n1. Rina nastar 2\n2. Dewi nastar 1';
  assert.equal(read(own, { sellers: ['Toko Ani'] }).orders.length, 2);
});

test('list: a day that has passed since the chat is unsure', () => {
  const { orders } = read('[20/12, 09.00] Rina: nastar 2 besok');
  assert.equal(line(orders[0]), 'Rina: Nastar 2 | Sen 21 Des? 16.00');
});

test('list: nothing pasted, nothing read; every order keeps its own words', () => {
  for (const text of ['', '  \n ', null]) assert.deepEqual(read(text), { orders: [], unread: [], silent: [] });
  const { orders } = read('1. Rina nastar 2\n2. Dewi nastar 3');
  assert.deepEqual(orders.map((order) => order.source), ['1. Rina nastar 2', '2. Dewi nastar 3']);
});

test('list: 200 lines are read, none lost', () => {
  const { orders } = read(Array.from({ length: 200 }, (_, index) => `${index + 1}. Rina nastar ${(index % 9) + 1}`).join('\n'));
  assert.equal(orders.length, 200);
  assert.equal(orders.reduce((sum, { items }) => sum + items[0].units, 0), Array.from({ length: 200 }, (_, index) => (index % 9) + 1).reduce((a, b) => a + b));
});

test('list: in every shape of list, nobody gets what somebody else asked for', () => {
  let seed = 7;
  const pick = (all) => all[(seed = (seed * 48271) % 2147483647) % all.length];
  const people = ['Rina', 'Dewi', 'Bu Sari', 'Pak Budi', 'Mama Dani', 'Siti Aminah', 'Putri', 'Bu Putri', 'Mama Putri', 'Mbak Yuni', 'Ani', 'Tante Lia'];
  const foods = [['nastar', 'Nastar'], ['kastengel', 'Kastengel'], ['kast', 'Kastengel'], ['putri salju', 'Putri salju'], ['putsal', 'Putri salju'], ['brownies', 'Brownies'], ['risol', 'Risol frozen']];
  const shapes = {
    numbered: (list) => list.map(([name, things], index) => `${index + 1}. ${name} ${things.join(', ')}`).join('\n'),
    dashed: (list) => list.map(([name, things]) => `- ${name}: ${things.join(' + ')}`).join('\n'),
    plain: (list) => list.map(([name, things]) => `${name} ${things.join(' ')}`).join('\n'),
    small: (list) => list.map(([name, things]) => `${name.toLowerCase()} - ${things.join(', ')}`).join('\n'),
    blocks: (list) => list.map(([name, things]) => `${name}\n${things.map((thing) => `- ${thing}`).join('\n')}`).join('\n\n'),
    numberedBlocks: (list) => list.map(([name, things], index) => `${index + 1}) *${name}*\n${things.join('\n')}`).join('\n'),
    forms: (list) => list.map(([name, things]) => `Nama: ${name}\nPesanan: ${things.join(', ')}`).join('\n\n'),
    signed: (list) => list.map(([name, things]) => `${things.join('\n')}\n${name}`).join('\n\n'),
    behind: (list) => list.map(([name, things]) => `${things.join(', ')} - ${name}`).join('\n'),
    inBrackets: (list) => list.map(([name, things]) => `- ${things.join(' + ')} (${name})`).join('\n'),
    chat: (list) => list.map(([name, things], index) => `[28/12, 07.${10 + index}] ${name}: mau ${things.join(' sama ')} ya kak`).join('\n'),
    file: (list) => list.map(([name, things], index) => `28/12/26 07.${10 + index} - ${name}: ${things.join(', ')}`).join('\n'),
  };
  for (let round = 0; round < 25; round++) {
    const names = people.filter(() => pick([true, true, false]));
    if (names.length < 2) continue;
    const list = names.map((name) => {
      const things = new Map();
      for (let count = pick([1, 1, 2, 3]); count; count--) things.set(...((food) => [food[1], [food[0], pick([1, 2, 3, 7, 12, 25])]])(pick(foods)));
      return [name, things];
    });
    const wanted = list.map(([name, things]) => `${name}: ${[...things].map(([menu, [, units]]) => `${menu} ${units}`).join(', ')} | Rab 30 Des 16.00`);
    for (const [shape, write] of Object.entries(shapes)) {
      const body = write(list.map(([name, things]) => [name, [...things.values()].map(([word, units]) => `${word} ${units}`)]));
      const isChat = shape === 'chat' || shape === 'file';
      const text = isChat ? body.split('\n').map((one) => `${one} rabu`).join('\n') : `Rabu 30 Des\n\n${body}`;
      assert.deepEqual(read(text).orders.map(line), wanted, `${shape}:\n${text}`);
    }
  }
});

test('list: whatever sign stands before the names or the food, nobody gets what somebody else asked for', () => {
  let seed = 23;
  const pick = (all) => all[(seed = (seed * 48271) % 2147483647) % all.length];
  const people = ['Rina', 'Dewi', 'Bu Tuti', 'Mama Kira', 'Pak Budi', 'Mbak Lia', 'Putri', 'Bu Sari'];
  const foods = [['nastar', 'Nastar', 'toples'], ['kastengel', 'Kastengel', 'toples'], ['brownies', 'Brownies', 'loyang'], ['putri salju', 'Putri salju', 'toples']];
  const marks = [() => '', (index) => `${index + 1}. `, (index) => `(${index + 1}) `, (index) => `${index + 1}\ufe0f\u20e3 `, () => '- ', () => '• ', () => '* ', () => pick(['✅ ', '❌ ']), () => '☑️ ', () => '⬜ ', () => '👉🏻 ', () => '🍪 ', () => '> '];
  const amounts = [(food, units) => `${food} ${units}`, (food, units) => `${units} ${food}`, (food, units, unit) => `${units} ${unit} ${food}`, (food, units) => `${food} x${units}`, (food, units) => `${food}: ${units}`, (food, units) => `${food} (${units})`];
  const layouts = {
    oneLine: (name, phone, things) => [`${name} ${things.join(', ')}`],
    withColon: (name, phone, things) => [`${name}: ${things.join(', ')}`],
    below: (name, phone, things) => [name, ...things],
    dashed: (name, phone, things) => [name, ...things.map((thing) => `- ${thing}`)],
    phoneBetween: (name, phone, things) => [name, phone, ...things],
    phoneThenDashed: (name, phone, things) => [name, phone, ...things.map((thing) => `- ${thing}`)],
    phoneBeside: (name, phone, things) => [`${name} ${phone} ${things.join(', ')}`],
    phoneLast: (name, phone, things) => [name, ...things, phone],
  };
  for (const mark of marks) {
    for (const amount of amounts) {
      for (const [layout, write] of Object.entries(layouts)) {
        const names = [...new Set([pick(people), pick(people), pick(people), 'Yuni'])];
        const buyers = names.map((name, index) => ({ name, phone: `08123456789${index}`, things: [...new Set([pick(foods), pick(foods)])].map((food) => ({ food, units: pick([1, 2, 5, 11, 12]) })) }));
        const text = `PO Rabu 30 Des jam 10 pagi\n${buyers.map(({ name, phone, things }, index) => mark(index) + write(name, phone, things.map(({ food, units }) => amount(food[0], units, food[2]))).join('\n')).join(pick(['\n', '\n\n']))}`;
        const { orders } = read(text);
        assert.deepEqual(orders.map(line), buyers.map(({ name, things }) => `${name}: ${things.map(({ food, units }) => `${food[1]} ${units}`).join(', ')} | Rab 30 Des 10.00`), text);
        if (layout.startsWith('phone')) assert.deepEqual(orders.map(({ phone }) => phone), buyers.map(({ phone }) => phone), text);
      }
    }
  }
});

test('list: signs before the names, once wrong', () => {
  const cases = [
    ['❌ rina nastar 2\n✅ dewi kastengel 1', ['Rina: Nastar 2', 'Dewi: Kastengel 1']],
    ['Rina nastar 2\n❌ Dewi kastengel 1', ['Rina: Nastar 2', 'Dewi: Kastengel 1']],
    ['Rina\nnastar 2\n✅ Dewi\nkastengel 1', ['Rina: Nastar 2', 'Dewi: Kastengel 1']],
    ['- Rina\n- nastar 2\n- Dewi\n- kastengel 1', ['Rina: Nastar 2', 'Dewi: Kastengel 1']],
    ['✅ Rina\n1. nastar 2\n2. brownies 3\n❌ Dewi\n1. kastengel 1', ['Rina: Nastar 2, Brownies 3', 'Dewi: Kastengel 1']],
    ['nastar 2\n❌ Rina\nkastengel 1\n❌ Dewi', ['Rina: Nastar 2', 'Dewi: Kastengel 1']],
    ['🔸 Nastar\nRina 2\nDewi 1\n🔸 Kastengel\nYuni 3', ['Rina: Nastar 2', 'Dewi: Nastar 1', 'Yuni: Kastengel 3']],
    ['1. Rina\n1. nastar 2\n2. brownies 3\n2. Dewi\n1. kastengel 1', ['Rina: Nastar 2, Brownies 3', 'Dewi: Kastengel 1']],
    ['Rina\n1. 081234567890\n2. nastar 2\nDewi\n1. 081311112222\n2. kastengel 1', ['Rina: Nastar 2', 'Dewi: Kastengel 1']],
    ['✅ 1. Rina nastar 2\n❌ 2. Dewi kastengel 1', ['Rina: Nastar 2', 'Dewi: Kastengel 1']],
  ];
  for (const [text, wanted] of cases) assert.deepEqual(read(`PO Rabu 30 Des\n${text}`).orders.map(line), wanted.map((one) => `${one} | Rab 30 Des 16.00`), text);
  // In small letters it could be a wish as well as a name, so the card asks
  const small = read('- rina\n- nastar 2\n- dewi\n- kastengel 1').orders;
  assert.deepEqual(small.map(({ buyer, doubts }) => [buyer, doubts.includes('buyer')]), [['Rina', true], ['Dewi', true]]);
});

const ROWS = '1. Rina nastar 2\n2. Dewi brownies 1';

test('list: an hour that is said once above the list is the hour of everybody without one', () => {
  const bodies = [ROWS, 'Rina nastar 2\nDewi brownies 1', `\n${ROWS}`, '- Rina nastar 2\n- Dewi brownies 1', 'Rina\nnastar 2\n\nDewi\nbrownies 1', 'nastar 2\nRina\nbrownies 1\nDewi', 'nastar 2 - Rina\nbrownies 1 - Dewi'];
  const tops = ['PO Rabu 30 Des jam 10 pagi', 'PO Rabu 30 Des\nJam 10 pagi', 'PO Rabu 30 Des\nambil jam 10 pagi', 'PO Rabu 30 Des\nAmbil jam 10.00 di rumah', 'Tanggal : 30 Des\nJam : 10 pagi', 'PO Rabu 30 Des\nJam ambil : 10.00', 'Jam 10 pagi\nRabu 30 Des',
    'PO Rabu 30 Des\nsemua diambil jam 10 pagi', '📅 Rabu 30 Des\n⏰ jam 10 pagi\n📍 ambil di rumah', 'PO Rabu 30 Des\nPick up mulai jam 10 pagi'];
  for (const top of tops) for (const body of bodies) assert.deepEqual(read(`${top}\n${body}`).orders.map(line), ['Rina: Nastar 2 | Rab 30 Des 10.00', 'Dewi: Brownies 1 | Rab 30 Des 10.00'], `${top}\n${body}`);
  // her own hour counts more
  assert.deepEqual(read(`PO Rabu 30 Des\njam 10 pagi\n${ROWS} jam 4 sore`).orders.map(line), ['Rina: Nastar 2 | Rab 30 Des 10.00', 'Dewi: Brownies 1 | Rab 30 Des 16.00']);
});

test('list: hours between the orders, and an hour below them', () => {
  const cases = [
    ['Jam 10 pagi\nRina nastar 2\nJam 1 siang\nDewi brownies 1\nYuni nastar 3', ['Rina: Nastar 2 | Rab 30 Des 10.00', 'Dewi: Brownies 1 | Rab 30 Des 13.00', 'Yuni: Nastar 3 | Rab 30 Des 13.00']],
    ['Rina\nnastar 2\njam 10\nDewi\nbrownies 1\njam 1 siang', ['Rina: Nastar 2 | Rab 30 Des 10.00', 'Dewi: Brownies 1 | Rab 30 Des 13.00']],
    ['ambil jam 10\nRina nastar 2\njam 1 siang\nDewi brownies 1', ['Rina: Nastar 2 | Rab 30 Des 10.00?', 'Dewi: Brownies 1 | Rab 30 Des 13.00?']], // whose is it?
    [`${ROWS}\nsemua diambil jam 10 pagi`, ['Rina: Nastar 2 | Rab 30 Des 10.00', 'Dewi: Brownies 1 | Rab 30 Des 10.00']],
    [`${ROWS}\n\nambil jam 10 pagi ya`, ['Rina: Nastar 2 | Rab 30 Des 10.00?', 'Dewi: Brownies 1 | Rab 30 Des 10.00?']],
    ['1. Rina nastar 2 jam 1 siang\n2. Dewi brownies 1\nsemua diambil jam 10 pagi', ['Rina: Nastar 2 | Rab 30 Des 13.00', 'Dewi: Brownies 1 | Rab 30 Des 10.00']],
  ];
  for (const [text, wanted] of cases) assert.deepEqual(read(`PO Rabu 30 Des\n${text}`).orders.map(line), wanted, text);
  assert.deepEqual(read('Rabu 30 Des\njam 10 pagi\nRina nastar 2\n\nKamis 31 Des\nDewi brownies 1').orders.map(line), ['Rina: Nastar 2 | Rab 30 Des 10.00', 'Dewi: Brownies 1 | Kam 31 Des 10.00?']);
});

test('list: until when she takes orders, or wants to be paid, is no hour to pick up, and is told', () => {
  for (const last of ['Close PO Selasa 29 Des', 'Close order jam 8 malam', 'Order maks jam 8 malam', 'Transfer paling lambat jam 8 malam', 'jam buka 09.00-17.00']) {
    const { orders, unread } = read(`PO Rabu 30 Des\n${last}\n${ROWS}`);
    assert.deepEqual(orders.map(line), ['Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Brownies 1 | Rab 30 Des 16.00'], last);
    assert.deepEqual(unread, [last]);
  }
});

test('list: a title that names the food is no buyer, and its day is for everybody', () => {
  for (const title of ['OPEN PO NASTAR RABU 30 DES', '🍪 OPEN PO NASTAR RABU 30 DES 🍪', 'OPEN PO NASTAR & KASTENGEL\nRabu 30 Des', 'Open order nastar rabu 30 des', 'OPO nastar rabu 30 des', 'Pre-order Nastar Rabu 30 Des', 'Batch 2 Nastar Rabu 30 Des', 'Spesial Nastar Rabu 30 Des', '--- Nastar Rabu 30 Des ---']) {
    for (const gap of ['\n', '\n\n']) {
      const { orders, unread } = read(title + gap + ROWS);
      assert.deepEqual(orders.map(line), ['Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Brownies 1 | Rab 30 Des 16.00'], title);
      assert.deepEqual(unread, [], title);
    }
  }
  assert.deepEqual(read('Rina nastar\nDewi nastar 2\nYuni brownies 1').orders.map(({ buyer }) => buyer), ['Rina', 'Dewi', 'Yuni']);
});

test('list: a sign that is no emoji, a letter or "No. 1" before the names', () => {
  const signs = ['√ ', '✗ ', 'x ', 'V ', '[ ] ', '[x] ', '( ) ', '(v) ', '+ ', '= ', '| ', '/ ', '.. ', '@', '^ ', '& ', '“', '¤ ', '-- ', '— ', '· ', '∙ ', '⁃ ', '- [ ] ', 'A) ', 'No. 1 ', 'No 1 '];
  for (const sign of signs) {
    for (const own of ['', '- ', '+ ']) {
      const oneLine = read(`PO Rabu 30 Des\n${sign}Rina nastar 2\n${sign}Dewi brownies 1\n${sign}Yuni kastengel 3`).orders;
      const below = read(`PO Rabu 30 Des\n${sign}Rina\n${own}nastar 2\n${sign}Dewi\n${own}brownies 1\n${sign}Yuni\n${own}kastengel 3`).orders;
      for (const orders of [oneLine, below]) assert.deepEqual(orders.map(line), ['Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Brownies 1 | Rab 30 Des 16.00', 'Yuni: Kastengel 3 | Rab 30 Des 16.00'], `${sign}|${own}`);
    }
  }
  assert.deepEqual(read('a. Rina nastar 2\nb. Dewi brownies 1\nc. Yuni nastar 3').orders.map(({ buyer }) => buyer), ['Rina', 'Dewi', 'Yuni']);
  assert.deepEqual(read('M. Rizki nastar 2\nM. Fajar brownies 1').orders.map(({ buyer }) => buyer), ['M Rizki', 'M Fajar']);
  assert.deepEqual(read('① Rina nastar 2\n② Dewi brownies 1').orders.map(({ buyer }) => buyer), ['Rina', 'Dewi']);
  assert.equal(read('nastar 2\n+ nastar 1\nRina').orders[0].items[0].units, 3);
});

test('list: words nobody knows before food of their own never join an order in silence', () => {
  for (const text of ['Rina nastar 2\nlunas Dewi brownies 1', 'PO Rabu 30 Des\n1. Rina nastar 2\nlunas Dewi brownies 1\n2. Yuni kastengel 1']) {
    const { orders } = read(text);
    const joined = orders.find(({ items }) => items.length > 1);
    assert.ok(!joined || joined.doubts.includes('buyer'), text);
  }
  assert.deepEqual(read('Rina\nmau pesen dong nastar 2\nsama kastengel 1').orders[0].doubts, []);
  assert.deepEqual(read('nastar 2\njangan yang gosong ya kastengel 1\nRina').orders[0].doubts, []);
});

test('list: a PO of one menu, with the menu in the title and only names and amounts below it', () => {
  const wanted = ['Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Nastar 1 | Rab 30 Des 16.00', 'Bu Sari: Nastar 3 | Rab 30 Des 16.00'];
  const titles = ['PO NASTAR Rabu 30 Des', 'PO NASTAR\nRabu 30 Des', 'PO NASTAR\nRabu 30 Des\n', 'OPEN PO NASTAR 85rb\n30/12', '🍪 PO NASTAR 🍪\nAmbil Rabu 30 Des', 'Rabu 30 Des\nNastar', 'Rekap PO Nastar\nRabu 30 Des', 'Rekap PO Nastar Rabu 30 Des'];
  const amounts = [(n) => n, (n) => `(${n})`, (n) => `(${n} toples)`, (n) => `: ${n}`, (n) => `x${n}`, (n) => `= ${n} toples`];
  for (const title of titles) {
    for (const amount of amounts) {
      for (const marks of [['1. ', '2. ', '3. '], ['- ', '- ', '- '], ['', '', '']]) {
        const text = `${title}\n${marks[0]}Rina ${amount(2)}\n${marks[1]}Dewi ${amount(1)}\n${marks[2]}Bu Sari ${amount(3)}`;
        const { orders, unread } = read(text);
        assert.deepEqual(orders.map(line), wanted, text);
        assert.deepEqual(unread, [], text);
      }
    }
  }
});

test('list: names without an amount under the title of one menu are an order each, and asked how many', () => {
  for (const [first, second, third] of [['1. ', '2. ', '3. '], ['- ', '- ', '- ']]) {
    for (const title of ['PO NASTAR Rabu 30 Des', 'PO NASTAR\nRabu 30 Des']) {
      assert.deepEqual(read(`${title}\n${first}Rina\n${second}Dewi\n${third}Bu Sari`).orders.map(line), ['Rina: Nastar 1? | Rab 30 Des 16.00', 'Dewi: Nastar 1? | Rab 30 Des 16.00', 'Bu Sari: Nastar 1? | Rab 30 Des 16.00']);
      assert.deepEqual(read(`${title}\n${first}Rina 2\n${second}Dewi`).orders.map(line), ['Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Nastar 1? | Rab 30 Des 16.00']);
    }
  }
  // steps to follow are no buyers
  assert.deepEqual(read('PO NASTAR Rabu 30 Des\n1. Isi nama\n2. Transfer DP\nRina 2\nDewi 1').orders.map(({ buyer }) => buyer), ['Rina', 'Dewi']);
});

test('list: the menu of a title and the days below it', () => {
  const cases = [
    ['NASTAR\nRabu 30 Des\n- Rina 2\n- Dewi 1\n\nBROWNIES\nKamis 31 Des\n- Yuni 3', 'Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Nastar 1 | Rab 30 Des 16.00', 'Yuni: Brownies 3 | Kam 31 Des 16.00'],
    ['PO NASTAR\nRabu 30 Des\n1. Rina 2\n2. Dewi 1\nKamis 31 Des\n1. Yuni 3', 'Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Nastar 1 | Rab 30 Des 16.00', 'Yuni: Nastar 3 | Kam 31 Des 16.00'],
    // the menu was said for Wednesday, so on Thursday it is asked
    ['PO Rabu 30 Des\nNASTAR\n- Rina 2\n- Dewi 1\nKamis 31 Des\n- Yuni 3', 'Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Nastar 1 | Rab 30 Des 16.00', 'Yuni: Nastar 3? | Kam 31 Des 16.00'],
    ['PO Rabu 30 Des\nNASTAR\n- Rina 2\nKamis 31 Des\n- Yuni brownies 3', 'Rina: Nastar 2 | Rab 30 Des 16.00', 'Yuni: Brownies 3 | Kam 31 Des 16.00'],
    ['Rekap order Rabu 30 Des\n1. Rina nastar 2\n2. Dewi brownies 1', 'Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Brownies 1 | Rab 30 Des 16.00'],
  ];
  for (const [text, ...wanted] of cases) assert.deepEqual(read(text).orders.map(line), wanted, text);
});

test('list: a flavour or a strange word behind the name, under the title of one menu', () => {
  const tasted = read('PO BROWNIES Rabu 30 Des\n1. Rina keju 2\n2. Dewi almond 1').orders;
  assert.deepEqual(tasted.map(line), ['Rina: Brownies 2? | Rab 30 Des 16.00', 'Dewi: Brownies 1? | Rab 30 Des 16.00']);
  assert.deepEqual(tasted.map(({ unread }) => unread), [['keju'], ['almond']]);
  const orders = read('PO NASTAR Rabu 30 Des\n1. Rina lemper 2\n2. Dewi Ayu 1\n3. Mama azka 3').orders;
  assert.deepEqual(orders.map(({ buyer, doubts }) => buyer + (doubts.includes('buyer') ? '?' : '')), ['Rina Lemper?', 'Dewi Ayu', 'Mama Azka']);
});

test('list: a long paste that is no order does not hold up the phone', () => {
  const from = performance.now();
  assert.equal(read('rina dewi '.repeat(2000)).orders.length, 0);
  assert.equal(read(`1. nastar 2${' '.repeat(10000)}x1`).orders.length, 1);
  assert.ok(performance.now() - from < 10000); // it was 54 seconds
});

test('list: an amount under the title of a menu, and then other food', () => {
  const told = (dewi) => read(`PO NASTAR\nRabu 30 Des\n1. Rina 2\n2. ${dewi}\n3. Yuni 3`).orders.map(line);
  const around = (dewi) => ['Rina: Nastar 2 | Rab 30 Des 16.00', `Dewi: ${dewi} | Rab 30 Des 16.00`, 'Yuni: Nastar 3 | Rab 30 Des 16.00'];
  for (const dewi of ['(1) + brownies 1', '1 + brownies 1', '1, brownies 1', '1 sama brownies 1', '(1 toples) + brownies 1', '1 + 1 brownies', '1+brownies 1', 'x1 & brownies x1', '1\n   + brownies 1', '1 nastar + brownies 1']) {
    assert.deepEqual(told(`Dewi ${dewi}`), around('Nastar 1, Brownies 1'), dewi);
  }
  // her amount belongs to the other food, or adds up what follows
  for (const dewi of ['brownies 1', '1 brownies']) assert.deepEqual(told(`Dewi ${dewi}`), around('Brownies 1'), dewi);
  for (const dewi of ['(2) nastar 1, brownies 1', '2, nastar 1, brownies 1']) assert.deepEqual(told(`Dewi ${dewi}`), around('Nastar 1, Brownies 1'), dewi);
  // or it could be either, so it is asked
  assert.deepEqual(told('Dewi (3), kastengel 1, brownies 2'), around('Nastar 3?, Kastengel 1, Brownies 2'));
  assert.deepEqual(told('Dewi 1\n   - brownies 1'), around('Nastar 1?, Brownies 1'));
  assert.deepEqual(told('Dewi (1) + nastar 1'), around('Nastar 1?'));
  // two plain lines are a list too
  assert.deepEqual(read('PO NASTAR\nRabu 30 Des\nRina 2\nDewi 1 + brownies 1').orders.map(line), around('Nastar 1, Brownies 1').slice(0, 2));
});

test('list: small letters, all capitals, or a single buyer under the title of one menu', () => {
  const both = ['Rina: Nastar 2 | Rab 30 Des 16.00', 'Dewi: Nastar 1 | Rab 30 Des 16.00'];
  assert.deepEqual(read('po nastar\nrabu 30 des\nrina 2\ndewi 1').orders.map(line), both);
  assert.deepEqual(read('PO NASTAR\nRABU 30 DES\nRINA 2\nDEWI 1').orders.map(line), both);
  assert.deepEqual(read('PO NASTAR\nRabu 30 Des\n1. Rina 2').orders.map(line), both.slice(0, 1));
  // "Putri" is a short name of Putri salju as well, so the card asks who it is
  const [putri, dewi] = read('PO NASTAR\nRabu 30 Des\n1. Putri 2\n2. Dewi 1').orders;
  assert.deepEqual([line(putri), putri.doubts, line(dewi)], ['Putri: Nastar 2 | Rab 30 Des 16.00', ['buyer'], both[1]]);
  // without "PO" above them these can be what one buyer wants
  assert.equal(read('nastar 1\nrabu 30 des\nlemper 2\nsus 3').orders.length, 1);
});
