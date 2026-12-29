import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClock, readAddress } from '../src/clock.js';
import * as dates from '../src/dates.js';
import { readRupiah, rupiah } from '../src/money.js';

test('dates: names, moments, durations', () => {
  const day = dates.dayFromDate('2026-12-30');
  assert.equal(dates.shortDate(day), 'Rab 30 Des');
  assert.equal(dates.longDate(day), 'Rabu 30 Des');
  assert.equal(dates.dateOfDay(day + 2), '2027-01-01');
  assert.equal(dates.dayAndClock(dates.momentOf('2026-12-29', 660), dates.momentOf('2026-12-28', 480)), 'Sel 11.00');
  assert.equal(dates.dayAndClock(dates.momentOf('2027-01-05', 660), dates.momentOf('2026-12-28', 480)), 'Sel 5 Jan 11.00');
  assert.deepEqual([160, 60, 35, 0].map(dates.duration), ['2 jam 40 menit', '1 jam', '35 menit', '0 menit']);
  assert.deepEqual(['08:05', '24:00', '24:01', 'x', undefined].map(dates.minuteFromInput), [485, 1440, null, null, null]);
  assert.equal(dates.inputFromMinute(485), '08:05');
  assert.deepEqual(['2026-02-29', '2028-02-29', '', undefined].map(dates.isDate), [false, true, false, false]);
  assert.equal(dates.momentFromClock(new Date(2026, 11, 28, 8, 30)), dates.momentOf('2026-12-28', 510));
});

test('rupiah both ways', () => {
  assert.deepEqual([233500, 0, -50000, 1250000].map(rupiah), ['Rp233.500', 'Rp0', '-Rp50.000', 'Rp1.250.000']);
  assert.deepEqual(['75.000', 'Rp 75.000', '75rb', '1,5jt', '900', 'abc', ''].map(readRupiah), [75000, 75000, 75000, 1500000, 900, null, null]);
});

test('the clock can be set on localhost only', () => {
  const search = '?now=2026-12-28T08:00&fill=empty';
  const real = () => new Date(2027, 0, 5, 10, 0);
  assert.equal(createClock({ hostname: 'localhost', search }, { real }).now(), dates.momentOf('2026-12-28', 480));
  assert.equal(createClock({ hostname: 'dapur.admuiux.com', search }, { real }).now(), dates.momentOf('2027-01-05', 600));
  assert.equal(readAddress({ hostname: 'localhost', search }).fill, 'empty');
  assert.deepEqual(readAddress({ hostname: 'dapur.admuiux.com', search }), {});
  assert.equal(readAddress({ hostname: 'localhost', search: '?now=2026-13-01T08:00' }).now, undefined);
});

test('a running clock goes on after a reload, and starts anew for another moment', () => {
  const kept = new Map();
  const storage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
  let seconds = 0;
  const real = () => new Date(2027, 0, 5, 10, 0, seconds);
  const open = (now) => createClock({ hostname: 'localhost', search: `?now=2026-12-30T${now}&run=1` }, { real, storage });
  const first = open('09:45');
  seconds = 600;
  assert.equal(first.now(), dates.momentOf('2026-12-30', 595));
  assert.equal(open('09:45').now(), dates.momentOf('2026-12-30', 595));
  assert.equal(open('11:00').now(), dates.momentOf('2026-12-30', 660));
});
