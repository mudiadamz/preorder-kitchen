// What one buyer asks for in a chat. It never guesses in silence: what is unsure is named in `doubts`, and words that were
// not understood come back in `unread`. The stamps of a WhatsApp export are for reading-list.js to take off first. Pure.
import { QUOTE, READ, mask, readWhen } from './chat-when.js';
import * as say from './chat-words.js';
import { hideHouses, isHouse, showHouses } from './house.js';
import { readRupiah } from './money.js';
import { choicesOf } from './variants.js';

const MOST = 999;
const p = say.patterns;

/**
 * options: { menus, now, usualMinute, buyer, pickDate }; the last two are what a list already knows (a name, the date above it).
 * Gives {
 *   buyer, phone, pickDate ('' when not said), pickMinute, hasTime (an hour was said), delivery, address,
 *   items: [{ menuId, menuName, variantId?, variantName?, units, price, doubts: ['menu', 'units', 'variant'] }],
 *   unknown: [{ name, units, maybe? }]   food that is not in her menu; maybe: the id of the one menu that begins with that word,
 *   unread: ['yang kemarin']     in the words of the chat,
 *   doubts: ['buyer', 'date', 'time'],
 * }
 */
export function readOrder(text, { menus, now, usualMinute = 960, buyer = '', pickDate = '' }) {
  const source = hideHouses(clean(text), menus);
  const known = catalogue(menus);
  const found = { phone: '', address: '' };

  let rest = takePhone(source, found);
  rest = takeAddress(rest, known, found);
  const when = readWhen(rest, { now, usualMinute });
  rest = when.rest;

  const tokens = tokenize(rest);
  const nodes = findNodes(tokens, known);
  const items = findItems(nodes, tokens);
  settleMoney(tokens, items);
  const unknown = findUnknown(tokens).map((one) => ({ ...one, ...menuBeginningWith(one.name, known) }));
  const name = buyer ? { name: buyer, doubt: false } : findBuyer(tokens);
  if (buyer) forgetName(tokens, hideHouses(buyer, menus));

  const has = (set) => tokens.some((token) => token.type === 'word' && set.has(token.key));
  return showHouses({
    buyer: name.name,
    phone: found.phone,
    pickDate: when.pickDate || pickDate,
    pickMinute: when.pickMinute ?? usualMinute,
    hasTime: when.pickMinute !== null,
    delivery: Boolean(found.address) || (has(say.deliver) && !has(say.collect)),
    address: found.address,
    items,
    unknown,
    unread: leftovers(tokens, source),
    doubts: [name.doubt && 'buyer', ...when.doubts].filter(Boolean),
  });
}

// ---- the text

