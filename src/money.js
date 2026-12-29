// Whole rupiah, always. No fractions, no floating point on screen.

export function rupiah(amount) {
  const digits = String(Math.abs(Math.round(amount))).replace(/\B(?=(\d{3})+$)/g, '.');
  return `${amount < 0 ? '-' : ''}Rp${digits}`;
}

/** "450rb", "1,25jt"; whole rupiah when the short way would leave something out */
export function shortRupiah(amount) {
  const short = (size, name) => `${String(amount / size).replace('.', ',')}${name}`;
  if (amount >= 1000000 && amount % 10000 === 0) return short(1000000, 'jt');
  if (amount >= 1000 && amount % 100 === 0 && amount < 1000000) return short(1000, 'rb');
  return rupiah(amount);
}

/** "75.000", "Rp 75.000", "75rb", "1,5jt" to whole rupiah; null when it cannot be read. */
export function readRupiah(text) {
  const found = /^(?:rp\.?\s*)?(\d[\d.,]*)\s*(rb|ribu|k|jt|juta)?$/i.exec(String(text ?? '').trim());
  if (!found) return null;
  const [, number, size] = found;
  if (!size) return /^\d+([.,]\d{3})*$/.test(number) ? Number(number.replace(/[.,]/g, '')) : null;
  const times = /^j/i.test(size) ? 1000000 : 1000;
  const value = Number(number.replace(',', '.'));
  return Number.isNaN(value) ? null : Math.round(value * times);
}
