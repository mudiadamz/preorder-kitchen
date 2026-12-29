// Data to start from, for checks on localhost (?fill=) and for the tests. Built the way the app builds it.
import { rearrange } from './answer.js';
import { momentOf } from './dates.js';
import { caseIngredients, exampleKitchen, exampleOrders, nastarRecipe } from './examples.js';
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
  if (name !== 'case-a') return null;
  const twelve = { id: 'item', menuId: 'nastar', menuName: 'Nastar', units: 12, price: 75000, note: '' };
  return withOrders([newOrder({ id: 'case-a', no: 1, buyer: 'Rina', items: [twelve], pickDate: '2026-12-30', pickMinute: 960, slack: SAFE, createdAt: CASE_A })], CASE_A, {
    ingredients: caseIngredients().map((one) => ({ ...one, countedAt: CASE_A })),
    menus: exampleKitchen().menus.map((menu) => (menu.id === 'nastar' ? { ...menu, ...nastarRecipe() } : menu)),
  });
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
