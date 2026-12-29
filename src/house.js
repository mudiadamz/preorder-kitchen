// "Bu Tuti C12": in a housing estate a buyer is a name and a house. While a chat is read, the digits of a house stand as
// letters, one for one, so that no rule can take them for an amount; showHouses() brings them back. Pure.

const FIRST = 0xa000; // letters without capitals that nobody writes in a chat, and that no clean-up changes
const SIGNS = '0123456789-/';
const HIDDEN = /[\ua000-\ua00b]/g;

// C12, c-12, A/10, AA5, C2/14, 12A
const HOUSE = /(^|[^\p{L}\p{N}])((?:([a-z])\3?[-/]?\d{1,3}|\d{1,3}[a-f])(?:[-/]\d{1,3})?)(?![\p{L}\p{N}]|[.,]\d)/giu;

/** "x2" is an amount, "H-3" a day, "2d" could be anything. */
const isOther = (code) => /^x|^h-/i.test(code) || (/^\d/.test(code) && code !== code.toUpperCase());

/** What her own menus are called stays as it is: "Paket B2", or "n" for Nastar. */
const wordsOf = (menus) => new Set(menus.flatMap((menu) => [menu, ...(menu.variants ?? [])])
  .flatMap(({ name, shortNames = [] }) => [name, ...shortNames]).flatMap((name) => String(name).toLowerCase().split(/\s+/)));

export function hideHouses(text, menus) {
  let own;
  return text.replace(HOUSE, (whole, edge, code) => {
    own ??= wordsOf(menus);
    const key = code.toLowerCase();
    if (isOther(code) || own.has(key) || own.has(/^\p{L}*/u.exec(key)[0])) return whole;
    return edge + code.replace(/[\d/-]/g, (sign) => String.fromCharCode(FIRST + SIGNS.indexOf(sign)));
  });
}

export const isHouse = (word) => /[\ua000-\ua00b]/.test(word ?? '');

/** Every text in what was read, as it was written. */
export function showHouses(value) {
  if (typeof value === 'string') return value.replace(HIDDEN, (letter) => SIGNS[letter.charCodeAt(0) - FIRST]);
  if (Array.isArray(value)) return value.map(showHouses);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, showHouses(one)]));
  return value;
}
