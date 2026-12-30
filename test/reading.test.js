// Chats of one buyer, read on Monday 28 December 2026, 08.00, with the example menus.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { momentOf } from '../src/dates.js';
import { exampleMenus } from '../src/examples.js';
import { readOrder } from '../src/reading.js';
import { workMs } from './helpers.js';

const NOW = momentOf('2026-12-28', 480);

function menusWithVariants() {
  const menus = exampleMenus();
  const set = (id, variants) => Object.assign(menus.find((menu) => menu.id === id), { variants });
  set('brownies', [{ id: 'cheese', name: 'Keju', price: 60000 }, { id: 'almond', name: 'Almond' }, { id: 'plain', name: 'Polos', shortNames: ['ori'] }]);
  set('nastar', [{ id: 'big', name: '500 g' }, { id: 'small', name: '250 g', price: 40000 }]);
  return menus;
}

/** Everything that was read, in a short form: a "?" stands behind what is in doubt. */
function brief(text, { menus = exampleMenus(), now = NOW, ...more } = {}) {
  const order = readOrder(text, { menus, now, ...more });
  const unsure = (field) => (order.doubts.includes(field) ? '?' : '');
  const two = (number) => String(number).padStart(2, '0');
  const said = {
    buyer: order.buyer && order.buyer + unsure('buyer'),
    phone: order.phone,
    items: order.items.map(({ menuId, variantId, units, doubts }) => `${menuId}${variantId ? `/${variantId}` : ''} ${units}${doubts.map((doubt) => ` ${doubt}?`).join('')}`).join(', '),
    date: order.pickDate && order.pickDate.slice(5) + unsure('date'),
    time: `${two(Math.floor(order.pickMinute / 60))}.${two(order.pickMinute % 60)}${unsure('time')}`,
    address: order.address,
    delivery: order.delivery,
    unknown: order.unknown.map(({ name, units }) => `${name} ${units}`).join(', '),
    unread: order.unread.join(' | '),
  };
  return Object.fromEntries(Object.entries(said).filter(([field, value]) => value && !(field === 'time' && value === '16.00')));
}