/** The same length is not needed here, but from here on every step keeps it, so a quote can be cut from the source. */
const clean = (text) =>
  String(text ?? '')
    .replace(/½/g, '1/2')
    .normalize('NFKC')
    .replace(/[\u0001\u0002\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[*_~`]+/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ');

function takePhone(text, found) {
  return text.replace(/(^|[^\d\p{L}])((?:\+? ?62|0)[ -]?8\d(?:[ -]?\d){6,11})(?!\d)/gu, (whole, edge, digits, start) => {
    const number = phoneOf(digits, text.slice(start + whole.length));
    const sign = found.phone ? QUOTE : READ;
    found.phone ||= number.trim();
    return edge + sign.repeat(number.length) + digits.slice(number.length);
  });
}

/** "081234567890 5 nastar": the 5 is no part of the number. after: what follows the digits. */
function phoneOf(digits, after) {
  const parts = /^(.*\d)[ -]+(\d{1,3})$/.exec(digits);
  if (!parts) return digits;
  const length = parts[1].replace(/\D/g, '').replace(/^62/, '0').length;
  const isWhole = length >= 10 && (/\d{9}/.test(parts[1]) || parts[2].length === 1);
  return isWhole || (length >= 11 && /^ ?\p{L}/u.test(after)) ? parts[1] : digits;
}

/** From "alamat" or "Jl." to the end of the line, but not over a part that names a menu, a day or a time. */
function takeAddress(text, known, found) {
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])((?:${p.addressWord})\\s*:?\\s*\\S|(?:${p.street})[.\\s]\\s*[\\p{L}\\p{N}])[^\\n]*`, 'iu');
  const match = pattern.exec(text);
  if (!match) return text;
  const start = match.index + match[1].length;
  const stops = new RegExp(`(^|[^\\p{L}])(?:${p.pickUp}|${p.tomorrow}|${p.dayAfter}|${p.today}|${p.hourWord}|${say.weekdays.flat().filter((day) => day.length > 3).join('|')}|makasi|makasih|terima ?kasih|atas nama|a[./]n)(?!\\p{L})`, 'iu');
  const signs = new RegExp(`^\\s*\\p{L}+(?: \\p{L}+){0,2}[\\s:]*${READ}`, 'u'); // a name and a phone number
  const line = text.slice(start, match.index + match[0].length);
  const place = placeOnly(line, known);
  let end = start + place;
  if (!place) {
    for (const [part] of line.matchAll(/.*?(?:[,;]|\p{L}{4,}\.(?= )|\d\.(?= )|$)/giu)) {
      if (!part) break;
      if (end > start && (stops.test(part) || signs.test(part) || namesMenu(part, known))) break;
      const food = end > start ? -1 : foodIn(part, known);
      end += food < 0 ? part.length : food;
      if (food >= 0) break;
    }
  }
  const words = text.slice(start, end);
  found.address = words.replaceAll(READ, '').replace(new RegExp(`^(?:${p.addressWord})\\s*:?\\s*`, 'i'), '').replace(/[\s,;.]+$/, '').replace(/^([^(]*)\)$/, '$1');
  return text.slice(0, start) + READ.repeat(words.length) + text.slice(end);
}

const PLACE = new RegExp(`^(?:(?:rt|rw|blok|no|nomor)[.\\s]*(?:[a-z]{1,2}[\\s/-]?\\d{1,3}|\\d{1,3}(?:\\s?/\\s?\\d{1,3})?|[a-z]{0,2}[\ua000-\ua00b]+[a-z]?|[a-z])(?![\\p{L}\\p{N}])[\\s,/]*)+`, 'iu');
const isStreet = new RegExp(`^(?:${p.street})(?!\\p{L})`, 'iu');

/** "RT 5 nastar 1", "blok B5 lidah kucing 2": how much of the line is the place, when an order follows it; 0 when none does. */
function placeOnly(line, known) {
  const place = PLACE.exec(line)?.[0] ?? '';
  const [after] = /^[^,;]*/.exec(line.slice(place.length));
  return place && !isStreet.test(after) && (/\d/.test(after) || namesMenu(after, known)) ? place.length : 0;
}

/** Where the order begins in "Jl. Mawar 5 nastar 2" or "gang Melati 2 nastar"; -1 when it is all address. */
function foodIn(part, known) {
  const tokens = tokenize(part);
  const nodes = findNodes(tokens, known);
  const at = nodes.findIndex(({ type }) => type === 'menu');
  if (at < 0) return -1;
  const [before, food, after] = [nodes[at - 1], nodes[at], nodes[at + 1]];
  const head = /^\p{L}+[\s.:]*/u.exec(part)[0].length; // "Jl."
  const says = (index) => /[\p{L}\p{N}]/u.test(part.slice(head, tokens[index].start));
  if (!says(food.first) || (food.doubt && !/[\d\ua000-\ua00b]/.test(part.slice(0, tokens[food.first].start)))) return -1; // "Jl. Putri"
  const isCounted = after?.type === 'amount' && after.first === food.last + 1;
  const countsIt = before?.type === 'amount' && before.last === food.first - 1 && !isCounted && says(before.first);
  return tokens[countsIt ? before.first : food.first].start;
}

// ---- tokens: { type: word | number | size | money | hard | soft | quote, key, value, start, end, used }

const PIECES = new RegExp(
  [
    '(?<read>\u0001+)',
    '(?<quote>\u0002+|https?://\\S+|\\S+@\\S+\\.\\S+)',
    `(?<money>(?:rp\\.?\\s*)\\d[\\d.,]*\\d?(?:\\s*(?:k|${p.thousands}|${p.millions})(?!\\p{L}))?|\\d+(?:[.,]\\d+)?(?:k|\\s*(?:${p.thousands}|${p.millions}))(?!\\p{L})|\\d{1,3}(?:\\.\\d{3})+(?!\\d)|\\d{4,})`,
    `(?<size>\\d+(?:[.,]\\d+)?\\s?(?:${[...Object.keys(say.grams), ...say.otherSizes].join('|')})(?![\\p{L}\\p{N}]))`,
    '(?<half>1/2)',
    '(?<range>\\d{1,3}\\s?[-–]\\s?\\d{1,3}(?![\\d.,]))',
    '(?<number>\\d+(?:[.,]\\d+)?)',
    '(?<mark>a[./]\\s?n\\.?(?!\\p{L}))',
    "(?<word>\\p{L}+(?:['’]\\p{L}+)*)",
    '(?<hard>[\\n,;+&!?.])',
    '(?<soft>[:=()/|–-])',
  ].join('|'),
  'giu',
);

const squash = (word) => word.toLowerCase().replace(/’/g, "'").replace(/(.)\1+/gu, '$1');
const vocabulary = (set) => new Set([...set].map(squash));
const fillers = vocabulary(say.filler);
const joins = vocabulary(say.joins);
const strangers = vocabulary(say.notNames);
const greetings = vocabulary(say.greetings);
const kept = vocabulary(say.keptTitles);
const dropped = vocabulary(say.droppedTitles);
const isTitle = (token) => token?.type === 'word' && (kept.has(squash(token.key)) || dropped.has(squash(token.key)));

function tokenize(text) {
  const tokens = [];
  for (const match of text.matchAll(PIECES)) {
    const [type] = Object.entries(match.groups).find(([, value]) => value !== undefined);
    const token = { type, key: match[0].toLowerCase(), text: match[0], isCapital: /^\p{Lu}/u.test(match[0]), start: match.index, end: match.index + match[0].length, used: false };
    if (type === 'read') Object.assign(token, { type: 'soft', isGap: true });
    if (type === 'half') Object.assign(token, { type: 'number', value: 0.5 });
    if (type === 'range') Object.assign(token, { type: 'number', value: Math.max(...match[0].split(/[-–]/).map(Number)), doubt: true });
    if (type === 'number') token.value = Number(match[0].replace(',', '.'));
    if (type === 'mark') Object.assign(token, { type: 'word', key: 'an' });
    if (type === 'size') token.key = sizeKey(match[0]);
    if (type === 'money') token.value = readRupiah(match[0].replace(/\s*ribuan/i, 'rb').replace(/[.,]+$/, ''));
    if (type === 'word' && joins.has(squash(token.key))) token.joins = true;
    if (token.type === 'hard' || token.type === 'soft') token.used = true;
    tokens.push(token);
  }
  // "1. Rina": the number of a line. "masing2": a word said twice.
  tokens.forEach((token, index) => {
    if (token.type !== 'number') return;
    const [before, after] = [tokens[index - 1], tokens[index + 1]];
    const opens = !before || (before.type === 'hard' && text.slice(before.end - 1, token.start).includes('\n'));
    const closed = after && after.start === token.end && (after.key === '.' || (after.key === ')' && text[token.start - 1] !== '('));
    const twice = token.value === 2 && before?.type === 'word' && before.end === token.start && ['masing', 'sama', 'kira', 'hati'].includes(before.key);
    const outer = tokens[index - 2]; // "(1) nastar 2"
    const isBracketed = before?.key === '(' && before.end === token.start && after?.key === ')' && (!outer || (outer.type === 'hard' && text.slice(outer.end - 1, before.start).includes('\n')))
      && tokens[index + 2] && !text.slice(after.end, tokens[index + 2].start + 1).includes('\n');
    if ((opens && closed) || isBracketed || twice) Object.assign(token, { type: 'soft', used: true });
  });
  return tokens;
}

function sizeKey(text) {
  const [, number, unit] = /([\d.,]+)\s*(\p{L}+)/u.exec(text.toLowerCase());
  const amount = Number(number.replace(',', '.'));
  return say.grams[unit] ? `${amount * say.grams[unit]}g` : `${amount}${unit}`;
}

const isBreak = (token) => !token || token.type === 'hard' || Boolean(token.joins);
const isFiller = (token) => token.type === 'word' && fillers.has(squash(token.key));

// ---- menus and their variants

function catalogue(menus) {
  const names = [];
  for (const menu of menus) {
    if (menu.hidden) continue;
    for (const name of [menu.name, ...(menu.shortNames ?? [])]) names.push({ keys: keysOf(name), menu });
    for (const variant of choicesOf(menu)) {
      for (const name of [variant.name, ...(variant.shortNames ?? [])]) names.push({ keys: keysOf(name), menu, variant });
    }
  }
  return { names: names.filter(({ keys }) => keys.length).sort((a, b) => Number(Boolean(a.variant)) - Number(Boolean(b.variant)) || b.keys.length - a.keys.length) };
}

const keysOf = (name) => tokenize(clean(name)).filter((token) => ['word', 'number', 'size'].includes(token.type)).map((token) => token.key);
const namesMenu = (text, known) => findNodes(tokenize(text), known).some((node) => node.type === 'menu');

const sameWord = (said, key) => said === key || said === `${key}nya` || (said.length > 3 && squash(said) === squash(key));

/** How many tokens from here say this name; 0 when they do not. */
function saysName(tokens, index, keys) {
  if (keys.length > 1 && tokens[index].type === 'word' && sameWord(tokens[index].key, keys.join(''))) return 1; // "putrisalju"
  let at = index;
  for (const [step, key] of keys.entries()) {
    while (step && tokens[at]?.type === 'soft' && !tokens[at].isGap) at++;
    const token = tokens[at];
    if (!token || token.menuUsed || !['word', 'number', 'size'].includes(token.type) || !sameWord(token.key, key)) return 0;
    at++;
  }
  return at - index;
}

const isPlainWord = (word) => [say.units, say.orderVerbs, say.deliver, say.collect, say.notFood, say.replaces, say.callsOff].some((set) => set.has(word));

/** One wrong letter in a word of five, two in a word of eight: "kastangel". Only when one menu is meant. */
function misspelled(token, known) {
  const word = token.key.replace(/nya$/, '');
  if (token.type !== 'word' || word.length < 5 || isFiller(token) || isTitle(token) || strangers.has(squash(word)) || isPlainWord(word)) return null;
  const near = known.names.filter(({ keys, variant }) => {
    if (variant || keys.length > 1 || keys[0][0] !== word[0] || keys[0].length < 5) return false;
    return distance(word, keys[0]) <= (Math.min(word.length, keys[0].length) >= 8 ? 2 : 1);
  });
  return new Set(near.map(({ menu }) => menu.id)).size === 1 ? near[0].menu : null;
}

/** "lapis" with Lapis legit in the menu: { maybe: its id }, for her to confirm. Nothing when several menus begin like that. */
function menuBeginningWith(name, known) {
  const said = keysOf(name);
  if (said.length !== 1) return {};
  const ids = new Set(known.names.filter(({ keys, menu, variant }) => !variant && keys.length > 1 && keys.join() === keysOf(menu.name).join() && sameWord(said[0], keys[0])).map(({ menu }) => menu.id));
  return ids.size === 1 ? { maybe: [...ids][0] } : {};
}

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  let above = row;
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], above[j - 2] + 1);
    }
    [above, row] = [row, next];
  }
  return row[b.length];
}

