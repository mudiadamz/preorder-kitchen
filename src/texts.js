// What a buyer reads, in WhatsApp. No name of the app, no price unless asked, no overtime.
import { clockText, dayFromDate, longDate } from './dates.js';
import { rupiah } from './money.js';

const day = (date) => longDate(dayFromDate(date));
// What a buyer may be called already, and what she is called in the rest of the text.
const TITLES = {
  __proto__: null, // a buyer may be called anything
  bu: 'Bu', ibu: 'Bu', bun: 'Bun', bunda: 'Bun', pak: 'Pak', bapak: 'Pak', kak: 'Kak', kakak: 'Kak', mbak: 'Mbak', mba: 'Mbak', mas: 'Mas',
  bang: 'Bang', abang: 'Bang', tante: 'Tante', om: 'Om', ci: 'Ci', cici: 'Ci', cik: 'Cik', ko: 'Ko', koko: 'Ko', koh: 'Koh',
  teh: 'Teh', teteh: 'Teh', kang: 'Kang', bude: 'Bude', pakde: 'Pakde',
  dek: 'Dek', umi: 'Umi', ummi: 'Umi', oma: 'Oma', opa: 'Opa',
  mama: 'Kak', mami: 'Kak', // "Mama Kira" is the mother of Kira: greeted so, but not called Mama by who sells
};
const titleOf = (buyer) => TITLES[/^(\S+?)\.?(?:\s|$)/.exec(buyer)?.[1].toLowerCase()];
/** "Halo Kak Rina", but "Halo Bu Sari": who is called something already is not called Kak on top of it. */
const hello = (buyer) => (titleOf(buyer) ? `Halo ${buyer}` : `Halo Kak${buyer ? ` ${buyer}` : ''}`);
/** The same word further on: "Halo Bu Sari ... Mau yang mana, Bu?" */
const called = (buyer) => titleOf(buyer) ?? 'Kak';

/** what: "12 toples Nastar"; amountOf gives the same words for another amount. */
export function replyFor({ say, what, pickDate, pickMinute, suggestions = [], amountOf }) {
  if (say !== 'no') return `Bisa Kak, ${what} buat ${day(pickDate)} jam ${clockText(pickMinute)} ya.`;

  const useful = suggestions.filter(({ kind }) => kind === 'amount' || kind === 'date');
  const sure = useful.filter((one) => one.say === 'fits');
  const options = (sure.length ? sure : useful).map((one) =>
    one.kind === 'amount' ? `${amountOf(one.units)} di hari yang sama` : `${amountOf()} buat ${day(one.pickDate)}`,
  );
  const late = `Kak, ${what} buat ${day(pickDate)} udah nggak keburu.`;
  if (!options.length) return `${late} Maaf ya.`;
  return `Maaf ${late} Yang masih bisa: ${options.join(', atau ')}. ${options.length > 1 ? 'Mau yang mana?' : 'Mau?'}`;
}

/** To a buyer who was told yes. what: the whole order; amountOf(units): less of it. Longer hours are her own business. */
export function sorryFor({ buyer, what, pickDate, pickMinute, suggestions = [], amountOf }) {
  const useful = suggestions.filter(({ kind }) => ['time', 'amount', 'date'].includes(kind));
  const sure = useful.filter((one) => one.say === 'fits');
  const options = (sure.length ? sure : useful).map((one) => ({
    time: () => `jamnya mundur jadi ${clockText(one.pickMinute)} di hari yang sama`,
    amount: () => `${amountOf(one.units)} dulu di jam yang sama`,
    date: () => `semuanya hari ${day(one.pickDate)} jam ${clockText(pickMinute)}`,
  })[one.kind]());
  const sorry = `${hello(buyer)}, maaf banget, order ${what} buat ${day(pickDate)} jam ${clockText(pickMinute)} nggak keburu.`;
  if (!options.length) return `${sorry} Enaknya gimana ya, ${called(buyer)}?`;
  const list = options.length > 1 ? `${options.slice(0, -1).join(', ')}, atau ${options.at(-1)}` : options[0];
  return `${sorry} Yang masih bisa: ${list}. ${options.length > 1 ? `Mau yang mana, ${called(buyer)}?` : `Gimana, ${called(buyer)}?`}`;
}

export const soonestReply = ({ what, pickDate, pickMinute }) =>
  `Kak, ${what} paling cepat jadi ${day(pickDate)} jam ${clockText(pickMinute)}. Mau?`;

/** For her WhatsApp status. amounts: "14 toples Nastar", each for itself: "atau" stays, or it reads as all of them together. */
export const roomStatus = ({ pickDate, amounts }) => `PO ${day(pickDate)} masih bisa: ${amounts.join(', atau ')}. Chat ya Kak.`;

/** What is asked for, what came in and what is left. items: [{ what, amount }]; one of them needs no list. */
export function billText({ buyer, items, pickDate, pickMinute, shippingFee, discount, total, paid, payText, shopName }) {
  const when = `${day(pickDate)}, ${clockText(pickMinute)}`;
  const isShort = items.length === 1 && !shippingFee && !discount;
  return [
    `${hello(buyer)}, buat order ${isShort ? `${items[0].what} (${when})` : when}:`,
    ...(isShort ? [] : items.map(({ what, amount }) => `- ${what}${amount ? ` ${rupiah(amount)}` : ''}`)),
    shippingFee > 0 && `Ongkir ${rupiah(shippingFee)}`,
    discount > 0 && `Diskon ${rupiah(-discount)}`,
    paid > 0 ? `Total ${rupiah(total)}` : `Total *${rupiah(total)}*`,
    paid > 0 && `Udah masuk ${rupiah(paid)}`,
    paid > 0 && `Sisanya *${rupiah(total - paid)}*`,
    payText,
    shopName,
  ].filter(Boolean).join('\n');
}

/** To a buyer whose place is held. Says no price: the total is in the bill. */
export const downPaymentReminder = ({ buyer, what, pickDate }) =>
  `${hello(buyer)}, order ${what} buat ${day(pickDate)} masih nunggu DP ya. Kalau udah transfer, kabarin aku ya ${called(buyer)}.`;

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