const chats = [
  // The example in the box, and the ways an amount is written
  ['Kak mau nastar 2 toples sama kastengel 1, ambil rabu jam 4 sore. Rina', { buyer: 'Rina', items: 'nastar 2, kastengel 1', date: '12-30' }],
  ['Halo kak, mau pesen 3 brownies dan 2 toples putri salju ya buat besok jam 10 pagi. Makasih 🙏\nDewi', { buyer: 'Dewi', items: 'brownies 3, putri-salju 2', date: '12-29', time: '10.00' }],
  ['nastar', { items: 'nastar 1 units?' }],
  ['min, nastar setengah lusin, kast selusin, putsal 2 lusin buat 30/12', { items: 'nastar 6, kastengel 12, putri-salju 24', date: '12-30' }],
  ['pesen dua toples nastar, kastengel tiga, brownies dua belas loyang', { items: 'nastar 2, kastengel 3, brownies 12' }],
  ['nastar2 kastengel1 putsal x3', { items: 'nastar 2, kastengel 1, putri-salju 3' }],
  ['2 nastar 1 kastengel 3 brownies', { items: 'nastar 2, kastengel 1, brownies 3' }],
  ['Nastar : 2\nKastengel : 1\n*Brownies* = 4\na.n. Bu Sari', { buyer: 'Bu Sari', items: 'nastar 2, kastengel 1, brownies 4' }],
  ['nastar, kastengel, putsal masing-masing 2 toples', { items: 'nastar 2, kastengel 2, putri-salju 2' }],
  ['setoples nastar sm kastangel 2 buat lusa', { items: 'nastar 1, kastengel 2 menu?', date: '12-30' }],
  ['Hampers isi 2 3 paket, tgl 5 jan jam 09.30', { items: 'hampers 3', date: '01-05', time: '09.30' }],

  // Numbers that are no amount: phone, price, down payment, line number, size, guests
  ['1. nastar 2\n2. kastengel 1\nNama: Rina Putri\nWA 0812-3456-7890', { buyer: 'Rina Putri', phone: '0812-3456-7890', items: 'nastar 2, kastengel 1' }],
  ['nastar 75rb 2, kastengel Rp80.000 1. total 230.000 ya kak', { items: 'nastar 2, kastengel 1' }],
  ['Nastar 4 ya kak, udah tf dp 100rb. Atas nama Dewi, +62 812 3456 7890', { buyer: 'Dewi', phone: '+62 812 3456 7890', items: 'nastar 4', unread: 'tf dp 100rb' }],
  ['kue ultah 1 diameter 20 cm buat 15 orang, jumat 1 jan jam 9', { items: 'birthday-cake/20-cm 1', date: '01-01', time: '09.00', unread: 'diameter | 15 orang' }],

  // Days and times
  ['Nastar 2 ambil hari ini jam 4', { items: 'nastar 2', date: '12-28', time: '16.00?' }],
  ['nastar 1 rabu 30 des jam setengah 5 sore', { items: 'nastar 1', date: '12-30', time: '16.30' }],
  ['nastar 1 kamis 30 des siang', { items: 'nastar 1', date: '12-30?', time: '12.00?' }],
  ['brownies 2 buat acara sabtu, diambil jumat jam 7 malam', { items: 'brownies 2', date: '01-01', time: '19.00', unread: 'acara' }],
  ['nastar 2 minggu depan ya, ambil jam 10-12', { items: 'nastar 2', time: '10.00?', unread: 'minggu depan' }],

  // Someone else is named, a place, food that is not hers, changes on the way
  ['Halo Kak Adam, mau order brownies 1 buat besok. Bu Sari', { buyer: 'Bu Sari', items: 'brownies 1', date: '12-29' }],
  ['Nastar 2, dikirim ke Jl. Mawar No. 12 RT 02/05, besok jam 3 sore. Sinta', { buyer: 'Sinta', items: 'nastar 2', date: '12-29', time: '15.00', address: 'Jl. Mawar No. 12 RT 02/05', delivery: true }],
  ['Nastar 2, lidah kucing 3 toples, sama yang kemarin ya', { items: 'nastar 2', unknown: 'lidah kucing 3', unread: 'yang kemarin' }],
  ['nastar 2 sama kastengel 1\neh nastarnya jadi 3 ya\nkastengelnya nggak jadi', { items: 'nastar 3', unread: 'kastengelnya nggak jadi' }],
  ['nastar 2 toples, jangan terlalu manis ya\ntambah nastar 1 lagi', { items: 'nastar 3', unread: 'jangan terlalu manis' }],
];

for (const [chat, expected] of chats) {
  test(`chat: ${chat.replace(/\n/g, ' / ')}`, () => assert.deepEqual(brief(chat), expected));
}

// Found while trying it on made-up chats: each of these was read wrongly once.
const mended = [
  ['nastar 2 toples, ambil rabu, eh kamis aja jam 5 sore', { items: 'nastar 2', date: '12-31?', time: '17.00' }],
  ['ambil jumat jam 7 malam, buat acara sabtu. nastar 1', { items: 'nastar 1', date: '01-01?', time: '19.00', unread: 'acara' }],
  ['brownies 2, diantar ke Perum Griya Asri Blok C2 No. 5. Lina 085712345678', { buyer: 'Lina', phone: '085712345678', items: 'brownies 2', address: 'Perum Griya Asri Blok C2 No. 5', delivery: true }],
  ['ralat ya kak, nastarnya 3 bukan 2', { items: 'nastar 3' }],
  ['nastar 2, bukan kastengel ya', { items: 'nastar 2', unread: 'bukan kastengel ya' }],
  ['gak jadi pesen kak, maaf', { unread: 'gak jadi | maaf' }],
  ['Nastar: 2 toples\nNama: bu rini\nAlamat: jl kenanga no 8, bekasi\nNo hp: 0813 1111 2222\nTanggal: 30 desember 2026', { buyer: 'Bu Rini', phone: '0813 1111 2222', items: 'nastar 2', date: '12-30', address: 'jl kenanga no 8, bekasi', delivery: true }],
  ['pak budi pesan 2 pak nastar', { buyer: 'Pak Budi?', items: 'nastar 2' }],
  ['nastar isi 50 2 toples', { items: 'nastar 2 units?', unread: 'isi 50' }],
  ['kue ultah 1 tulisannya "Happy Birthday Rara" umur 5 tahun, sabtu 2 januari jam 3 sore', { items: 'birthday-cake 1 variant?', date: '01-02', time: '15.00', unread: 'tulisannya "Happy Birthday Rara" umur 5 tahun' }],
];
for (const [chat, expected] of mended) {
  test(`once wrong: ${chat.replace(/\n/g, ' / ')}`, () => assert.deepEqual(brief(chat), expected));
}

