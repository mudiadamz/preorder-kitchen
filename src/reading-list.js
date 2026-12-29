// A pasted list of many buyers, or a piece of a WhatsApp chat, cut into one order a buyer. What each of them asks for is read
// by reading.js; here it is only decided whose words are whose, and which date stands above them. Pure.
import * as say from './chat-words.js';
import { DAY, dateOfDay, dayFromDate, dayOf, isDate } from './dates.js';
import { hideHouses, isHouse, showHouses } from './house.js';
import * as list from './list-words.js';
import { readOrder } from './reading.js';
import { choicesOf } from './variants.js';

/**
 * options: { menus, now, usualMinute, sellers: names in the chat that are her own }
 * Gives {
 *   orders: what readOrder gives, a buyer each, plus `source`: the words it came from,
 *   unread: lines around the list that say something and belong to nobody; the whole text when nothing is ordered in it,
 *   silent: people in the chat who ordered nothing, or only repeated an order back,
 * }
 * One buyer is a list of one, so whoever pastes does not have to say which it is.
 */
export function readList(text, options) {
  const hide = (words) => hideHouses(words, options.menus);
  return showHouses(readHidden(hide(tidy(text)), { usualMinute: 960, ...options, sellers: (options.sellers ?? []).map(hide), known: menuNames(options.menus) }));
}

function readHidden(source, given) {
  if (!source.trim()) return { orders: [], unread: [], silent: [] };
  const messages = messagesIn(source, given.now);
  const { isList, ...plain } = messages ? { isList: true } : readPlain(source, given);
  if (!isList && !asksFood(plain.orders[0])) return { orders: [], unread: [source.trim()], silent: [] };
  const read = messages ? readChat(messages, given) : { ...plain, silent: [] };
  return { ...read, orders: read.orders.map((order) => doubtPast(order, given.now)) };
}

/** The last one that fits; Array.findLast is missing on phones of 2021. */
const lastOf = (all, fits) => [...all].reverse().find(fits);
const asksFood = ({ items, unknown }) => items.length > 0 || unknown.length > 0;

/** "besok" in a chat of last week is a day that has passed. */
function doubtPast(order, now) {
  if (!order.pickDate || order.pickDate >= dateOfDay(dayOf(now)) || order.doubts.includes('date')) return order;
  return { ...order, doubts: [...order.doubts, 'date'] };
}

/** Line ends, odd spaces and the invisible signs WhatsApp puts around names and stamps; "1" in a keycap becomes "1." */
const tidy = (text) =>
  String(text ?? '')
    .replace(/(\d)\ufe0f?\u20e3/g, '$1. ')
    .replace(/[\u2460-\u2473\u2776-\u277f]/g, (sign) => `${sign.charCodeAt(0) - (sign < '\u2776' ? 0x245f : 0x2775)}. `) // "①", "❶"
    .replace(/[\u0001\u0002\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufe0f\ufeff]/g, '')
    .replace(/[\u00a0\u202f\t]/g, ' ')
    .replace(/\r\n?/g, '\n');

// ---- a chat with stamps: "[28/12, 09.14] Rina: ...", "28/12/26 09.14 - Rina: ..."

const IN_BRACKETS = /^\s*\[([^\]]*\d{1,2}[.:]\d{2}[^\]]*)\]\s*(.*)$/;
const WITH_DASH = /^\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4},?\s+(?:\p{L}+\s+)?\d{1,2}[.:]\d{2}(?:[.:]\d{2})?(?:\s*[ap]\.?m\.?)?)\s+[-–]\s+(.*)$/iu;
const SENDER = /^~?\s*([^:]{1,60}?)\s*:(?:\s+(.*)|$)/;

/** [{ sender, at, lines }], or null when nothing is stamped. What stands above the first stamp has no sender. */
function messagesIn(text, now) {
  const lines = text.split('\n');
  const stamps = lines.map((line) => IN_BRACKETS.exec(line) ?? WITH_DASH.exec(line));
  if (!stamps.some(Boolean)) return null;
  const dates = stamps.map((stamp) => stamp && /(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))|(\d{1,2})[/-](\d{1,2})/.exec(stamp[1]));
  const monthFirst = dates.some((date) => date && Number(date[2] ?? date[5]) > 12);
  const messages = [];
  lines.forEach((line, index) => {
    const stamp = stamps[index];
    if (!stamp) {
      if (!messages.length) messages.push({ sender: '', at: now, lines: [] });
      messages.at(-1).lines.push(line);
      return;
    }
    const said = SENDER.exec(stamp[2]);
    // "Rina joined": WhatsApp speaks, and what follows until the next stamp is hers too
    messages.push({ sender: said ? said[1].trim() : null, at: momentOfStamp(stamp[1], dates[index], monthFirst, now), lines: [said?.[2] ?? ''] });
  });
  return messages.filter(({ sender }) => sender !== null).map((message) => ({ ...message, text: withoutNotices(message.lines.join('\n')) })).filter((message) => message.text.trim());
}

const notices = new RegExp(`^\\s*(?:${list.notSaid.join('|')})\\s*$`, 'gimu');
const edits = new RegExp(list.edited, 'giu');
const withoutNotices = (text) => text.replace(edits, '').replace(notices, '');

function momentOfStamp(stamp, date, monthFirst, now) {
  let day = dayOf(now);
  if (date) {
    const [first, second] = [Number(date[1] ?? date[4]), Number(date[2] ?? date[5])];
    const [d, month] = monthFirst ? [second, first] : [first, second];
    const thisYear = Number(dateOfDay(day).slice(0, 4));
    const dayIn = (year) => {
      const written = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      return isDate(written) ? dayFromDate(written) : null;
    };
    const year = date[3] ? Number(date[3]) + (date[3].length < 4 ? 2000 : 0) : thisYear;
    const said = dayIn(year);
    if (said !== null) day = !date[3] && said > day ? (dayIn(year - 1) ?? day) : said;
  }
  const clock = /(\d{1,2})[.:](\d{2})(?:[.:]\d{2})?\s*([ap])?/i.exec(date ? stamp.replace(date[0], ' ') : stamp);
  if (!clock) return Math.min(now, day * DAY);
  const afternoon = clock[3]?.toLowerCase() === 'p' && Number(clock[1]) < 12;
  const midnight = clock[3]?.toLowerCase() === 'a' && Number(clock[1]) === 12;
  const minute = (Number(clock[1]) + (afternoon ? 12 : midnight ? -12 : 0)) * 60 + Number(clock[2]);
  return Math.min(now, day * DAY + Math.min(minute, DAY - 1)); // the clock of another phone can be ahead
}

const LONG_SILENCE = 2 * DAY; // after this the same person is asking for something new
const isNumber = (sender) => /^\+?[\d\s()-]{8,}$/.test(sender);
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const marked = new RegExp(`(?:^|[^\\p{L}])(?:${list.nameMark})\\s*[:=]?\\s*\\p{L}`, 'iu');
const repeats = new RegExp(`^\\s*(?:${list.repeatsBack})(?!\\p{L})`, 'iu');

function readChat(messages, given) {
  const lists = []; // orders of lists that were sent in the chat; a later version of a list wins over an earlier one
  const turns = []; // { sender, messages }: what one person wrote, whoever wrote in between
  const unread = [];
  const seen = new Set();
  for (const message of messages) {
    const { sender } = message;
    if (given.sellers.some((name) => name && same(name, sender))) {
      seen.add(sender);
      const own = readPlain(message.text, { ...given, now: message.at });
      if (own.isList) addVersion(lists, own.orders);
      continue;
    }
    const plain = readPlain(message.text, { ...given, now: message.at });
    if (plain.isList) {
      addVersion(lists, plain.orders);
      unread.push(...plain.unread);
      if (sender) seen.add(sender);
      continue;
    }
    if (!sender) {
      if (asksFood(plain.orders[0])) lists.push(plain.orders[0]);
      else unread.push(...plain.orders[0].unread);
      continue;
    }
    seen.add(sender);
    const turn = lastOf(turns, (one) => one.sender === sender);
    if (turn && message.at - turn.messages.at(-1).at <= LONG_SILENCE) turn.messages.push(message);
    else turns.push({ sender, messages: [message] });
  }

  const own = [];
  for (const { sender, messages: said } of turns) {
    const order = readTurn(sender, said, given);
    if (!asksFood(order)) continue;
    if (!own.some((other) => repeatsOrder(order, said, other, seen.size === 2))) own.push({ ...order, sender });
  }
  const orders = [...lists, ...own].filter((order, index, all) => all.findIndex((other) => isTwin(order, other)) === index);
  const spoke = new Set(own.map(({ sender }) => sender));
  return { orders: orders.map(({ sender, ...order }) => order), unread: [...new Set(unread)], silent: [...seen].filter((sender) => !spoke.has(sender)) };
}

/** Everything one person wrote, as one order. "besok" counts from the day it was written. */
function readTurn(sender, said, given) {
  const text = said.map((message) => message.text.trim()).join('\n');
  const dated = lastOf(said, (message) => readOrder(message.text, { ...given, now: message.at }).pickDate) ?? said.at(-1);
  const options = { ...given, now: dated.at };
  const named = marked.test(text) ? readOrder(text, options).buyer : '';
  const order = readOrder(text, { ...options, buyer: named || (isNumber(sender) ? '' : properName(sender)) });
  return { ...order, phone: order.phone || (isNumber(sender) ? sender : ''), source: text };
}

