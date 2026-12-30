import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { billText, downPaymentReminder, sorryFor } from '../src/texts.js';
import { numbers, orders } from '../src/words.js';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const withoutComments = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
/** What stands between quotes. The code within a template is read along; it is English, so it hits no Indonesian word. */
const saidIn = (code) => withoutComments(code).match(/'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g);
const pageWords = read('index.html').replace(/<script[\s\S]*?<\/script>/g, '').match(/content="[^"]*"|>[^<]+</g);
const manifest = JSON.parse(read('manifest.webmanifest')); // its words stand on her home screen
const installWords = [manifest.name, manifest.short_name, manifest.description, ...manifest.shortcuts.map((one) => one.name)];
const frontPage = read('README.md').split('## Buat developer')[0].split('\n').filter(Boolean); // what a seller reads before she tries it
const said = [...saidIn(read('src/words.js')), ...saidIn(read('src/texts.js')), ...pageWords, ...installWords, ...frontPage];
const found = (pattern) => said.filter((text) => pattern.test(text));

test('the words are found at all', () => {
  assert.ok(said.length > 700, `${said.length}`);
  assert.equal(found(/Betulin dulu, ya/).length, 1);
  assert.equal(found(/Coba lagi/).length > 1, true);
  assert.equal(found(/^## Yang kamu dapat$/).length, 1, 'the README too');
});

test('she is spoken to as at home, never as in a letter', () => {
  assert.deepEqual(found(/\b(tidak|sudah|akan|hanya|silah?kan|mohon|harap|Anda|saya|apabila|untuk|telah|dapat dilakukan)\b/), []);
  assert.deepEqual(found(/\b(sembunyikan|disembunyikan|betulkan|dahulukan|didiamkan|dicadangkan|kembalikan|dikembalikan|batalkan|dibatalkan)\b/i), []);
});

test('nothing technical is said to her', () => {
  assert.deepEqual(found(/\b(error|cache|IndexedDB|service worker|database|server|null|undefined|input|valid|invalid|slack)\b/i).filter((text) => !/\$\{/.test(text)), []);
});

test('nothing is promised: what the app says is a sum of her own numbers', () => {
  const promises = /\b(jaminan|dijamin|pasti|selalu|100%|anti ?gagal|dijamin aman|nggak bakal|nggak mungkin|terbaik)\b/i;
  assert.deepEqual(found(promises).filter((text) => !/bukan jaminan|belum pasti|nggak dijamin/i.test(text)), []);
  for (const say of ['fits', 'tight']) assert.match(numbers.closing[say], /dari angka yang kamu isi, bukan jaminan\.$/);
  assert.match(numbers.closing.no, /Mungkin ada susunan lain yang belum ketemu\.$/);
});

test('an order that still owes is never called "beres"', () => {
  assert.equal(orders.allPickedUp(3, 1), '3 order udah sampai ke pembelinya, 1 belum lunas.');
  assert.equal(orders.allPickedUp(2, 0), '2 order udah sampai ke pembelinya.');
});

test('a buyer keeps one name from the first word to the last', () => {
  const asked = { what: '12 toples Nastar', pickDate: '2026-12-30', pickMinute: 960, amountOf: (units = 12) => `${units} toples Nastar` };
  const cases = [
    ['Rina', 'Halo Kak Rina,', 'Kak'], ['', 'Halo Kak,', 'Kak'], ['Bu Sari', 'Halo Bu Sari,', 'Bu'], ['Ibu Sari', 'Halo Ibu Sari,', 'Bu'], ['Bu', 'Halo Bu,', 'Bu'],
    ['Pak. Budi', 'Halo Pak. Budi,', 'Pak'], ['mbak Ani', 'Halo mbak Ani,', 'Mbak'], ['Bunda Aya', 'Halo Bunda Aya,', 'Bun'], ['Mama Kira', 'Halo Mama Kira,', 'Kak'],
    ['Omar', 'Halo Kak Omar,', 'Kak'], ['Cica', 'Halo Kak Cica,', 'Kak'], ['Masita', 'Halo Kak Masita,', 'Kak'], ['constructor x', 'Halo Kak constructor x,', 'Kak'],
  ];
  for (const [buyer, hello, called] of cases) {
    const texts = [
      sorryFor({ ...asked, buyer }),
      sorryFor({ ...asked, buyer, suggestions: [{ kind: 'amount', units: 7, say: 'fits' }] }),
      sorryFor({ ...asked, buyer, suggestions: [{ kind: 'amount', units: 7, say: 'fits' }, { kind: 'date', pickDate: '2026-12-31', say: 'fits' }] }),
      downPaymentReminder({ ...asked, buyer }),
    ];
    for (const text of texts) {
      assert.ok(text.startsWith(`${hello} `), text);
      assert.match(text, new RegExp(`\\b${called}[.?]$`), text);
      if (called !== 'Kak') assert.doesNotMatch(text, /\bKak\b/, text);
    }
    assert.ok(billText({ ...asked, buyer, items: [{ what: asked.what }], total: 900000, paid: 0 }).startsWith(`${hello} `));
  }
});
