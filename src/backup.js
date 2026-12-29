// One file with everything in it: made, checked before it touches anything, and when to ask for a new one. Pure.
import { DAY, clockText, dateOfDay, dayOf, isDate, minuteOf } from './dates.js';
import { DATA_VERSION, STEPS, migrate, printOf, versionAfter } from './migrations.js';
import { BASES } from './quantities.js';
import { LISTS, SINGLES } from './store.js';

const APP = 'preorder-kitchen';
const MANY = 10; // new orders since the last backup
const LONG = 7 * DAY;
const STATUSES = ['waiting', 'confirmed', 'done', 'cancelled'];

/** What goes into the file. It counts itself as the last backup, so a phone it is restored on knows how old it is. */
export function backupOf(stores, now) {
  const kept = Object.fromEntries([...LISTS, ...SINGLES].map((name) => [name, stores[name]]));
  return {
    app: APP,
    version: DATA_VERSION,
    exportedAt: `${dateOfDay(dayOf(now))} ${clockText(minuteOf(now))}`,
    stores: { ...kept, settings: { ...stores.settings, lastBackupAt: now } },
  };
}

export const fileNameOf = (now, ending = 'json') => `dapur-po-${dateOfDay(dayOf(now))}.${ending}`;

/** { stores } to restore, in the shape of today, or { problem }: 'notOurs', 'broken' or 'newer'. */
export function readBackup(text, steps = STEPS) {
  let file;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    // Cut off half way it still begins like ours: then she has to look for another copy, not for another file.
    return { problem: text.includes(`"app":"${APP}"`) ? 'broken' : 'notOurs' };
  }
  if (!isRecord(file) || file.app !== APP) return { problem: 'notOurs' };
  if (!isWhole(file.version, 1)) return { problem: 'broken' };
  if (file.version > versionAfter(steps)) return { problem: 'newer' };
  const stores = upToDate(file, steps);
  if (!isRecord(stores) || !isSound(stores)) return { problem: 'broken' };
  const { settings, plan } = stores;
  // Moves that cannot be read are no reason to refuse her orders either: then her stock is counted from the file on.
  if (!stores.stockMoves.every(isMove)) Object.assign(stores, { stockMoves: [], ingredients: stores.ingredients.map(({ countedAt, seenAt, ...one }) => one) });
  // The schedule can be made again from the orders: a damaged one is no reason to refuse them.
  return { stores: { ...Object.fromEntries(LISTS.map((name) => [name, stores[name]])), settings, plan: isPlan(plan) ? plan : undefined } };
}

function upToDate({ stores, version }, steps) {
  try {
    return migrate(stores, version, steps);
  } catch {
    return undefined; // a step ran into something that no app of ours has written
  }
}

/** What she is told before anything is replaced. missing: orders on the phone that the file does not have. */
export function comparison(found, current) {
  const inFile = new Set(found.orders.map((order) => order.id));
  return { found: countsOf(found), current: countsOf(current), missing: current.orders.filter((order) => !inFile.has(order.id)).length };
}

export const countsOf = (stores) => ({ orders: stores.orders.length, menus: stores.menus.filter((menu) => !menu.hidden).length });

/**
 * The data to set aside when `found` takes the place of `current`. Trying one file after another must not cost her what
 * was on the phone at first: while nothing was changed since the last restore, the data set aside then stays.
 */
export function asideFor(found, current, before, now) {
  const print = printOf(found);
  if (before?.print && before.print === printOf(current)) return { ...before, print };
  return { at: now, stores: current, print };
}

/** Ten new orders or a week. fragile: a browser that may drop the data by itself, so the first order is enough. */
export function backupIsDue({ orders, settings }, now, { fragile = false } = {}) {
  const own = orders.filter((order) => !order.isExample);
  if (!own.length) return false;
  const last = settings.lastBackupAt;
  if (last === undefined) return fragile || own.length >= MANY || now - Math.min(...own.map((order) => order.createdAt)) >= LONG;
  return now - last >= LONG || own.filter((order) => order.createdAt > last).length >= MANY;
}

// ---------------------------------------------------------------- is it whole: everything the app counts on

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value) => typeof value === 'string';
const isAmount = (value) => Number.isFinite(value) && value >= 0;
const isWhole = (value, low = 0) => Number.isSafeInteger(value) && value >= low;
const isMinute = (value) => isWhole(value) && value <= DAY;
const isListOf = (value, test) => Array.isArray(value) && value.every(test);
const maybe = (value, test) => value === undefined || value === null || test(value);
const isSpan = (value) => isListOf(value, Number.isFinite) && value.length === 2;
const all = (record, names, test) => names.every((name) => test(record[name]));

function isSound(stores) {
  if (!LISTS.every((name) => isList(stores[name]))) return false;
  const { settings, tools, menus, orders, ingredients, shoppingExtras } = stores;
  const toolIds = new Set(tools.map((tool) => tool.id));
  const menuById = new Map(menus.map((menu) => [menu.id, menu]));
  return isSettings(settings)
    && tools.every((tool) => isText(tool.name) && isWhole(tool.trays, 1) && isWhole(tool.count, 1))
    && menus.length > 0 && menus.every((menu) => isMenu(menu, toolIds, menuById))
    && orders.every((order) => isOrder(order, menuById))
    && ingredients.every(isIngredient)
    && shoppingExtras.every((extra) => isText(extra.text));
}

