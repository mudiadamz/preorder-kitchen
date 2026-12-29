// The stock of ingredients, and everything that moved it. Pure: the moment "now" is always given.
//
// Nobody writes down that a dough took flour: settle() holds the stock against the schedule. What is begun by now and was
// not taken yet goes out, what turns out not to be made comes back, exactly as much as it took. So a tick, a tick taken
// back, "belum" and every way back need nothing of their own here.
//
// stockMoves: { id, at, ingredientId, qty, cause }, and by cause
//   make  refId, menuId, steps: [{ at, from, size, asked, taken }], one for each dough (or half a dough) of a day;
//         back: steps that came back. When the same work is there again (Batalin), it takes what it took before, no more.
//         by: when the work began that a step stands for now, if that is another one than took it (the first was undone)
//   buy   packs, packSize
//   fix   left: what she counted
// An ingredient has countedAt: what was begun or bought before it is in her count already. And seenAt: when the stock was
// last held against the schedule, a day behind at most. Work from that minute on is new, however long ago it was: what
// begins in the very minute had not begun yet.
import { DAY } from './dates.js';
import { openKitchen } from './kitchen.js';
import { isSameName } from './menus.js';
import { goodsOf } from './packages.js';
import { hasRecipe, newIngredient, packingFor } from './recipes.js';
import { doughsOf, packingOf, workOf } from './shopping.js';

const KEEP = 60 * DAY; // moves older than this say nothing any more
const LATE = 14 * DAY; // a recipe that is filled in later still counts for work of this long ago
const TINY = 1e-6;

const round = (amount) => Math.round(amount * 10000) / 10000; // no 0,30000000000000004 g
const sum = (list) => list.reduce((total, one) => total + one, 0);
const endOf = ({ steps }) => Math.max(0, ...steps.map(({ from, size }) => from + size));

/** What the work that is begun by now has taken: [{ refId, menuId, steps: [{ at, from, size }], lines: [{ ingredientId, qty }] }] */
function usesOf(data, now) {
  const kitchen = openKitchen(data);
  const orders = new Map(data.orders.map((order) => [order.id, order]));
  const uses = [];

  const byMenu = new Map();
  for (const work of workOf(kitchen, data, now)) if (!work.pack) byMenu.set(work.menuId, [...(byMenu.get(work.menuId) ?? []), work]);
  for (const [menuId, works] of byMenu) {
    const menu = kitchen.menu(menuId);
    if (!hasRecipe(menu)) continue;
    for (const { day, opened } of doughsOf(menu, works)) {
      if (opened.length) uses.push({ refId: `dough/${menuId}/${day}`, menuId, steps: opened, lines: menu.recipe.items });
    }
  }

  for (const load of data.plan?.loads ?? []) {
    const menu = kitchen.menu(load.menuId);
    if (!menu) continue;
    for (const { day, at, isPacked, for: parts } of packingOf(load, now)) {
      if (!isPacked) continue;
      // The clock goes on after an order is cancelled, but nobody fills a jar for it.
      const wanted = parts.filter(({ orderId }) => orders.has(orderId) && orders.get(orderId).status !== 'cancelled');
      uses.push({
        refId: `pack/${load.id}${load.sittings ? `/${day}` : ''}`, menuId: load.menuId,
        steps: [{ at, from: 0, size: 1 }], lines: packingLines(data, menu, load.pack, wanted),
      });
    }
  }
  return uses;
}

function packingLines(data, menu, isPackage, parts) {
  const needed = new Map();
  const add = (id, qty) => needed.set(id, (needed.get(id) ?? 0) + qty);
  for (const { variantId, units } of parts) {
    if (!isPackage) for (const { ingredientId, qty } of packingFor(menu, variantId)) add(ingredientId, qty * units);
    else for (const good of goodsOf(menu, units)) {
      const known = readyMade(data.ingredients, good.name);
      if (known) add(known.id, good.units);
    }
  }
  return [...needed].map(([ingredientId, qty]) => ({ ingredientId, qty }));
}

/** What is bought ready for a package may stand in her own list: then it is counted like an ingredient. */
const readyMade = (ingredients, name) => ingredients.find((one) => one.base === 'piece' && isSameName(one.name, name));