// A house beside the name, a number before the menu, an amount that is corrected.
const corrected = [
  ['kak nastar 3 ya. eh jadi 5 deh, rabu. Sinta', { buyer: 'Sinta', items: 'nastar 5 units?', date: '12-30' }],
  ['nastar 3 rabu\neh 4 aja kak\nSinta', { buyer: 'Sinta', items: 'nastar 4 units?', date: '12-30' }],
  ['nastar 3 eh 5 ya', { items: 'nastar 5 units?' }],
  ['nastar 3, kastengel 2. eh jadi 5', { items: 'nastar 3 units?, kastengel 2 units?', unread: '5' }],
  ['nastar 2 (tambah 1 lagi)', { items: 'nastar 3 units?' }],
  ['kastengel 2 + 1', { items: 'kastengel 3 units?' }],
  ['nastar 2, tambah 1 kartu ucapan', { items: 'nastar 2', unknown: 'kartu ucapan 1' }],
  ['Bu Tuti C12 nastar 2', { buyer: 'Bu Tuti C12', items: 'nastar 2' }],
  ['nastar 2, Bu Tuti C-12', { buyer: 'Bu Tuti C-12', items: 'nastar 2' }],
  ['nastar x2, kastengel 2x', { items: 'nastar 2, kastengel 2' }],
  ['1 nastar 2 toples', { items: 'nastar 2 units?' }],
  ['2 nastar 3', { items: 'nastar 3 units?', unread: '2' }],
  ['Jl. Mawar 5 nastar 2', { items: 'nastar 2', address: 'Jl. Mawar 5', delivery: true }],
  ['nastar 2, kirim ke blok C2 no 5 dekat masjid, besok jam 3 sore', { items: 'nastar 2', date: '12-29', time: '15.00', address: 'blok C2 no 5 dekat masjid', delivery: true }],
];
for (const [chat, expected] of corrected) {
  test(`corrected or beside a house: ${chat.replace(/\n/g, ' / ')}`, () => assert.deepEqual(brief(chat), expected));
}

// "ganti" with other food behind it: in place of what was there, or beside it? Both get a "?".
for (const [text, wanted] of [
  ['nastar 3 rabu, ganti kastengel 3 deh. Sinta', 'nastar 3 units?, kastengel 3 units?'],
  ['nastar 3 rabu diganti jadi kastengel 3 ya. Sinta', 'nastar 3 units?, kastengel 3 units?'],
  ['nastar 3 rabu\nganti kastengel 2 aja ya kak\nSinta', 'nastar 3 units?, kastengel 2 units?'],
  ['nastar 3 rabu. Sinta\neh 2 brownies aja', 'nastar 3 units?, brownies 2 units?'],
  ['nastar 2, brownies 1. nastarnya ganti kastengel 2', 'nastar 2 units?, brownies 1, kastengel 2 units?'],
  // nothing is replaced here
  ['nastar 3, tambah kastengel 2', 'nastar 3, kastengel 2'],
  ['nastar 3, eh kastengel 1 juga', 'nastar 3, kastengel 1'],
  ['nastar 3. ralat nastar 4 kastengel 2', 'nastar 4, kastengel 2'],
  ['jadi nastar 3 kastengel 2 ya', 'nastar 3, kastengel 2'],
  ['nastar 3 kastengel 2, jadi totalnya 385rb', 'nastar 3, kastengel 2'],
]) {
  test(`changed for other food: ${text.replace(/\n/g, ' / ')}`, () => assert.equal(brief(text).items, wanted));
}

test('a menu that is called like a house stays a menu', () => {
  const menus = exampleMenus();
  Object.assign(menus.find(({ id }) => id === 'hampers'), { name: 'Paket B2' });
  menus.find(({ id }) => id === 'nastar').shortNames = ['n'];
  assert.deepEqual(brief('paket b2 3, n2', { menus }), { items: 'hampers 3, nastar 2' });
});