// ---- nodes: the menus, variants and amounts of a chat, in order: { type, first, last, segment, ... }

function findNodes(tokens, known) {
  const nodes = [];
  let segment = 0;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (isBreak(token)) segment++;
    let best = null;
    if (['word', 'number', 'size'].includes(token.type)) {
      for (const name of known.names) {
        const length = saysName(tokens, index, name.keys);
        if (!length || (best && (best.length > length || Boolean(best.variant) !== Boolean(name.variant)))) continue;
        if (best && best.length === length && !name.variant) best.isShared ||= best.menu !== name.menu;
        else if (best && best.length === length) best.choices.push(name);
        else best = { ...name, length, choices: [name] };
      }
    }
    // A bare number is a variant only by its unit: "250" is an amount until "gr" stands behind it.
    if (best && best.variant && token.type === 'number') best = null;
    if (best) {
      nodes.push({ type: best.variant ? 'variant' : 'menu', menu: best.menu, doubt: Boolean(best.isShared), choices: best.choices, first: index, last: index + best.length - 1, segment });
      index += best.length - 1;
      continue;
    }
    const amount = amountAt(tokens, index);
    if (amount) {
      nodes.push({ type: 'amount', ...amount, first: index, last: index + amount.length - 1, segment });
      index += amount.length - 1;
      continue;
    }
    const menu = misspelled(token, known);
    if (menu) nodes.push({ type: 'menu', menu, doubt: true, first: index, last: index, segment });
  }
  return nodes;
}

