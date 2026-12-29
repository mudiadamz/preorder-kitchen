// What was read in a chat, on its way to becoming orders: what is still missing, what is there already, and what is kept.
// A draft holds an order as the form knows it, beside what was unsure about it. Pure.
import { problemWith } from './answer.js';
import { newOrder, nextNumber, paidOf, paymentsFor, phoneForLink } from './orders.js';
import { SAFE } from './planner.js';
import { recapByMenu } from './recap.js';
import { withChoice } from './choices.js';
import { choicesOf } from './variants.js';
import { paste as words } from './words.js';

/** The rest of what can be wrong ("the step is longer than your day") may be saved, as in the form. */
const BLOCKS = ['amount', 'tooMany', 'tooManyLoads', 'far', 'date', 'past'];

/**
 * readings: as readOrder gives them. One without any food is no order: its words come back in `unread`.
 * A draft: { order, source: the words it came from, paid, doubts: { buyer, date, time, items: { [itemId]: [] } }, unknown: [{ name, units, maybe }], readNote, choice }
 * choice: null, 'add' (it is there already, but add it), 'replace' (it takes the place of the order whose id it has) or 'skip'.
 */
export function draftsFrom(readings, newId) {
  const drafts = [];
  const unread = [];
  for (const reading of readings) {
    if (!reading.items.length && !reading.unknown.length) {
      unread.push(...[reading.buyer, ...reading.unread].filter(Boolean));
      continue;
    }
    const doubts = { items: {} };
    for (const doubt of reading.doubts) doubts[doubt] = true;
    const items = reading.items.map(({ doubts: unsure, ...item }) => {
      const id = newId();
      if (unsure.length) doubts.items[id] = unsure;
      return { id, ...item, note: '' };
    });
    const { buyer, phone, pickDate, pickMinute, hasTime = false, delivery, address } = reading;
    const note = reading.unread.join(', '); // "jangan terlalu manis" is worth keeping, understood or not
    drafts.push({
      order: newOrder({ id: newId(), buyer, phone, note, items, pickDate, pickMinute, delivery, address }),
      source: reading.source ?? '',
      paid: 0,
      doubts,
      unknown: reading.unknown,
      readNote: note,
      hasTime,
      choice: null,
    });
  }
  return { drafts, unread };
}

/** What keeps a draft from being saved, as names; empty when nothing does. */
export function missingIn({ order, readNote }, kitchen, now) {
  const missing = [];
  // A note of her own can stand for a name, as in the form. Words that were not understood cannot.
  if (!order.buyer.trim() && (!order.note.trim() || order.note === readNote)) missing.push('name');
  if (!order.items.length) missing.push('items');
  if (!order.pickDate) missing.push('date');
  if (order.items.length) {
    const wrong = problemWith(kitchen, order, now);
    if (wrong && BLOCKS.includes(wrong.kind) && !missing.includes(wrong.kind)) missing.push(wrong.kind);
  }
  return missing;
}

/** Who, when and what, or null when nobody is named: two orders without a name are not the same one. */
function fingerprint({ buyer, phone, pickDate, items }) {
  const who = buyer.trim().toLowerCase().replace(/\s+/g, ' ') || phoneForLink(phone);
  if (!who || !items.length || !pickDate) return null;
  const units = new Map();
  for (const item of items) {
    const key = `${item.menuId}/${item.variantId ?? ''}`;
    units.set(key, (units.get(key) ?? 0) + item.units);
  }
  return JSON.stringify([who, pickDate, [...units].sort(([a], [b]) => (a < b ? -1 : 1))]);
}

/** 'saved' when this order is kept already, 'above' when it stands twice in the same paste, or null. */
export function twinOf(draft, drafts, orders) {
  const own = fingerprint(draft.order);
  if (!own) return null;
  if (orders.some((order) => !order.isExample && order.status !== 'cancelled' && fingerprint(order) === own)) return 'saved';
  const before = drafts.slice(0, drafts.indexOf(draft));
  return before.some((other) => other.choice !== 'skip' && fingerprint(other.order) === own) ? 'above' : null;
}

const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The same name, or the same number when one of them has no name. Two numbers or two houses that differ are two people. */
function samePerson(a, b) {
  const [phoneA, phoneB] = [phoneForLink(a.phone), phoneForLink(b.phone)];
  if (phoneA && phoneB) return phoneA === phoneB;
  const [homeA, homeB] = [plain(a.address), plain(b.address)];
  return plain(a.buyer) !== '' && plain(a.buyer) === plain(b.buyer) && (!homeA || !homeB || homeA === homeB);
}