test('there are 25 chats of one buyer', () => assert.equal(chats.length, 25));

const varied = [
  ['brownies keju 2', { items: 'brownies/cheese 2' }],
  ['2 brownies almond sama 1 ori', { items: 'brownies/almond 2, brownies/plain 1' }],
  ['nastar 250gr 3, kastengel 1', { items: 'nastar/small 3, kastengel 1' }],
  ['3 toples nastar 500 gram', { items: 'nastar/big 3' }],
  ['nastar 2', { items: 'nastar 2 variant?' }],
  ['brownies 4 loyang: keju 2, almond 1, polos 1', { items: 'brownies/cheese 2, brownies/almond 1, brownies/plain 1' }],
  ['brownies 4: keju 2, almond 1', { items: 'brownies 1 variant?, brownies/cheese 2, brownies/almond 1' }],
  ['nastar 100gr 2', { items: 'nastar 2 variant?', unread: '100gr' }],
];
for (const [chat, expected] of varied) {
  test(`variants: ${chat}`, () => assert.deepEqual(brief(chat, { menus: menusWithVariants() }), expected));
}

test('the hour and the day of an order form', () => {
  const hours = { '10 pagi': '10.00', '10.00': '10.00', '10:00 WIB': '10.00', 10: '10.00', '2 siang': '14.00', '7 malam': '19.00', '10an': '10.00?', 'setengah 3 sore': '14.30', 'bebas': '16.00?', 'sesudah maghrib': '16.00?', siang: '12.00?' };
  for (const label of ['Jam : ', 'Jam: ', 'Pukul : ', 'Jam ambil : ', 'Jam pengambilan: ', 'Waktu : ', 'Waktu ambil: ', 'Ambil jam : ', 'Jam kirim: ']) {
    for (const [hour, wanted] of Object.entries(hours)) {
      const text = `Nama : Rina\nNo HP : 081234567890\nPesanan : Nastar 2\nTanggal ambil : Rabu 30 Des\n${label}${hour}`;
      const { time = '16.00', items, date, unknown } = brief(text);
      assert.deepEqual([time, items, date, unknown], [wanted, 'nastar 2', '12-30', undefined], text);
    }
  }
  for (const day of ['Untuk tanggal : 31', 'Tanggal pengambilan: 31 Des', 'Tgl : 31', 'Hari : Kamis']) assert.deepEqual(brief(`Pesanan : Nastar 2\n${day}`), { items: 'nastar 2', date: '12-31' }, day);
  // An empty field takes nothing from the line below it
  for (const empty of ['Jam :', 'Tanggal :', 'Waktu:']) assert.deepEqual(brief(`${empty}\n2 nastar`), { items: 'nastar 2' }, empty);
  assert.deepEqual(brief('ambil jam 10\n- 2 nastar'), { items: 'nastar 2', time: '10.00' });
  assert.deepEqual(brief('nastar 2, 10 pagi ya. Rina'), { buyer: 'Rina', items: 'nastar 2', time: '10.00?' });
});

test('an amount behind a phone is no part of it', () => {
  for (const phone of ['0812345678', '08123456789', '081234567890', '0812345678901', '0812 3456 7890', '0812-3456-7890', '+62 812-3456-7890', '6281234567890']) {
    for (const units of [1, 5, 12, 25, 100]) {
      for (const between of ['\n', ' ']) assert.deepEqual(brief(`Rina\n${phone}${between}${units} nastar`), { buyer: 'Rina', phone, items: `nastar ${units}` }, `${phone}${between}${units}`);
    }
  }
  assert.equal(brief('Rina 0812 34 56 78 90 nastar 2').phone, '0812 34 56 78 90');
});

test('what a list already knows is taken over', () => {
  assert.deepEqual(brief('nastar 2, kastengel 1', { buyer: 'Rina', pickDate: '2026-12-30' }), { buyer: 'Rina', items: 'nastar 2, kastengel 1', date: '12-30' });
  assert.deepEqual(brief('Rina nastar 2, kastengel 1'), { buyer: 'Rina', items: 'nastar 2, kastengel 1' });
  assert.deepEqual(brief('Dewi - nastar 3'), { buyer: 'Dewi', items: 'nastar 3' });
  assert.deepEqual(brief('Bu Sari brownies 1 (jam 10)'), { buyer: 'Bu Sari', items: 'brownies 1', time: '10.00' });
});

