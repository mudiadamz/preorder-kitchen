// What a buyer reads, in WhatsApp. No name of the app, no price unless asked, no overtime.
import { clockText, dayFromDate, longDate } from './dates.js';

const day = (date) => longDate(dayFromDate(date));

/** what: "12 toples Nastar"; amountOf gives the same words for another amount. */
export function replyFor({ say, what, pickDate, pickMinute, suggestions = [], amountOf }) {
  if (say !== 'no') return `Bisa Kak, ${what} buat ${day(pickDate)} jam ${clockText(pickMinute)} ya.`;

  const useful = suggestions.filter(({ kind }) => kind === 'amount' || kind === 'date');
  const sure = useful.filter((one) => one.say === 'fits');
  const options = (sure.length ? sure : useful).map((one) =>
    one.kind === 'amount' ? `${amountOf(one.units)} di hari yang sama` : `${amountOf()} buat ${day(one.pickDate)}`,
  );
  const sorry = `Kak, ${what} buat ${day(pickDate)} udah nggak keburu.`;
  if (!options.length) return `${sorry} Maaf ya.`;
  return `${sorry} Yang masih bisa: ${options.join(', atau ')}. ${options.length > 1 ? 'Mau yang mana?' : 'Mau?'}`;
}

export const soonestReply = ({ what, pickDate, pickMinute }) =>
  `Kak, ${what} paling cepat jadi ${day(pickDate)} jam ${clockText(pickMinute)}. Mau?`;

/** To a buyer whose place is held. Says no price: the total is in the bill. */
export const downPaymentReminder = ({ buyer, what, pickDate }) =>
  `Halo Kak${buyer ? ` ${buyer}` : ''}, order ${what} buat ${day(pickDate)} masih nunggu DP ya. Kalau udah transfer, kabarin aku ya Kak.`;

/** What a day asks for, for herself or who helps her. items: "Nastar 22 toples"; no buyers, no prices. */
export function dayRecap({ date, items, count, unsure }) {
  const isSplit = items.some((item) => item.includes(', ')); // a menu with its choices has commas of its own
  const list = isSplit ? ` (${count} order):${items.map((item) => `\n- ${item}`).join('')}` : `: ${items.join(', ')} (${count} order)`;
  return `Rekap ${date}${list}${unsure ? `\nBelum pasti: ${unsure}` : ''}`;
}

/** The same for all days to come, item by item. */
export const itemsRecap = ({ first, last, items, goods }) => [
  `*Rekap order, ${first === last ? first : `${first} sampai ${last}`}*`,
  ...items.flatMap(({ title, unsure, days }) => [title, ...days.map(({ date, units }) => `- ${date}: ${units}`), ...(unsure ? [`- belum pasti: ${unsure}`] : [])]),
  ...(goods ? [goods] : []),
].join('\n');

export const whatsappLink = (text, phone = '') => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