/** "2", "dua belas", "2 toples", "setengah lusin", "selusin", "setoples", "x2" */
function amountAt(tokens, index) {
  const { type, key } = tokens[index];
  let at = index;
  let value = null;
  let doubt = false;
  if (say.times.has(key) && tokens[index + 1]?.type === 'number') {
    const amount = amountAt(tokens, index + 1); // "x2"
    return amount && { ...amount, length: amount.length + 1 };
  }
  if (type === 'number') {
    let before = index - 1;
    while (tokens[before]?.key === ':' || tokens[before]?.key === '.') before--;
    if (tokens[before]?.type === 'word' && say.describesNumber.has(tokens[before].key)) return null;
    ({ value, doubt = false } = tokens[at++]);
  } else if (type === 'word' && say.halfWords.has(key)) {
    value = 0.5;
    at++;
  } else if (type === 'word') {
    const one = key.startsWith(say.oneOf) ? key.slice(say.oneOf.length) : '';
    if (one in say.bundles) return { units: say.bundles[one], doubt: false, length: 1, hasUnit: true };
    if (say.units.has(one)) return { units: 1, doubt: false, length: 1, hasUnit: true };
    [value, at] = numberWords(tokens, index);
  }
  if (value === null) return null;
  const word = (token) => (token?.type === 'word' ? token.key.replace(/(.{3,})nya$/, '$1') : '');
  if (say.times.has(word(tokens[at]))) at++;
  let hasUnit = false;
  if (word(tokens[at]) in say.bundles) {
    value *= say.bundles[word(tokens[at++])];
    hasUnit = true;
  }
  if (say.notFood.has(word(tokens[at]))) return null;
  // "2 pak nastar" is a pack, "2, Pak Budi" is not
  if (say.units.has(word(tokens[at]))) {
    at++;
    hasUnit = true;
  }
  if (!Number.isInteger(value) || value < 1 || value > MOST) return null;
  return { units: value, doubt, length: at - index, hasUnit };
}

function numberWords(tokens, index) {
  let total = 0;
  let digit = 0;
  let at = index;
  for (; tokens[at]?.type === 'word'; at++) {
    const { key } = tokens[at];
    if (key in say.digits && !digit) digit = say.digits[key];
    else if (key === say.teen && digit) [total, digit] = [total + digit + 10, 0];
    else if (key === say.tens && digit) [total, digit] = [total + digit * 10, 0];
    else if (key in say.wholeNumbers && !digit) total += say.wholeNumbers[key];
    else if (key in say.hundreds && at === index) total += say.hundreds[key];
    else break;
  }
  return at === index ? [null, index] : [total + digit, at];
}

// ---- which amount belongs to which menu

