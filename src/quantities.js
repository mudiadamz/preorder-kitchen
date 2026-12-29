// Amounts of ingredients: kept in grams, millilitres or pieces, written and read the way she says them. Pure.

export const BASES = ['g', 'ml', 'piece'];
export const MOST = 1_000_000; // a ton of flour is a slip of the finger

const TIMES = {
  g: { g: 1, gr: 1, gram: 1, ons: 100, kg: 1000, kilo: 1000 },
  ml: { ml: 1, cc: 1, l: 1000, lt: 1000, ltr: 1000, liter: 1000, sdt: 5, sdm: 15 },
  piece: { butir: 1, buah: 1, biji: 1, lembar: 1, pcs: 1, lusin: 12 },
};
const LARGE = { g: 'kg', ml: 'liter' };

/** "1.500", "1,5" and "1.5": a point before three digits parts thousands, any other sign is the decimal one. */
function readNumber(text) {
  const [, whole = 0, above, below] = /^(?:(\d+)\s+)?(\d+)\/([1-9]\d*)$/.exec(text) ?? [];
  if (above) return Number(whole) + Number(above) / Number(below); // "1/2", "1 1/2"
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) return Number(text.replaceAll('.', '').replace(',', '.'));
  return /^\d+([.,]\d+)?$/.test(text) ? Number(text.replace(',', '.')) : null;
}

/** "1 kg", "250 g", "0,5" to the base; null when it cannot be read, or is a unit of another kind. */
export function readQuantity(text, base) {
  const written = String(text ?? '').replace(/[\u00bd\u00bc\u00be]/g, (sign) => ({ '\u00bd': ' 1/2', '\u00bc': ' 1/4', '\u00be': ' 3/4' })[sign]).trim();
  const found = /^((?:\d+\s+)?\d+\/\d+|[\d.,]+)\s*([a-z]*)\.?$/i.exec(written);
  const number = found && readNumber(found[1]);
  const times = found && (found[2] ? TIMES[base][found[2].toLowerCase()] : 1);
  if (number === null || !times) return null;
  const amount = Math.round(number * times * 100) / 100;
  return amount <= MOST ? amount : null;
}

/** Spoons weigh something else for every ingredient; only of what is poured they are millilitres. */
export const isSpoons = (text) => /\bsd[mt]\b|\bsendok\b/i.test(text);

/** "1.500", "62,5" */
export function numberText(amount) {
  const [whole, part] = String(Math.round(amount * 100) / 100).split('.');
  return whole.replace(/\B(?=(\d{3})+$)/g, '.') + (part ? `,${part}` : '');
}

/** "1.500 g"; pieces have no unit: "7" */
export const quantityText = (amount, base) => (base === 'piece' ? numberText(amount) : `${numberText(amount)} ${base}`);

/** As it stands on the pack: "1 kg", "200 g", "1,5 liter" */
export const packText = (size, base) => (LARGE[base] && size >= 1000 ? `${numberText(size / 1000)} ${LARGE[base]}` : quantityText(size, base));