/** { ingredients, stockMoves } as they are by now, or null when nothing changed. */
export function settle(data, now) {
  if (!data.ingredients.length) return null;
  // Her stock from before the app kept it is what she has now.
  const stock = new Map(data.ingredients.map((one) => [one.id, one.countedAt === undefined ? { ...one, countedAt: now } : { ...one }]));
  let isChanged = data.ingredients.some(({ countedAt, seenAt }) => countedAt === undefined || !(now < seenAt + DAY));
  const uses = usesOf(data, now);
  const byRef = new Map(uses.map((use) => [use.refId, use]));

  const kept = data.stockMoves.filter(({ at }) => at > now - KEEP);
  isChanged ||= kept.length < data.stockMoves.length;
  const moves = kept.flatMap((move) => {
    if (move.cause !== 'make') return [move];
    const made = byRef.has(move.refId) ? endOf(byRef.get(move.refId)) : 0;
    const isWhole = endOf(move) <= made + TINY;
    const current = standingFor(isWhole ? move : giveBack(move, made, stock.get(move.ingredientId)), byRef.get(move.refId)?.steps ?? []);
    isChanged ||= current !== move;
    return [current];
  });

  const takenTo = new Map(); // refId -> how far its doughs were taken from the stock; what is new in a recipe starts after that
  // A move that is dropped now still tells what was taken: a dough she ticked in the very minute of seenAt is off already.
  const dropped = data.stockMoves.filter(({ at }) => !(at > now - KEEP));
  for (const move of [...dropped, ...moves]) if (move.cause === 'make') takenTo.set(move.refId, Math.max(takenTo.get(move.refId) ?? 0, endOf(move)));
  const place = new Map(moves.map((move, index) => [move.id, index]));
  const fresh = uses.flatMap((use) => use.steps.map((step) => ({ use, step }))).filter(({ use, step }) => (
    step.from + step.size > (takenTo.get(use.refId) ?? 0) + TINY
  )).sort((a, b) => a.step.at - b.step.at);
  for (const { use, step } of fresh) {
    const from = Math.max(step.from, takenTo.get(use.refId) ?? 0);
    const size = step.from + step.size - from;
    const isSame = isStep({ at: step.at, from, size });
    const returned = moves.flatMap((move, index) => (move.refId === use.refId && move.back?.some(isSame) ? [index] : []));
    for (const index of returned) {
      const { back, ...move } = moves[index];
      const one = back.find(isSame);
      const ingredient = stock.get(move.ingredientId);
      const taken = ingredient && one.at >= ingredient.countedAt ? Math.min(ingredient.stock, one.taken) : 0;
      if (ingredient) ingredient.stock = round(ingredient.stock - taken);
      moves[index] = moveOf(move, [...move.steps, { ...one, taken }], back.filter((other) => other !== one));
      isChanged = true;
    }
    if (returned.length) continue;
    for (const { ingredientId, qty } of use.lines) {
      const ingredient = stock.get(ingredientId);
      if (!ingredient || !(qty > 0)) continue;
      const isKnown = !takenTo.has(use.refId) && step.at < (ingredient.seenAt ?? ingredient.countedAt);
      if (isKnown && step.at <= now - LATE) continue;
      const asked = round(qty * size);
      const taken = step.at >= ingredient.countedAt ? Math.min(ingredient.stock, asked) : 0; // never below nothing
      ingredient.stock = round(ingredient.stock - taken);
      const id = `${use.refId}/${ingredientId}`;
      const steps = [...(moves[place.get(id)]?.steps ?? []), { at: step.at, from, size, asked, taken }];
      if (!place.has(id)) place.set(id, moves.length);
      moves[place.get(id)] = moveOf({ id, ingredientId, cause: 'make', refId: use.refId, menuId: use.menuId }, steps, moves[place.get(id)]?.back);
      isChanged = true;
    }
  }
  return isChanged ? { ingredients: data.ingredients.map(({ id }) => ({ ...stock.get(id), seenAt: now })), stockMoves: moves } : null;
}

const moveOf = (move, steps, back = []) => ({
  ...move, at: Math.max(...[...steps, ...back].map(({ at }) => at)), qty: 0 - round(sum(steps.map(({ taken }) => taken))), steps, ...(back.length && { back }),
});
const workOfStep = ({ by, at }) => by ?? at;
const isStep = (step) => (one) => workOfStep(one) === workOfStep(step) && Math.abs(one.from - step.from) < TINY && Math.abs(one.size - step.size) < TINY;

/** The move with, for each step, the work that has its dough by now. */
function standingFor(move, opened) {
  let isOther = false;
  const steps = move.steps.map((step) => {
    const work = opened.find(({ from, size }) => step.from > from - TINY && step.from < from + size - TINY);
    if (!work || work.at === workOfStep(step)) return step;
    isOther = true;
    const { by, ...own } = step;
    return work.at === own.at ? own : { ...own, by: work.at };
  });
  return isOther ? { ...move, steps } : move;
}

