// The name of her business and how to pay her: both stand in the bill. A page of the kitchen, and a sheet where a bill misses them.
import { button, el, newId, openSheet, toast } from '../dom.js';
import { common, orderForm as formWords, shop as words } from '../words.js';

/** { node, isChanged }; onsave is called when it is kept */
function shopForm(app, onsave) {
  const { shopName = '', payText = '' } = app.data.settings;
  let isChanged = false;
  const touched = () => { isChanged = true; };
  const nameId = newId('shop');
  const payId = newId('pay');
  const name = el('input', { id: nameId, value: shopName, maxlength: 60, autocomplete: 'off', oninput: touched });
  const pay = el('textarea', { id: payId, value: payText, maxlength: 200, rows: 3, placeholder: words.payExample, oninput: touched });
  const node = el('form', { class: 'order-form', novalidate: true, onsubmit: (event) => {
    event.preventDefault();
    isChanged = false;
    app.setShop({ shopName: name.value.trim().replace(/\s+/g, ' '), payText: pay.value.trim() });
    onsave();
  } },
    el('div', { class: 'field' }, el('label', { for: payId }, words.pay), pay),
    el('div', { class: 'field' }, el('label', { for: nameId }, words.name), name),
    el('p', { class: 'quiet-text' }, words.why),
    el('div', { class: 'actions' }, el('button', { type: 'submit', class: 'main' }, formWords.save)));
  return { node, isChanged: () => isChanged };
}

export function shopSheet(app, onsaved) {
  const { node } = shopForm(app, () => { sheet.close(); onsaved(); });
  const sheet = openSheet(words.title, node, common.close, { stays: true });
}

export const shopSummary = ({ shopName, payText }) => shopName || (payText ? words.filled : words.none);

export function shopPage(app, back) {
  const place = el('div');
  let form = null;
  const node = el('div', {}, el('p', {}, el('a', { class: 'back', href: '#kitchen' }, back)), el('h2', {}, words.title), place);
  function refresh() {
    if (form?.isChanged()) return; // she is typing in it
    form = shopForm(app, () => toast(words.saved));
    place.replaceChildren(form.node);
  }
  return { node, refresh };
}
