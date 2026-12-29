// S9: her orders, or what is still to buy, as a file for Excel or Google Sheets.
import { csvOf, ordersTable, ordersToExport, shoppingTable } from '../csv.js';
import { dateOfDay, dayOf } from '../dates.js';
import { button, el, toast } from '../dom.js';
import { shoppingOf } from '../shopping.js';
import { table as words } from '../words.js';
import { saveFile } from './save-file.js';

export function tablesPart(app) {
  const { data, clock } = app;
  let chosen = 'orders';
  const names = Object.keys(words.kinds);
  const kinds = names.map((name) => button(words.kinds[name], () => { chosen = name; draw(); }));

  const draw = () => names.forEach((name, index) => kinds[index].setAttribute('aria-pressed', String(name === chosen)));

  /** { rows, name } or { problem } */
  function table() {
    const now = clock.now();
    if (chosen === 'orders') {
      const orders = ordersToExport(data.orders);
      return orders.length ? { rows: ordersTable(orders, data.menus), name: words.files.orders(dateOfDay(dayOf(now))) } : { problem: words.noOrders };
    }
    if (app.isPlanning()) return { problem: words.wait };
    app.settleStock();
    const { days } = shoppingOf(data, now);
    const list = shoppingOf(data, now, days.at(-1));
    const rows = shoppingTable(list, data.shoppingExtras, data.menus);
    return rows.length > 1 ? { rows, name: words.files.shopping(dateOfDay(list.until)) } : { problem: words.noShopping };
  }

  function make(kind) {
    const { rows, name, problem } = table();
    if (problem) return toast(problem);
    const file = `${name}${kind === 'sheets' ? '-google-sheets' : ''}.csv`;
    saveFile(csvOf(rows, kind), file, 'text/csv;charset=utf-8');
    toast(words.made(file));
  }

  draw();
  return el('section', {},
    el('h2', {}, words.title),
    el('div', { class: 'choices views', role: 'group', 'aria-label': words.title }, kinds),
    el('div', { class: 'actions' }, button(words.excel, () => make('excel')), button(words.sheets, () => make('sheets'))));
}