/** The move with no more than `made` doughs in it; what the others took is back in the stock. */
function giveBack({ back: before = [], ...move }, made, ingredient) {
  const steps = [];
  let back = before;
  for (const step of move.steps) {
    const size = Math.min(step.size, made - step.from);
    const isLeft = size > TINY;
    const asked = isLeft ? round((step.asked * size) / step.size) : 0;
    const taken = Math.min(step.taken, asked);
    if (ingredient && step.at >= ingredient.countedAt) ingredient.stock = round(ingredient.stock + step.taken - taken); // else her count has it
    if (isLeft) steps.push({ ...step, size, asked, taken });
    const kept = isLeft ? size : 0;
    if (step.size - kept <= TINY) continue;
    const gone = { ...step, from: step.from + kept, size: step.size - kept, asked: round(step.asked - asked), taken: round(step.taken - taken) };
    back = [...back.filter((one) => !isStep(gone)(one)), gone];
  }
  return moveOf(move, steps, back);
}

const withStock = (ingredients, id, change) => ingredients.map((one) => (one.id === id ? { ...one, ...change(one) } : one));

/**
 * She bought these: items and goods of the shopping list. What a package needs and she never had in her list gets a
 * place there, so that it is not asked for twice.
 */
export function bought({ ingredients, stockMoves }, now, { items = [], goods = [] }, newId) {
  let list = ingredients;
  const moves = [];
  const add = (ingredientId, qty, more) => {
    list = withStock(list, ingredientId, ({ stock }) => ({ stock: round(stock + qty) }));
    moves.push({ id: newId(), at: now, ingredientId, qty, cause: 'buy', ...more });
  };
  for (const { ingredient, packs, buy } of items) {
    const { packSize } = ingredient;
    add(ingredient.id, packs === null ? buy : packs * packSize, packs === null ? {} : { packs, packSize });
  }
  for (const { name, units } of goods) {
    const id = newId();
    list = [...list, { ...newIngredient(id), name: name.trim(), base: 'piece', packSize: 1, countedAt: now }];
    add(id, units, { packs: units, packSize: 1 });
  }
  return { ingredients: list, stockMoves: [...stockMoves, ...moves] };
}

/** Still in the stock as it is counted: she can say that she did not buy it after all. */
export const canUnbuy = ({ ingredients }, { cause, at, ingredientId }) => cause === 'buy' && ingredients.some(({ id, countedAt }) => id === ingredientId && !(at < countedAt));

/** What was used of it since then was never there: the last doughs took that much less, so "belum" does not bring it back. */
export function notBought({ ingredients, stockMoves }, id) {
  const { ingredientId, qty } = stockMoves.find((move) => move.id === id);
  const { stock, countedAt } = ingredients.find((one) => one.id === ingredientId);
  let missing = Math.max(0, round(qty - stock));
  const less = new Map(); // step -> what it took of it
  const steps = stockMoves.flatMap((move) => (move.cause === 'make' && move.ingredientId === ingredientId ? move.steps : []));
  for (const step of steps.filter(({ at }) => !(at < countedAt)).sort((a, b) => b.at - a.at)) {
    const gone = Math.min(missing, step.taken);
    missing = round(missing - gone);
    if (gone > 0) less.set(step, round(step.taken - gone));
  }
  return {
    ingredients: withStock(ingredients, ingredientId, () => ({ stock: Math.max(0, round(stock - qty)) })),
    stockMoves: stockMoves.filter((move) => move.id !== id).map((move) => (
      move.steps?.some((step) => less.has(step)) ? moveOf(move, move.steps.map((step) => (less.has(step) ? { ...step, taken: less.get(step) } : step)), move.back) : move
    )),
  };
}

/** One ingredient as it was before a wrong tap, with its moves; the others stay as they are now. */
export function putBack({ ingredients, stockMoves }, before, ingredientId) {
  const isOwn = (move) => move.ingredientId === ingredientId;
  const others = new Map(stockMoves.filter((move) => !isOwn(move)).map((move) => [move.id, move]));
  const old = before.stockMoves.flatMap((move) => (isOwn(move) ? [move] : others.has(move.id) ? [others.get(move.id)] : []));
  const known = new Set(old.map(({ id }) => id));
  const was = before.ingredients.find(({ id }) => id === ingredientId);
  return {
    ingredients: ingredients.map((one) => (one.id === ingredientId ? was : one)),
    stockMoves: [...old, ...[...others.values()].filter(({ id }) => !known.has(id))],
  };
}

/** She looked in the cupboard: that is what there is, whatever went in and out before. */
export function counted({ ingredients, stockMoves }, now, ingredientId, left, newId) {
  const before = ingredients.find(({ id }) => id === ingredientId).stock;
  return {
    ingredients: withStock(ingredients, ingredientId, () => ({ stock: left, countedAt: now })),
    stockMoves: [...stockMoves, { id: newId(), at: now, ingredientId, qty: round(left - before), cause: 'fix', left }],
  };
}
