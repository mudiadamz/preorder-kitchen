// The kitchen of the golden numbers: Monday 28 December 2026, 08.00. Day 0 is that Monday.
import { DAY, dateOfDay, dayFromDate, dayOf, minuteOf } from '../src/dates.js';
import { exampleKitchen, plainMenu } from '../src/examples.js';
import { openKitchen } from '../src/kitchen.js';
import { checkPlan } from '../src/plan-checker.js';

const MONDAY = dayFromDate('2026-12-28');
export const at = (day, hour, minute = 0) => (MONDAY + day) * DAY + hour * 60 + minute;
export const dateAt = (day) => dateOfDay(MONDAY + day);
export const MON8 = at(0, 8);
export const WED16 = at(2, 16);

const names = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
/** "Sel 11.00", as the tables of the plan write it */
export function said(moment) {
  if (moment === null) return null;
  const minute = minuteOf(moment);
  const two = (number) => String(number).padStart(2, '0');
  return `${names[(dayOf(moment) - MONDAY) % 7]} ${two(Math.floor(minute / 60))}.${two(minute % 60)}`;
}

export function kitchen({ settings, menus = [], tools = [], variants } = {}) {
  const data = exampleKitchen();
  data.menus.push({ ...plainMenu, id: 'lapis', name: 'Lapis', unit: 'box', toolId: 'steamer', units: 2, prepPerTray: 20, bake: 45 }, ...menus);
  data.tools = [...data.tools.filter((tool) => !tools.some((other) => other.id === tool.id)), { id: 'steamer', kind: 'steamer', name: 'Kukusan', trays: 1, count: 1 }, ...tools];
  for (const [id, list] of Object.entries(variants ?? {})) data.menus.find((menu) => menu.id === id).variants = list;
  data.settings = { ...data.settings, ...settings };
  return openKitchen(data);
}

let made = 0;
/** order(12, 'nastar', WED16) or order([['nastar', 6], ['brownies', 4, 'cheese']], WED16) */
export function order(what, pickup, more = {}) {
  const items = what.map(([menuId, units, variantId], index) => ({ id: `i${index}`, menuId, units, ...(variantId && { variantId }) }));
  return { id: `order-${++made}`, pickDate: dateOfDay(dayOf(pickup)), pickMinute: minuteOf(pickup), items, ...more };
}

/** Every rule holds for this plan; what an answer left out of old orders is known. */
export function problemsOf(where, orders, plan, now, more = {}) {
  return checkPlan({ data: where.data, orders, now, plan, ...more });
}

/** Milliseconds of work this process has done: unlike the clock on the wall it stands still while the computer is busy elsewhere. */
export function workMs() {
  const { user, system } = process.cpuUsage();
  return (user + system) / 1000;
}