function findItems(nodes, tokens) {
  const items = [];
  let last = null; // the menu a later "almond 1" is about
  const segments = new Map();
  for (const node of nodes) segments.set(node.segment, [...(segments.get(node.segment) ?? []), node]);
  const use = (...list) => list.forEach((node) => { for (let at = node.first; at <= node.last; at++) tokens[at].used = true; });
  const wordsOf = (segment) => {
    const from = lastBreak(tokens, segment[0].first);
    let to = segment.at(-1).last + 1;
    while (to < tokens.length && !isBreak(tokens[to])) to++;
    return tokens.slice(Math.max(0, from), to);
  };
  const add = (menu, choice, amount, from) => {
    const item = { menu, variant: choice?.variant, units: amount?.units ?? 1, doubts: new Set(), hasAmount: Boolean(amount), from };
    if (!amount || amount.doubt) item.doubts.add('units');
    if (choicesOf(menu).length && !choice) item.doubts.add('variant');
    items.push(item);
    return item;
  };

  let eachWaits = false;
  const all = [...segments.values()];
  for (const [place, segment] of all.entries()) {
    const said = wordsOf(segment);
    const saidWord = (set) => said.some((token) => token.type === 'word' && set.has(token.key));
    const menusHere = segment.filter((node) => node.type === 'menu');
    const isDenied = (node) => tokens[node.first - 1]?.key === say.notThis;
    for (const node of segment) if (node.type === 'amount' && isDenied(node)) use(node, { first: node.first - 1, last: node.first - 1 });
    let amounts = segment.filter((node) => node.type === 'amount' && !isDenied(node));
    // "Bu Ani 2 nastar 3": every menu has its amount right behind it, so the number before them is about something else
    const behind = menusHere.map((node) => amounts.find((amount) => amount.first > node.last && tokens.slice(node.last + 1, amount.first).every(({ type }) => type === 'soft')));
    if (menusHere.length && behind.every(Boolean) && amounts.length > menusHere.length && amounts[0].first < menusHere[0].first && !amounts[0].hasUnit) {
      if (behind[0].hasUnit) use(amounts[0]); // "1 nastar 2 toples"
      amounts = amounts.slice(1).map((amount) => ({ ...amount, doubt: true }));
    }
    const subject = menusHere[0]?.menu ?? last;
    const variants = segment.filter((node) => node.type === 'variant' && (menusHere.length ? menusHere.some(({ menu }) => choiceOf(node, menu)) : last && choiceOf(node, last)));

    // "kastengelnya nggak jadi": it goes, and the words are shown, so that she sees why
    const no = said.findIndex((token) => token.type === 'word' && say.nots.has(token.key));
    const calledOff = saidWord(say.callsOff) || (no >= 0 && say.goesOn.has(said[no + 1]?.key)) || (menusHere.length > 0 && isDenied(menusHere[0]));
    if (menusHere.length && calledOff) {
      for (const { menu } of menusHere) for (let at = items.length - 1; at >= 0; at--) if (items[at].menu === menu) items.splice(at, 1);
      for (const token of said) token.calledOff = true;
      continue;
    }

    // "masing-masing 2"
    if (amounts.length && (saidWord(say.each) || eachWaits)) {
      const addEach = (menu, from) => {
        const choices = variants.map((one) => choiceOf(one, menu)).filter(Boolean); // "brownies keju almond masing-masing 2"
        for (const choice of choices.length ? choices : [null]) add(menu, choice, null, from).doubts.delete('units');
      };
      menusHere.forEach((node) => { use(node); addEach(node.menu, node.first); });
      if (!menusHere.length && variants.length) addEach(last, variants[0].first); // "brownies keju, almond masing-masing 2"
      const waiting = items.filter((item) => !item.hasAmount);
      if (waiting.length) {
        for (const item of waiting) {
          Object.assign(item, { units: amounts[0].units, hasAmount: true });
          item.doubts.delete('units');
        }
        use(amounts[0], ...variants);
        for (const token of said) if (token.type === 'word' && say.each.has(token.key)) token.used = true;
        last = menusHere.at(-1)?.menu ?? last;
        eachWaits = false;
        continue;
      }
    }
    eachWaits = saidWord(say.each) && !amounts.length;

    const sums = saidWord(say.adds) || said[0]?.key === '+';
    const sets = !sums && saidWord(say.replaces);
    const start = items.length;
    const swapAt = sums || saidWord(say.also) ? -1 : swapIn(segment, tokens);

    // One menu, several variants: "brownies 4: keju 2, almond 1", "keju 2 almond 1"
    if (menusHere.length <= 1 && variants.length && (variants.length > 1 || !menusHere.length)) {
      const choices = variants.map((node) => choiceOf(node, subject));
      const total = amounts.length === variants.length + 1 ? amounts[0] : null;
      const own = total ? amounts.slice(1) : amounts;
      if (own.length === variants.length || !amounts.length || !menusHere.length) {
        const parent = !menusHere.length && items.filter((item) => item.menu === subject && !item.variant && !(item.closesAt < variants[0].first)).at(-1);
        // "brownies 2, keju": both of them; but "brownies 4, keju, almond, polos" is a mix
        const goesOn = all[place + 1]?.some(({ type }) => type === 'variant') && !all[place + 1].some(({ type }) => type === 'menu');
        if (parent && !parent.isSplit && variants.length === 1 && !amounts.length && !goesOn) {
          parent.variant = choices[0].variant;
          parent.doubts.delete('variant');
          use(...variants);
          continue;
        }
        choices.forEach((choice, index) => add(subject, choice, own[index], variants[index].first));
        const sum = items.slice(start).reduce((all, item) => all + item.units, 0);
        const whole = total?.units ?? (parent && !parent.isSplit && parent.hasAmount ? parent.units : null);
        if (parent) {
          parent.left = (parent.left ?? parent.units) - sum;
          parent.isSplit = true;
        } else if (whole !== null && whole !== sum) items.slice(start).forEach((item) => item.doubts.add('units'));
        use(...menusHere, ...variants, ...amounts.slice(0, (total ? 1 : 0) + variants.length));
        last = subject;
        merge(items, start, { sums, sets, swapAt });
        continue;
      }
    }

    // "brownies 4: keju 2", and maybe more of the four after the comma
    if (menusHere.length === 1 && variants.length === 1 && amounts.length === 2 && menusHere[0].first < amounts[0].first && amounts[0].first < variants[0].first && variants[0].first < amounts[1].first) {
      const parent = add(subject, null, amounts[0], menusHere[0].first);
      const child = add(subject, choiceOf(variants[0], subject), amounts[1], variants[0].first);
      Object.assign(parent, { isSplit: true, left: parent.units - child.units });
      use(menusHere[0], variants[0], ...amounts);
      last = subject;
      merge(items, start, { sums, sets, swapAt });
      continue;
    }

    // "brownies 3 (2 keju, 1 almond)": the number before the bracket is all of them, what is inside are its parts
    if (menusHere.length === 1 && variants.length === 1 && amounts.length === 2 && !amounts[0].doubt && menusHere[0].last < amounts[0].first && amounts[1].last < variants[0].first
      && tokens.slice(amounts[0].last + 1, amounts[1].first).some(({ key }) => key === '(')) {
      const closing = tokens.findIndex(({ key }, index) => index > amounts[1].last && key === ')');
      const parent = add(subject, null, amounts[0], menusHere[0].first);
      const child = add(subject, choiceOf(variants[0], subject), amounts[1], variants[0].first);
      Object.assign(parent, { isSplit: true, left: parent.units - child.units, closesAt: closing < 0 ? Infinity : closing });
      use(menusHere[0], variants[0], ...amounts);
      last = subject;
      merge(items, start, { sums, sets, swapAt });
      continue;
    }

    // Everything else: each amount goes to the menu it stands next to.
    const groups = menusHere.map((node) => ({ node, choice: null, amount: null }));
    for (const node of variants) {
      const before = groups.filter((group) => group.node.first < node.first && !group.choice && choiceOf(node, group.node.menu)).at(-1);
      const group = before ?? groups.find((one) => one.node.first > node.first && !one.choice && choiceOf(node, one.node.menu));
      if (!group) continue;
      group.choice = choiceOf(node, group.node.menu);
      group.variantNode = node;
      use(node);
    }
    const isNear = (a, b) => {
      const [from, to] = a.last < b.first ? [a.last + 1, b.first] : [b.last + 1, a.first];
      return tokens.slice(from, to).every((token) => token.used || token.type === 'soft' || token.type === 'size' || token.type === 'money' || isFiller(token) || say.replaces.has(token.key) || say.adds.has(token.key));
    };
    const amountFirst = groups.length && amounts.length && amounts[0].first < groups[0].node.first && isNear(amounts[0], groups[0].node);
    const sides = amountFirst ? ['after', 'before'] : ['before', 'after'];
    const free = new Set(amounts);
    for (const near of [true, false]) {
      for (const amount of free) {
        for (const side of sides) {
          const open = groups.filter((group) => !group.amount && (side === 'before' ? group.node.last < amount.first : group.node.first > amount.last));
          const group = side === 'before' ? open.at(-1) : open[0];
          if (!group || (near && !isNear(group.node, amount)) || (!near && side === 'after')) continue;
          group.amount = near ? amount : { ...amount, doubt: true };
          use(amount);
          free.delete(amount);
          break;
        }
      }
    }
    // "1 nastar 2 toples": the one with a unit
    for (const amount of free) {
      const group = groups.find((one) => one.amount && isNear(one.node, amount));
      if (!group) continue;
      const isNewer = sets && amount.first > group.amount.first; // "nastar 3 eh 5"
      group.amount = { ...(isNewer || (amount.hasUnit && !group.amount.hasUnit) ? amount : group.amount), doubt: true };
      use(amount);
      free.delete(amount);
    }
    for (const { node, choice, amount } of groups) {
      use(node);
      const item = add(node.menu, choice, amount, node.first);
      if (node.doubt) item.doubts.add('menu');
      last = node.menu;
    }
    // "nastar, 2 toples", "nastarnya masih ada? mau 4": an amount alone goes to the menu before it that has none
    const waiting = items.at(-1);
    if (!groups.length && amounts.length === 1 && waiting && !waiting.hasAmount && said.every((token) => token.used || isBreak(token) || isFiller(token) || say.orderVerbs.has(token.key) || isInside(token, tokens, amounts[0]))) {
      Object.assign(waiting, { units: amounts[0].units, hasAmount: true });
      waiting.doubts.delete('units');
      if (amounts[0].doubt) waiting.doubts.add('units');
      use(amounts[0]);
    } else if (!groups.length && amounts.length === 1 && items.length && (sets || sums || saidWord(say.justThat)) && said.every((token) =>
      token.used || isBreak(token) || isFiller(token) || isPolite(token) || say.replaces.has(token.key) || say.sorry.has(token.key) || isInside(token, tokens, amounts[0]))) {
      // "eh jadi 5 deh", "tambah 1 lagi": of one item it is the new amount, of several nobody knows which
      items.forEach((item) => item.doubts.add('units'));
      if (items.length === 1 && !items[0].isSplit) {
        items[0].units = sums ? items[0].units + amounts[0].units : amounts[0].units;
        for (const token of said) token.used = true;
      }
    }
    if (sums || sets) for (const token of said) if (token.type === 'word' && (say.adds.has(token.key) || say.replaces.has(token.key)) && groups.length) token.used = true;
    merge(items, start, { sums, sets, swapAt });
  }

  const listed = items.flatMap((item) => {
    if (!item.isSplit) return [item];
    if (item.left === 0 || !item.hasAmount) return [];
    if (item.left > 0) return [{ ...item, units: item.left }];
    items.filter((other) => other.menu === item.menu && other.variant).forEach((other) => other.doubts.add('units'));
    return [];
  });
  return listed.map(({ menu, variant, units, doubts }) => ({
    menuId: menu.id,
    menuName: menu.name,
    ...(variant && { variantId: variant.id, variantName: variant.name }),
    units: Math.min(units, MOST),
    price: variant?.price || menu.price || 0,
    doubts: ['menu', 'units', 'variant'].filter((doubt) => doubts.has(doubt)),
  }));
}