/**
 * The order this buyer has already on that date, with something else in it: a list that is pasted again after an amount
 * changed. Not one that another card replaces, or stands for as it is.
 */
export function changedOrder(draft, drafts, orders) {
  if (!draft.order.items.length || !draft.order.pickDate) return null;
  const others = drafts.filter((other) => other !== draft && other.choice !== 'skip');
  const taken = new Set(others.filter(({ choice }) => choice === 'replace').map(({ order }) => order.id));
  const repeated = new Set(others.map(({ order }) => fingerprint(order)).filter(Boolean));
  const theirs = orders.filter((order) => !order.isExample && (order.status === 'confirmed' || order.status === 'waiting') && order.pickDate === draft.order.pickDate
    && samePerson(order, draft.order) && !taken.has(order.id) && !repeated.has(fingerprint(order)));
  const asks = new Set(draft.order.items.map(({ menuId }) => menuId));
  return theirs.find(({ items }) => items.some(({ menuId }) => asks.has(menuId))) ?? theirs[0] ?? null;
}

const sameItem = (a, b) => a.menuId === b.menuId && (a.variantId ?? null) === (b.variantId ?? null);

/**
 * The draft in the place of an order that is kept: what was asked is new, and all else of the order stays (its number,
 * what was paid, the price they agreed on). An item that stays keeps its id, so what is made of it already counts.
 */
export function replacing(draft, old) {
  const left = [...old.items];
  const doubts = { ...draft.doubts, items: {} };
  const items = draft.order.items.map((item) => {
    const at = left.findIndex((one) => sameItem(one, item));
    const kept = at < 0 ? item : { ...left.splice(at, 1)[0], units: item.units };
    if (draft.doubts.items[item.id]) doubts.items[kept.id] = draft.doubts.items[item.id];
    return kept;
  });
  const { note, phone, address, delivery, pickMinute } = draft.order;
  const order = {
    ...old,
    items,
    phone: old.phone || phone,
    address: address || old.address,
    delivery: delivery || old.delivery,
    pickMinute: draft.hasTime ? pickMinute : old.pickMinute,
    note: note && !old.note.includes(note) ? [old.note, note].filter(Boolean).join('. ') : old.note,
  };
  return { ...draft, choice: 'replace', order: structuredClone(order), paid: paidOf(old), doubts };
}

/** An order of its own again, for the same buyer: nothing of the old one is taken along but what she sees on the card. */
export function apart(draft, newId) {
  const doubts = { ...draft.doubts, items: {} };
  const items = draft.order.items.map((item) => {
    const id = newId();
    if (draft.doubts.items[item.id]) doubts.items[id] = draft.doubts.items[item.id];
    return { ...item, id };
  });
  const { buyer, phone, note, pickDate, pickMinute, delivery, address } = draft.order;
  return { ...draft, choice: null, paid: 0, doubts, order: newOrder({ id: newId(), buyer, phone, note, items, pickDate, pickMinute, delivery, address }) };
}

/** The kept orders with these among them: one with a known id in its old place, the others behind. */
export function withOrders(orders, added) {
  const fresh = new Map(added.map((order) => [order.id, order]));
  const known = new Set(orders.map(({ id }) => id));
  return [...orders.map((order) => fresh.get(order.id) ?? order), ...added.filter(({ id }) => !known.has(id))];
}

/** Every draft with what a card has to say: { draft, missing, twin, old, ready }. twin stays null once she decided; 'changed' comes with the old order. */
export function reviewed(drafts, { kitchen, now, orders }) {
  return drafts.map((draft) => {
    if (draft.choice === 'skip') return { draft, missing: [], twin: null, ready: false };
    const missing = missingIn(draft, kitchen, now);
    if (draft.choice) return { draft, missing, twin: null, ready: !missing.length };
    const same = twinOf(draft, drafts, orders);
    const old = same ? null : changedOrder(draft, drafts, orders);
    const twin = same ?? (old && 'changed');
    return { draft, missing, twin, ...(old && { old }), ready: !missing.length && !twin };
  });
}

/** What the cards ask for in all, menu by menu, most first: see byMenu. */
export const totalOf = (drafts) =>
  recapByMenu(drafts.filter(({ choice }) => choice !== 'skip').map(({ order }) => ({ ...order, status: 'confirmed', items: order.items.filter(({ units }) => units) })));

