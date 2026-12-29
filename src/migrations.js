// Data of an older app, brought to the shape of this one. What stands on the phone and what is in a backup file go
// through the same steps. Pure.
//
// The shape changes (a field that is always there, another meaning, one more store)? Add one step at the END of STEPS:
//   (stores) => ({ ...stores, orders: stores.orders.map((order) => ({ ...order, paidBy: '' })) })
// It gets every store, lists in her order, and gives every store back. Never change a step that is online: phones have
// gone through it. A field that may be missing needs no step. test/migrations.test.js says when one was forgotten.
import { digest } from './progress.js';

export const STEPS = []; // the first takes version 1 to version 2

export const versionAfter = (steps) => steps.length + 1;
export const DATA_VERSION = versionAfter(STEPS); // the shape of the data now, written into a backup

/** All stores as they are after the steps that data of version `from` has not gone through. */
export function migrate(stores, from, steps = STEPS) {
  if (!stores.settings) return stores; // nothing was ever kept here
  return steps.slice(Math.max(from, 1) - 1).reduce((before, step) => step(before), stores);
}

/** The same for the phone, which also holds what a restored file took the place of: that can still be put back. */
export function migratePhone({ stores, aside }, from, steps = STEPS) {
  const next = migrate(stores, from, steps);
  if (!aside) return { stores: next, aside };
  const isUntouched = aside.print !== undefined && aside.print === printOf(stores);
  return { stores: next, aside: { ...aside, stores: migrate(aside.stores, from, steps), ...(isUntouched && { print: printOf(next) }) } };
}

/**
 * What she entered, as a short text: the same as long as she changed nothing. The schedule, its marks on the orders and
 * the date of the backup change by themselves.
 */
export const printOf = ({ settings, tools, menus, orders, ingredients = [], shoppingExtras = [] }) => digest([
  { ...settings, lastBackupAt: undefined }, tools, menus, orders.map((order) => ({ ...order, slack: undefined, askedPickedUp: undefined })),
  // Left out when empty: prints were made before there were any. The stock goes down by itself.
  ...(ingredients.length || shoppingExtras.length ? [ingredients.map(({ stock, countedAt, seenAt, ...one }) => one), shoppingExtras] : []),
]);
