// S4: a chat or a whole list, read into cards. Nothing is kept before she has seen it; what is unsure says so on its card.
import { dateOfDay, clockText, dayFromDate, dayOf, minuteOf, shortDate } from '../dates.js';
import { button, dateOptions, el, newId, openSheet, toast } from '../dom.js';
import { toKeep } from '../fit-list.js';
import { openKitchen } from '../kitchen.js';
import { apart, corrected, draftsFrom, notMeant, ordersFrom, replacing, reviewed, totalOf, unchosen, withMenu, withOrders, withVariant } from '../paste.js';
import { readList } from '../reading-list.js';
import { nameWith, recapInline, variantLabelOf } from '../choices.js';
import { choicesOf } from '../variants.js';
import { amountText, choices as choiceWords, common, orderForm as formWords, orders as orderWords, paste as words, problems } from '../words.js';
import { listAnswer } from './list-answer.js';
import { menuForm } from './menu-form.js';
import { orderForm } from './order-form.js';

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const quoted = (list) => list.map((text) => `"${text}"`).join(', ');

/** kept: what stood in the sheet when it was closed, to open it again. */
export function pasteSheet(app, kept = {}) {
  const { data, clock } = app;
  let drafts = kept.drafts ?? [];
  let unread = kept.unread ?? [];
  let silent = kept.silent ?? [];
  let hasRead = Boolean(kept.drafts);
  let edited = false; // a card was changed by hand: reading again would lose that
  let closedBySaving = false;

  const boxId = newId('paste');
  const box = el('textarea', { id: boxId, rows: 6, maxlength: 20000, autocomplete: 'off', placeholder: words.example, value: kept.text ?? '' });
  const readButton = button(words.read, read, 'main');
  const status = el('div', { role: 'status' });
  const summary = el('div');
  const oldStays = el('div', { role: 'status' });
  const cards = el('ol', { class: 'cards' });
  const saveLine = el('div', { class: 'actions save-line' });
  const fitting = listAnswer(app, { onanswer: () => drawSave(), onfirst: putFirst });

  const sheet = openSheet(words.title, el('div', { class: 'paste' },
    el('div', { class: 'field' }, el('label', { for: boxId }, words.box, el('small', {}, words.hint)), box),
    el('div', { class: 'actions' }, readButton),
    status, summary, fitting.node, oldStays, cards, saveLine), common.close, {
    stays: true,
    onclose() {
      fitting.stop();
      const open = drafts.some(({ choice }) => choice !== 'skip');
      if (closedBySaving || !(open || (!hasRead && box.value.trim()))) return;
      const left = { text: box.value, ...(hasRead && { drafts, unread, silent }) };
      toast(words.unsaved, { label: formWords.openAgain, run: () => pasteSheet(app, left) });
    },
  });
  // Pasted into an empty box: there is nothing else to wait for.
  box.addEventListener('paste', () => { if (!box.value.trim()) setTimeout(read, 0); });

  const look = () => reviewed(drafts, { kitchen: openKitchen(data), now: clock.now(), orders: data.orders });

  function say(text, action) {
    status.replaceChildren(...(text ? [el('p', { class: 'said' }, text, ' ', action && button(action.label, action.run, 'link'))] : []));
  }

  function read() {
    if (!box.value.trim()) {
      say(words.nothingPasted);
      box.focus();
      return;
    }
    const before = { drafts, unread, silent, edited };
    const found = readList(box.value, { menus: data.menus, now: clock.now(), usualMinute: data.settings.usualPickMinute });
    ({ drafts, unread } = draftsFrom(found.orders, app.newId));
    unread = [...found.unread, ...unread];
    ({ silent } = found);
    hasRead = true;
    edited = false;
    if (!drafts.length) say(words.nothingRead);
    else if (before.edited) say(words.readAnew, { label: words.bringBack, run() { ({ drafts, unread, silent, edited } = before); say(''); draw(); } });
    else say('');
    draw();
  }

  /** Changes one card and draws them all: a twin or a total may change with it. The focus stays on that card. */
  function change(draft, next) {
    const index = drafts.indexOf(draft);
    drafts = drafts.map((one) => (one === draft ? next : one));
    edited = true;
    draw();
    cards.children[index]?.querySelector('button')?.focus();
  }
  function putFirst(id) {
    const first = drafts.find((draft) => draft.order.id === id);
    drafts = [first, ...drafts.filter((draft) => draft !== first)];
    edited = true;
    draw();
    cards.firstElementChild.querySelector('button')?.focus();
  }
  const changeOrder = (draft, fields) => change(draft, { ...draft, order: { ...draft.order, ...fields } });

  // ---- drawing
  function draw() {
    readButton.textContent = hasRead ? words.readAgain : words.read;
    readButton.className = drafts.length ? '' : 'main';
    box.rows = drafts.length ? 3 : 6;
    const list = look();
    fitting.clearMarks();
    cards.replaceChildren(...list.map(card));
    drawSummary(list);
  }

  /** Apart from the cards, so that a name can be typed on one without losing the field. */
  function drawSummary(list = look()) {
    const open = list.filter(({ draft }) => draft.choice !== 'skip');
    const incomplete = open.filter(({ missing }) => missing.length).length;
    const twins = open.filter(({ twin }) => twin && twin !== 'changed');
    const updates = open.filter(({ twin }) => twin === 'changed');
    const dateless = open.filter(({ draft }) => !draft.order.pickDate);
    const total = totalOf(drafts).map(recapInline).join(', ');
    summary.replaceChildren(...[
      open.length > 0 && el('h3', {}, words.count(open.length)),
      total && el('p', { class: 'total' }, words.total(total)),
      unread.length > 0 && el('p', {}, words.unread(quoted(unread))),
      silent.length > 0 && el('p', { class: 'quiet-text' }, words.silent(silent.join(', '))),
      incomplete > 0 && el('p', { class: 'quiet-text' }, words.incomplete(incomplete)),
      dateless.length > 1 && dateForAll(dateless),
      ...unchosen(drafts).map(choiceForAll),
      twins.length > 1 && el('div', { class: 'ask' }, el('p', {}, words.manyExist(twins.length)),
        el('div', { class: 'actions' }, button(words.skipAll, () => choose(twins, 'skip')), button(words.addAll, () => choose(twins, 'add')))),
      updates.length > 1 && el('div', { class: 'ask' }, el('p', {}, words.manyChanged(updates.length)),
        el('div', { class: 'actions' }, button(words.replaceAll, () => replaceAll(updates)), button(words.addAll, () => choose(updates, 'add')))),
    ].filter(Boolean));
    saveLine.hidden = !open.length;
    const ready = list.filter((one) => one.ready).map(({ draft }) => draft.order);
    fitting.ask(ready);
    drawSave(ready.length);
  }

  /** One button while the whole list fits; two when only a part of it does. */
  function drawSave(count = look().filter((one) => one.ready).length) {
    const { found, failed } = fitting;
    const isPart = found?.say === 'some';
    const fits = isPart ? count - found.tight.length - found.no.length : count;
    // The answer counted without the order it replaces: when it stays behind, that one still has to be made.
    const held = isPart ? drafts.filter(({ choice, order }) => choice === 'replace' && [...found.tight, ...found.no].includes(order.id)) : [];
    const mayPart = isPart && fits > 0 && !held.length;
    const label = !count ? words.notYet : !isPart ? words.save(count) : fits ? words.saveAll(count) : words.saveAnyway(count);
    const all = button(label, () => save(), mayPart ? '' : 'main');
    all.disabled = !count || !(found || failed);
    oldStays.replaceChildren(...(held.length ? [el('p', { class: 'ask' }, words.oldStays(held.map(({ order }) => order.buyer || order.phone).join(', ')))] : []));
    saveLine.replaceChildren(...[
      mayPart && button(words.saveFitting(fits), () => save(true), 'main'),
      all,
    ].filter(Boolean));
  }

  function choose(twins, choice) {
    const chosen = new Set(twins.map(({ draft }) => draft));
    drafts = drafts.map((draft) => (chosen.has(draft) ? { ...draft, choice } : draft));
    edited = true;
    draw();
  }

  /** A card that comes back later must not still have the id of the order it was to replace. */
  const skip = (draft) => change(draft, { ...(draft.choice === 'replace' ? apart(draft, app.newId) : draft), choice: 'skip' });

  /** One after the other: two cards never take the place of the same order. */
  function replaceAll(updates) {
    for (const { draft } of updates) {
      const { old } = look().find((one) => one.draft === draft);
      if (old) drafts = drafts.map((one) => (one === draft ? replacing(draft, old) : one));
    }
    edited = true;
    draw();
  }

  function dateSelect(label, onpick) {
    const id = newId('date');
    const select = el('select', { id, onchange: () => select.value !== '' && onpick(dateOfDay(Number(select.value))) }, dateOptions(dayOf(clock.now()), null, formWords.pick));
    return el('div', { class: 'field' }, el('label', { for: id }, label), select);
  }

  const dateForAll = (dateless) => dateSelect(words.dateForAll(dateless.length), (pickDate) => {
    const without = new Set(dateless.map(({ draft }) => draft));
    drafts = drafts.map((draft) => (without.has(draft) ? { ...draft, order: { ...draft.order, pickDate } } : draft));
    edited = true;
    draw();
  });

  /** Nobody on the list said which size: asked once for all of them. */
  function choiceForAll({ menuId, asked }) {
    const menu = menuOf(menuId);
    const id = newId('choice');
    const select = choiceSelect(menu, (variantId) => {
      const next = new Map(asked.map(({ draft, itemIds }) => [draft, itemIds.reduce((one, itemId) => withVariant(one, itemId, menu, variantId), draft)]));
      drafts = drafts.map((draft) => next.get(draft) ?? draft);
      edited = true;
      draw();
    }, { id });
    return el('div', { class: 'field' }, el('label', { for: id }, words.choiceForAll(variantLabelOf(menu), menu.name, asked.length)), select);
  }

  const menuOf = (id) => data.menus.find((menu) => menu.id === id);
  const choiceSelect = (menu, onpick, props) => el('select', { ...props, onchange: (event) => event.target.value && onpick(event.target.value) },
    el('option', { value: '' }, choiceWords.pick), choicesOf(menu).map(({ id, name }) => el('option', { value: id }, name)));

  function cardItem(draft, item, text) {
    const menu = menuOf(item.menuId);
    const doubts = draft.doubts.items[item.id] ?? [];
    const label = variantLabelOf(menu);
    return el('li', {}, text, doubts.map((doubt) => [' ', el('span', { class: 'doubt' }, words.doubts[doubt](item, label))]),
      doubts.includes('variant') && choicesOf(menu).length > 0 && el('div', { class: 'choice' },
        choiceSelect(menu, (variantId) => change(draft, withVariant(draft, item.id, menu, variantId)), { 'aria-label': `${label} ${item.menuName}` })));
  }

  function card({ draft, missing, twin, old }) {
    const { order, doubts } = draft;
    const name = order.buyer || words.noName;
    if (draft.choice === 'skip') {
      return el('li', { class: 'card skipped' }, el('p', {}, words.skipped(name)), button(words.putBack, () => change(draft, { ...draft, choice: null }), 'link'));
    }
    const unsure = (text) => el('span', { class: 'doubt' }, text);
    const unitOf = (item) => menuOf(item.menuId)?.unit ?? '';
    const itemText = (item) => amountText(item.units ?? '?', unitOf(item), nameWith(item.menuName, item.variantName));
    const day = order.pickDate && shortDate(dayFromDate(order.pickDate));
    const lacks = missing.filter((kind) => !(kind in words.fields));
    const isRead = order.note && order.note === draft.readNote;
    return el('li', { class: `card${missing.length ? ' lacking' : ''}` },
      order.buyer ? el('p', {}, el('strong', {}, order.buyer), doubts.buyer && [' ', unsure(words.doubts.buyer)]) : missing.includes('name') && nameField(draft),
      fitting.markFor(order.id),
      el('ul', { class: 'card-items' }, order.items.map((item) => cardItem(draft, item, itemText(item)))),
      day && el('p', {}, orderWords.forDay(day, clockText(order.pickMinute), order.delivery),
        doubts.date && [' ', unsure(words.doubts.date)], doubts.time && [' ', unsure(words.doubts.time(minuteOf(order.pickMinute)))]),
      missing.includes('date') && dateSelect(words.fields.date, (pickDate) => changeOrder(draft, { pickDate })),
      order.phone && el('p', { class: 'quiet-text' }, order.phone),
      order.address && el('p', { class: 'quiet-text' }, order.address),
      order.note && el('p', { class: 'quiet-text' }, isRead ? words.unreadNoted(quoted(order.note.split(', '))) : words.note(order.note)),
      draft.unknown.map((one) => unknownFood(draft, one)),
      lacks.map((kind) => el('p', { class: 'problem' }, words.lacks[kind] ?? problems[kind])),
      draft.choice === 'replace' && el('p', { class: 'quiet-text' }, words.replaces(replacedText(draft, itemText)), ' ', button(words.keepBoth, () => change(draft, apart(draft, app.newId)), 'link')),
      twin && el('div', { class: 'ask' },
        el('p', {}, old ? words.changed(name, day, old.items.map(itemText).join(', ')) : words.exists[twin]([name, order.items.map(itemText).join(', '), day].join(', '))),
        el('div', { class: 'actions' }, old && button(words.replace, () => change(draft, replacing(draft, old))), button(words.addAnyway, () => change(draft, { ...draft, choice: 'add' })), button(words.skip, () => change(draft, { ...draft, choice: 'skip' })))),
      el('div', { class: 'card-actions' }, button(words.fix, () => fix(draft), 'link'), !twin && button(words.skip, () => skip(draft), 'link'),
        draft.source && drafts.length > 1 && el('details', { class: 'more' }, el('summary', {}, words.source), el('p', { class: 'source' }, draft.source))));
  }

  const replacedText = ({ order }, itemText) => data.orders.find(({ id }) => id === order.id)?.items.map(itemText).join(', ') ?? '';

  function nameField(draft) {
    const id = newId('name');
    const input = el('input', { id, maxlength: 60, autocomplete: 'off', oninput() {
      draft.order.buyer = input.value; // in place: the card is not drawn again under her fingers
      edited = true;
      drawSummary();
    } });
    return el('div', { class: 'field' }, el('label', { for: id }, words.fields.name), input);
  }

  function unknownFood(draft, one) {
    const name = capital(one.name);
    const settle = (next) => {
      drafts = next;
      edited = true;
      draw();
    };
    const take = (menuId) => settle(withMenu(drafts, one.name, menuOf(menuId), app.newId));
    const maybe = one.maybe && menuOf(one.maybe);
    if (maybe) {
      return el('div', { class: 'ask' }, el('p', {}, words.maybe(`${name} (${one.units})`, maybe.name)),
        el('div', { class: 'actions' }, button(words.isMeant, () => take(maybe.id)), button(words.isNotMeant, () => settle(notMeant(drafts, one.name)))));
    }
    const add = () => menuForm(app, take, { called: name });
    return el('div', { class: 'ask' }, el('p', {}, words.unknown(`${name} (${one.units})`)),
      el('div', { class: 'actions' }, button(words.addMenu, add), button(words.drop, () => change(draft, { ...draft, unknown: draft.unknown.filter((other) => other !== one) }))));
  }

  function fix(draft) {
    const { items, ...order } = structuredClone(draft.order);
    orderForm(app, { draft: { ...order, ...(items.length && { items }) }, paid: draft.paid, beside: fitting.beside(order.id), onkeep: (next, paid) => change(draft, corrected(draft, next, paid)) });
  }

  // ---- keeping
  function save(onlyFitting = false) {
    const { found } = fitting;
    const stays = new Set(onlyFitting ? [...found.tight, ...found.no] : []);
    const ready = look().filter((one) => one.ready && !stays.has(one.draft.order.id)).map(({ draft }) => draft);
    if (!ready.length) return;
    const before = { orders: data.orders, loads: data.plan?.loads };
    const firstOwn = data.orders.length > 0 && data.orders.every((order) => order.isExample);
    const added = ordersFrom(ready, { orders: data.orders, now: clock.now() });
    const { placed, others, loads, squeezed } = found ? toKeep(found, added, onlyFitting) : { placed: [], others: added };
    if (loads) app.setOrders(withOrders(data.orders, placed), { loads, squeezed });
    if (others.length) app.setOrders(withOrders(data.orders, others)); // planned around the ones that have their place
    const after = data.orders;
    const undo = () => {
      if (data.orders === after && before.loads) return app.setOrders(before.orders, { loads: before.loads });
      const replaced = before.orders.filter(({ id }) => added.some((order) => order.id === id));
      const fresh = added.filter(({ id }) => !replaced.some((order) => order.id === id));
      if (fresh.length) app.removeOrders(fresh.map((order) => order.id));
      if (replaced.length) app.setOrders(withOrders(data.orders, replaced));
    };
    fitting.stop(); // the rest is asked again, beside what is kept now
    drafts = drafts.filter((draft) => !ready.includes(draft));
    const left = drafts.some(({ choice }) => choice !== 'skip');
    if (!left) {
      closedBySaving = true;
      sheet.close();
      toast((found && others.length ? words.savedClash : words.saved)(added.length), firstOwn ? { label: formWords.dropExamples, run: () => app.removeExamples() } : { label: common.undo, run: undo });
      return;
    }
    // The message at the foot of the page would stand under this sheet.
    say(words.savedSome(added.length), { label: common.undo, run() { undo(); fitting.stop(); drafts = [...ready, ...drafts]; say(''); draw(); } });
    draw();
    status.scrollIntoView?.({ block: 'nearest' });
  }

  draw();
  if (!hasRead) box.focus();
}
