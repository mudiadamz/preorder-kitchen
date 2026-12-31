// S1, the first screen: does this order fit? The answer stands above the numbers it comes from, and follows them.
import { problemWith } from '../answer.js';
import { byMenu, chosen, groupText, nextChoice, rowsFor, totalUnits, variantLabelOf, variantOf } from '../choices.js';
import { clockText, dateOfDay, dayAndClock, dayFromDate, dayOf, duration, minuteOf, shortDate } from '../dates.js';
import { button, dateOptions, el, icon, keepingFocus, newId, nextQuestion, numberLine, openSheet, timeSelect, toast } from '../dom.js';
import { biggerQuestion, exampleQuestion } from '../examples.js';
import { openKitchen } from '../kitchen.js';
import { goodsText, partsText } from '../packages.js';
import { pickupOf, usesKitchen } from '../planner.js';
import { stateFor } from '../progress.js';
import { toBuyFirst } from '../shopping.js';
import { specialSummary } from '../special-days.js';
import { todayOf } from '../tasks.js';
import { replyFor, soonestReply, whatsappLink } from '../texts.js';
import { choicesOf } from '../variants.js';
import { isEven, weekText } from '../week.js';
import { choices as choiceWords, common, fit as words, kitchen as kitchenWords, packages as packageWords, problems, specialDays as dayWords } from '../words.js';
import { problemText, promise, reasonText, sideNotes } from './answer-lines.js';
import { itemsLong, labelOf } from './labels.js';
import { lateBox } from './late.js';
import { menuForm } from './menu-form.js';
import { numbersSheet } from './numbers.js';
import { orderForm } from './order-form.js';
import { orderSheet } from './orders.js';
import { longerText, workLonger } from './special-days.js';
import { kitchenText } from './tools.js';

const WAIT = 250; // ms after a change
const NEW_MENU = '+';
const ASKED = 'asked'; // the id of an order that is only asked about
const CLOCK = 'M12 3a9 9 0 0 1 0 18a9 9 0 0 1 0-18M12 7v5l3.5 2';
const COPY = 'M9 9h11v11H9zM5 15H4V4h11v1';
const BUBBLE = 'M4 4h16v12H10l-5 4v-4H4z';