const amountsOf = (order) => new Map(order.items.map((item) => [`${item.menuId}/${item.variantId ?? ''}`, item.units]));

/**
 * The seller's "Siap kak, nastar 2 ya": nothing in it that the buyer had not asked for already. Between two people the menus
 * are enough ("sisa slot nastar 5"); in a group the amounts have to agree too, or a second buyer would be lost.
 */
function repeatsOrder(order, said, earlier, isBetweenTwo) {
  const asking = said.filter(({ text }) => /\d/.test(text));
  if (!asking.length || !asking.every(({ text }) => repeats.test(text)) || !order.items.length) return false;
  const asked = amountsOf(earlier);
  return [...amountsOf(order)].every(([key, units]) => (isBetweenTwo ? asked.has(key) : asked.get(key) === units));
}

const isTwin = (a, b) => a === b || (a.buyer && same(a.buyer, b.buyer) && a.pickDate === b.pickDate && a.items.length === b.items.length
  && a.items.length > 0 && [...amountsOf(a)].every(([key, units]) => amountsOf(b).get(key) === units));

/** In a group everybody copies the list and adds a line: only the last word about each name counts. */
function addVersion(lists, orders) {
  const names = new Set(orders.map(({ buyer }) => buyer.toLowerCase()).filter(Boolean));
  for (let at = lists.length - 1; at >= 0; at--) if (names.has(lists[at].buyer.toLowerCase())) lists.splice(at, 1);
  lists.push(...orders);
}

// ---- names at the head of a line

const squash = (word) => word.toLowerCase().replace(/’/g, "'").replace(/(.)\1+/gu, '$1');
const kept = new Set([...say.keptTitles].map(squash));
const dropped = new Set([...say.droppedTitles].map(squash));
const longWeekdays = say.weekdays.flat().filter((name) => name.length > 3);
const neverNames = new Set(
  [say.filler, say.orderVerbs, say.joins, say.units, say.notNames, say.greetings, say.notFood, say.describesNumber, say.halfWords, say.deliver, say.collect,
    say.callsOff, say.replaces, say.nots, say.each, list.streets, longWeekdays, Object.keys(say.digits), Object.keys(say.wholeNumbers), Object.keys(say.bundles), Object.keys(say.hundreds)]
    .flatMap((set) => [...set]).map(squash).filter((word) => !list.alsoNames.has(word)),
);

/** "selusin", "setoples": an amount in one word. */
const saysOne = (word) => word.startsWith(say.oneOf) && [say.units, Object.keys(say.bundles)].some((set) => [...set].includes(word.slice(say.oneOf.length)));

/** Each name of a menu as its words. isAlias: a short name that is one word of the long one, "putri" for "Putri salju". */
const menuNames = (menus) =>
  menus.filter((menu) => !menu.hidden).flatMap((menu) => {
    const [long, ...short] = [menu.name, ...(menu.shortNames ?? [])].map((name) => name.trim().split(/\s+/).map(squash));
    return [{ keys: long }, ...short.map((keys) => ({ keys, isAlias: keys.length === 1 && long.length > 1 && long.includes(keys[0]) }))];
  }).filter(({ keys }) => keys[0]);

/** "nastar 2", "2 nastar": other food with an amount of its own, and no number left over that belongs to the word before it. */
function countsFood(text, given) {
  const { items, unread } = readOrder(text, given);
  return items.length > 0 && !items.some(({ doubts }) => doubts.includes('units')) && !/^\d/.test(unread[0] ?? '');
}

/**
 * Does this word begin a menu, or a name? "Putri" may be a buyer, "Putri salju" is not, and "kastengel 2" means "Kastengel
 * keju". Behind a title it is somebody ("Bu Putri nastar 2"), unless the number behind it is its own ("kak kastengel 2").
 * Gives 'menu', 'name', or 'maybe' for a name that has to be asked about. after: the text behind the word.
 */
