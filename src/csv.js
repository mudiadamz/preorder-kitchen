// Tables that open in Excel or Google Sheets. Names come from other people's chats: nothing they wrote may become a formula.
// Pure. Amounts are whole numbers: a decimal sign means something else in every country.
import { clockText } from './dates.js';
import { leftOf, paidOf, totalOf } from './orders.js';
import { pickupOf } from './planner.js';
import { table as words } from './words.js';

const SEPARATORS = { excel: ';', sheets: ',' }; // Excel on an Indonesian phone parts its columns with ;
const BOM = '\uFEFF'; // without it Excel reads the letters wrong
const FORMULA = /^\s*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/;
const TINY = 1e-6;

function cellText(value, separator) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  const safe = FORMULA.test(value) ? `'${value}` : value;
  return safe.includes(separator) || /["\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** rows: lists of texts, numbers and nothing; kind: 'excel' or 'sheets' */
export const csvOf = (rows, kind) => BOM + rows.map((row) => `${row.map((value) => cellText(value, SEPARATORS[kind])).join(SEPARATORS[kind])}\r\n`).join('');

/** "0812-3456-7890": as a bare number it would lose its first 0. */
function phoneText(text) {
  const digits = text.replace(/\D/g, '');
  if (digits.length < 8) return text;
  const local = digits.startsWith('62') ? `0${digits.slice(2)}` : digits.startsWith('8') ? `0${digits}` : digits;
  return local.replace(/\d{4}(?=\d)/g, '$&-');
}

/** Her own orders; the examples only while there is nothing else. */
export function ordersToExport(orders) {
  const own = orders.filter((order) => !order.isExample);
  return own.length ? own : orders;
}

/** A row for each item. What belongs to the whole order stands in its first row alone, so that a column can be added up. */
export function ordersTable(orders, menus) {
  const sorted = orders.toSorted((a, b) => pickupOf(a) - pickupOf(b) || (a.no ?? 0) - (b.no ?? 0));
  const rows = sorted.flatMap((order) => order.items.map((item, index) => {
    const isOff = order.status === 'cancelled';
    const once = (value) => (index ? null : value);
    const total = isOff ? 0 : totalOf(order);
    const left = isOff || total > 0 ? leftOf(order) : null; // without a price nobody can say what is left
    return [
      order.no, order.buyer, phoneText(order.phone ?? ''), words.statuses[order.status], order.pickDate, clockText(order.pickMinute).replace('.', ':'),
      order.delivery ? words.delivered : words.fetched, order.delivery ? order.address : '',
      item.menuName, item.variantName, item.units, menus.find(({ id }) => id === item.menuId)?.unit, item.price, item.units * item.price,
      once(order.discount), once(order.shippingFee), once(total), once(paidOf(order)), once(left),
      [once(order.note), item.note].filter(Boolean).join(' / '),
    ];
  }));
  return [words.orderColumns, ...rows];
}

/** list: as shoppingOf gives it. What it could not count is named at the end. */
export function shoppingTable(list, extras, menus) {
  const up = (amount) => Math.ceil(amount - TINY);
  const down = (amount) => Math.floor(amount + TINY);
  const nameOf = (id) => menus.find((menu) => menu.id === id)?.name ?? '';
  return [
    words.shoppingColumns,
    ...[...list.items, ...list.enough].map(({ ingredient: { name, base, stock, packSize, packPrice }, need, buy, packs, cost }) =>
      [name, up(need), down(stock), up(buy), words.bases[base], packs, packSize, packPrice || null, cost || (buy ? null : 0)]),
    ...list.goods.map(({ name, units }) => [name, units, null, units, words.bases.piece]),
    ...extras.filter(({ done }) => !done).map(({ text }) => [text]),
    ...list.noRecipe.map((id) => [words.noRecipe(nameOf(id))]),
  ];
}