test('a day of the week that is today is today until its hour has passed', () => {
  const at = (hour) => ({ now: momentOf('2026-12-28', hour * 60) });
  assert.equal(brief('nastar 1 senin jam 3 sore', at(8)).date, '12-28?');
  assert.equal(brief('nastar 1 senin jam 3 sore', at(17)).date, '01-04');
});

test('prices are taken from the menu, a variant with a price of its own first', () => {
  const { items } = readOrder('brownies keju 1, brownies almond 1', { menus: menusWithVariants(), now: NOW });
  assert.deepEqual(items.map(({ price, menuName, variantName }) => [menuName, variantName, price]), [['Brownies', 'Keju', 60000], ['Brownies', 'Almond', 50000]]);
});

test('a hidden menu is not read', () => {
  const menus = exampleMenus().map((menu) => ({ ...menu, hidden: menu.id === 'nastar' }));
  assert.deepEqual(brief('nastar 2, kastengel 1', { menus }), { items: 'kastengel 1', unknown: 'nastar 2' });
});

// 600 chats put together from parts, so the amounts are known: whatever stands around them, they come back the same.
test('amounts survive every mix of phrasing, phone, price and day', () => {
  let seed = 7;
  const pick = (list) => list[(seed = (seed * 1103515245 + 12345) % 2147483648) % list.length];
  const names = { nastar: ['nastar', 'Nastar', 'nastarnya'], kastengel: ['kastengel', 'kast'], 'putri-salju': ['putri salju', 'putsal'], brownies: ['brownies', 'BROWNIES'] };
  for (let round = 0; round < 600; round++) {
    const ids = Object.keys(names).filter(() => pick([true, true, false]));
    if (!ids.length) continue;
    const before = pick([true, false]);
    const wanted = ids.map((id) => [id, pick([1, 2, 3, 4, 6, 10, 12, 25])]);
    const list = wanted.map(([id, units]) => (before ? `${units}${pick([' ', ' toples ', 'x '])}${pick(names[id])}` : `${pick(names[id])}${pick([' ', ' : ', ' x', ' - '])}${units}${pick(['', ' toples', ' ya'])}`)).join(pick([', ', ' sama ', '\n', ' + ', ' dan ']));
    const chat = `${pick(['', 'Halo kak, ', 'kak mau pesen ', 'Rina\n'])}${list}${pick(['', ', ambil rabu jam 4 sore', '\nbuat 30/12', ' buat besok pagi'])}${pick(['', '\n081234567890', '. dp 50rb ya', '\nJl. Melati 7 no 3'])}`;
    const { items } = readOrder(chat, { menus: exampleMenus(), now: NOW });
    assert.deepEqual(items.map(({ menuId, units, doubts }) => [menuId, units, ...doubts]), wanted, chat);
  }
});

test('nothing odd breaks it, and a very long paste stays quick', () => {
  for (const text of ['', ' ', '\n\n', undefined, null, '🙏🙏', '....', '2', '2 2 2', ':::', '1/2', 'nastar 0', 'nastar 99999', '<b>nastar</b> 2', '\u0001\u0002 nastar 1', 'masing-masing', 'jl', 'a.n.', '=1+1', '99/99', 'jam 99', 'nastar 1,5 loyang']) {
    const order = readOrder(text, { menus: exampleMenus(), now: NOW });
    assert.ok(order.items.every(({ units }) => Number.isInteger(units) && units >= 1 && units <= 999), String(text));
  }
  assert.deepEqual(brief('nastar 1,5 loyang'), { items: 'nastar 1 units?', unread: '1,5 loyang' });
  const started = workMs();
  readOrder('kak mau nastar 2 toples sama kastengel 1 jangan terlalu manis, ambil rabu jam 4 sore. '.repeat(120), { menus: exampleMenus(), now: NOW });
  assert.ok(workMs() - started < 3000);
});

