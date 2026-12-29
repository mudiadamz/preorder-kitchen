import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backupOf, readBackup } from '../src/backup.js';
import { momentOf } from '../src/dates.js';
import { openWatch } from '../src/effects.js';
import { filled } from '../src/fills.js';
import { isPartPaid, leftOf, newOrder, overOf, owedIn, paidOf, paymentOf, totalOf, undecidedOf, withoutForfeits, withoutPayment } from '../src/orders.js';
import { isComplete } from '../src/progress.js';
import { findOrders } from '../src/recap.js';
import { stateOf } from '../src/screens/labels.js';
import { billText, downPaymentReminder } from '../src/texts.js';

const NOW = momentOf('2026-12-28', 480);
const item = (units, price, more) => ({ id: `i${units}`, menuId: 'nastar', menuName: 'Nastar', units, price, note: '', ...more });
const rina = (payments = [], more) => newOrder({ id: 'rina', no: 1, buyer: 'Rina', items: [item(12, 75000)], pickDate: '2026-12-30', pickMinute: 960, createdAt: NOW, payments, ...more });
const pay = (amount, kind) => paymentOf(amount, NOW, kind);
const billOf = (order, more) => billText({ ...order, items: order.items.map(({ units, menuName, price }) => ({ what: `${units} toples ${menuName}`, amount: units * price })), total: totalOf(order), paid: paidOf(order), ...more });

test('what is left, and what is too much', () => {
  assert.deepEqual([leftOf(rina()), overOf(rina())], [900000, 0]);
  const half = rina([pay(450000)]);
  assert.deepEqual([leftOf(half), overOf(half), stateOf(half)], [450000, 0, 'kurang 450rb']);
  assert.equal(stateOf(rina([pay(450000), pay(450000)])), 'lunas');
  const over = rina([pay(450000), pay(500000)]);
  assert.deepEqual([leftOf(over), overOf(over), stateOf(over)], [-50000, 50000, 'lebih 50rb']);
  assert.equal(overOf(rina([pay(450000), pay(500000), pay(50000, 'refund')])), 0);
});

test('an order without a price is never paid too much, and a discount never makes her owe money', () => {
  const free = rina([pay(100000)], { items: [item(12, 0)] });
  assert.deepEqual([overOf(free), stateOf(free)], [0, '']);
  assert.equal(totalOf(rina([], { discount: 1000000 })), 0);
});

test('a cancelled order: its down payment waits for an answer, given back or kept', () => {
  const off = (...more) => rina([pay(450000), ...more], { status: 'cancelled' });
  assert.deepEqual([leftOf(off()), undecidedOf(off()), stateOf(off())], [0, 450000, 'batal, DP 450rb']);
  const back = off(pay(450000, 'refund'));
  assert.deepEqual([paidOf(back), undecidedOf(back), stateOf(back)], [0, 0, 'batal']);
  const kept = off(pay(450000, 'forfeit'));
  assert.deepEqual([paidOf(kept), undecidedOf(kept), stateOf(kept)], [450000, 0, 'batal']);
  assert.equal(undecidedOf(rina([pay(450000)])), 0, 'only when it is cancelled');
  assert.ok(isPartPaid(kept) && !isPartPaid(rina([pay(900000)], { status: 'cancelled' })));
});

test('an order that goes on after all counts what was kept', () => {
  const again = rina(withoutForfeits([pay(450000), pay(450000, 'forfeit')]));
  assert.deepEqual([paidOf(again), leftOf(again)], [450000, 450000]);
  assert.equal(leftOf(rina([pay(450000), pay(450000, 'refund')])), 900000, 'what was given back does not');
});

test('a payment that is taken out never leaves less than nothing: what was given back of it goes along', () => {
  const amounts = (list) => list.map(({ kind, amount }) => (kind === 'refund' ? -amount : amount));
  const without = (index, ...entries) => amounts(withoutPayment(entries, entries[index]));
  assert.deepEqual(without(0, pay(4500000), pay(3600000, 'refund')), [], 'one 0 too many');
  assert.deepEqual(without(0, pay(450000), pay(450000, 'refund')), [], 'cancelled, given back, on again');
  assert.deepEqual(without(1, pay(100000), pay(835000), pay(50000, 'refund')), [100000, -50000], 'covered by the rest: it stays');
  assert.deepEqual(without(1, pay(900000), pay(4500000), pay(100000, 'refund'), pay(4500000, 'refund')), [900000, -100000], 'only the one that has to go');
  assert.deepEqual(without(0, pay(4500000), pay(3600000, 'refund'), pay(100000, 'refund')), [], 'both when one is not enough');
  assert.deepEqual(without(1, pay(4500000), pay(3600000, 'refund')), [4500000], 'the refund alone');
});

