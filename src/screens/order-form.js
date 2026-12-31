// S3: an order as it is written down. The answer under it counts everything in it, and saving keeps that very schedule.
import { problemWith } from '../answer.js';
import { chosen, isOffered, nextChoice, variantLabelOf, withChoice } from '../choices.js';
import { dateOfDay, dayFromDate, dayOf, shortDate } from '../dates.js';
import { button, dateOptions, el, moneyLine, newId, openSheet, timeSelect, toast } from '../dom.js';
import { openKitchen } from '../kitchen.js';
import { rupiah } from '../money.js';
import { newOrder, nextNumber, paidOf, paymentsFor, totalOf } from '../orders.js';
import { goodsText, isPackage, partsText } from '../packages.js';
import { SAFE, pickupOf, usesKitchen } from '../planner.js';
import { stateFor } from '../progress.js';
import { choicesOf } from '../variants.js';
import { choices as choiceWords, common, fit as fitWords, orderForm as words, packages as packageWords, problems } from '../words.js';
import { problemText, promise, reasonText, sideNotes } from './answer-lines.js';
import { labelOf } from './labels.js';
import { numbersSheet } from './numbers.js';

const WAIT = 250; // ms after a change
const NEVER_SAVED = ['amount', 'tooMany', 'tooManyLoads', 'far', 'date']; // the rest may be saved as it is

/**
 * id: the order to change; draft: fields to start from; paid: what has come in, when the form is opened again.
 * beside: orders that are not kept yet but take their place in the kitchen too.
 * onkeep(order, paid): the order is not saved but given back, complete or not, however the form is closed.
 */