const choiceOf = (node, menu) => node.choices?.find((choice) => choice.menu === menu);
const isInside = (token, tokens, node) => tokens.indexOf(token) >= node.first && tokens.indexOf(token) <= node.last;

function lastBreak(tokens, before) {
  let at = before - 1;
  while (at >= 0 && !isBreak(tokens[at])) at--;
  return at;
}

/** Where "ganti" stands in "nastar 3 diganti kastengel 3", when other food comes right behind it; -1 when none does ("jadi 3"). */
function swapIn(segment, tokens) {
  const from = lastBreak(tokens, segment[0].first) + 1;
  for (let at = segment.at(-1).first - 1; at >= from; at--) {
    if (tokens[at].type !== 'word' || !say.replaces.has(tokens[at].key)) continue;
    const [next, after, third] = segment.filter((node) => node.first > at);
    return next.type !== 'amount' || (after && after.type !== 'amount' && third?.type !== 'amount') ? at : -1;
  }
  return -1;
}

const isSameFood = (a, b) => a.menu === b.menu && a.variant === b.variant;

/** "nastar 3, ganti kastengel 3": in place of the nastar, or beside it? Nobody can tell, so both are unsure. */
function doubtSwap(items, start, swapAt) {
  const [earlier, here] = [items.slice(0, start), items.slice(start)];
  const fresh = here.filter(({ from }) => from > swapAt);
  const replaced = here.filter(({ from }) => from < swapAt);
  if (!fresh.length || fresh.some((item) => earlier.some((other) => isSameFood(item, other)))) return;
  const older = replaced.length ? [...replaced, ...earlier.filter((item) => replaced.some((other) => isSameFood(item, other)))] : earlier;
  if (older.length) for (const item of [...older, ...fresh]) item.doubts.add('units');
}

