// "Tentang" says what the app does and does not do. Here each of those lines is held against the app itself.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { aboutFacts } from '../src/about.js';
import { exampleKitchen } from '../src/examples.js';
import { activeOrders, makePlan } from '../src/planner.js';
import { billText, replyFor, sorryFor } from '../src/texts.js';
import { about, fit, orderForm, tools as toolWords } from '../src/words.js';
import { MON8, WED16, kitchen, order } from './helpers.js';

const root = new URL('../', import.meta.url);
const read = (name) => readFileSync(new URL(name, root), 'utf8');
const code = readdirSync(new URL('src/', root), { recursive: true }).map((name) => `src/${String(name).replaceAll('\\', '/')}`).filter((name) => name.endsWith('.js'));
const has = (pattern) => assert.ok(about.leftOut.some((line) => pattern.test(line)), String(pattern));

test('the numbers on it are those of the planner and of her kitchen', () => {
  const data = exampleKitchen();
  assert.deepEqual(aboutFacts(data), { room: 15, swap: 5, tools: ['oven'], examples: 6 });
  assert.ok(fit.roomy.includes(`${aboutFacts(data).room}%`), 'the first screen says the same');
  assert.equal(about.turns(['oven'], 5), 'Giliran oven, termasuk 5 menit keluar-masuk loyang.');
  assert.equal(about.turns(['oven', 'steamer'], 0), 'Giliran oven dan kukusan.');
});

test('a menu with her own numbers, a hidden one and a package are no example any more', () => {
  const data = exampleKitchen();
  data.menus[0].isExample = false;
  data.menus[1].hidden = true;
  assert.equal(aboutFacts(data).examples, 4);
  for (const menu of data.menus) menu.isExample = false;
  assert.equal(aboutFacts(data).examples, 0);
});

test('counted: trays in and out are in the time of the oven, and the kitchen is closed when she says so', () => {
  const where = kitchen();
  const { loads, failed } = makePlan(where, [order([['nastar', 2]], WED16)], MON8);
  assert.equal(failed.length, 0);
  assert.equal(loads[0].tool[1] - loads[0].tool[0], where.menu('nastar').bake + where.settings.swapMinutes);
  const closed = kitchen({ settings: { week: where.settings.week.map((day) => ({ ...day, open: false })) } });
  assert.equal(makePlan(closed, [order([['nastar', 2]], WED16)], MON8).failed.length, 1);
});

test('counted: an order that waits for its down payment only while its place is held', () => {
  for (const status of Object.values(orderForm.states)) assert.ok(about.orders.includes(status), `${status}, as the form calls it`);
  const waiting = (holdsSlot) => order([['nastar', 2]], WED16, { status: 'waiting', holdsSlot });
  assert.equal(activeOrders([waiting(true)], MON8).length, 1);
  assert.equal(activeOrders([waiting(false)], MON8).length, 0);
});

test('not counted: the way to the buyer', () => {
  has(/ngantar/);
  const planOf = (delivery) => makePlan(kitchen(), [{ ...order([['nastar', 4]], WED16), id: 'one', delivery, address: 'Jl. Mawar 5' }], MON8).loads;
  assert.deepEqual(planOf(true), planOf(false));
});

test('the hour she fills in for a delivery is the one the buyer reads, so she is told', () => {
  has(/jam berangkat.*buat pembeli/);
  const asked = { buyer: 'Rina', what: '4 toples Nastar', pickDate: '2027-02-17', pickMinute: 870 };
  const bill = billText({ ...asked, items: [{ what: asked.what }], total: 300000, paid: 0 });
  for (const text of [replyFor({ ...asked, say: 'fits' }), sorryFor(asked), bill]) assert.ok(text.includes('14.30'), text);
});

test('not counted: two menus in one oven at once', () => {
  has(/Dua menu/);
  const { loads } = makePlan(kitchen(), [order([['nastar', 1], ['kastengel', 1]], WED16)], MON8);
  const [one, other] = loads.map(({ tool }) => tool);
  assert.equal(loads.length, 2, 'the oven holds two trays, and each menu still goes in by itself');
  assert.ok(one[1] <= other[0] || other[1] <= one[0]);
});

test('not counted: fridge, mixer and stove, as there is no such tool to add', () => {
  has(/kulkas, mixer, kompor/);
  assert.deepEqual(Object.keys(toolWords.kinds), ['oven', 'steamer']);
});

const SVG = 'http://www.w3.org/2000/svg'; // the name of a kind of element: nothing is asked from it
test('her data stays on the phone: no code sends anything, and the only other addresses are links she taps, WhatsApp and who made it', () => {
  assert.ok(code.length > 60, `${code.length} files`);
  for (const name of code) {
    const text = read(name);
    assert.doesNotMatch(text, /\b(fetch|importScripts)\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|RTCPeerConnection|document\.cookie/, name);
    for (const [address] of text.matchAll(/(?:https?|wss?):\/\/[^\s'"`]+/g)) assert.ok(address.startsWith('https://wa.me/') || address === 'https://admuiux.com/' || address === SVG, `${name}: ${address}`);
  }
  assert.match(read('service-worker.js'), /url\.origin !== origin\) return;/, 'the part that works offline asks only its own address');
});

test('the page loads nothing from elsewhere: no counter, no font, no script', () => {
  const html = read('index.html').replace(/<meta property="og:[^>]*>|<link rel="canonical"[^>]*>/g, ''); // read by who shows or finds the link, not by her phone
  for (const [, address] of html.matchAll(/\b(?:src|href)="([^"]*)"/g)) assert.doesNotMatch(address, /^(?:https?:)?\/\//, address);
  assert.doesNotMatch(read('style.css'), /@import|url\(\s*['"]?(?:https?:)?\/\//);
});
