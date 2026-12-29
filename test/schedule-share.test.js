// What leaves the schedule: a day as a text, and the file for the calendar of the phone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rearrange } from '../src/answer.js';
import { calendarFile } from '../src/calendar-file.js';
import { filled } from '../src/fills.js';
import { openKitchen } from '../src/kitchen.js';
import { planRecord, stateFor } from '../src/progress.js';
import { calendarEvents, dayText, hasStarts } from '../src/screens/schedule-share.js';
import { scheduleDays } from '../src/tasks.js';
import { tick } from '../src/ticks.js';
import { MON8, WED16, at, kitchen, order, said } from './helpers.js';

const STAMP = Date.UTC(2026, 11, 28, 1, 0, 0);
const caseA = () => filled('case-a', MON8);
const dayAt = (data, now, place) => scheduleDays(data, now)[place];
const unfolded = (file) => file.replaceAll('\r\n ', '');
const valuesOf = (file, name) => unfolded(file).split('\r\n').filter((line) => line.startsWith(`${name}:`)).map((line) => line.slice(name.length + 1));

let made = 0;
function planned(orders, now = MON8, where = kitchen()) {
  const named = (items) => items.map((item) => ({ ...item, menuName: where.menu(item.menuId).name })); // as the app keeps them
  const data = { ...where.data, plan: null, orders: orders.map((one, index) => ({ status: 'confirmed', slack: 1.15, no: index + 1, ...one, items: named(one.items) })) };
  data.plan = planRecord(data, rearrange(openKitchen(data), stateFor(data, now)).plan.loads, now, () => `load-${++made}`);
  return data;
}

const WEDNESDAY = `*Jadwal Rab 30 Des*
- 08.45-09.45 Siapin 2 loyang Nastar
- 09.45 Oven: Nastar, 2 loyang, panggang 35 menit
- 09.50-10.50 Siapin 2 loyang Nastar
- 10.50 Oven: Nastar, 2 loyang, panggang 35 menit
- 10.55-11.55 Siapin 2 loyang Nastar
- 11.55 Oven: Nastar, 2 loyang, panggang 35 menit
- 13.30-15.00 Kemas 12 toples Nastar

Diambil:
- 16.00 Rina: 12 toples Nastar`;

test('a day for WhatsApp: every row with its real baking minutes, and who picks up', () => {
  const data = caseA();
  assert.equal(dayText(data, dayAt(data, MON8, 2), MON8), WEDNESDAY);
});

test('what is ticked is said to be done, and stays in its place', () => {
  const data = caseA();
  const [first] = dayAt(data, MON8, 2).rows;
  data.plan.loads = tick(openKitchen(data), data.plan.loads, first.parts, at(2, 9, 30), 'tap');
  const text = dayText(data, dayAt(data, at(2, 9, 30), 0), at(2, 9, 30));
  assert.equal(text, WEDNESDAY.replace('Siapin 2 loyang Nastar', 'Siapin 2 loyang Nastar (udah)'));
});

test('no phone number, address, note or price goes along; what matters at the door does', () => {
  const secret = { phone: '6281234567890', address: 'Jalan Melati 5', note: 'alergi kacang', shippingFee: 15000 };
  const data = planned([
    order([['nastar', 2]], WED16, { buyer: 'Dewi', ...secret, delivery: true, status: 'waiting', holdsSlot: true }),
    order([['nastar', 200]], WED16, { buyer: 'Bu Sari' }),
  ]);
  const one = scheduleDays(data, MON8).find((day) => day.pickups.length);
  const text = dayText(data, one, MON8);
  assert.match(text, /- 16\.00 Dewi: 2 toples Nastar \(diantar, belum DP\)/);
  assert.match(text, /- 16\.00 Bu Sari: 200 toples Nastar \(masih bentrok\)/);
  const everything = text + calendarFile(calendarEvents(data, MON8), STAMP);
  for (const hidden of ['6281234567890', 'Melati', 'kacang', '15000', 'Rp']) assert.ok(!everything.includes(hidden), hidden);
});

test('a day with nothing but a pickup', () => {
  const data = planned([order([['nastar', 2]], at(4, 10), { buyer: 'Ani' })]);
  data.plan.loads = [];
  const one = scheduleDays(data, MON8).find((day) => day.pickups.length);
  assert.match(dayText(data, one, MON8), /^\*Jadwal Jum 1 Jan\*\nNggak ada yang dibikin\.\n\nDiambil:\n- 10\.00 Ani: 2 toples Nastar/);
});

