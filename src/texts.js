// What a buyer reads, in WhatsApp. No name of the app, no price unless asked, no overtime.
import { clockText, dayFromDate, longDate } from './dates.js';
import { rupiah } from './money.js';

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

/** To a buyer who was told yes. what: the whole order; amountOf(units): less of it. Longer hours are her own business. */
export function sorryFor({ buyer, what, pickDate, pickMinute, suggestions = [], amountOf }) {
  const useful = suggestions.filter(({ kind }) => ['time', 'amount', 'date'].includes(kind));
  const sure = useful.filter((one) => one.say === 'fits');
  const options = (sure.length ? sure : useful).map((one) => ({
    time: () => `jamnya mundur jadi ${clockText(one.pickMinute)} di hari yang sama`,
    amount: () => `${amountOf(one.units)} dulu di jam semula`,
    date: () => `semuanya hari ${day(one.pickDate)} jam ${clockText(pickMinute)}`,
  })[one.kind]());
  const sorry = `Halo Kak${buyer ? ` ${buyer}` : ''}, maaf banget, order ${what} buat ${day(pickDate)} jam ${clockText(pickMinute)} nggak keburu.`;
  if (!options.length) return `${sorry} Enaknya gimana ya, Kak?`;
  const list = options.length > 1 ? `${options.slice(0, -1).join(', ')}, atau ${options.at(-1)}` : options[0];
  return `${sorry} Yang masih bisa: ${list}. ${options.length > 1 ? 'Kakak mau yang mana?' : 'Gimana, Kak?'}`;
}

export const soonestReply = ({ what, pickDate, pickMinute }) =>
  `Kak, ${what} paling cepat jadi ${day(pickDate)} jam ${clockText(pickMinute)}. Mau?`;

/** For her WhatsApp status. amounts: "14 toples Nastar", each for itself: "atau" stays, or it reads as all of them together. */
export const roomStatus = ({ pickDate, amounts }) => `PO ${day(pickDate)} masih bisa: ${amounts.join(', atau ')}. Chat ya Kak.`;

/** To a buyer whose place is held. Says no price: the total is in the bill. */
export const downPaymentReminder = ({ buyer, what, pickDate }) =>
  `Halo Kak${buyer ? ` ${buyer}` : ''}, order ${what} buat ${day(pickDate)} masih nunggu DP ya. Kalau udah transfer, kabarin aku ya Kak.`;

/** What a day asks for, for herself or who helps her. items: "Nastar 22 toples"; no buyers, no prices. */
export function dayRecap({ date, items, count, unsure }) {
  const isSplit = items.some((item) => item.includes(', ')); // a menu with its choices has commas of its own
  const list = isSplit ? ` (${count} order):${items.map((item) => `\n- ${item}`).join('')}` : `: ${items.join(', ')} (${count} order)`;
  return `Rekap ${date}${list}${unsure ? `\nBelum pasti: ${unsure}` : ''}`;
}

/**
 * A day of work, for who helps her. rows: [{ text, isDone }], pickups: [{ time, who, what, isDelivered, isWaiting, isClash }].
 * Without a date there is no heading: in her calendar the date is there already.
 */
export function dayPlan({ date, rows, pickups }) {
  const notes = (one) => [one.isDelivered && 'diantar', one.isWaiting && 'belum DP', one.isClash && 'masih bentrok'].filter(Boolean).join(', ');
  return [
    ...(date ? [`*Jadwal ${date}*`] : []),
    ...(rows.length ? rows.map(({ text, isDone }) => `- ${text}${isDone ? ' (udah)' : ''}`) : ['Nggak ada yang dibikin.']),
    ...(pickups.length ? ['', 'Diambil:', ...pickups.map((one) => `- ${one.time} ${one.who}: ${one.what}${notes(one) && ` (${notes(one)})`}`)] : []),
  ].join('\n');
}

/** For who goes to the shop. unpriced: names that the sum leaves out. */
export const shoppingText = ({ date, lines, cost, unpriced }) => [
  `*Belanja PO, sampai ${date}*`,
  ...lines.map((line) => `- ${line}`),
  ...(cost ? [`Kira-kira ${rupiah(cost)}${unpriced.length ? `, belum termasuk ${unpriced.join(', ')}` : ''}`] : []),
].join('\n');

/** The same for all days to come, item by item. */
export const itemsRecap = ({ first, last, items, goods }) => [
  `*Rekap order, ${first === last ? first : `${first} sampai ${last}`}*`,
  ...items.flatMap(({ title, unsure, days }) => [title, ...days.map(({ date, units }) => `- ${date}: ${units}`), ...(unsure ? [`- belum pasti: ${unsure}`] : [])]),
  ...(goods ? [goods] : []),
].join('\n');

export const whatsappLink = (text, phone = '') => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