test('money in hand stays at zero or above, whatever is written down and taken out', () => {
  let seed = 15;
  const random = (most) => { seed = (seed * 48271) % 2147483647; return seed % most; };
  let tookAlong = 0;
  for (let round = 0; round < 300; round++) {
    let list = [];
    for (let step = 0; step < 12; step++) {
      const before = list;
      const paid = paidOf({ payments: list });
      const act = random(3);
      if (act === 0) list = [...list, pay(1000 * (1 + random(900)))];
      else if (act === 1 && paid > 0) list = [...list, pay(1 + random(paid), 'refund')];
      else if (list.length) {
        const entry = list[random(list.length)];
        list = withoutPayment(list, entry);
        assert.ok(!list.includes(entry));
        const others = before.filter((one) => one !== entry && !list.includes(one));
        assert.ok(others.every(({ kind }) => kind === 'refund'), 'no other money that came in is lost');
        if (others.length) tookAlong++;
        if (paidOf({ payments: before.filter((one) => one !== entry) }) >= 0) assert.equal(others.length, 0, 'nothing goes along without need');
      }
      assert.ok(paidOf({ payments: list }) >= 0, `round ${round}`);
      assert.ok(leftOf(rina(list)) <= 900000);
    }
  }
  assert.ok(tookAlong > 50, `${tookAlong} times`);
});

test('what all buyers owe: no cancelled orders, no examples, and the filter finds the same', () => {
  const orders = [rina([pay(450000)]), rina([], { id: 'late', status: 'done' }), rina([], { id: 'off', status: 'cancelled' }), rina([], { id: 'example', isExample: true }), rina([pay(900000)], { id: 'paid' }), rina([pay(990000)], { id: 'over' })];
  assert.deepEqual(owedIn(orders), { count: 2, amount: 1350000 });
  assert.deepEqual(findOrders(orders, { filter: 'unpaid' }).map(({ id }) => id), ['rina', 'late']);
});

test('the bill, word for word', () => {
  const order = rina([pay(450000)]);
  assert.equal(billOf(order, { payText: 'Transfer ke 123 a.n. Sari' }), 'Halo Kak Rina, buat order 12 toples Nastar (Rabu 30 Des, 16.00):\nTotal Rp900.000\nUdah masuk Rp450.000\nSisanya *Rp450.000*\nTransfer ke 123 a.n. Sari');
  assert.equal(billOf(rina()), 'Halo Kak Rina, buat order 12 toples Nastar (Rabu 30 Des, 16.00):\nTotal *Rp900.000*');
});

test('a bill with more in it says how the total came about, and it adds up', () => {
  const order = rina([], { buyer: 'Bu Sari', items: [item(12, 75000), item(2, 40000)], shippingFee: 15000, discount: 50000 });
  assert.equal(billOf(order, { shopName: 'Dapur Sari' }), 'Halo Bu Sari, buat order Rabu 30 Des, 16.00:\n- 12 toples Nastar Rp900.000\n- 2 toples Nastar Rp80.000\nOngkir Rp15.000\nDiskon -Rp50.000\nTotal *Rp945.000*\nDapur Sari');
});

test('nobody is called Kak and Bu at once', () => {
  const to = (buyer) => downPaymentReminder({ buyer, what: '2 toples Nastar', pickDate: '2026-12-30' }).split(',')[0];
  assert.deepEqual(['Rina', 'Bu Sari', 'Mbak Ani', 'Budi', 'Omar', ''].map(to), ['Halo Kak Rina', 'Halo Bu Sari', 'Halo Mbak Ani', 'Halo Kak Budi', 'Halo Kak Omar', 'Halo Kak']);
});

test('how to pay her is no number of the kitchen: the schedule stays, and no way back takes it along', () => {
  const data = filled('case-a', NOW);
  assert.ok(isComplete(data));
  const watch = openWatch(data);
  watch.settle();
  watch.begin();
  data.settings.payText = 'Transfer';
  data.settings.shopName = 'Dapur Sari';
  assert.ok(isComplete(data));
  data.settings.tidyMinutes = 90;
  watch.goBack();
  assert.deepEqual([data.settings.tidyMinutes, data.settings.payText, data.settings.shopName], [30, 'Transfer', 'Dapur Sari']);
});

test('a backup carries all of it, and one from before had none', () => {
  const data = filled('case-a', NOW);
  data.settings.payText = 'Transfer';
  data.orders[0].payments = [pay(450000), pay(450000, 'forfeit')];
  const { stores } = readBackup(JSON.stringify(backupOf(data, NOW)));
  assert.deepEqual([stores.settings.payText, stores.orders[0].payments], ['Transfer', data.orders[0].payments]);
  const old = backupOf(data, NOW);
  delete old.stores.settings.payText;
  delete old.stores.settings.shopName;
  assert.ok(readBackup(JSON.stringify(old)).stores);
  old.stores.settings.payText = 5;
  assert.equal(readBackup(JSON.stringify(old)).problem, 'broken');
});
