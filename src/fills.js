// Data to start from, for checks on localhost (?fill=) and for the tests. Built the way the app builds it.
import { rearrange } from './answer.js';
import { dateOfDay, dayOf, momentOf } from './dates.js';
import { caseIngredients, exampleKitchen, exampleOrders, longNames, nastarRecipe } from './examples.js';
import { openKitchen } from './kitchen.js';
import { newOrder } from './orders.js';
import { SAFE } from './planner.js';
import { planRecord, stateFor } from './progress.js';
import { emptyStores } from './store.js';

const CASE_A = momentOf('2026-12-28', 480); // a Monday, 08.00: the hour the plan's cases are written for

/** All stores for a name, or null when there is no such fill. */
export function filled(name, now) {
  if (name === 'empty') return emptyStores();
  if (name === 'example') return withOrders(exampleOrders(exampleKitchen().menus, now), now);
  if (name === 'choices') return { ...emptyStores(), ...exampleKitchen(), menus: menusWithChoices() };
  if (name === 'full') return fullKitchen(now);
  if (name !== 'case-a') return null;
  const twelve = { id: 'item', menuId: 'nastar', menuName: 'Nastar', units: 12, price: 75000, note: '' };
  return withOrders([newOrder({ id: 'case-a', no: 1, buyer: 'Rina', items: [twelve], pickDate: '2026-12-30', pickMinute: 960, slack: SAFE, createdAt: CASE_A })], CASE_A, {
    ingredients: caseIngredients().map((one) => ({ ...one, countedAt: CASE_A })),
    menus: exampleKitchen().menus.map((menu) => (menu.id === 'nastar' ? { ...menu, ...nastarRecipe() } : menu)),
  });
}

/** A long season: 40 menus and 200 orders with names of 40 letters, 60 of them picked up and 140 in the next 40 days. */
export function fullKitchen(now) {
  const { menus } = exampleKitchen();
  const plain = menus.filter((menu) => menu.kind !== 'package');
  longNames(40 - menus.length).forEach((name, index) => menus.push({
    ...plain[index % plain.length], ...(index % 2 && nastarRecipe()), id: `long-${index}`, name, shortNames: [], isExample: false,
  }));
  let seed = 7;
  const random = (count) => (seed = (seed * 48271) % 2147483647) % count;
  const orders = Array.from({ length: 200 }, (_, index) => {
    const isPast = index < 60;
    const items = Array.from({ length: 1 + random(2) }, (_, place) => {
      const { id, name, price } = menus[random(menus.length)];
      return { id: `item-${place}`, menuId: id, menuName: name, units: 1 + random(3), price: price || 50000, note: '' };
    });
    return newOrder({
      id: `full-${index}`, no: index + 1, buyer: longNames(index + 1)[index].slice(0, 36) + String(index + 1).padStart(4, ' '), items,
      pickDate: dateOfDay(dayOf(now) + (isPast ? -1 - random(30) : 1 + Math.floor((index - 60) / 3.5))), pickMinute: 540 + 60 * random(9),
      status: isPast ? 'done' : index % 20 ? 'confirmed' : 'cancelled', slack: SAFE, createdAt: now,
    });
  });
  return withOrders(orders, now, { menus, ingredients: caseIngredients().map((one) => ({ ...one, countedAt: now })) });
}

/** Brownies in three toppings, Nastar in two sizes of which one takes half a tray. */
export function menusWithChoices() {
  const choices = {
    brownies: { variantLabel: 'Topping', variants: [{ id: 'cheese', name: 'Keju', price: 60000, factor: 1 }, { id: 'almond', name: 'Almond', price: 0, factor: 1 }, { id: 'plain', name: 'Polos', shortNames: ['ori'], price: 0, factor: 1 }] },
    nastar: { variantLabel: 'Ukuran', variants: [{ id: 'big', name: '500 g', price: 0, factor: 1 }, { id: 'small', name: '250 g', price: 40000, factor: 0.5 }] },
  };
  return exampleKitchen().menus.map((menu) => ({ ...menu, ...choices[menu.id] }));
}

function withOrders(orders, now, more) {
  const data = { ...emptyStores(), ...exampleKitchen(), ...more, orders };
  let loads = 0;
  data.plan = planRecord(data, rearrange(openKitchen(data), stateFor(data, now)).plan.loads, now, () => `load-${++loads}`);
  return data;
}