export function orderForm(app, { id, draft = {}, paid: paidBefore, onsaved, onkeep, beside = [] } = {}) {
  const { data, clock, desk } = app;
  const old = data.orders.find((order) => order.id === id);
  const menus = data.menus.filter((menu) => !menu.hidden || old?.items.some((item) => item.menuId === menu.id));
  const itemOf = (menu, units = null, variantId = nextChoice(menu)) => ({ id: app.newId(), ...chosen(menu, variantId), units, note: '' });
  const one = structuredClone({
    ...(old ?? newOrder({ id: app.newId(), pickMinute: data.settings.usualPickMinute, items: [itemOf(menus[0])] })),
    ...draft,
  });
  let paid = paidBefore ?? paidOf(one);

  const broken = new Set(); // money fields that cannot be read
  let current = null; // { order, result, suggestions, complete }
  let failed = false;
  let wantsSave = false;
  let saved = false;
  let touched = paidBefore !== undefined; // opened again: still not saved
  let timer;
  const saveLabel = (no = false) => (onkeep ? words.keep : no ? words.saveAnyway : words.save);

  // ---- fields
  const textField = (label, field, options = {}) => {
    const fieldId = newId(field);
    const input = el(options.long ? 'textarea' : 'input', { id: fieldId, value: one[field], autocomplete: 'off', maxlength: 200, ...options.props, oninput: () => { one[field] = input.value; touched = true; wrong.hidden = true; } });
    return el('div', { class: 'field' }, el('label', { for: fieldId }, label), input);
  };
  const buyer = textField(words.buyer, 'buyer', { props: { maxlength: 60 } });
  const phone = textField(words.phone, 'phone', { props: { type: 'tel', inputmode: 'tel', maxlength: 20 } });

  const itemList = el('div', { class: 'items' });
  const dateId = newId('date');
  const date = el('select', { id: dateId, onchange: () => { one.pickDate = date.value === '' ? '' : dateOfDay(Number(date.value)); changed(); } });
  const drawDate = () => date.replaceChildren(...dateOptions(dayOf(clock.now()), one.pickDate ? dayFromDate(one.pickDate) : null, words.pick));
  drawDate();

  const holdId = newId('hold');
  const hold = el('input', { id: holdId, type: 'checkbox', checked: one.holdsSlot, onchange: () => { one.holdsSlot = hold.checked; changed(); } });
  const holdLine = el('div', { class: 'tick' }, hold, el('label', { for: holdId }, words.hold));
  const stateId = newId('state');
  const state = el('select', { id: stateId, onchange: () => { one.status = state.value; changed(); } },
    Object.entries(words.states).map(([value, label]) => el('option', { value, selected: value === one.status }, label)));
  const finished = !(one.status in words.states); // picked up or cancelled: only what was written down can change

  const total = el('p', { class: 'total' });
  const drawTotal = () => { total.textContent = words.total(rupiah(totalOf(one))); };
  const money = (label, value, set) => moneyLine({
    label,
    value,
    onvalue(amount) {
      touched = true;
      wrong.hidden = true;
      if (amount === null) return void broken.add(label);
      broken.delete(label);
      set(amount);
      drawTotal();
    },
  });

  const deliveryId = newId('delivery');
  const delivery = el('input', { id: deliveryId, type: 'checkbox', checked: one.delivery, onchange: () => { one.delivery = delivery.checked; address.hidden = !one.delivery; touched = true; } });
  const address = textField(words.address, 'address', { long: true, props: { rows: 2 } });
  address.hidden = !one.delivery;

  const box = el('section', { class: 'answer small', 'aria-live': 'polite' });
  const wrong = el('p', { class: 'problem', role: 'alert', hidden: true });
  const saveButton = el('button', { type: 'submit', class: 'main' }, saveLabel());
  const actions = el('div', { class: 'actions' }, saveButton);

  const form = el('form', { class: 'order-form', novalidate: true, onsubmit: (event) => { event.preventDefault(); save(); } },
    buyer, phone,
    el('h3', {}, words.items), itemList,
    button(words.oneMore, () => { one.items.push(itemOf(menus[0])); drawItems(); itemList.lastElementChild.querySelector('select').focus(); changed(); }),
    el('div', { class: 'pickup' }, el('label', { for: dateId }, fitWords.pickDate), date, el('span', {}, fitWords.pickTime),
      timeSelect({ value: one.pickMinute, label: fitWords.pickTime, onchange: (minute) => { one.pickMinute = minute; changed(); } })),
    !finished && el('div', { class: 'field' }, el('label', { for: stateId }, words.state), state),
    holdLine,
    money(words.paid, paid, (amount) => { paid = amount; }),
    el('details', { class: 'more', open: Boolean(one.delivery || one.shippingFee || one.discount || one.note) },
      el('summary', {}, words.more),
      el('div', { class: 'tick' }, delivery, el('label', { for: deliveryId }, words.delivery)),
      address,
      money(words.shipping, one.shippingFee, (amount) => { one.shippingFee = amount; }),
      money(words.discount, one.discount, (amount) => { one.discount = amount; }),
      textField(words.note, 'note', { long: true, props: { rows: 2 } })),
    total, box, wrong, actions);

  drawItems();
  const sheet = openSheet(onkeep ? words.fixTitle : old ? words.changeTitle : words.title, form, common.close, {
    stays: true,
    onclose() {
      clearTimeout(timer);
      desk.forget('form');
      if (onkeep) return onkeep(structuredClone(one), paid);
      if (!saved && touched) toast(words.unsaved, { label: words.openAgain, run: () => orderForm(app, { id, draft: one, paid, onsaved }) });
    },
  });
  if (!one.buyer) buyer.querySelector('input').focus();
  ask(true);

  // ---- what is ordered
  function drawItems() {
    itemList.replaceChildren(...one.items.map((item, index) => {
      const own = data.menus.find((menu) => menu.id === item.menuId);
      const price = money(words.price(own.unit), item.price, (amount) => { item.price = amount; });
      const unitName = el('span', { class: 'unit' }, own.unit);
      const another = choicesOf(own).length > 0 && nextChoice(own, one.items.filter((other) => other.menuId === own.id).map((other) => other.variantId));
      const units = el('input', {
        class: 'number', inputmode: 'numeric', autocomplete: 'off', value: item.units ?? '', 'aria-label': fitWords.amount,
        oninput: () => { item.units = /^\d+$/.test(units.value.trim()) ? Number(units.value) : null; changed(); },
      });
      units.addEventListener('focus', () => units.select());
      const menu = el('select', {
        'aria-label': fitWords.menu,
        onchange: () => {
          one.items[index] = itemOf(data.menus.find((known) => known.id === menu.value), item.units); // another menu is another item: nothing of it is made yet
          drawItems();
          changed();
        },
      }, menus.map((known) => el('option', { value: known.id, selected: known.id === item.menuId }, known.name)));
      return el('div', { class: 'item' },
        menu,
        choiceOf(own, item, index),
        isPackage(own) && el('p', { class: 'quiet-text' }, [packageWords.inOne(own.unit, partsText(own, data.menus)), goodsText(own.goods)].filter(Boolean).join(' ')),
        el('div', { class: 'amount' }, units, unitName, one.items.length > 1 && button(words.removeItem, () => { one.items.splice(index, 1); drawItems(); changed(); }, 'link')),
        price,
        another && button(choiceWords.add, () => {
          one.items.splice(index + 1, 0, itemOf(own, null, another));
          drawItems();
          itemList.children[index + 1].querySelector('.number').focus();
          changed();
        }, 'link'));
    }));
    drawTotal();
  }

  /** "Ukuran [500 g]". What nobody chose yet, or is not offered any more, stays what it is until she picks another. */
  function choiceOf(menu, item, index) {
    if (!choicesOf(menu).length && !item.variantId) return null;
    const choiceId = newId('choice');
    const isKnown = isOffered(menu, item.variantId);
    const select = el('select', {
      id: choiceId,
      onchange() {
        if (!select.value) return;
        one.items[index] = { ...withChoice(item, menu, select.value), id: app.newId() }; // like another menu
        drawItems();
        itemList.children[index].querySelector('.choice select').focus();
        changed();
      },
    }, !isKnown && el('option', { value: '', selected: true }, item.variantName || choiceWords.pick),
    choicesOf(menu).map(({ id: known, name }) => el('option', { value: known, selected: known === item.variantId }, name)));
    return el('div', { class: 'choice' }, el('label', { for: choiceId }, variantLabelOf(menu)), select);
  }

  // ---- does it fit
  function changed() {
    touched = true;
    ask();
  }

  function ask(atOnce = false) {
    clearTimeout(timer);
    desk.forget('form');
    current = null;
    failed = false;
    wrong.hidden = true;
    holdLine.hidden = one.status !== 'waiting';
    drawTotal();
    box.setAttribute('aria-busy', 'true');
    timer = setTimeout(askNow, atOnce ? 0 : WAIT);
  }

  const isFilled = () => one.pickDate && one.items.every((item) => item.units);
  const problem = () => (isFilled() ? problemWith(openKitchen(data), one, clock.now()) : null);

  function askNow() {
    timer = null;
    const say = (text) => {
      box.className = 'answer small';
      box.removeAttribute('aria-busy');
      box.replaceChildren(el('p', {}, text));
      saveButton.textContent = saveLabel();
    };
    if (!usesKitchen(one)) return say(one.status === 'waiting' ? words.takesNoTime : labelOf(one));
    if (!isFilled()) return say(words.whenAsked);
    const wrongWith = problem();
    if (wrongWith) return say(problemText(wrongWith));
    const order = structuredClone(one);
    if (!box.childElementCount) box.replaceChildren(el('p', { class: 'quiet-text' }, fitWords.loading));
    const kitchen = { settings: data.settings, tools: data.tools, menus: data.menus };
    const state = stateFor(data, clock.now(), [order, ...beside]);
    desk.ask('form', { data: kitchen, state: { ...state, orders: [...state.orders, ...beside] }, order }, {
      answer(result) {
        current = { order, result, suggestions: [], complete: false };
        drawAnswer();
        if (wantsSave) commit();
      },
      suggestion(found) {
        current?.suggestions.push(found);
        if (current) drawAnswer();
      },
      done() {
        if (!current) return;
        current.complete = true;
        drawAnswer();
      },
      failed() {
        failed = true;
        say(problems.failed);
        if (wantsSave) commit();
      },
    });
  }

  function drawAnswer() {
    const { order, result, suggestions, complete } = current;
    const no = result.say === 'no';
    const offers = suggestions.filter(({ kind }) => kind === 'date' || kind === 'amount');
    box.removeAttribute('aria-busy');
    box.className = `answer small ${result.say}`;
    box.replaceChildren(...[
      el('h3', {}, fitWords.verdict[result.say]),
      el('p', {}, no ? reasonText(app, order, result) : promise(app, result)),
      ...sideNotes(app, result).map(({ text }) => el('p', {}, text)),
      offers.length > 0 && el('ul', { class: 'offers' }, offers.map((found) => el('li', {}, offer(found)))),
      no && !complete && el('p', { class: 'quiet-text' }, fitWords.looking),
      button(fitWords.showNumbers, () => openSheet(...numbersSheet(app, order, result), common.close), 'link'),
    ].filter(Boolean));
    saveButton.textContent = saveLabel(no);
  }

  function offer(found) {
    const day = found.kind === 'date' ? dayFromDate(found.pickDate) : dayFromDate(one.pickDate);
    const amount = `${found.units ?? one.items[0].units} ${data.menus.find((menu) => menu.id === one.items[0].menuId).unit}`;
    const text = found.kind === 'amount' ? fitWords.fewer(amount, shortDate(day)) : fitWords.otherDate(shortDate(day));
    return el('button', {
      type: 'button',
      class: 'offer',
      onclick() {
        if (found.kind === 'amount') one.items[0].units = found.units;
        else one.pickDate = found.pickDate;
        drawItems();
        drawDate();
        changed();
      },
    }, el('span', {}, text), el('span', { class: `say ${found.say}` }, fitWords.say[found.say]));
  }

  // ---- saving
  /** Said under the field that it is about: the page jumps there, away from the button. A sum that is wrong says so itself. */
  function refuse(text, field) {
    const place = field && !field.hasAttribute('aria-invalid') && field.closest('.field, .item, .pickup');
    if (place) place.append(wrong);
    else form.append(wrong, actions);
    wrong.textContent = text;
    wrong.hidden = false;
    field?.focus();
  }

  function save() {
    if (onkeep) return broken.size ? refuse(words.money, form.querySelector('[aria-invalid]')) : sheet.close();
    const found = problem();
    const moved = !old || old.pickDate !== one.pickDate || old.pickMinute !== one.pickMinute;
    if (!one.buyer.trim() && !one.note.trim()) return refuse(words.noName, buyer.querySelector('input'));
    const empty = one.items.findIndex((item) => !item.units);
    if (empty >= 0) return refuse(problems.amount, itemList.children[empty].querySelector('.number'));
    if (!one.pickDate) return refuse(words.noDate, date);
    if (broken.size) return refuse(words.money, form.querySelector('[aria-invalid]'));
    if (found && (NEVER_SAVED.includes(found.kind) || (found.kind === 'past' && moved))) return refuse(problemText(found), date);
    if (timer) { // changed just now: the answer that is kept has to be for this order
      clearTimeout(timer);
      askNow();
    }
    if (usesKitchen(one) && !found && !current && !failed) {
      wantsSave = true;
      saveButton.disabled = true;
      saveButton.textContent = words.saving;
      return;
    }
    commit();
  }

  function commit() {
    const now = clock.now();
    const result = current?.result;
    const fits = result && result.say !== 'no';
    const moved = old && (old.pickDate !== one.pickDate || old.pickMinute !== one.pickMinute);
    const kept = {
      ...one,
      buyer: one.buyer.trim(),
      phone: one.phone.trim(),
      note: one.note.trim(),
      no: one.no ?? nextNumber(data.orders),
      createdAt: one.createdAt ?? now,
      slack: result ? (result.say === 'fits' ? SAFE : 1) : one.slack,
      payments: paymentsFor(one, paid, now),
      ...(one.status === 'waiting' && old?.status !== 'waiting' && { waitingSince: now }),
      ...(moved && { askedPickedUp: false }),
    };
    const firstOwn = !old && !data.orders.some((order) => !order.isExample) && data.orders.length > 0;
    const orders = old ? data.orders.map((order) => (order.id === old.id ? kept : order)) : [...data.orders, kept];
    saved = true;
    app.setOrders(orders, fits ? { loads: result.plan.loads, squeezed: result.squeezed } : undefined);
    sheet.close();
    const text = usesKitchen(kept) && pickupOf(kept) > now && !fits ? words.savedClash(labelOf(kept)) : words.saved(labelOf(kept));
    if (firstOwn) toast(text, { label: words.dropExamples, run: () => app.removeExamples() });
    else toast(text, onsaved?.(kept));
  }
}