/** Records with an id each. The same id twice would leave one of them out without a word. */
const isList = (list) => isListOf(list, (record) => isRecord(record) && isText(record.id)) && new Set(list.map((record) => record.id)).size === list.length;

const isIngredient = (one) => isText(one.name) && BASES.includes(one.base) && all(one, ['packPrice', 'stock'], isAmount) && maybe(one.packSize, (size) => isAmount(size) && size > 0) && maybe(one.countedAt, isWhole) && maybe(one.seenAt, isWhole);
const isMoveStep = (step) => isRecord(step) && all(step, ['at', 'from', 'size', 'asked', 'taken'], isAmount) && maybe(step.by, isAmount) && step.size > 0;
const isMove = (move) => isWhole(move.at) && isText(move.ingredientId) && Number.isFinite(move.qty) && ({
  buy: () => maybe(move.packs, isAmount) && maybe(move.packSize, isAmount),
  fix: () => isAmount(move.left),
  make: () => isText(move.refId) && isText(move.menuId) && isListOf(move.steps, isMoveStep) && maybe(move.back, (back) => isListOf(back, isMoveStep)) && move.steps.length + (move.back?.length ?? 0) > 0,
})[move.cause]?.() === true;
const isLines = (list) => isListOf(list, (line) => isRecord(line) && isText(line.ingredientId) && isAmount(line.qty));
const isRecipe = (recipe) => isRecord(recipe) && isWhole(recipe.makes, 1) && isLines(recipe.items);

const isDayHours = (day) => all(day, ['start', 'end', 'breakStart', 'breakEnd'], (minute) => maybe(minute, isMinute)) && maybe(day.away, (away) => isListOf(away, isSpan))
  && maybe(day.people, (people) => isWhole(people, 1));

const isSettings = (settings) => isRecord(settings)
  && isWhole(settings.people, 1) && isMinute(settings.usualPickMinute)
  && all(settings, ['prepareBefore', 'tidyMinutes', 'swapMinutes'], isAmount)
  && isListOf(settings.week, (day) => isRecord(day) && isMinute(day.start) && isMinute(day.end) && isDayHours(day)) && settings.week.length === 7
  && isRecord(settings.days) && Object.entries(settings.days).every(([date, day]) => isDate(date) && isRecord(day) && isDayHours(day))
  && maybe(settings.lastBackupAt, isWhole) && maybe(settings.shopName, isText) && maybe(settings.payText, isText);

function isMenu(menu, toolIds, menuById) {
  if (!isText(menu.name) || !isText(menu.unit) || !all(menu, ['price', 'finishPerUnit', 'earliestDaysBefore'], isAmount)) return false;
  if (!maybe(menu.shortNames, (names) => isListOf(names, isText))) return false;
  if (menu.kind === 'package') {
    return maybe(menu.goods, (goods) => isListOf(goods, (good) => isRecord(good) && isText(good.id) && isText(good.name) && isWhole(good.units, 1)))
      && isListOf(menu.parts, (part) => isRecord(part) && isText(part.id) && isWhole(part.units, 1) && menuById.has(part.menuId) && menuById.get(part.menuId).kind !== 'package') && menu.parts.length > 0;
  }
  return maybe(menu.toolId, (id) => toolIds.has(id))
    && isWhole(menu.trays, 1) && isWhole(menu.units, 1) && all(menu, ['prepPerTray', 'chill', 'bake', 'cool', 'doughWait'], isAmount)
    && maybe(menu.recipe, isRecipe) && maybe(menu.perUnit, isLines)
    && maybe(menu.variants, (list) => isListOf(list, isVariant));
}

const isVariant = (one) => isRecord(one) && isText(one.id) && isText(one.name)
  && maybe(one.factor, (factor) => Number.isFinite(factor) && factor > 0)
  && maybe(one.price, isAmount) && maybe(one.finishPerUnit, isAmount) && maybe(one.perUnit, isLines)
  && maybe(one.shortNames, (names) => isListOf(names, isText));

const isOrder = (order, menuById) => isDate(order.pickDate) && isMinute(order.pickMinute) && STATUSES.includes(order.status)
  && isListOf(order.items, (item) => isRecord(item) && isText(item.id) && menuById.has(item.menuId) && isText(item.menuName) && isWhole(item.units, 1) && isAmount(item.price))
  && isListOf(order.payments, (payment) => isRecord(payment) && isAmount(payment.amount))
  && all(order, ['discount', 'shippingFee'], isAmount)
  && all(order, ['buyer', 'phone', 'note', 'address'], (text) => maybe(text, isText));

const isPlan = (plan) => isRecord(plan) && isListOf(plan.loads, isLoad)
  && maybe(plan.oldDough, (loads) => isListOf(loads, (load) => isLoad(load) && load.prep.length > 0));

const isLoad = (load) => isRecord(load) && isText(load.id) && isText(load.menuId)
  && isListOf(load.for, (part) => isRecord(part) && isText(part.key) && isText(part.orderId))
  && maybe(load.toolId, isText) && maybe(load.bake, isAmount)
  && hasTimes(load) && maybe(load.ticks, (ticks) => isListOf(ticks, isTick) && isRecord(load.planned) && hasTimes(load.planned));

const hasTimes = ({ prep, tool, finish }) => isListOf(prep, isSpan) && isListOf(finish, isSpan) && maybe(tool, isSpan);
const isTick = (tick) => isRecord(tick) && isText(tick.id) && isWhole(tick.start) && isWhole(tick.at);