function menuOrName(words, index, after, isAddressed, given) {
  const says = (word, key) => word !== undefined && (squash(word) === key || squash(word) === `${key}nya`);
  const isCounted = /^[\s:=(,/–-]*(?!0[\s-]?8\d|62[\s-]?8\d)\d/.test(after); // the phone behind "Putri" is no amount
  const whole = given.known.filter(({ keys }) => keys.every((key, step) => says(words[index + step], key)));
  if (whole.length) {
    if (!isAddressed || isCounted || whole.some(({ keys }) => keys.length > 1) || !countsFood(after, given)) return 'menu';
    if (whole.every(({ isAlias }) => isAlias)) return 'name';
    return /^\p{Lu}/u.test(words[index]) ? 'maybe' : 'menu'; // "Bu Melati nastar 2", and she makes a cake called Melati
  }
  if (!given.known.some(({ keys }) => keys.length > 1 && says(words[index], keys[0]))) return 'name';
  if (isAddressed) return !isCounted || given.isUnderMenu || countsFood(after, given) ? 'name' : 'menu';
  if (index > 0) return 'menu';
  if (words.length > 1 || !isCounted) return 'name';
  if (given.isUnderMenu) return 'maybe'; // "List nastar", "Rina 2", "Putri 1"
  return countsFood(after, given) ? 'maybe' : 'menu'; // "Putri 2 nastar"
}

const properName = (name) => {
  const clean = name.replace(/[^\p{L}\p{M}\p{N}'’. -]/gu, ' ').replace(/\s+/g, ' ').trim();
  return clean.split(' ').map((word) => (!list.offices.has(word.toLowerCase()) && (word === word.toLowerCase() || word === word.toUpperCase()) ? word.slice(0, 1).toUpperCase() + word.slice(1).toLowerCase() : word)).join(' ');
};

const COUNT_IN_BRACKETS = /^[([]\s*(?:x\s*)?(\d{1,3}(?:\s*\p{L}+){0,2})\s*[)\]]\s*/iu;

/** "Rina (2)", "Rina (2 toples)" and "Rina x2" ask for two, but "Rina (2) nastar 1" has an amount of its own. */
function withoutBrackets(body, given) {
  const count = COUNT_IN_BRACKETS.exec(body);
  const rest = count && body.slice(count[0].length);
  return count && !countsFood(rest, given) ? `${count[1]} ${rest}`.trim() : body.replace(/^x\s*(?=\d)/i, '');
}

/** The amount in "1 + brownies 1", "(1 toples), kastengel 2" or "1" with "- brownies 1" below it: it is no amount of that other food. */
const COUNT_AHEAD = new RegExp(`^[([]?\\s*(\\d{1,3}(?:\\s*(?:${[...say.units].join('|')})(?!\\p{L}))?)\\s*[)\\]]?\\s*(?=[+&\\n]|,(?!\\d)|(?:${[...say.joins].join('|')})(?!\\p{L}))`, 'iu');
const JOINS_ON = new RegExp(`^\\s*(?:[-•*]\\s*)?(?:[+&]|(?:${[...say.joins].join('|')})(?!\\p{L}))`, 'iu');

const markAhead = new RegExp(`^(?:${list.nameMark})(?:\\s*[:=]\\s*|\\s+)(?=\\p{L})`, 'iu');
const MOST_WORDS = 6;

/** { name, words, body: what follows the name, isMarked, isClosed: by a colon or a dash, isUnsure }, or null. */
function nameAhead(text, given) {
  const mark = markAhead.exec(text);
  const line = mark ? text.slice(mark[0].length) : text;
  const run = /^(?:\p{L}[\p{L}\p{M}'’]*\.?(?:\s+|$)?)+/u.exec(line)?.[0] ?? '';
  const pieces = [...run.matchAll(/\p{L}[\p{L}\p{M}'’]*\.?\s*/gu)].map(([piece]) => piece);
  const words = pieces.map((piece) => piece.trim().replace(/\.$/, ''));
  const names = [];
  let length = 0;
  let title = '';
  let isTitled = false;
  let isUnsure = false;
  for (const [index, word] of words.entries()) {
    const key = squash(word);
    const isTitle = !names.length && !title && (kept.has(key) || dropped.has(key));
    const isOffice = !names.length && index > 0 && title && list.offices.has(key);
    if (!isTitle && !isOffice) {
      if (neverNames.has(key) || saysOne(word.toLowerCase()) || (names.length && key === 'x' && /^\d/.test(line.slice(length + pieces[index].length)))) break;
      const isAddressed = names.length ? names.length === 1 && list.parents.has(names[0].toLowerCase()) : isTitled;
      const meant = menuOrName(words, index, line.slice(length + pieces[index].length), isAddressed, given);
      if (meant === 'menu') break;
      isUnsure ||= meant === 'maybe';
    }
    isTitled ||= isTitle;
    if (isTitle) title = kept.has(key) ? word : '';
    else names.push(isOffice ? word.toUpperCase() : word);
    length += pieces[index].length;
    if (names.length > MOST_WORDS) return null;
  }
  if (!names.length) return null;
  let after = line.slice(length);
  const house = /^[\s,/(–-]*(\p{L}+)\)?(?!\p{L})/u.exec(after); // "Tuti (C12)", "Tuti/C12/nastar 2"
  if (isHouse(house?.[1])) {
    names.push(house[1]);
    after = after.slice(house[0].length);
  }
  const closing = /^[\s:=>|/,–—-]*/.exec(after)[0];
  const body = withoutBrackets(after.slice(closing.length), given);
  const asks = say.orderVerbs.has(/^\p{L}+/u.exec(body)?.[0].toLowerCase());
  return {
    name: properName([title, ...names].filter(Boolean).join(' ')), title, words: names, body, isMarked: Boolean(mark), isClosed: /[:=>|–—-]/.test(closing),
    isUnsure, isTitled, isSpokenTo: isTitled && (asks || closing.includes(',')), // "Bu Sari, nastar 2", "Kak Ani mau nastar 2": maybe the seller
  };
}

// ---- lines

const NUMBERED = /^(\s*)[*_]*(?:[([](?=\d{1,3}[)\]]))?(\d{1,3})\s*[.)\]:/-]+(?!\d)\s*(.*)$/; // "1. Rina", "(1) Rina"
const BULLET = /^(\s*)(?:[•●▪◦‣➤➡→✅☑✔🔸🔹]\s*|[-–—*]\s+|-(?=\p{L}))(.*)$/u;
/** "❌ Rina", "√ Rina", "[x] Rina", "v Rina": whatever stands there that is no letter and no digit, it is no part of the name. */
const SIGNED = /^(?:[([]\s*[xv]?\s*[)\]]\s*|[^\p{L}\p{N}\s([+]\s*|\+(?!\s*\d)\s*|[xv]\s+(?=\p{L}))+/iu;
const QUOTED = /^["'“”‘’«„]/u;
const IN_FRONT = /^[([]([^()[\]]*\p{L}[^()[\]]*)[)\]]\s*(?=[\p{L}\p{N}:])/u; // "(Rina) nastar 2"
const DECORATED = /^([-–—=~#|+/.])\1.*\1$/u; // "--- Rabu 30 Des ---"
const LETTERED = /^(\s*)([a-z])\s*([.)])\s*(?=\p{L})(?!a\.?\s?n(?:\.|\s))/iu; // "a. Rina", "A) Rina"
const COUNTED = /^\s*(?:no|nomor|nomer)\.?\s*(\d{1,3})\s*[.):-]*\s+(?=\p{L})/iu; // "No. 1 Rina"
const sums = new RegExp(`^(?:${list.sumLine})(?!\\p{L})`, 'iu');
const picksUp = new RegExp(`(?:^|[^\\p{L}])(?:${list.pickUp})(?!\\p{L})`, 'iu');

/** "Dewi kastangel 1": reading.js knows the misspelled menu, so it does not stay in the name. */
function withoutMenu(head, given) {
  if (!head || head.isClosed || head.words.length < 2 || !/^\d/.test(head.body)) return head;
  if (readOrder(head.body, { ...given, buyer: '-' }).items.length) return head; // "Dewi Ayu 2 nastar"
  for (let cut = 1; cut < head.words.length; cut++) {
    const body = `${head.words.slice(cut).join(' ')} ${head.body}`;
    if (readOrder(body, { ...given, buyer: '-' }).items.length) return shortened(head, cut, body);
  }
  return head;
}

const wordStart = /(^|[^\p{L}\p{M}\p{N}'’.])(?=\p{L})/gu;
const endsCounted = new RegExp(`\\d\\s*(?:(?:${[...say.units].join('|')})(?!\\p{L}))?$`, 'iu');
const forWhom = new RegExp(`^(?:${say.patterns.buyingFor}|punya)\\s+`, 'iu');
const months = new Set(say.monthNames.flat());
const MOST_BEHIND = 8; // words at the end of a line that are tried as a name

const foodOf = ({ items }) => items.map(({ menuId, variantId, units }) => `${menuId}/${variantId ?? ''} ${units}`).join();
const unknownOf = ({ unknown }) => unknown.map(({ name, units }) => `${name} ${units}`).join();

/**
 * "nastar 2 - Bu Rina", "2 nastar Rina", "nastar 2 a.n Rina lunas": the name behind the food, with the rest of the line as its
 * body. Without it the line has to ask for the same things. isOutright: a title or "a.n" says that it is a person.
 */
function nameBehind(line, read, given, isNumbered) {
  if (!/\d/.test(line) && !asksFood(read)) return null;
  const body = line.replace(/\s+/g, ' ');
  for (const at of [...body.matchAll(wordStart)].map((match) => match.index + match[1].length).filter(Boolean).slice(-MOST_BEHIND)) {
    const front = body.slice(0, at).replace(/[\s,(:=|/>–—-]+$/u, '');
    const sign = body.slice(front.length, at);
    const purpose = forWhom.exec(body.slice(at))?.[0] ?? '';
    const head = front && nameAhead(body.slice(at + purpose.length), given);
    if (!head || (isHouse(head.words[0]) && !head.isTitled)) continue;
    const isSmall = !startsCapital({ head });
    const isApart = /[(:=|/>–—-]/.test(sign);
    if (months.has(head.words[0].toLowerCase()) && !isApart) continue; // "tgl 30 Des"
    const isOutright = head.isMarked || head.isTitled;
    const isSure = isOutright || (!isSmall && !purpose && (isApart || sign.includes(',')));
    const isCounted = endsCounted.test(front);
    if (isSmall && !isOutright && (isNumbered ? !isCounted : purpose || !isApart)) continue;
    const rest = head.body.replace(/^[\s).,!]+/, '');
    if (rest && (!isSure || asksFood(readOrder(rest, given)))) continue;
    const before = readOrder(front, given);
    if (before.buyer) return null; // two names in one line
    const last = before.unread.at(-1);
    if (last && !head.isMarked && front.endsWith(last)) continue; // "kue ultah 1 tulisan Rina"
    const own = rest ? readOrder(`${front} ${rest}`, given) : before;
    const isSame = foodOf(own) === foodOf(read) && (!read.unknown.length || unknownOf(own) === unknownOf(read)) && own.pickDate === read.pickDate && own.pickMinute === read.pickMinute && own.address === read.address;
    if (!isSame || !(own.unknown.length || own.items.some(({ doubts }) => !doubts.includes('units')))) continue;
    return { ...head, body: rest ? `${front} ${rest}` : front, isOutright, isUnsure: !isSure && !(isNumbered && isCounted) };
  }
  return null;
}

const shortened = (head, cut, body) => ({ ...head, words: head.words.slice(0, cut), name: properName([head.title, ...head.words.slice(0, cut)].filter(Boolean).join(' ')), body });

/** "lidah kucing 2 - Bu Tuti": what looks like a name is food she does not make, for the name behind it. That name, or null. */
function foreignFood(head, body, given) {
  if (!head || head.isTitled || head.isMarked || head.isClosed || !/^\d/.test(head.body)) return null;
  const read = readOrder(body, given);
  const tail = read.items.length ? null : nameBehind(body, read, given, false);
  const isCommon = head.words.length > 1 && !/^\p{Lu}/u.test(head.words.at(-1)); // "Lidah kucing", not "Siti Aminah"
  return tail && (tail.isOutright || (isCommon && !tail.isUnsure)) ? tail : null;
}

/** What one line says by itself: who is named in front or behind, and what is asked for. */
function lineOf({ kind, raw, body, indent, sign, number }, given) {
  if (kind !== 'number' && closes.test(body) && !readOrder(body, given).items.some(({ doubts }) => !doubts.includes('units'))) {
    return { kind, raw, body, indent, sign, number, head: null, read: readOrder('', given), tail: null, isSum: false, isAside: false, namesMenu: false, hasFood: false, startsWithNumber: false, isClosing: true };
  }
  const isSum = sums.test(body);
  let head = given.isTitle || isSum ? null : withoutMenu(nameAhead(body, given), given); // "Rekap" is nobody
  const foreign = foreignFood(head, body, given);
  if (foreign) head = null;
  const told = head ? head.body : body;
  const read = readOrder(told, { ...given, buyer: head?.name ?? '' });
  const tail = head || isSum ? null : foreign ?? nameBehind(body, read, given, kind === 'number');
  return {
    kind, raw, body, indent, sign, number, head, read, tail, isSum,
    // "081234567890", "Blok C2 no 5", "lunas", "jam 4 sore", "buat arisan": about somebody, but not who, nor what she orders
    isAside: !head && !tail && !isSum && kind !== 'number' && !asksFood(read) && !read.pickDate,
    namesMenu: read.items.length > 0,
    hasFood: read.items.some((item) => !item.doubts.includes('units')) || (read.items.length > 0 && Boolean(head)),
    startsWithNumber: /^\d/.test(told) && !(read.phone && told.startsWith(read.phone)),
  };
}

/** "A) Rina", and "a. Rina" only beside "b. Dewi", for "M. Rizki" is a name. As a sign that the rest of the reading knows. */
function withoutLetters(rows) {
  const found = rows.map((row) => LETTERED.exec(row));
  const used = new Set(found.map((one) => one?.[2].toLowerCase().charCodeAt(0)));
  const isListed = (one) => one && (one[3] === ')' || [-1, 1].some((step) => used.has(one[2].toLowerCase().charCodeAt(0) + step)));
  return rows.map((row, index) => (isListed(found[index]) ? `${found[index][1]}• ${row.slice(found[index][0].length)}` : row));
}

/** "No. 1 Rina", "No. 2 Dewi", when more lines do it: "1. Rina", "2. Dewi". */
function withoutNo(rows, given) {
  const found = rows.map((row) => COUNTED.exec(row));
  const isListed = (one, row) => one && nameAhead(row.slice(one[0].length), given);
  if (rows.filter((row, index) => isListed(found[index], row)).length < 2) return rows;
  return rows.map((row, index) => (found[index] ? `${found[index][1]}. ${row.slice(found[index][0].length)}` : row));
}

const opensList = new RegExp(`^(?:${list.opens})(?!\\p{L})`, 'iu');
const closes = new RegExp(`^(?:${list.closes})(?!\\p{L})`, 'iu');

/**
 * "Kue Nastar Lebaran Rabu 30 Des" above "1. Rina nastar 2", "2. Dewi nastar 1", or right above the only day: what looks
 * like a buyer is the title of the list.
 */
function settleTitle(lines, given) {
  const at = lines.findIndex(isText);
  const title = lines[at];
  if (title?.kind !== 'plain' || !title.head || title.head.isTitled || title.head.isMarked || title.head.isClosed || !title.namesMenu) return;
  if (title.read.phone || title.read.unknown.length || title.read.items.some(({ doubts }) => !doubts.includes('units'))) return;
  const rest = lines.slice(at + 1).filter(isText);
  const buyers = rest.filter((line) => line.head && !line.isSum && (line.hasFood || line.kind === 'number'));
  const areMarked = buyers.length > 1 && buyers.every(({ kind }) => kind !== 'plain');
  const isAboveDay = Boolean(rest[0]) && !rest[0].head && isDateLine(rest[0]) && !rest.slice(1).some((line) => line.read.pickDate) && rest.filter((line) => line.head).length > 1;
  if (areMarked || isAboveDay) lines[at] = lineOf(title, { ...given, isTitle: true });
}

const SIZE_ALONE = new RegExp(`^\\d+(?:[.,]\\d+)?\\s?(?:${[...Object.keys(say.grams), ...say.otherSizes].join('|')})\\s*:?$`, 'iu'); // "1 kg"

function linesOf(text, given) {
  let expected = 1;
  const rows = withoutNo(withoutLetters(text.split('\n')), given);
  const written = text.split('\n');
  const lines = rows.map((row, index) => {
    const raw = written[index];
    let [kind, indent, body, sign] = ['plain', /^\s*/.exec(row)[0].length, row.trim(), ''];
    const signed = SIGNED.exec(row.trim())?.[0] ?? '';
    const isDecorated = DECORATED.test(body);
    const bullet = isDecorated ? null : BULLET.exec(row);
    const numbered = NUMBERED.exec(row) ?? (signed && NUMBERED.exec(row.trim().slice(signed.length))); // "✅ 1. Rina"
    if (numbered) [kind, body, expected] = ['number', numbered[3], Number(numbered[2]) + 1];
    else if (bullet) [kind, body, sign] = ['bullet', bullet[2], /^[-–—*]/.exec(row.trim())?.[0] ?? 'sign'];
    body = body.replace(/[*_~`]+/g, ' ').trim();
    const more = SIGNED.exec(body)?.[0] ?? ''; // "❌ Rina", "1. ✅ Rina"
    body = body.slice(more.length).replace(IN_FRONT, '$1 ');
    if (isDecorated) body = body.replace(/[-–—=~#|+/.\s]+$/u, '');
    else if (more && kind === 'plain') {
      if (/^[-–—]/.test(more)) [kind, sign] = ['bullet', '-'];
      else if (!QUOTED.test(more)) sign = 'sign';
    }
    const bare = kind === 'plain' && /^(\d{1,3})\s+(?=\p{L})/u.exec(body); // "1 Rina nastar 2"
    if (bare && Number(bare[1]) === expected && !SIZE_ALONE.test(body) && nameAhead(body.slice(bare[0].length), given)) [kind, body, expected] = ['number', body.slice(bare[0].length), expected + 1];
    if (!body) return { kind: (kind === 'plain' && !more) || isDecorated ? 'blank' : 'empty', raw };
    const parts = { kind, raw, body, indent, sign, number: kind === 'number' ? expected - 1 : 0 };
    const line = lineOf(parts, given);
    return more.startsWith('+') && !line.head && !line.tail ? lineOf({ ...parts, body: `+ ${body}` }, given) : line; // "+ nastar 1" is one more
  });
  const titleAt = lines.findIndex(isFoodAlone);
  const counted = titleAt < 0 ? [] : lines.slice(titleAt + 1).filter(isCountOnly);
  if (counted.length > 1 || counted[0]?.kind === 'number') {
    lines.forEach((line, index) => {
      if (index > titleAt && isText(line) && (counted.length > 1 || line.kind === 'number') && !line.head && !line.namesMenu && !line.isSum && endsCounted.test(line.body.replace(/\s*[)\]]$/, ''))) lines[index] = lineOf(line, { ...given, isUnderMenu: true });
    });
  }
  settleChoices(lines, given);
  settleSigns(lines);
  settleTitle(lines, given);
  // One buyer who signs below: "nastar 2 (Pedas)", "kastengel 1 (Gurih)", "Rina"
  const texts = lines.filter(isText);
  const food = texts.findIndex((line) => line.namesMenu);
  const isSigned = food >= 0 && texts.some((line, index) => index > food && line.head && (line.head.isMarked || (nameOnly(line) && !isCoded(line))) && !texts[index + 1]?.namesMenu);
  return isSigned ? lines.map((line) => (line.tail && line.kind !== 'number' && !line.tail.isOutright ? { ...line, tail: null } : line)) : lines;
}

/**
 * "PO Brownies", and below it "Keju:", "1. Rina 2", "Almond:", "1. Ani 3": the topping stands above who asks for it, so it
 * is a title of its own. Not when the first one comes below a buyer: then it is what that buyer wants. "Coklat:" or "1 kg",
 * which she does not offer, ends the one above it all the same: those buyers are asked, not given the wrong topping.
 */
function settleChoices(lines, given) {
  let title = null;
  let isAhead = false; // nobody was named since the title
  let isSplit = false;
  const isKnown = (line) => line.kind === 'plain' && isChoiceOf(title, line, given);
  const isOther = (line, index) => {
    if (line.kind !== 'plain' || line.namesMenu || line.read.pickDate || line.read.hasTime || line.read.phone || line.read.address) return false;
    const isSize = SIZE_ALONE.test(line.body);
    const below = lines.slice(index + 1).filter(isText);
    const isWord = isSplit && /^\p{Lu}\p{Ll}+$/u.test(line.body); // "Coklat", when "Keju" stood like that above
    return (isSize || isWord || line.body.endsWith(':')) && Boolean(below[0]) && isCountOnly(below[0]) && hasChoices(title, given)
      && (isSplit || (isAhead && ((isSize && Boolean(title.variantId)) || below.some(isKnown))));
  };
  lines.forEach((line, index) => {
    if (!isText(line)) return;
    if (isFoodAlone(line) && isOneMenu(line.read)) {
      [title, isAhead, isSplit] = [line.read.items[0], true, false];
      return;
    }
    if (!title) return;
    const isOffered = (isAhead || isSplit) && isKnown(line);
    if (isOffered || isOther(line, index)) {
      isSplit = true;
      lines[index] = lineOf({ ...line, body: isOffered ? `${title.menuName} ${line.body}` : title.menuName }, { ...given, isTitle: true });
      if (!isOffered) lines[index].notOffered = line.body.replace(/\s*:$/, '');
    } else if (line.head || asksFood(line.read)) isAhead = false;
  });
}

const hasChoices = ({ menuId }, given) => choicesOf(given.menus.find((menu) => menu.id === menuId)).length > 0;

/** Nothing but a size or a topping of that menu. */
function isChoiceOf({ menuId, menuName }, { body }, given) {
  if (!hasChoices({ menuId }, given)) return false;
  const { items, unknown, unread, buyer, pickDate, hasTime, phone } = readOrder(`${menuName} ${body}`, given);
  return items.length === 1 && Boolean(items[0].variantId) && items[0].doubts.join() === 'units' && !unknown.length && !unread.length && !buyer && !pickDate && !hasTime && !phone;
}

/** One menu is named, maybe with several of its sizes: "PO Nastar 250gr & 500gr" */
const isOneMenu = ({ items }) => new Set(items.map(({ menuId }) => menuId)).size === 1;

/**
 * "• Rina", "- nastar 2", "• Dewi", "- kastengel 1": which signs stand before a buyer, and which before what she orders. The
 * lines of the buyers become numbered ones, or plain ones when the list has real numbers or only one such line.
 */
function settleSigns(lines) {
  const texts = lines.filter(isText);
  const next = (line) => texts[texts.indexOf(line) + 1];
  const titleAt = texts.findIndex((line) => !line.head && line.namesMenu && !line.hasFood);
  // "🔸 Nastar", and below it "Rina 2"
  for (const line of texts) if (line.sign && !line.head && line.namesMenu && !line.hasFood && next(line) && isCountOnly(next(line)) && startsCapital(next(line))) line.kind = 'plain';

  const isNamed = (line) => Boolean(line.head) && !line.isSum;
  const isFood = (line) => !line.head && asksFood(line.read);
  const isBare = (line) => isNamed(line) && !asksFood(line.read) && !line.startsWithNumber && !isHouseAlone(line);
  const hasFoodBelow = (line) => {
    const below = texts.slice(texts.indexOf(line) + 1).find((one) => !one.isAside && !isHouseAlone(one) && !(isDateLine(one) && !one.head));
    return Boolean(below) && !below.isSum && !isBare(below) && !(below.head && below.hasFood) && (asksFood(below.read) || below.startsWithNumber);
  };
  const isWhole = (line) => isNamed(line) && (line.hasFood || (titleAt >= 0 && texts.indexOf(line) > titleAt && isCountOnly(line)));
  const isSureName = ({ head }) => head.isTitled || head.isMarked || /^\p{Lu}/u.test(head.words.at(-1));

  // "Rina", "1. 081234567890", "2. nastar 1": about her, though it has a number
  let isNested = false;
  texts.forEach((line, index) => {
    const before = texts[index - 1];
    if (line.kind === 'number' && !line.head && !line.isSum && !asksFood(line.read) && !line.read.pickDate && before && isBare(before) && (before.kind !== 'number' || line.number === 1)) {
      isNested ||= before.kind === 'number';
      Object.assign(line, { kind: 'plain', isAside: true });
    }
  });
  // "1. Rina", "1. nastar 2", "2. kastengel 1", "2. Dewi", "1. brownies 3": her food is counted from one again
  const numbers = texts.filter((line) => line.kind === 'number');
  isNested ||= numbers.some((line, index) => index && line.number === 1 && isBare(numbers[index - 1]) && !isBare(line));
  if (isNested && numbers.filter((line) => isBare(line) && hasFoodBelow(line)).length > 1) for (const line of numbers) if (!isBare(line) && !isWhole(line) && !line.isSum) line.kind = 'bullet';

  const kinds = new Map(); // the new kind of a line
  const hasNumbers = texts.some((line) => line.kind === 'number');
  const isLate = (line) => texts.slice(0, texts.indexOf(line)).some((one) => one.hasFood && !one.head && !one.tail);
  const firstBare = texts.find((line) => line.sign && isBare(line) && hasFoodBelow(line));
  const namesFollow = Boolean(firstBare) && isLate(firstBare) && !texts.slice(0, texts.indexOf(firstBare)).some(isNamed); // "nastar 2", "✅ Rina"
  for (const sign of new Set(texts.map((line) => line.sign).filter(Boolean))) {
    const own = texts.filter((line) => line.sign === sign);
    const foods = own.filter(isFood);
    const bare = own.filter((line) => isBare(line) && hasFoodBelow(line));
    const whole = own.filter(isWhole);
    const isLoud = sign === 'sign'; // "❌", not a "-" that can stand before anything
    let leaders = [];
    if (bare.length > 1 || (bare.length && whole.length)) leaders = foods.length ? [...bare, ...whole] : own.filter(isNamed);
    else if (whole.length > Math.max(1, foods.length)) leaders = foods.length ? whole : own.filter(isNamed);
    else if (!foods.length) {
      const [only] = [...bare, ...whole];
      if (only && (isLoud || only.head.isTitled || only.head.isClosed || (isBare(only) && isSureName(only)))) kinds.set(only, 'plain');
    }
    for (const line of leaders) {
      kinds.set(line, hasNumbers || (namesFollow && isBare(line)) ? 'plain' : 'number');
      if (foods.length && isBare(line) && !isSureName(line)) line.head = { ...line.head, isUnsure: true }; // "- extra keju", among "- nastar 2"
    }
  }
  for (const [line, kind] of kinds) line.kind = kind;
}

const isText = (line) => line.kind !== 'blank' && line.kind !== 'empty';
const startsCapital = (line) => /^\p{Lu}\p{Ll}/u.test(line.head.words[0]);
/** "List nastar", and below it "Rina 2". */
const isFoodAlone = (line) => line.kind === 'plain' && !line.head && line.namesMenu && !line.hasFood;
const isCountOnly = (line) => Boolean(line.head) && !line.isSum && line.startsWithNumber && !line.hasFood;
const tastes = new Set([...say.notNames].map(squash));
/** "Rina keju 2", under the title "PO Brownies". */
const isTasted = (line) => {
  const said = line.head && !line.isSum && !line.namesMenu ? /^[\s(]*((?:\p{L}+\s+)+)\d{1,3}(?!\d)/u.exec(line.head.body) : null;
  return Boolean(said) && said[1].trim().split(/\s+/).every((word) => tastes.has(squash(word)));
};
const nameOnly = (line) => Boolean(line.head) && !line.head.body.trim() && line.kind !== 'number';
/** "C12" on a line of its own. */
const isHouseAlone = (line) => nameOnly(line) && !line.head.isTitled && isHouse(line.head.words[0]);
/** "Rina N2 K1", "Bu Tuti A2" with nothing of hers below: a house, or her own short way to order. Nobody else's words. */
const isCoded = (line) => nameOnly(line) && !isHouse(line.head.words[0]) && line.head.words.some(isHouse);

// ---- a text without stamps

/** { orders, unread, isList } */
function readPlain(text, given) {
  const lines = linesOf(text, given);
  const found = namesFirst(lines, given) ?? namesLast(lines) ?? paragraphs(text, given);
  if (!found) {
    const order = readOrder(text, given);
    const texts = lines.filter(isText);
    const isUnsure = texts.some((line, index) => texts.slice(0, index).some((one) => one.namesMenu) && namesSomebody(line, given));
    return { orders: [{ ...order, doubts: isUnsure ? [...new Set(['buyer', ...order.doubts])] : order.doubts, source: text.trim() }], unread: [], isList: false };
  }
  const orders = joinSections(found.entries.map((entry) => ({ ...readEntry(entry, given), section: entry.above?.menu && [entry.above.menu, entry.above.choice?.variantId].join('/') })));
  const unread = found.loose.flatMap((line) => leftOf(line, given));
  return { orders, unread, isList: true };
}

/**
 * "?? Dewi brownies 1": words that were not understood stand before food of their own, so it may be somebody else's. Such a
 * line never joins the order above it in silence.
 */
function namesSomebody({ body, head, read }, given) {
  if (head || !read?.items.length) return false;
  const said = body.replace(/\s+/g, ' ');
  return read.unread.some((quote) => {
    const first = /^\p{L}+/u.exec(quote)?.[0].toLowerCase();
    const at = said.indexOf(quote);
    return at >= 0 && !say.nots.has(first) && !say.keepsNext.has(first) && !readOrder(said.slice(0, at), given).items.length;
  });
}

/** Somebody who is named and asks for nothing that was understood is told too; "Halo Bu Sari" is not. */
const leftOf = (line, given) => {
  const { unread, unknown, items, buyer, phone, address, hasTime } = readOrder(line.body, given);
  if (!line.head && opensList.test(line.body) && items.length && !unread.length && !unknown.length && !hasTime && !phone && !address && items.every(({ doubts }) => doubts.includes('units'))) return []; // "Open PO Nastar & Kastengel"
  const isGreeting = say.greetings.has(/^\p{L}+/u.exec(line.body)?.[0].toLowerCase());
  return unread.length || unknown.length || items.length || phone || address || hasTime || (buyer && !isGreeting) || (line.head && isCoded(line)) ? [line.body] : [];
};

/** "1. Rina nastar 2", "Rina: nastar 2", "nastar 2 - Rina", or "Rina" with her things in the lines below. */
function namesFirst(lines, given) {
  const texts = lines.filter(isText);
  const isNamed = (line) => Boolean(line.head) && !line.isSum;
  const isClosed = (line) => isNamed(line) && line.head.isClosed && line.read.unknown.length > 0; // "Rina: sagu keju 2"
  const isPlaced = (line) => Boolean(line.read.address) && line.read.unknown.length > 0; // "Rina RT 3 sagu keju 2"
  const isWhole = (line) => isNamed(line) && (line.hasFood || isClosed(line) || isPlaced(line));
  const plainLead = texts.filter((line) => line.kind === 'plain' && isWhole(line)).length > 1;
  // "Ani lidah kucing 3", among lines that all begin with a name
  const isStranger = (line) => plainLead && line.kind === 'plain' && isNamed(line) && line.startsWithNumber && line.head.words.length > 1 && startsCapital(line)
    && !/^\d+\s*\p{L}{1,3}\s*\d/u.test(line.head.body); // but "Rina ns2 kt1" is her own shorthand, no food called "kt 1"
  // "List nastar" or "Nastar:", and then "Rina 2", "Dewi 1"
  const titleAt = texts.findIndex(isFoodAlone);
  const underFood = titleAt < 0 ? [] : texts.slice(titleAt + 1);
  // "po nastar", "rina 2", "dewi 1": small letters or all capitals, and nothing but such lines below the title
  const isPlainRoll = underFood.filter(isCountOnly).length > 1 && opensList.test(texts[titleAt].body)
    && underFood.every((line) => isCountOnly(line) || line.isSum || line.isAside || line.isClosing || (!line.head && isDateLine(line)));
  const shorts = underFood.filter((line) => (isCountOnly(line) || isTasted(line)) && (line.kind !== 'plain' || isPlainRoll || startsCapital(line)));
  const hasMore = underFood.some((line) => isWhole(line) && COUNT_AHEAD.test(line.head.body)); // "Dewi 1 + brownies 1"
  const isShort = (line) => (shorts.length > 1 || hasMore || line.kind === 'number') && shorts.includes(line);
  const next = (line) => texts[texts.indexOf(line) + 1];
  const isThing = (line) => Boolean(line) && !line.isSum && !isWhole(line) && (line.hasFood || line.namesMenu || (line.kind !== 'plain' && line.startsWithNumber) || (line.kind === 'bullet' && Boolean(line.head)));

  // "Rina", "081234567890", "lunas", "nastar 1": what stands between a name and her food is about her
  const isPassed = (line, opener) => line.isAside || isHouseAlone(line) || (!line.head && isDateLine(line))
    || (nameOnly(line) && !line.head.isMarked && !line.head.isTitled && !startsCapital(line) && startsCapital(opener)); // "pos depan"
  const passedBelow = (line) => {
    const from = texts.indexOf(line) + 1;
    let to = from;
    while (texts[to] && isPassed(texts[to], line)) to++;
    return texts.slice(from, to);
  };
  /** The line below a name that can be her food; below a shop and its phone or its day, the title of the list is not. */
  const below = (line) => {
    const passed = passedBelow(line);
    const thing = texts[texts.indexOf(line) + 1 + passed.length];
    if (!passed.length || !thing) return thing;
    if (shorts.length > 1 && thing === texts[titleAt]) return undefined;
    return thing.hasFood || !passed.some((one) => isDateLine(one) && !picksUp.test(one.body)) ? thing : undefined;
  };

  // "Rina", "lemper 2", "nastar 1": food she does not make, between a name and what is hers
  const isForeign = (line) => line?.kind === 'plain' && !line.isSum && !line.hasFood && !isShort(line) && (line.head ? isCountOnly(line) && !line.head.isTitled : line.read.unknown.length > 0);

  /** The line below the foreign food of a name: "lemper 2", "sus 3", and then "nastar 1". */
  const afterForeign = (line) => {
    let at = texts.indexOf(below(line)) + 1;
    while (isForeign(texts[at]) && !(texts[at].head && startsCapital(texts[at]))) at++;
    return texts[at];
  };
  /** "Rina", "lemper 2", and then "Dewi" with food of her own, or the end below somebody else's food: hers is only foreign. */
  const asksOnlyForeign = (line) => {
    if (!nameOnly(line) || !startsCapital(line) || !isForeign(below(line))) return false;
    const after = afterForeign(line);
    if (after) return nameOnly(after) && startsCapital(after) && isThing(below(after));
    const names = texts.slice(0, texts.indexOf(line)).filter(nameOnly);
    return names.some((one) => isThing(below(one)) || (isForeign(below(one)) && isThing(afterForeign(one))));
  };
  // "- Rina", "nastar 1", "- Dewi", "kastengel 2"
  const bulletNames = texts.filter((line) => line.kind === 'bullet' && nameOnly(line) && isThing(below(line)) && below(line).kind === 'plain');

  // "PO nastar", and below it "1. Rina", "2. Dewi (2)": every marked line is somebody, whether she says how many or not
  const underTitle = titleAt < 0 || texts[titleAt].read.items.length !== 1 ? [] : texts.slice(titleAt + 1).filter((line) => !line.isSum && !isFoodAlone(line));
  const roll = underTitle.filter((line) => line.kind !== 'plain');
  const isRoll = roll.length > 1 && roll.every((line) => isNamed(line) && (isWhole(line) || isTasted(line) || !asksFood(line.read)))
    && !underTitle.some((line) => line.kind === 'plain' && (asksFood(line.read) || isCountOnly(line)));

  const numbered = texts.filter((line) => line.kind === 'number');
  const named = numbered.filter(isNamed);
  const unnamed = numbered.filter((line) => !line.head && line.hasFood);
  const signed = new Set(unnamed.map((line) => line.tail?.name ?? line.read.buyer).filter(Boolean));
  const numbersLead = signed.size > 1 || (isRoll && named.length > 0) || (named.length > unnamed.length && named.some((line) => isWhole(line) || isShort(line) || (isThing(below(line)) && below(line).kind !== 'number')));
  const bullets = texts.filter((line) => line.kind === 'bullet');
  const bulletsLead = !numbersLead && (isRoll || bullets.filter((line) => isWhole(line) || isShort(line)).length > Math.max(1, bullets.filter((line) => !line.head && line.hasFood).length));

  const marks = texts.filter((line) => line.head?.isMarked);
  const passedOver = new Set(); // "pos depan", between "Rina" and her food: it looks like a name and is none
  const opens = (line) => {
    if (line.kind === 'number' || !isNamed(line) || line.hasFood || line.startsWithNumber) return false;
    if (line.kind === 'bullet') return bulletNames.length > 1 && bulletNames.includes(line);
    if (line.head.isMarked) {
      const rest = texts.slice(texts.indexOf(line) + 1);
      const end = rest.findIndex((one) => marks.includes(one));
      return rest.slice(0, end < 0 ? undefined : end).some((one) => one.hasFood || one.namesMenu);
    }
    if (passedOver.has(line)) return false;
    const thing = below(line);
    if (thing?.kind === 'plain' && thing.tail && !thing.tail.isUnsure) return false; // that food has a buyer
    if (nameOnly(line) && isForeign(thing) && (isThing(afterForeign(line)) || asksOnlyForeign(line))) return true;
    return isThing(thing) && !(numbersLead && thing.kind === 'number');
  };
  const startsNamed = (line) => {
    if (line.kind === 'number') return numbersLead;
    if (line.kind === 'bullet') return (bulletsLead && isNamed(line)) || opens(line);
    return isWhole(line) || isShort(line) || isStranger(line) || opens(line);
  };
  for (const line of texts) {
    if (line.head && !line.hasFood && startsNamed(line) && isThing(below(line))) passedBelow(line).filter((one) => one.head).forEach((one) => passedOver.add(one));
  }
  // "Rina", "Griya Asri", "nastar 1": two that could be the name, so the card asks
  const isSecondName = (line) => {
    const before = texts[texts.indexOf(line) - 1];
    return Boolean(before) && before !== texts[0] && opens(line) && nameOnly(before) && !isCoded(before) && !isHouseAlone(before) && !passedOver.has(before) && !startsNamed(before);
  };

  // "nastar 2 - Bu Tuti", "kastengel 1 - Bu Rina": a name of its own behind the food makes a line an order of its own
  const behind = texts.filter((line) => line.tail && line.kind !== 'number' && !line.isSum);
  const namesBehind = new Set(behind.map((line) => line.tail.name.toLowerCase()));
  const isAnyAhead = texts.some((line) => startsNamed(line) && !line.head?.isSpokenTo);
  const behindLeads = namesBehind.size > 1 && !isAnyAhead;
  const isOwn = (line) => (namesBehind.size > 1 || isAnyAhead) && behind.includes(line);
  // Among those, food without a name is nobody's: a card that asks for the name
  const isNobodys = (line) => behindLeads && !line.head && !line.isSum && line.hasFood && !line.tail;
  const starts = (line) => startsNamed(line) || isOwn(line) || isNobodys(line);

  // "Rina ns2 kt1" beside "Dewi nastar 3": somebody else who orders in a way that was not understood
  const isPuzzle = (line) => line.kind === 'plain' && isNamed(line) && !line.head.isMarked && !line.head.isSpokenTo && startsCapital(line) && /\d/.test(line.head.body) && !line.read.phone && !line.read.address;

  const first = texts.find(starts);
  if (!first) return null;
  // "nastar 2" and then "Rina": the names come after what they asked for
  if (opens(first) && texts.slice(0, texts.indexOf(first)).some((line) => line.hasFood)) return null;

  const hours = hoursAround(lines, texts, texts.map(starts));
  const entries = [];
  const loose = [];
  let above = null;
  let entry = null;
  let gap = false;
  for (const line of lines) {
    if (!isText(line)) {
      gap ||= line.kind === 'blank';
      continue;
    }
    if (line === hours.forAll) continue;
    if (line.isClosing) {
      loose.push(line);
      continue;
    }
    if (hours.titles.has(line) && (!entry || entries.length)) {
      const isSure = !entry || hours.areAlike || gap || line.body.endsWith(':');
      if (!isSure) entry.isHourUnsure = !entry.lines.some(({ read }) => read.hasTime);
      above = withHourOf(line, above, !isSure);
      entry = null;
      if (line.read.unread.length || line.read.address) loose.push(line);
      gap = false;
      continue;
    }
    const theirs = isOwn(line) && entries.find((one) => one.above === above && one.name === line.tail.name.toLowerCase());
    const isUnder = entry && (theirs === entry || (isNobodys(line) && entry.isNobodys) || (isOwn(line) && !entry.lines[0].hasFood && !entry.lines[0].tail)); // "Rina", and below it "- nastar 2 (Keju)"
    if (theirs || isUnder) {
      entry = isUnder ? entry : theirs;
      entry.lines.push(line);
    } else if (starts(line)) {
      entry = { lines: [line], above, isOpen: line.kind !== 'number' && opens(line), isNobodys: isNobodys(line), name: (line.head ?? line.tail)?.name.toLowerCase(), isUnsure: isSecondName(line) || asksOnlyForeign(line) || (Boolean(line.head) && !line.hasFood && passedBelow(line).some((one) => passedOver.has(one) && !isHouseAlone(one))) };
      entries.push(entry);
    } else if ((isCoded(line) && !readOrder(line.body, given).address) || (isPuzzle(line) && !entry?.isOpen)) {
      loose.push(line);
    } else if (isMenuTitle(line) && !entry?.isOpen && (gap || !entry || above?.menu)) {
      above = titleOf(line, above);
      entry = null;
    } else if (!line.isSum || (!entries.length && isDateLine(line))) { // "Rekap order Rabu 30 Des", above the list
      const follows = entry && (!gap || line.indent > 0 || line.kind === 'bullet' || line.hasFood || (entry.isOpen && (marks.length > 1 || (line.isAside && !entry.lines.some((one) => one.hasFood)))));
      if (isDateLine(line) && !(follows && !line.body.endsWith(':') && (entry.isOpen || line.indent > 0 || picksUp.test(line.body)))) {
        above = titleOf(line, above, entries.some((one) => one.above?.menu && one.above.menu === above?.menu));
        entry = null;
      } else if (follows) entry.lines.push(line);
      else loose.push(line);
    } else entry = entry?.isOpen ? entry : null;
    gap = false;
  }
  if (entries.length === 1 && behind.length && entries[0].lines[0].head?.isSpokenTo) return null; // "Bu Sari, mau nastar 2", "kastengel 1 - Rina"
  const isTold = loose.some((line) => isCoded(line) || isPuzzle(line)) && !entries[0]?.lines[0].head?.isSpokenTo;
  if (entries.length < 2 && !(numbersLead || above?.read.pickDate || above?.menu || isTold)) return null;
  // "Ambil semua Rabu jam 4", under the whole list
  if (above?.line && !entries.some((one) => one.above === above) && !giveToAll(entries, above.line, saysAll(above.line)) && above.line.read.hasTime) loose.push(above.line);
  if (hours.forAll && !giveToAll(entries, hours.forAll, hours.isSure || entries.length < 2)) loose.push(hours.forAll);
  if (hours.ofLast && entries.length > 1) entries.at(-1).isHourUnsure = true;
  settleAsides(entries, loose, lines.filter((line) => line !== hours.forAll && !hours.titles.has(line)));
  return { entries, loose };
}

/** "Ambil jam 10 pagi" on a line of its own. Not "Transfer paling lambat jam 8". */
const isHourLine = (line) => line.kind !== 'number' && !line.head && !line.tail && !line.isSum && line.read.hasTime && !line.read.pickDate && !line.read.phone && !asksFood(line.read)
  && (!line.read.unread.length || picksUp.test(line.body));
const everybody = new RegExp(`(?:^|[^\\p{L}])(?:${list.everybody})(?!\\p{L})`, 'iu');
/** "Semua diambil Rabu jam 10" */
const saysAll = (line) => !line.head && !line.tail && !line.isSum && (line.read.hasTime || Boolean(line.read.pickDate)) && !asksFood(line.read) && everybody.test(line.body);

/**
 * Hours that are said once for more than one buyer. areStarts: for each of the texts, whether an order begins there. Gives {
 *   titles: the hours that count for all below them, areAlike: they are written the same way,
 *   forAll: the line below the list that is about everybody, isSure: and says so,
 *   ofLast: or an hour below the last order, that could be about everybody,
 * }
 */
function hoursAround(lines, texts, areStarts) {
  const [first, last] = [areStarts.indexOf(true), areStarts.lastIndexOf(true)];
  const top = texts.slice(0, first).filter(isHourLine);
  const later = texts.slice(first).filter(isHourLine);
  const isBelow = (line) => areStarts[texts.indexOf(line) + 1] || isMenuTitle(texts[texts.indexOf(line) + 1] ?? {}) || (isDateLine(texts[texts.indexOf(line) - 1] ?? { read: {} }) && !areStarts[texts.indexOf(line) - 1]);
  const lead = top.length && later.every(isBelow) ? later : later.filter((line) => isDateLine(texts[texts.indexOf(line) - 1]) && !areStarts[texts.indexOf(line) - 1]); // "Kamis 31 Des", "jam 1 siang"
  const wordOf = (line) => /\p{L}+/u.exec(line.body)?.[0].toLowerCase();
  const titles = new Set([...top, ...lead]);
  const found = { titles, areAlike: new Set([...titles].map(wordOf)).size === 1 };

  const after = texts.slice(last + 1);
  const all = after.find((line, index) => saysAll(line) && !after.slice(index).some((one) => one.namesMenu));
  if (all) return { ...found, forAll: all, isSure: true };
  const hour = after.find((line, index) => isHourLine(line) && !titles.has(line) && !after.slice(index).some((one) => one.namesMenu || one.startsWithNumber));
  if (!hour || top.length || texts.slice(0, last + 1).some(({ read }) => read.hasTime)) return found;
  const isApart = lines[lines.indexOf(hour) - 1].kind === 'blank' || after.slice(0, after.indexOf(hour)).some((line) => line.isSum);
  const isUnderLine = texts[last].hasFood && after.slice(0, after.indexOf(hour)).every((line) => line.isAside || line.isSum);
  return isApart || isUnderLine ? { ...found, forAll: hour, isSure: false } : { ...found, ofLast: hour };
}

const withHour = (read, { pickMinute, doubts }, isUnsure) => ({ ...read, pickMinute, hasTime: true, doubts: [...read.doubts.filter((doubt) => doubt !== 'time'), ...(isUnsure || doubts.includes('time') ? ['time'] : [])] });
const NOTHING = { pickDate: '', hasTime: false, doubts: [], items: [] };

/** What stands above, with the hour of this line. */
const withHourOf = (line, above, isUnsure) => ({ ...above, read: withHour(above?.read ?? NOTHING, line.read, isUnsure) });

/** The day or the hour of one line, for every order that has none from above it. False when nobody could take it. */
function giveToAll(entries, { read }, isSure) {
  let isGiven = false;
  for (const entry of entries) {
    const before = entry.above?.read ?? NOTHING;
    if (read.pickDate && before.pickDate && read.pickDate !== before.pickDate) continue;
    let after = before;
    if (read.pickDate && !before.pickDate) after = { ...before, pickDate: read.pickDate, doubts: [...before.doubts, ...read.doubts.filter((doubt) => doubt === 'date')] };
    if (read.hasTime) after = withHour(after, read, (!isSure && Boolean(before.pickDate)) || (before.hasTime && before.pickMinute !== read.pickMinute));
    if (after === before) continue;
    entry.above = { ...entry.above, read: after };
    isGiven = true;
  }
  return isGiven;
}

const isContact = ({ read }) => Boolean(read.phone || read.address);

/**
 * A phone, a house or "lunas" on a line of its own between two orders: of the one above it, or of the one below? An empty line
 * tells, or how the rest of the list does it. Where nothing tells, a phone or a house makes both names unsure.
 */
function settleAsides(entries, loose, lines) {
  const at = new Map(lines.map((line, index) => [line, index]));
  const spans = entries.map((entry) => {
    const own = [...entry.lines, entry.nameLine].filter((line) => line && !line.isAside).map((line) => at.get(line));
    return { entry, from: Math.min(...own), to: Math.max(...own) };
  }).sort((a, b) => a.from - b.from);
  const isOther = (line) => isText(line) && !line.isAside;

  // What stands before the first order, between each two, and after the last, in parts with empty lines between them
  const borders = Array.from({ length: spans.length + 1 }, (_, index) => {
    const [above, below] = [spans[index - 1], spans[index]];
    let between = lines.slice(above ? above.to + 1 : 0, below ? below.from : lines.length);
    const others = between.flatMap((line, place) => (isOther(line) ? [place] : []));
    if (!above) between = between.slice((others.at(-1) ?? -1) + 1);
    else if (!below) between = between.slice(0, others[0]);
    else if (above.to >= below.from || others.length) between = [];
    const parts = [];
    between.forEach((line, index) => {
      if (!isText(line)) return;
      if (!index || !isText(between[index - 1])) parts.push({ lines: [], above, below, touchesAbove: Boolean(above) && !index, touchesBelow: false });
      parts.at(-1).lines.push(line);
      if (below && index === between.length - 1) parts.at(-1).touchesBelow = true;
    });
    return parts;
  });
  const inner = borders.slice(1, -1).flat();
  const top = borders[0].find((part) => part.touchesBelow);
  const isInside = spans.some(({ entry, from, to }) => entry.lines.some((line) => line.isAside && at.get(line) > from && at.get(line) < to));
  const isBelowEach = isInside || borders.at(-1).some((part) => part.touchesAbove) || inner.some((part) => part.touchesAbove && !part.touchesBelow);
  const isAboveEach = inner.some((part) => part.touchesBelow && !part.touchesAbove && part.lines.some(isContact));
  const allHave = (key) => borders.slice(0, -1).every((parts) => parts.some((part) => part.touchesBelow && part.lines.some(({ read }) => read[key])));
  const leads = !isBelowEach && (isAboveEach || (spans.length > 1 && (allHave('phone') || allHave('address'))));

  const move = (part, { entry }, isAhead) => {
    if (part.lines.every((line) => entry.lines.includes(line))) return;
    for (const list of [loose, ...entries.map((one) => one.lines)]) for (const line of part.lines) if (list.includes(line)) list.splice(list.indexOf(line), 1);
    entry.lines.splice(isAhead ? (entry.head ? 0 : 1) : entry.lines.length, 0, ...part.lines);
  };
  for (const part of inner) {
    if (part.touchesAbove !== part.touchesBelow) move(part, part.touchesAbove ? part.above : part.below, part.touchesBelow);
    else if (part.touchesAbove && leads) move(part, part.below, true);
    else if (part.touchesAbove) {
      move(part, part.above, false);
      if ((!isBelowEach || isAboveEach) && part.lines.some(isContact)) for (const { entry } of [part.above, part.below]) entry.isUnsure = true;
    }
  }
  for (const part of borders.at(-1)) if (part.touchesAbove) move(part, part.above, false);
  if (!top || !top.lines.some(isContact) || !top.lines.every((line) => loose.includes(line))) return;
  if (leads) move(top, top.below, true);
  else if (!isBelowEach && !top.below.entry.lines[0].hasFood && top.lines.at(-1).read.phone) top.below.entry.isUnsure = true; // hers, or the shop's own?
}

/** The same buyer under two menu titles asked for one order. */
function joinSections(orders) {
  const joined = [];
  for (const order of orders) {
    const before = order.section && joined.find((one) => one.section && one.section !== order.section && one.buyer && same(one.buyer, order.buyer) && one.pickDate === order.pickDate && one.pickMinute === order.pickMinute);
    if (!before) joined.push({ ...order });
    else Object.assign(before, { items: [...before.items, ...order.items], unread: [...before.unread, ...order.unread], phone: before.phone || order.phone, source: `${before.source}\n${order.source}` });
  }
  return joined.map(({ section, ...order }) => order);
}

const isMenuTitle = (line) => line.kind === 'plain' && !line.head && isOneMenu(line.read) && !line.hasFood && !line.read.pickDate;
const isDateLine = (line) => line.kind !== 'number' && Boolean(line.read.pickDate) && !line.hasFood;

/**
 * The date, the time and the menu a line gives to everything below it. "PO nastar", "Rabu 30 Des": a day does not end the menu
 * above it. isMenuUsed: orders stand under that menu already. When it was named for a day of its own, the next day may be
 * about other food, so it is asked.
 */
const titleOf = (line, before, isMenuUsed = false) => {
  const { read } = line;
  const isDay = Boolean(read.pickDate);
  const namesMenu = isOneMenu(read);
  const own = isDay && !read.hasTime && before?.read.hasTime ? withHour(read, before.read, Boolean(before.read.pickDate)) : read; // the hour of the day before counts here too?
  return {
    line: isDay ? line : before?.line,
    read: isDay ? own : (before?.read ?? { ...read, doubts: [] }),
    menu: namesMenu ? read.items[0].menuName : read.items.length ? undefined : before?.menu,
    choice: namesMenu ? (read.items.length === 1 && read.items[0].variantId ? read.items[0] : undefined) : before?.choice, // "PO Brownies keju"
    notOffered: namesMenu ? line.notOffered : before?.notOffered, // "Coklat:"
    isMenuOfDay: namesMenu ? isDay || Boolean(before?.read.pickDate) : before?.isMenuOfDay,
    isMenuUnsure: !namesMenu && Boolean(before?.isMenuUnsure || (isMenuUsed && before?.isMenuOfDay)),
  };
};

/** "nastar 2", "kastengel 1", and "Rina" below them. */
function namesLast(lines) {
  const entries = [];
  const loose = [];
  let above = null;
  let waiting = [];
  let closed = null;
  for (const line of lines) {
    if (!isText(line)) {
      if (line.kind === 'blank') closed = null;
      continue;
    }
    if (line.isSum) continue;
    if (line.isClosing) {
      loose.push(line);
      continue;
    }
    if (isHourLine(line) && !entries.length && !waiting.length) {
      above = withHourOf(line, above, false);
      if (line.read.unread.length || line.read.address) loose.push(line);
      continue;
    }
    const isFed = waiting.some((one) => one.hasFood);
    if (nameOnly(line) && (isFed || (entries.length && waiting.some((one) => one.read.unknown.length || isCountOnly(one))))) { // "lemper 2", "Dewi"
      closed = { lines: waiting, above, head: line.head, nameLine: line, isUnsure: !isFed };
      entries.push(closed);
      waiting = [];
    } else if (isDateLine(line) && !waiting.length) {
      if (closed) closed.lines.push(line);
      else above = titleOf(line, above);
    } else waiting.push(line);
  }
  if (entries.length < 2) return null;
  if (waiting.some((line) => line.hasFood)) entries.push({ lines: waiting, above });
  else loose.push(...waiting);
  settleAsides(entries, loose, lines);
  return { entries, loose };
}

/** Whole messages under each other, with an empty line between them. */
function paragraphs(text, given) {
  const blocks = text.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean).map((block) => ({ block, read: readOrder(block, given) }));
  const orders = blocks.filter(({ read }) => asksFood(read));
  const buyers = new Set(orders.filter(({ read }) => read.buyer && !read.doubts.includes('buyer')).map(({ read }) => read.buyer.toLowerCase()));
  if (orders.length < 2 || buyers.size < orders.length) return null;
  let above = null;
  const entries = [];
  const loose = [];
  for (const { block, read } of blocks) {
    if (asksFood(read)) entries.push({ lines: [{ raw: block, body: block }], above });
    else if (read.pickDate) above = { read };
    else if (read.hasTime && !entries.length && !read.phone) above = withHourOf({ read }, above, read.unread.length > 0);
    else loose.push({ body: block });
  }
  return { entries, loose };
}

/** "Rina 2" under "PO Brownies keju" are two with cheese; "Dewi almond 1" there is what she says. */
const withChoiceAbove = (item, { menuId, variantId, variantName, price }) =>
  (item.menuId === menuId && item.doubts.includes('variant') ? { ...item, variantId, variantName, price, doubts: item.doubts.filter((doubt) => doubt !== 'variant') } : item);

/** "Rina lemper 2" under the title "PO nastar": is the small word a part of her name, or other food? */
const isMixed = ({ words }) => words.length > 1 && /^\p{Lu}\p{Ll}/u.test(words[0]) && /^\p{Ll}/u.test(words.at(-1)) && !isHouse(words.at(-1)) && !list.parents.has(words[0].toLowerCase());

/**
 * What a buyer below the title of a menu asks for, with that menu said: "2" is "Nastar 2", and "1 + brownies 1" is "Nastar 1 +
 * brownies 1". Null when the line has it all. isAsked: the amount could also be the sum of what follows ("3, kastengel 1, brownies 2").
 */
function withTitle(text, { items, unknown }, menu) {
  if (!items.length) return { text: `${menu} ${text}`, isAsked: false };
  const count = COUNT_AHEAD.exec(text);
  if (!count) return null;
  const rest = text.slice(count[0].length);
  const isSum = [...items, ...unknown].reduce((sum, { units }) => sum + units, 0) === parseInt(count[1], 10);
  if (items.some(({ menuName }) => menuName === menu)) return isSum && !JOINS_ON.test(rest) ? null : { text, isAsked: true }; // "1 + nastar 1"
  const isBelow = /^\n/.test(text.slice(count[0].trimEnd().length).replace(/^ +/, ''));
  return { text: `${menu} ${count[1]} ${rest}`, isAsked: isSum && !JOINS_ON.test(rest) && (items.length + unknown.length > 1 || isBelow) };
}

function readEntry({ lines, above, head: after, isUnsure, isHourUnsure }, given) {
  const [first, ...rest] = lines;
  const head = after ?? first.head ?? first.tail;
  const isHers = (line) => head && line.tail && same(line.tail.name, head.name);
  const texts = after ? lines.map((line) => line.body) : [head ? head.body : first.body, ...rest.map((line) => (isHers(line) ? line.tail.body : line.body))];
  const options = {
    ...given,
    usualMinute: above?.read.pickMinute ?? given.usualMinute,
    pickDate: above?.read.pickDate ?? '',
    buyer: head?.name ?? '',
  };
  let order = readOrder(texts.join('\n'), options);
  const titled = above?.menu ? withTitle(texts.join('\n'), order, above.menu) : null;
  const askTitled = (doubt) => order.items.map((item) => (item.menuName === above.menu ? { ...item, doubts: [...new Set([doubt, ...item.doubts])] } : item));
  if (titled) {
    order = readOrder(titled.text, options);
    if (titled.isAsked) order = { ...order, items: askTitled('units') };
    if (above.choice) order = { ...order, items: order.items.map((item) => withChoiceAbove(item, above.choice)) };
    if (above.notOffered && order.items.some(({ doubts }) => doubts.includes('variant'))) order = { ...order, unread: [...order.unread, above.notOffered] };
    if (above.isMenuUnsure) order = { ...order, items: askTitled('menu') };
  } else if (!asksFood(order) && head && !head.isClosed && head.words.length > 1 && !isHouse(head.words[1]) && /^\d/.test(head.body)) {
    // "Dewi lidah kucing 2": no menu of hers, so only the first word is the name
    const { name, body } = shortened(head, 1, `${head.words.slice(1).join(' ')} ${head.body}`);
    order = readOrder([body, ...texts.slice(1)].join('\n'), { ...options, buyer: name });
  }
  const doubts = new Set(order.doubts);
  if (titled && head && isMixed(head)) doubts.add('buyer');
  if (head?.isUnsure || isUnsure || lines.some((line, index) => index > 0 && namesSomebody(line, given))) doubts.add('buyer');
  if (isHourUnsure) doubts.add('time');
  if (above?.read.doubts.includes('date') && order.pickDate === above.read.pickDate) doubts.add('date');
  if (above?.read.doubts.includes('time') && !order.hasTime) doubts.add('time');
  return { ...order, hasTime: order.hasTime || Boolean(above?.read.hasTime), doubts: [...doubts], source: lines.map((line) => line.raw.trim()).concat(after ? [after.name] : []).join('\n') };
}