/** She said which one it is: the doubt goes, and the price follows. */
export function withVariant(draft, itemId, menu, variantId) {
  const { [itemId]: doubts = [], ...others } = draft.doubts.items;
  const left = doubts.filter((doubt) => doubt !== 'variant');
  return {
    ...draft,
    order: { ...draft.order, items: draft.order.items.map((item) => (item.id === itemId ? withChoice(item, menu, variantId) : item)) },
    doubts: { ...draft.doubts, items: { ...others, ...(left.length && { [itemId]: left }) } },
  };
}

/** Menus of which two orders or more do not say the choice: [{ menuId, asked: [{ draft, itemIds }] }] */
export function unchosen(drafts) {
  const menus = new Map();
  for (const draft of drafts) {
    if (draft.choice === 'skip') continue;
    const items = draft.order.items.filter(({ id }) => draft.doubts.items[id]?.includes('variant'));
    for (const menuId of new Set(items.map((item) => item.menuId))) {
      menus.set(menuId, [...(menus.get(menuId) ?? []), { draft, itemIds: items.filter((item) => item.menuId === menuId).map(({ id }) => id) }]);
    }
  }
  return [...menus].filter(([, asked]) => asked.length > 1).map(([menuId, asked]) => ({ menuId, asked }));
}

const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The item that more of this menu, with no choice said yet, can be added to: nothing is lost or guessed by it. Not one
 * with a choice, a note or an unsure amount. "Which one?" may be open, as it is for what is added.
 */
function itemToJoin({ order, doubts }, menu) {
  const open = choicesOf(menu).length ? 'variant' : '';
  return order.items.find((item) => item.menuId === menu.id && !item.variantId && item.units && !item.note?.trim() && (doubts.items[item.id] ?? []).join() === open);
}

/**
 * What was asked under `name`, on any card, is an item of this menu: it was made just now, or she said that it is meant.
 * It is added to the item of that menu when there is one to join, also above the most of one item: the card then says so.
 */
export function withMenu(drafts, name, menu, newId) {
  return drafts.map((draft) => {
    const asked = draft.unknown.filter((one) => sameName(one.name, name));
    if (!asked.length) return draft;
    const units = asked.reduce((sum, one) => sum + one.units, 0);
    const unknown = draft.unknown.filter((one) => !asked.includes(one));
    const same = itemToJoin(draft, menu);
    if (same) {
      const items = draft.order.items.map((item) => (item === same ? { ...item, units: item.units + units } : item));
      return { ...draft, unknown, order: { ...draft.order, items } };
    }
    const id = newId();
    return {
      ...draft,
      ...(choicesOf(menu).length && { doubts: { ...draft.doubts, items: { ...draft.doubts.items, [id]: ['variant'] } } }),
      unknown,
      order: { ...draft.order, items: [...draft.order.items, { id, menuId: menu.id, menuName: menu.name, units, price: menu.price ?? 0, note: '' }] },
    };
  });
}

/** `name` is not the menu it looks like, on any card: it is asked as any food that is not in her menu. */
export const notMeant = (drafts, name) =>
  drafts.map((draft) => ({ ...draft, unknown: draft.unknown.map((one) => (sameName(one.name, name) ? { name: one.name, units: one.units } : one)) }));

/** A card after she went through it in the form: nothing about it is unsure any more. */
export function corrected(draft, order, paid) {
  const known = new Set(draft.order.items.map((item) => item.id));
  const items = order.items.filter((item) => item.units || known.has(item.id)); // an empty line of the form is no item
  return { ...draft, order: { ...order, items }, paid, doubts: { items: {} } };
}

/** The orders to keep. Food that is not in her menu goes into the note: it was asked for, so it is not dropped in silence. */
export function ordersFrom(drafts, { orders, now }) {
  let next = nextNumber(orders);
  return drafts.map(({ order, paid, unknown, choice }) => ({
    ...order,
    buyer: order.buyer.trim(),
    phone: order.phone.trim(),
    note: [order.note.trim(), unknown.length && words.notInMenu(unknown.map(({ name, units }) => `${name} ${units}`).join(', '))].filter(Boolean).join('. '),
    slack: SAFE,
    payments: paymentsFor(order, paid, now),
    ...(choice !== 'replace' && { no: next++, createdAt: now, ...(order.status === 'waiting' && { waitingSince: now }) }),
  }));
}