/** app: see app.js. Gives { refresh }: called when the screen is shown, and when orders or the schedule changed. */
export function fitScreen(root, app) {
  const { data, desk, clock } = app;
  const question = {
    menuId: exampleQuestion.menuId,
    rows: [{ variantId: undefined, units: exampleQuestion.units }], // one for each size or topping that is asked
    day: dayOf(clock.now()) + exampleQuestion.daysAhead,
    minute: data.settings.usualPickMinute,
  };
  const isOffered = (id) => data.menus.some((one) => one.id === id && !one.hidden);
  const useOffered = () => { if (!isOffered(question.menuId)) question.menuId = data.menus.find((one) => !one.hidden).id; };
  useOffered();
  let drawnMenus = data.menus; // another list: menus were changed in the kitchen
  let drawnSettings = data.settings; // the same for its hours and its tools
  let drawnTools = data.tools;

  let broken = new Set(); // fields that cannot be used now
  let current = null; // { order, result, suggestions, complete, soonest }
  let kept = null; // the order saved from here: its own answer stands until she asks something else
  let timer;
  let folded = null; // whether the kitchen's numbers are folded away, or null before they are drawn
  const hasOwnOrders = () => data.orders.some((order) => !order.isExample);

  const menuOf = (id) => data.menus.find((menu) => menu.id === id);
  const menu = () => menuOf(question.menuId);
  const toolsOf = (one) => {
    const ids = one.kind === 'package' ? one.parts.map((part) => menuOf(part.menuId).toolId) : [one.toolId];
    return data.tools.filter((tool) => ids.includes(tool.id));
  };
  const itemsNow = () => question.rows.map(({ variantId, units }, index) => ({ id: index ? `item-${index}` : 'item', ...chosen(menu(), variantId), units }));
  /** "4 loyang Brownies (keju 2, almond 2)"; units: the same for another amount, when one thing is asked */
  const amount = (units) => groupText(byMenu(units === undefined ? itemsNow() : [{ ...itemsNow()[0], units }])[0], menu().unit);

  // ---- the question
  const menuSelect = el('select', { id: 'menu', 'aria-label': words.menu, onchange: chooseMenu });
  const rowsBox = el('div', { class: 'rows' });
  const dateSelect = el('select', { id: 'pick-date', onchange: () => { question.day = Number(dateSelect.value); askNew(); } });
  const timeBox = el('span');
  const unitsProblem = el('p', { class: 'problem', id: 'units-problem', role: 'status', hidden: true });
  const dateProblem = el('p', { class: 'problem', id: 'date-problem', role: 'status', hidden: true });

  const lateLine = el('div'); // work that should be ready: the answer below counts on it
  const todayLine = el('p', { class: 'today', hidden: true });
  const box = el('section', { class: 'answer', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const below = el('div', { class: 'below' });
  const soonestBox = el('div', { 'aria-live': 'polite' });
  const tries = el('div', { class: 'tries' });
  const kitchenBox = el('section', { class: 'numbers' });

  root.replaceChildren(
    lateLine,
    todayLine,
    el('div', { class: 'question' },
      menuSelect,
      rowsBox,
      unitsProblem,
      el('div', { class: 'pickup' }, el('label', { for: 'pick-date' }, words.pickDate), dateSelect, el('span', {}, words.pickTime), timeBox),
      dateProblem),
    box, below, tries, soonestBox, kitchenBox);

  drawQuestion();
  drawKitchen();

  let drawnOn = dayOf(clock.now());
  return { refresh, useDay };

  function refresh() {
    const today = dayOf(clock.now());
    if (today !== drawnOn) {
      drawnOn = today;
      question.day = Math.max(question.day, today);
      drawPickup();
    }
    drawToday();
    keepingFocus(lateLine, () => lateLine.replaceChildren(...[lateBox(app)].filter(Boolean)), () => nextQuestion(lateLine, 'fit'));
    if (drawnMenus !== data.menus || drawnSettings !== data.settings || drawnTools !== data.tools) {
      drawnMenus = data.menus;
      drawnSettings = data.settings;
      drawnTools = data.tools;
      useOffered();
      broken = new Set();
      drawQuestion();
      drawKitchen();
    }
    if (kept && kept !== keptOrder()) showKept(); // changed in the form, or gone
    if (folded !== hasOwnOrders()) drawKitchen();
    root.parentNode.querySelector('#intro')?.toggleAttribute('hidden', hasOwnOrders()); // what the app is for: she knows by now
    ask(true);
  }

  /** Once she has orders of her own: what today asks of her, above everything else. */
  function drawToday() {
    todayLine.hidden = !hasOwnOrders() || !data.plan;
    if (todayLine.hidden) return;
    const now = clock.now();
    const { start, makes, packs, pickups, next } = todayOf(data.plan.loads, data.orders, now);
    const list = (sums) => sums.map((one) => `${one.units} ${menuOf(one.menuId).name}`).join(', ');
    const work = makes.length ? list(makes) : packs.length ? words.todayPacks(list(packs)) : '';
    todayLine.textContent = [
      start !== null ? words.todayStarts(clockText(minuteOf(start)), work) : next !== null && words.nextStart(dayAndClock(next, now)),
      pickups.length > 0 && words.todayPickups(pickups.map((order) => `${labelOf(order)} ${clockText(order.pickMinute)}`).join(', ')),
    ].filter(Boolean).join(' ');
    todayLine.hidden = !todayLine.textContent;
  }

  function drawQuestion() {
    menuSelect.replaceChildren(
      ...data.menus.filter((one) => !one.hidden).map((one) => el('option', { value: one.id, selected: one.id === question.menuId }, one.name)),
      el('option', { value: NEW_MENU }, words.newMenu));
    question.rows = rowsFor(menu(), question.rows);
    drawRows();
    drawPickup();
    tries.replaceChildren(
      el('span', {}, words.tryOut),
      button(`${exampleQuestion.units} ${menu().unit}`, () => useUnits(exampleQuestion.units)),
      button(`${biggerQuestion.units} ${menu().unit}`, () => useUnits(biggerQuestion.units)),
      button(words.soonest, askSoonest));
  }

  function drawPickup() {
    dateSelect.replaceChildren(...dateOptions(dayOf(clock.now()), question.day));
    timeBox.replaceChildren(timeSelect({ value: question.minute, label: words.pickTime, onchange: (minute) => { question.minute = minute; askNew(); } }));
  }

  function chooseMenu() {
    if (menuSelect.value !== NEW_MENU) return useMenu(menuSelect.value);
    menuSelect.value = question.menuId;
    menuForm(app, useMenu);
  }

  function useMenu(id) {
    question.menuId = id;
    broken = new Set();
    drawQuestion();
    drawKitchen();
    askNew(true);
  }

  /** This amount alone, of what stands first. */
  function useUnits(units) {
    question.rows = [{ ...question.rows[0], units }];
    drawRows();
    askNew(true);
  }

  /** How many, and of which size or topping. A menu without them has one row and nothing to choose. */
  function drawRows() {
    const one = menu();
    const choices = choicesOf(one);
    const taken = question.rows.map(({ variantId }) => variantId);
    const redraw = (index) => {
      drawRows();
      rowsBox.children[index]?.querySelector('select').focus();
      askNew(true);
    };
    rowsBox.replaceChildren(...question.rows.map((row, index) => {
      const which = choices.length ? ` ${variantOf(one, row.variantId).name}` : '';
      const input = el('input', {
        id: index ? newId('units') : 'units', class: 'number', inputmode: 'numeric', autocomplete: 'off', value: row.units ?? '', 'aria-label': words.amount + which, 'aria-describedby': 'units-problem',
        oninput() {
          row.units = /^\d+$/.test(input.value.trim()) ? Number(input.value) : null;
          askNew();
        },
      });
      input.addEventListener('focus', () => input.select());
      const step = (by) => () => {
        row.units = Math.min(999, Math.max(1, (row.units ?? 0) + by));
        input.value = row.units;
        askNew(true);
      };
      const choiceId = newId('choice');
      const select = choices.length > 0 && el('select', { id: choiceId, onchange() { row.variantId = select.value; redraw(index); } },
        choices.filter(({ id }) => id === row.variantId || !taken.includes(id)).map(({ id, name }) => el('option', { value: id, selected: id === row.variantId }, name)));
      return el('div', { class: 'row' },
        select && el('div', { class: 'choice' }, el('label', { for: choiceId }, variantLabelOf(one)), select),
        el('div', { class: 'stepper' },
          el('button', { type: 'button', 'aria-label': words.less + which, onclick: step(-1) }, '−'),
          input,
          el('button', { type: 'button', 'aria-label': words.more + which, onclick: step(1) }, '+'),
          el('span', { class: 'unit' }, one.unit),
          question.rows.length > 1 && button(choiceWords.remove, () => { question.rows.splice(index, 1); redraw(Math.max(0, index - 1)); }, 'link')));
    }), ...(nextChoice(one, taken) ? [button(choiceWords.add, () => {
      question.rows.push({ variantId: nextChoice(one, taken), units: 1 });
      redraw(question.rows.length - 1);
    }, 'link')] : []));
  }

  // ---- asking
  /** She asks something else than the order that was saved from here. */
  function askNew(atOnce = false) {
    kept = null;
    ask(atOnce);
  }

  /** The order saved from here as it is now, or null when it takes no place in the kitchen any more. */
  function keptOrder() {
    const order = kept && data.orders.find(({ id }) => id === kept.id);
    return order && usesKitchen(order) && pickupOf(order) > clock.now() ? order : null;
  }

  /** The question becomes the saved order: asked again as a second one, it would look refused. */
  function showKept() {
    kept = keptOrder();
    if (kept) {
      question.day = dayFromDate(kept.pickDate);
      question.minute = kept.pickMinute;
      const [group, ...others] = byMenu(kept.items);
      if (!others.length && isOffered(group.menuId)) {
        question.menuId = group.menuId;
        question.rows = group.choices.length ? group.choices.map(({ variantId, units }) => ({ variantId, units })) : [{ variantId: undefined, units: group.units }];
      }
      broken = new Set();
      drawQuestion();
      drawKitchen();
    }
    ask(true);
  }

  function ask(atOnce = false) {
    clearTimeout(timer);
    desk.forget(); // an answer to the old question must not come in under the new one
    soonestBox.replaceChildren();
    box.setAttribute('aria-busy', 'true');
    for (const one of [...box.querySelectorAll('button'), ...below.querySelectorAll('.actions button')]) one.disabled = true;
    timer = setTimeout(askNow, atOnce ? 0 : WAIT);
  }

  function orderNow() {
    return {
      id: ASKED,
      pickDate: dateOfDay(question.day),
      pickMinute: question.minute,
      items: itemsNow(),
    };
  }

  function questionFor(order) {
    return { data: { settings: data.settings, tools: data.tools, menus: data.menus }, state: stateFor(data, clock.now(), order.id === ASKED ? [] : [order]), order };
  }

  function askNow() {
    timer = null;
    const order = (kept = keptOrder()) ?? orderNow();
    const problem = problemWith(openKitchen(data), order, clock.now());
    const text = problem && problemText(problem);
    show(unitsProblem, ['amount', 'tooMany', 'tooManyLoads', 'rest'].includes(problem?.kind) && text); // rest: near the top, there is no answer to see
    question.rows.forEach(({ units }, index) => {
      const input = rowsBox.children[index]?.querySelector('.number');
      if (problem?.kind === 'tooMany' || (problem?.kind === 'amount' && !units)) input?.setAttribute('aria-invalid', 'true');
      else input?.removeAttribute('aria-invalid');
    });
    show(dateProblem, ['past', 'far', 'date'].includes(problem?.kind) && text);
    show(kitchenBox.querySelector('#hours-problem'), problem?.kind === 'hours' && text);
    if (problem?.kind === 'hours') kitchenBox.querySelector('#kitchen-numbers details')?.setAttribute('open', '');
    show(kitchenBox.querySelector('#step-problem'), problem?.kind === 'longStep' && text);
    if (problem || broken.size) {
      desk.forget();
      current = null;
      box.hidden = true;
      below.replaceChildren();
      return;
    }
    if (!current) box.replaceChildren(el('p', { class: 'quiet-text' }, words.loading));
    box.hidden = false;
    desk.ask('fit', questionFor(order), {
      answer(result) {
        current = { order, result, suggestions: [], complete: false };
        drawAnswer();
      },
      suggestion(one) {
        current.suggestions.push(one);
        drawAnswer();
      },
      done() {
        current.complete = true;
        drawAnswer();
      },
      failed() {
        current = null;
        box.removeAttribute('aria-busy');
        box.replaceChildren(el('p', {}, problems.failed));
        below.replaceChildren();
      },
    });
  }

  // ---- the answer
  function drawAnswer() {
    const { result, order } = current;
    box.removeAttribute('aria-busy');
    box.className = `answer ${result.say}`;
    box.replaceChildren(
      ...(order.id === ASKED ? [] : [el('p', {}, words.savedAs(labelOf(order)))]),
      el('h2', {}, words.verdict[result.say]),
      ...(result.say === 'no' ? refusal(result) : [el('p', {}, result.say === 'fits' && icon(CLOCK), promise(app, result))]),
      ...sideNotes(app, result).map(({ text, orderId }) => el('p', {}, text, orderId && ' ', orderId && button(words.look, () => orderSheet(app, orderId), 'link'))),
      button(words.showNumbers, () => openSheet(...numbersSheet(app, order, result), common.close), 'link'));
    drawBelow();
  }

  function refusal(result) {
    const { order, suggestions, complete } = current;
    if (order.id !== ASKED) return [el('p', {}, reasonText(app, order, result))]; // it is kept already: nothing to choose here
    const offers = suggestions.filter((one) => one.kind !== 'atMost');
    const most = suggestions.find((one) => one.kind === 'atMost');
    return [
      el('p', {}, reasonText(app, order, result), result.reason.kind === 'closed' && [' ', el('a', { class: 'link', href: '#kitchen/days' }, dayWords.title)]),
      ...(offers.length ? [el('p', { class: 'small-title' }, words.stillPossible), el('ul', { class: 'offers' }, offers.map((one) => el('li', {}, offer(one))))] : []),
      !complete && el('p', { class: 'quiet-text' }, words.looking),
      complete && !offers.length && el('p', {}, words.noneFound),
      most && el('p', {}, words.atMost(`${most.units} ${menu().unit}`)),
    ].filter(Boolean);
  }

  function offer(one) {
    const date = shortDate(question.day);
    const parts = {
      amount: () => [words.fewer(`${one.units} ${menu().unit}`, date), () => useUnits(one.units)],
      date: () => {
        const day = dayFromDate(one.pickDate);
        return [words.later(`${totalUnits(question.rows)} ${menu().unit}`, shortDate(day)), () => useDay(day)];
      },
      hours: () => [longerText(one), () => workLonger(app, one.days)],
    };
    const [text, use] = parts[one.kind]();
    return el('button', { type: 'button', class: 'offer', onclick: use }, el('span', {}, text), el('span', { class: `say ${one.say}` }, words.say[one.say]));
  }

  function useDay(day) {
    question.day = day;
    drawPickup();
    askNew(true);
  }

  function drawBelow() {
    const { result, order, suggestions, complete } = current;
    const example = menu().isExample;
    const isKept = order.id !== ASKED;
    const reply = () => replyFor({ say: result.say, what: isKept ? itemsLong(order, data.menus) : amount(), pickDate: order.pickDate, pickMinute: order.pickMinute, suggestions, amountOf: amount });
    const ready = !box.hasAttribute('aria-busy') && (result.say !== 'no' || complete);
    const now = clock.now();
    const first = result.say !== 'no' && toBuyFirst(isKept ? { ...data, orders: data.orders.filter(({ id }) => id !== order.id) } : data, now, order, result.plan.loads);
    below.replaceChildren(...[
      first && el('p', { class: 'buy-first' }, words.buyFirst(first.before > now ? dayAndClock(first.before, now) : '', first.names)),
      (example || data.settings.isExample) && el('p', { class: 'example-line' },
        example ? words.exampleMenu(menu().name) : words.exampleKitchen, ' ', button(words.change, () => goToNumbers(example), 'link')),
      isKept
        ? el('div', { class: 'actions' }, button(words.askOther, askOther, 'main'), button(words.openOrder, () => orderSheet(app, order.id)))
        : el('div', { class: 'actions' },
          el('button', { type: 'button', class: result.say === 'no' ? '' : 'main', onclick: () => writeDown(order) }, result.say === 'no' ? words.saveAnyway : words.save)),
      !(isKept && result.say === 'no') && replyButtons(reply, ready),
    ].filter(Boolean));
  }

  function askOther() {
    askNew(true);
    rowsBox.querySelector('.number').focus();
  }

  function writeDown({ pickDate, pickMinute, items }) {
    const draft = items.map((item) => ({ ...item, id: app.newId(), note: '' }));
    orderForm(app, { draft: { items: draft, pickDate, pickMinute }, onsaved(order) {
      kept = order;
      showKept();
      return { label: words.look, run: () => orderSheet(app, order.id) };
    } });
  }

  function replyButtons(reply, ready = true) {
    return el('div', { class: 'actions' },
      el('button', { type: 'button', disabled: !ready, onclick: () => copy(reply()) }, icon(COPY), words.copyReply),
      el('button', { type: 'button', disabled: !ready, onclick: () => window.open(whatsappLink(reply()), '_blank', 'noopener') }, icon(BUBBLE), words.sendReply));
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast(common.copied);
    } catch {
      openSheet(words.copyReply, el('div', {}, el('p', {}, common.copyFailed), el('textarea', { readonly: true, rows: 5, value: text })), common.close);
    }
  }

  function goToNumbers(ofMenu) {
    const section = kitchenBox.querySelector(ofMenu ? '#menu-numbers' : '#kitchen-numbers');
    section.querySelector('details')?.setAttribute('open', '');
    section.scrollIntoView({ block: 'start' });
    section.querySelector('input, select')?.focus({ preventScroll: true });
  }

  // ---- how soon
  function askSoonest() {
    if (timer) { // the numbers were changed just now: ask about them first, or that question would drop this one
      clearTimeout(timer);
      askNow();
    }
    if (box.hidden) return;
    soonestBox.replaceChildren(el('p', { class: 'quiet-text' }, words.looking));
    desk.ask('soonest', questionFor(orderNow()), {
      soonest(found) {
        if (!found) return soonestBox.replaceChildren(el('p', { class: 'soonest' }, words.soonestNone));
        const now = clock.now();
        const [before, date, after] = words.soonestIs(amount(), shortDate(dayFromDate(found.pickDate)), clockText(question.minute));
        const reply = () => soonestReply({ what: amount(), pickDate: found.pickDate, pickMinute: question.minute });
        soonestBox.replaceChildren(el('div', { class: 'soonest' },
          el('p', {}, before, el('strong', {}, date), after, ' ', words.startBy(dayAndClock(found.startsAt, now))),
          button(words.useDate, () => useDay(dayFromDate(found.pickDate))),
          replyButtons(reply)));
      },
      failed: () => soonestBox.replaceChildren(el('p', {}, problems.failed)),
    });
  }

  // ---- the numbers behind it
  function drawKitchen() {
    const one = menu();
    const { settings } = data;
    const week = settings.week.find((day) => day.open) ?? settings.week[0];
    const tools = toolsOf(one);
    const even = isEven(settings.week); // else one line cannot stand for the week, and must not flatten it
    const steamed = tools[0]?.kind === 'steamer' && one.kind !== 'package';

    const line = (options, set, store) => numberLine({
      ...options,
      onvalue(value) {
        if (value === null) broken.add(options.label);
        else {
          broken.delete(options.label);
          set(value);
          keep(store);
        }
        ask();
      },
    });
    const ofKitchen = (options, set, store = 'settings') => line(options, set, store);
    const ofMenu = (options, field) => line({ value: one[field], ...options }, (value) => { one[field] = value; }, 'menus');
    const keep = (store) => {
      if (store === 'menus') one.isExample = false;
      else settings.isExample = false;
      app.save(['settings', store]);
      drawMarks();
      drawShort();
    };
    const setWeek = (field) => (value) => {
      for (const day of settings.week) day[field] = value;
      keep('settings');
      drawCounted();
      ask();
    };

    const minutes = kitchenWords.minutes;
    const kitchenTitle = el('h2');
    const menuTitle = el('h2');
    const correct = (record, store) => button(words.correct, () => {
      record.isExample = false;
      app.save([store]);
      drawMarks();
      if (current) drawBelow();
    }, 'link');
    const menuCorrect = correct(one, 'menus');
    const kitchenCorrect = correct(settings, 'settings');
    const drawMarks = () => {
      kitchenTitle.textContent = settings.isExample ? kitchenWords.example(kitchenWords.yours) : kitchenWords.yours;
      menuTitle.textContent = one.isExample ? kitchenWords.example(one.name) : one.name;
      menuCorrect.hidden = !one.isExample;
      kitchenCorrect.hidden = !settings.isExample;
    };
    drawMarks();

    const short = el('summary');
    const drawShort = () => {
      short.textContent = `${kitchenText(settings, tools)} · ${kitchenWords.open}`;
    };
    drawShort();
    const wasOpen = kitchenBox.querySelector('#kitchen-numbers details')?.open ?? false;
    folded = hasOwnOrders();

    const hours = newId('hours');
    const special = specialSummary(settings, dayOf(clock.now()));
    const kitchenLines = [
      ...tools.map((tool) => ofKitchen({ label: kitchenWords.holds(tool.name, tool.count), value: tool.trays, unit: kitchenWords.trays, high: 40 }, (value) => { tool.trays = value; }, 'tools')),
      el('div', { class: 'line hours' },
        even ? el('label', { for: hours }, kitchenWords.work) : el('span', {}, `${kitchenWords.work}: ${weekText(settings.week)}`),
        even && el('span', { class: 'value' },
          timeSelect({ id: hours, value: week.start, onchange: setWeek('start') }),
          el('span', {}, kitchenWords.until),
          timeSelect({ value: week.end, label: kitchenWords.until, onchange: setWeek('end') })),
        el('p', { class: 'problem', id: 'hours-problem', hidden: true })),
      ofKitchen({ label: kitchenWords.people, value: settings.people, unit: kitchenWords.person, high: 3 }, (value) => { settings.people = value; }),
      el('a', { class: 'back', href: '#kitchen/tools' }, kitchenWords.allSettings),
      special && el('p', { class: 'quiet-text' }, kitchenWords.otherDays(special), ' ', el('a', { class: 'link', href: '#kitchen/days' }, kitchenWords.changeDays)),
    ];

    const menuLines = one.kind === 'package'
      ? [
          ofMenu({ label: kitchenWords.assemble(one.unit), unit: minutes, low: 0, high: 240 }, 'finishPerUnit'),
          el('p', { class: 'quiet-text' }, [kitchenWords.contents(partsText(one, data.menus)), goodsText(one.goods)].filter(Boolean).join(' '), ' ', el('a', { class: 'link', href: '#kitchen/menus' }, packageWords.change)),
        ]
      : [
          ofMenu({ label: one.toolId ? kitchenWords.makes(one.trays) : kitchenWords.makesWithoutTool, unit: one.unit, high: 500 }, 'units'),
          one.toolId && ofMenu({ label: steamed ? kitchenWords.bake.steamer : kitchenWords.bake.oven, unit: minutes, high: 600 }, 'bake'),
          ofMenu({ label: one.toolId ? kitchenWords.prep(1) : kitchenWords.prepWithoutTool, hint: one.toolId && kitchenWords.prepHint, unit: minutes, low: one.toolId ? 0 : 1, high: 600 }, 'prepPerTray'),
        ];

    const counted = el('p', { class: 'counted' });
    const drawCounted = () => {
      counted.replaceChildren(`${kitchenWords.counted} ${[
        !even ? kitchenWords.countedRestByDay : week.breakEnd > week.breakStart && kitchenWords.countedRest(clockText(week.breakStart), clockText(week.breakEnd)),
        settings.tidyMinutes > 0 && kitchenWords.countedTidy(duration(settings.tidyMinutes)),
        one.kind !== 'package' && one.cool > 0 && kitchenWords.countedCool(duration(one.cool)),
        one.kind !== 'package' && one.finishPerUnit > 0 && kitchenWords.countedFinish(one.finishPerUnit, one.unit),
        kitchenWords.countedEarly(one.earliestDaysBefore),
        kitchenWords.countedBefore(duration(settings.prepareBefore)),
      ].filter(Boolean).join(', ')}.`);
    };
    drawCounted();

    const more = el('details', { class: 'more' },
      el('summary', {}, kitchenWords.open),
      one.kind !== 'package' && ofMenu({ label: kitchenWords.cool, unit: minutes, low: 0, high: 1440 }, 'cool'),
      one.kind !== 'package' && ofMenu({ label: kitchenWords.finish(one.unit), unit: minutes, low: 0, high: 240 }, 'finishPerUnit'),
      ofMenu({ label: kitchenWords.early, low: 0, high: 60 }, 'earliestDaysBefore'),
      even && el('div', { class: 'line hours' }, el('span', {}, kitchenWords.rest), el('span', { class: 'value' },
        timeSelect({ value: week.breakStart, label: kitchenWords.rest, onchange: setWeek('breakStart') }),
        el('span', {}, kitchenWords.until),
        timeSelect({ value: week.breakEnd, label: kitchenWords.until, onchange: setWeek('breakEnd') }))),
      ofKitchen({ label: kitchenWords.tidy, value: settings.tidyMinutes, unit: minutes, low: 0, high: 240 }, (value) => { settings.tidyMinutes = value; }),
      ofKitchen({ label: kitchenWords.before, value: settings.prepareBefore, unit: minutes, low: 0, high: 1440 }, (value) => { settings.prepareBefore = value; }));
    more.addEventListener('toggle', drawCounted);
    more.addEventListener('input', () => setTimeout(drawCounted));

    kitchenBox.replaceChildren(
      el('div', { id: 'kitchen-numbers' }, kitchenTitle, folded ? el('details', { class: 'more', open: wasOpen }, short, kitchenLines.filter(Boolean)) : kitchenLines.filter(Boolean), kitchenCorrect),
      el('div', { id: 'menu-numbers' }, menuTitle, menuLines, el('p', { class: 'problem', id: 'step-problem', hidden: true }), menuCorrect),
      counted, more);
  }
}

function show(node, text) {
  if (!node) return;
  node.textContent = text || '';
  node.hidden = !text;
}