test('a menu of two words said by its first is asked about, when only one menu begins like that', () => {
  const menus = [...exampleMenus(), ...['Lapis legit', 'Sus kering', 'Kue ulang tahun', 'Roti sobek', 'Roti tawar'].map((name, index) => ({ ...exampleMenus()[0], id: `two-${index}`, name, shortNames: [] }))];
  const asked = (text, more = menus) => {
    const { items, unknown, unread } = readOrder(text, { menus: more, now: NOW });
    return [items.length, unknown.map(({ name, units, maybe }) => [name, units, maybe]), unread];
  };
  assert.deepEqual(asked('lapis 2 rabu'), [0, [['lapis', 2, 'two-0']], []]);
  assert.deepEqual(asked('2 toples sus'), [0, [['sus', 2, 'two-1']], []]);
  assert.deepEqual(asked('roti 2'), [0, [['roti', 2, undefined]], []], 'two menus begin with it');
  assert.deepEqual(asked('lapis surabaya 2'), [0, [['lapis surabaya', 2, undefined]], []], 'another cake');
  assert.deepEqual(asked('lapis legit 2'), [1, [], []]);
  assert.deepEqual(asked('lapis 2', menus.map((menu) => ({ ...menu, hidden: menu.name === 'Lapis legit' }))), [0, [['lapis', 2, undefined]], []], 'not sold any more');
  // What was no order stays none
  for (const text of ['kue 2', 'kuenya enak', 'lapis', 'mau tanya sus dong', 'lapis 2 orang']) {
    const before = readOrder(text, { menus: exampleMenus(), now: NOW });
    const { items, unknown, unread, buyer } = readOrder(text, { menus, now: NOW });
    assert.deepEqual([items, unknown, unread, buyer], [before.items, before.unknown, before.unread, before.buyer], text);
  }
});

test('an amount before a bracket is all of what is in it; parts that do not add up to it are marked', () => {
  const menus = menusWithVariants();
  const cases = {
    'brownies 3 (2 keju, 1 almond)': 'brownies/cheese 2, brownies/almond 1',
    'brownies 3 loyang (2 loyang keju dan 1 loyang almond)': 'brownies/cheese 2, brownies/almond 1',
    'brownies 6 (3 keju, 2 almond, 1 polos), kastengel 2': 'brownies/cheese 3, brownies/almond 2, brownies/plain 1, kastengel 2',
    'nastar 3 (2 250gr, 1 500gr)': 'nastar/small 2, nastar/big 1',
    'brownies 2 (1 keju, 1 almond), 1 polos': 'brownies/cheese 1, brownies/almond 1, brownies/plain 1',
    'brownies 4 (2 keju, 1 almond)': 'brownies 1 variant?, brownies/cheese 2, brownies/almond 1',
    'brownies 4 (2 keju, 1 almond), 1 polos': 'brownies 1 variant?, brownies/cheese 2, brownies/almond 1, brownies/plain 1',
    'brownies 2 (2 keju, 1 almond)': 'brownies/cheese 2 units?, brownies/almond 1 units?',
    // as before
    'brownies 3 (2 keju 1 almond)': 'brownies/cheese 2, brownies/almond 1',
    'brownies 3 (keju 2, almond 1)': 'brownies/cheese 2, brownies/almond 1',
    'brownies 3 (keju)': 'brownies/cheese 3',
    'brownies 2 keju (1 almond)': 'brownies/cheese 2, brownies/almond 1',
  };
  for (const [text, items] of Object.entries(cases)) assert.equal(brief(text, { menus }).items, items, text);
});

test('a question about a menu, and then how many: "masih ada? mau 4"', () => {
  const read = (text) => readOrder(text, { menus: exampleMenus(), now: NOW });
  for (const [text, units] of [['kak hampers isi 2 nya masih ada? mau 4 paket buat jumat jam 4 sore. Dewi', 4], ['nastar ada kak? mau 3 toples', 3], ['nastarnya masih? pesan 2 ya', 2]]) {
    const { items, unread } = read(text);
    assert.deepEqual([items.length, items[0].units, items[0].doubts, unread], [1, units, [], []], text);
  }
  const open = read('nastar masih ada kak?').items[0]; // nothing was asked for yet: one, and unsure
  assert.deepEqual([open.units, open.doubts], [1, ['units']]);
  assert.deepEqual(read('nastar 2, yang masih panas').unread, ['masih panas']);
});
