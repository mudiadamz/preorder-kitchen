import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { advising } from '../src/advice.js';
import { replyFor, soonestReply, whatsappLink } from '../src/texts.js';
import { amountText } from '../src/words.js';
import { MON8, WED16, kitchen, order } from './helpers.js';

const amountOf = (units = 40) => `${units} toples Nastar`;
const asked = { what: amountOf(), pickDate: '2026-12-30', pickMinute: 960, amountOf };

test('a yes, tight or not, says the same to the buyer', () => {
  const text = 'Bisa Kak, 12 toples Nastar buat Rabu 30 Des jam 16.00 ya.';
  assert.equal(replyFor({ ...asked, say: 'fits', what: amountOf(12) }), text);
  assert.equal(replyFor({ ...asked, say: 'tight', what: amountOf(12) }), text);
});

test('a no offers only what fits, never overtime or the tight most', () => {
  const plain = kitchen();
  const suggestions = [...advising(plain, { orders: [], now: MON8 }, order([['nastar', 40]], WED16))].filter(Boolean);
  assert.equal(
    replyFor({ ...asked, say: 'no', suggestions }),
    'Maaf Kak, 40 toples Nastar buat Rabu 30 Des udah nggak keburu. Yang masih bisa: 27 toples Nastar di hari yang sama, atau 40 toples Nastar buat Jumat 1 Jan. Mau yang mana?',
  );
  const tight = [{ kind: 'amount', units: 3, say: 'tight' }, { kind: 'hours', extra: 60, days: {}, say: 'fits' }];
  assert.match(replyFor({ ...asked, say: 'no', suggestions: tight }), /Yang masih bisa: 3 toples Nastar di hari yang sama\. Mau\?$/);
  assert.match(replyFor({ ...asked, say: 'no', suggestions: [] }), /nggak keburu\. Maaf ya\.$/);
});

test('how soon, and the link', () => {
  assert.equal(soonestReply({ what: amountOf(), pickDate: '2027-01-01', pickMinute: 960 }), 'Kak, 40 toples Nastar paling cepat jadi Jumat 1 Jan jam 16.00. Mau?');
  assert.equal(whatsappLink('Bisa Kak & ya'), 'https://wa.me/?text=Bisa%20Kak%20%26%20ya');
});

test('a name that begins with its unit does not say it twice', () => {
  assert.equal(amountText(12, 'toples', 'Nastar'), '12 toples Nastar');
  assert.equal(amountText(2, 'kue', 'Kue ulang tahun'), '2 Kue ulang tahun');
  assert.equal(amountText(2, 'box', 'Boxer'), '2 box Boxer');
});

test('Indonesian words live in words.js, texts.js and examples.js only', () => {
  const src = new URL('../src/', import.meta.url);
  const files = readdirSync(src, { recursive: true }).map(String).filter((name) => name.endsWith('.js') && !/(words|texts|examples)\.js$/.test(name));
  assert.ok(files.length > 10);
  for (const name of files) {
    const code = readFileSync(new URL(name.replaceAll('\\', '/'), src), 'utf8').replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\b(nggak|toples|loyang|panggang|muat|menit|kerja|mulai|sampai|order[a-z]*nya|belum|udah)\b/i, name);
  }
});