/** A menu said again: "tambah 1 nastar" is one more, "nastarnya jadi 3" is three, and just "nastar 1" once more is unsure. */
function merge(items, start, { sums, sets, swapAt }) {
  if (swapAt >= 0) doubtSwap(items, start, swapAt);
  for (const item of items.splice(start)) {
    const before = items.find((other) => other.menu === item.menu && other.variant === item.variant && !other.isSplit);
    if (!before) items.push(item);
    else if (sets && item.hasAmount) Object.assign(before, { units: item.units, hasAmount: true, doubts: item.doubts });
    else if (item.hasAmount) {
      before.units = before.hasAmount ? before.units + item.units : item.units;
      if (before.hasAmount && !sums) before.doubts.add('units');
      if (!before.hasAmount) before.doubts.delete('units');
      before.hasAmount = true;
    }
  }
}

/** A price that agrees with her menu is understood. Any other money, a down payment above all, is quoted. */
function settleMoney(tokens, items) {
  const agreed = new Set(items.flatMap(({ price, units }) => [price, price * units]));
  agreed.add(items.reduce((sum, { price, units }) => sum + price * units, 0));
  agreed.delete(0);
  tokens.forEach((token, index) => {
    if (token.type !== 'money' || !agreed.has(token.value)) return;
    const paid = tokens.slice(Math.max(0, index - 3), index).some(({ key }) => ['dp', 'tf', 'transfer', 'bayar', 'lunas'].includes(key));
    if (!paid) token.used = true;
  });
}

// ---- what is left: other food, the name, the rest

/** Runs of words that nothing has used, without the filler around them. */
function runsOf(tokens) {
  const runs = [];
  let run = [];
  const isFiller = (token) => !token.calledOff && token.type === 'word' && fillers.has(squash(token.key));
  const close = () => {
    while (run.length && isFiller(tokens[run[0]]) && !(say.keepsNext.has(tokens[run[0]].key) && run.length > 1 && !isFiller(tokens[run[1]]))) run.shift();
    while (run.length && isFiller(tokens[run.at(-1)]) && !say.nots.has(tokens[run.at(-2)]?.key)) run.pop(); // "gak jadi" stays whole
    if (run.length) runs.push(run);
    run = [];
  };
  tokens.forEach((token, index) => {
    if (isBreak(token) || token.type === 'soft' || token.used) close();
    else run.push(index);
  });
  close();
  return runs;
}

const isPolite = (token) => token.type === 'word' && (isTitle(token) || greetings.has(squash(token.key)) || say.orderVerbs.has(token.key) || say.deliver.has(token.key) || say.collect.has(token.key));

/** "lidah kucing 2 toples", "2 lidah kucing" */
function findUnknown(tokens) {
  const unknown = [];
  for (const run of runsOf(tokens)) {
    const start = run.findIndex((index) => !isPolite(tokens[index]) && !isFiller(tokens[index]));
    if (start < 0) continue;
    const list = run.slice(start);
    if (list.some((index) => tokens[index].calledOff || tokens[index].type === 'quote' || tokens[index].type === 'money')) continue;
    const at = list.findIndex((index) => amountAt(tokens, index));
    if (at < 0) continue;
    const amount = amountAt(tokens, list[at]);
    const names = list.filter((index) => index < list[at] || index >= list[at] + amount.length);
    const words = names.filter((index) => tokens[index].type === 'word' && !isFiller(tokens[index]));
    if (!words.length || words.length > 4 || words.every((index) => greetings.has(squash(tokens[index].key))) || !(at === 0 || list[at] + amount.length > list.at(-1)) || words.some((index) => say.nots.has(tokens[index].key) || say.notFood.has(tokens[index].key) || say.describesNumber.has(tokens[index].key) || ['dp', 'tf'].includes(tokens[index].key))) continue;
    unknown.push({ name: names.map((index) => tokens[index].text).join(' '), units: amount.units });
    for (const index of list) tokens[index].used = true;
  }
  return unknown;
}