test('the calendar has the start of each day of work, on the clock of the kitchen', () => {
  const data = caseA();
  const events = calendarEvents(data, MON8);
  assert.deepEqual(events.map((one) => said(one.at)), ['Sel 11.00', 'Rab 08.45']);
  const file = calendarFile(events, STAMP);
  assert.deepEqual(valuesOf(file, 'DTSTART'), ['20261229T110000', '20261230T084500']); // no Z and no zone: her clock
  assert.deepEqual(valuesOf(file, 'SUMMARY'), ['Mulai siapin 2 loyang Nastar', 'Mulai siapin 2 loyang Nastar']);
  assert.deepEqual(valuesOf(file, 'UID'), ['work-2026-12-29@preorder-kitchen', 'work-2026-12-30@preorder-kitchen']);
  assert.deepEqual(valuesOf(file, 'DTSTAMP'), ['20261228T010000Z', '20261228T010000Z']);
  const [, wednesday] = valuesOf(file, 'DESCRIPTION').filter((text) => text.startsWith('-'));
  assert.equal(wednesday.replaceAll('\\n', '\n').replaceAll('\\,', ','), WEDNESDAY.split('\n').slice(1).join('\n'));
});

test('no oven row says when it ends: a cake left in until then burns', () => {
  const data = planned([order([['nastar', 12], ['brownies', 4]], WED16), order([['hampers', 3]], at(4, 10))]);
  const texts = [...scheduleDays(data, MON8).map((one) => dayText(data, one, MON8)), ...calendarEvents(data, MON8).map((one) => one.text)];
  const ovens = texts.flatMap((text) => text.split('\n')).filter((line) => line.includes('Oven:'));
  assert.ok(ovens.length > 4);
  for (const line of ovens) assert.match(line, /^- \d\d\.\d\d Oven: .*panggang \d+ menit/);
});

test('a day that has begun needs no reminder; one of which the first work is done begins with the next', () => {
  const data = caseA();
  assert.deepEqual(calendarEvents(data, at(1, 11)).map((one) => said(one.at)), ['Rab 08.45']);
  assert.deepEqual(calendarEvents(data, at(1, 10, 55)).map((one) => said(one.at)), ['Sel 11.00', 'Rab 08.45']);
  assert.equal(hasStarts(scheduleDays(data, at(2, 9)), at(2, 9)), false);
  const [first] = dayAt(data, MON8, 2).rows;
  data.plan.loads = tick(openKitchen(data), data.plan.loads, first.parts, at(2, 8, 30), 'tap');
  const [next] = calendarEvents(data, at(2, 8, 30));
  assert.equal(said(next.at), 'Rab 09.45');
  assert.equal(next.title, 'Mulai oven: Nastar, 2 loyang, panggang 35 menit');
});

test('the same day keeps its id in a later file, which counts as the newer one', () => {
  const events = calendarEvents(caseA(), MON8);
  const moved = events.map((one) => ({ ...one, at: one.at - 60 }));
  const [old, later] = [calendarFile(events, STAMP), calendarFile(moved, STAMP + 60000)];
  assert.deepEqual(valuesOf(old, 'UID'), valuesOf(later, 'UID'));
  assert.ok(Number(valuesOf(later, 'SEQUENCE')[0]) > Number(valuesOf(old, 'SEQUENCE')[0]));
  assert.ok(Number(valuesOf(later, 'SEQUENCE')[0]) < 2 ** 31);
});

test('the file keeps to the format: line ends, 75 bytes, escaped signs, letters in one piece', () => {
  const title = 'Kue; "Bu Tuti, C12" \\ 🎂'.repeat(9);
  const file = calendarFile([{ id: 'work-1', at: MON8, title, text: 'satu\ndua, tiga\r\nempat' }], STAMP);
  assert.ok(file.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n|\r[^\n]/.test(file));
  for (const line of file.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.ok(!file.includes('\uFFFD') && file.isWellFormed());
  const [summary] = valuesOf(file, 'SUMMARY');
  assert.equal(summary.replace(/\\([\\;,])/g, '$1'), title);
  assert.equal(valuesOf(file, 'DESCRIPTION')[0], 'satu\\ndua\\, tiga\\nempat');
  assert.equal(file.split('BEGIN:').length, file.split('END:').length);
});
