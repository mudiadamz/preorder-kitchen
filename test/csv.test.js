import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvOf, ordersTable, ordersToExport, shoppingTable } from '../src/csv.js';
import { momentOf } from '../src/dates.js';
import { filled } from '../src/fills.js';
import { newOrder, owedIn, paymentOf } from '../src/orders.js';
import { shoppingOf } from '../src/shopping.js';

const NOW = momentOf('2026-12-28', 480);
const LONG = 'Ibu Raden Ajeng Siti Nurhaliza Kusumawati'.slice(0, 40);
const menus = [{ id: 'nastar', name: 'Nastar', unit: 'toples' }, { id: 'brownies', name: 'Brownies', unit: 'loyang' }];
const nastar = { id: 'a', menuId: 'nastar', menuName: 'Nastar', units: 12, price: 75000, note: '' };
const brownies = { id: 'b', menuId: 'brownies', menuName: 'Brownies', variantName: 'Keju', units: 2, price: 60000, note: 'jangan manis' };
const order = (more) => newOrder({ id: 'o', no: 1, buyer: 'Rina', items: [nastar], pickDate: '2026-12-30', pickMinute: 960, createdAt: NOW, ...more });

/** Reads it back the way a spreadsheet does. */
function parsed(text, separator) {
  const rows = [[]];
  let cell = '';
  let isQuoted = false;
  for (let at = 0; at < text.length; at++) {
    const sign = text[at];
    if (isQuoted) {
      if (sign === '"' && text[at + 1] === '"') { cell += '"'; at++; } else if (sign === '"') isQuoted = false;
      else cell += sign;
    } else if (sign === '"' && !cell) isQuoted = true;
    else if (sign === separator || sign === '\r') { rows.at(-1).push(cell); cell = ''; } else if (sign === '\n') rows.push([]);
    else cell += sign;
  }
  return rows.slice(0, -1);
}
const records = (rows) => rows.slice(1).map((row) => Object.fromEntries(rows[0].map((name, index) => [name, row[index]])));

test('an order is a row for each item, and a column of money adds up', () => {
  const table = ordersTable([order({ items: [nastar, brownies], shippingFee: 15000, discount: 5000, payments: [paymentOf(500000, NOW)] })], menus);
  assert.ok(table.every((row) => row.length === table[0].length));
  const [first, second] = records(table);
  assert.deepEqual([first['Tanggal ambil'], first.Jam, first.Status, first.Barang, first.Jumlah, first.Satuan], ['2026-12-30', '16:00', 'Jadi', 'Nastar', 12, 'toples']);
  assert.deepEqual([first.Total, first['Udah masuk'], first.Sisa], [1030000, 500000, 530000]);
  assert.deepEqual([second.Pembeli, second.Pilihan, second['Jumlah harga'], second.Total, second.Sisa, second.Catatan], ['Rina', 'Keju', 120000, null, null, 'jangan manis']);
});

test('nothing out of a chat becomes a formula, whatever is in front of it', () => {
  for (const name of ['=1+1', '+62 812', '-2', '@rina', ' =1+1', '\t=1+1', '\n=1+1', '\uFF1D1+1', '=HYPERLINK("http://x";"y")']) {
    for (const [kind, separator] of [['excel', ';'], ['sheets', ',']]) {
      const [row] = records(parsed(csvOf(ordersTable([order({ buyer: name, note: name, delivery: true, address: name })], menus), kind).slice(1), separator));
      for (const cell of [row.Pembeli, row.Catatan, row.Alamat]) assert.equal(cell, `'${name}`, kind);
    }
  }
});

test('long names, separators, quotes and new lines come back whole', () => {
  for (const [kind, separator] of [['excel', ';'], ['sheets', ',']]) {
    for (const name of [LONG, 'Rina; Ani, "Budi"', 'dua\nbaris', 'B"']) {
      const text = csvOf(ordersTable([order({ buyer: name })], menus), kind);
      assert.equal(text[0], '\uFEFF');
      const rows = parsed(text.slice(1), separator);
      assert.equal(rows.length, 2);
      assert.equal(records(rows)[0].Pembeli, name);
      assert.equal(rows[1].length, rows[0].length);
    }
  }
});

test('her own numbers stay numbers, also below zero', () => {
  const [row] = records(parsed(csvOf(ordersTable([order({ payments: [paymentOf(950000, NOW)] })], menus), 'excel').slice(1), ';'));
  assert.deepEqual([row.Harga, row.Sisa], ['75000', '-50000']);
});

test('without a price there is nothing left to pay: the cell stays empty and the column adds up to what the app says', () => {
  const free = order({ items: [{ ...nastar, price: 0 }], payments: [paymentOf(50000, NOW)] });
  const part = order({ payments: [paymentOf(450000, NOW)] });
  const off = order({ status: 'cancelled', payments: [paymentOf(450000, NOW)] });
  const rows = records(ordersTable([free, part, off], menus));
  assert.deepEqual(rows.map((row) => [row.Total, row['Udah masuk'], row.Sisa]), [[0, 50000, null], [900000, 450000, 450000], [0, 450000, 0]]);
  assert.equal(rows.reduce((sum, row) => sum + row.Sisa, 0), owedIn([free, part, off]).amount);
});

test('a phone number keeps its first 0', () => {
  const written = (phone) => records(ordersTable([order({ phone })], menus))[0]['No. WA'];
  assert.deepEqual(['081234567890', '+62 812-3456-7890', '6281234567890', '81234567890', '', 'rumah'].map(written), [...Array(4).fill('0812-3456-7890'), '', 'rumah']);
});

test('a cancelled order asks for nothing, and examples stay out as soon as there is an order of her own', () => {
  const [row] = records(ordersTable([order({ status: 'cancelled', payments: [paymentOf(450000, NOW), paymentOf(450000, NOW, 'forfeit')] })], menus));
  assert.deepEqual([row.Status, row.Total, row['Udah masuk'], row.Sisa], ['Batal', 0, 450000, 0]);
  const example = order({ id: 'e', isExample: true });
  assert.deepEqual([ordersToExport([example, order()]).map(({ id }) => id), ordersToExport([example]).length], [['o'], 1]);
});

test('the shopping list of the plan, and what it could not count', () => {
  const data = filled('case-a', NOW);
  const rows = shoppingTable(shoppingOf(data, NOW), [{ text: '=tisu', done: false }, { text: 'pita', done: true }], data.menus);
  const list = records(rows);
  assert.deepEqual(rows[1], ['Tepung terigu', 1500, 300, 1200, 'g', 2, 1000, 13000, 26000]);
  assert.equal(list.reduce((sum, row) => sum + (row['Kira-kira harga'] ?? 0), 0), 233500);
  assert.equal(list.at(-1).Bahan, '=tisu');
  assert.ok(csvOf(rows, 'sheets').includes("\r\n'=tisu\r\n"));
  const none = shoppingTable({ ...shoppingOf(data, NOW), noRecipe: ['kastengel'] }, [], data.menus);
  assert.deepEqual(none.at(-1), ['Kastengel: belum ada resepnya, belum ikut dihitung']);
});

test('no amount has a decimal sign: what is needed is rounded up, what is there down', () => {
  const ingredient = { name: 'Vanili', base: 'g', stock: 1.7, packSize: null, packPrice: 0 };
  const [, row] = shoppingTable({ items: [{ ingredient, need: 12.5, buy: 10.8, packs: null, cost: 0 }], enough: [], goods: [], noRecipe: [] }, [], []);
  assert.deepEqual(row, ['Vanili', 13, 1, 11, 'g', null, null, null, null]);
});