const couldBeName = (token) => token?.type === 'word' && !token.used && !token.joins && token.key.length > 1 && !isFiller(token) && !isPolite(token)
  && !strangers.has(squash(token.key)) && !say.units.has(token.key) && !say.notFood.has(token.key) && !say.callsOff.has(token.key) && !say.replaces.has(token.key);

/** { title, words } of a name that starts here, or null. */
function nameAt(tokens, index) {
  const title = isTitle(tokens[index]) && couldBeName(tokens[index + 1]) ? tokens[index] : null;
  if (!title && isHouse(tokens[index]?.key)) return null; // a house alone is nobody
  const list = [];
  for (let at = title ? index + 1 : index; list.length < 4 && couldBeName(tokens[at]); at++) list.push(tokens[at]);
  return list.length && list.length <= 3 ? { title, list, first: index, next: index + list.length + (title ? 1 : 0) } : null;
}

function findBuyer(tokens) {
  const take = ({ title, list }, doubt) => {
    for (const token of [title, ...list]) if (token) token.used = true;
    const words = [title && kept.has(squash(title.key)) && title, ...list].filter(Boolean);
    return { name: words.map(({ text }) => text[0].toUpperCase() + text.slice(1)).join(' '), doubt };
  };
  // "nastar 2 a.n Tuti", "kastengel 1 a.n Rina": two people behind their own food. Whose it all is, only the seller knows.
  const isFood = (token) => token.used && token.type !== 'hard' && token.type !== 'soft';
  const areMany = (names) => {
    const own = names.filter(({ first }, index) => tokens.slice(names[index - 1]?.next ?? 0, first).some(isFood));
    return new Set(own.map(({ list }) => list.map(({ key }) => key).join(' '))).size > 1;
  };
  const skipSoft = (index) => {
    let at = index;
    while (tokens[at]?.type === 'soft' && !tokens[at].isGap) at++;
    return at;
  };

  const outright = tokens.flatMap((token, index) => (token.type === 'word' && say.nameMarks.has(token.key) ? [nameAt(tokens, skipSoft(index + 1))] : [])).filter(Boolean);
  if (areMany(outright)) return { name: '', doubt: false };

  // "atas nama Rina", "saya Rina"
  for (const [index, token] of tokens.entries()) {
    if (token.type !== 'word') continue;
    const strong = say.nameMarks.has(token.key);
    if (!strong && !say.softNameMarks.has(token.key)) continue;
    const name = nameAt(tokens, skipSoft(index + 1));
    if (name && (strong || name.title || name.list.every((one) => one.isCapital))) return take(name, false);
  }

  const firstUsed = tokens.findIndex((token) => token.used && token.type !== 'hard' && token.type !== 'soft');
  const names = [];
  for (let index = 0; index < tokens.length; index++) {
    const name = nameAt(tokens, index);
    if (!name) continue;
    index = name.next - 1;
    const before = tokens[name.first - 1];
    const next = tokens[name.next];
    if (!(isBreak(before) || before.type === 'soft' || (isPolite(before) && !say.deliver.has(before.key)))) continue;
    const greeted = tokens.slice(0, name.first).some((token, at, all) => token.type === 'word' && greetings.has(squash(token.key)) && all.slice(at + 1).every((one) => one.type === 'word' && !one.used));
    const isAlone = isBreak(next) || next.type === 'soft';
    const isFirst = firstUsed < 0 || name.first < firstUsed;
    const asks = next?.type === 'word' && say.orderVerbs.has(next.key);
    if (isFirst && greeted) {
      take(name); // the seller, who is being greeted
      continue;
    }
    if (!isAlone && !asks && !(isFirst && next.used)) continue;
    // After a comma, in small letters, it can be anything: "nastar 2, kacang"
    const isSmall = !name.title && !name.list[0].isCapital;
    if (!isFirst && isSmall && !(before?.type === 'hard' && before.key !== ',')) continue;
    names.push({ name, isFirst, doubt: (isFirst && name.title && asks) || (isSmall && !isFirst) });
  }
  if (!names.length || areMany(names.map(({ name }) => name))) return { name: '', doubt: false };
  // "Bu Sari, mau nastar 2 ... Rina": the first is spoken to, the last signs
  const signed = names.at(-1);
  const chosen = names[0].name.title && !signed.isFirst ? signed : names[0];
  if (chosen !== names[0]) take(names[0].name);
  return take(chosen.name, Boolean(chosen.doubt));
}

/** The list already knows the name, so the words of it are not unread. */
function forgetName(tokens, buyer) {
  const words = new Set(clean(buyer).toLowerCase().split(' '));
  for (const token of tokens) if (token.type === 'word' && words.has(token.key)) token.used = true;
}

function leftovers(tokens, source) {
  // Politeness is no news, but inside a quote it stays: "jangan dikirim pagi"
  for (const token of tokens) if (token.calledOff) token.used = false;
  const quotes = runsOf(tokens).flatMap((run) => {
    const list = [...run];
    const says = (index) => tokens[index].calledOff || (!isPolite(tokens[index]) && !isFiller(tokens[index]));
    while (list.length && !says(list[0]) && !(say.keepsNext.has(tokens[list[0]].key) && list.length > 1 && says(list[1]))) list.shift();
    while (list.length && !says(list.at(-1)) && !say.nots.has(tokens[list.at(-2)]?.key)) list.pop();
    return list.length ? [source.slice(tokens[list[0]].start, tokens[list.at(-1)].end).trim()] : [];
  });
  return [...new Set(quotes)];
}
