// "Harusnya udah beres": the question, the steps she takes the tick off, and what the new schedule does to the orders.
import { clockText, dayAndClock, dayOf, duration, minuteOf, shortDate } from '../dates.js';
import { button, el, openSheet, toast } from '../dom.js';
import { openKitchen } from '../kitchen.js';
import { askedNow, doughToAsk, groupsOf, stepsBehind } from '../late.js';
import { pickupOf } from '../planner.js';
import { isOldDough } from '../progress.js';
import { change as changeWords, common, late as words } from '../words.js';
import { labelOf } from './labels.js';
import { rowText, rowTime } from './numbers.js';
import { tooLateSheet } from './too-late.js';

const NAMED = 3; // groups or orders that are named in one sentence
const named = (list) => changeWords.names(list.slice(0, NAMED), Math.max(0, list.length - NAMED));

/** "siapin dan panggang 6 Nastar, siapin 2 Nastar" */
export const behindText = (kitchen, steps) => named(groupsOf(steps).map(({ menuId, toolId, kinds, units, trays }) =>
  words.group(kinds.map((kind) => words.step(kind, toolId === null ? null : kitchen.tool(toolId)?.kind ?? '')), units, trays, kitchen.menu(menuId).name)));

/** "Rina 16.00", with the day when it is another one */
function whoAndWhen(order, now) {
  const pickup = pickupOf(order);
  return `${labelOf(order)} ${dayOf(pickup) === dayOf(now) ? clockText(order.pickMinute) : dayAndClock(pickup, now)}`;
}

/** The lines of what came out, the worst first. */
export function outcomeLines({ lost, tight }, orders, now) {
  const of = (ids) => ids.map((id) => orders.find((order) => order.id === id)).filter(Boolean);
  return [
    lost.length > 0 && words.lost(named(of(lost).map((order) => whoAndWhen(order, now)))),
    tight.length > 0 && words.tight(named(of(tight).map(labelOf))),
    !lost.length && !tight.length && words.inTime,
  ].filter(Boolean);
}

/** What stands above the schedule and the first screen, or null. withLink: also a way in when nothing is asked. */
export function lateBox(app, options = {}) {
  if (app.isPlanning() || !app.data.plan) return null;
  const boxes = [doughBox(app), stepsBox(app, options)].filter(Boolean);
  return boxes.length > 1 ? el('div', {}, boxes) : boxes[0] ?? null;
}

/** "Adonan Nastar ini udah nunggu 2 jam 20 menit, lebih lama dari 2 jam yang kamu isi." The oldest dough first, one at a time. */
export function doughText(kitchen, [first, ...others]) {
  const menu = kitchen.menu(first.menuId);
  const from = others.some(({ menuId }) => menuId === first.menuId) ? clockText(minuteOf(first.readyAt)) : '';
  return words.doughWaited(menu.name, from, duration(waitedFor(first)), duration(menu.doughWait));
}
const waitedFor = ({ waited }) => Math.floor(waited / 5) * 5; // the box is not drawn anew each minute

function doughBox(app) {
  const { data, clock } = app;
  const asked = doughToAsk(data, clock.now());
  if (!asked.length) return null;
  return el('div', { class: 'ask' }, el('p', {}, doughText(openKitchen(data), asked), ' ', words.doughCounted),
    el('div', { class: 'actions' },
      button(words.useDough, () => app.answerDough(asked[0], true)), button(words.makeAgain, () => app.answerDough(asked[0], false))));
}

/** What came out of the last answer, or what should be made by now. */
function stepsBox(app, { withLink = false }) {
  const { data, clock } = app;
  const now = clock.now();
  const news = app.lateNews();
  if (news) {
    const [first, ...more] = outcomeLines(news, data.orders, now);
    return el('div', { class: `ask${news.lost.length ? ' no' : ''}`, role: 'status' },
      el('p', {}, el('strong', {}, first)), more.map((line) => el('p', {}, line)),
      el('div', { class: 'change-actions' },
        waysOut(app, news.lost),
        button(common.undo, news.undo, 'link'),
        button(common.close, news.close, 'link')));
  }
  const asked = askedNow(data, now);
  if (asked.length) {
    return el('div', { class: 'ask' }, el('p', {}, words.shouldBe(behindText(openKitchen(data), asked))),
      el('div', { class: 'actions' }, button(words.yes, () => tellMade(app)), button(words.notYet, () => lateSheet(app))));
  }
  return withLink && stepsBehind(data, now).length ? button(words.open, () => lateSheet(app), 'link') : null;
}

/** For each order that is lost: what can still be done, and a word to its buyer. */
function waysOut(app, lost) {
  const orders = lost.map((id) => app.data.orders.find((order) => order.id === id)).filter(Boolean);
  if (orders.length > 1) return orders.slice(0, NAMED).map((order) => button(words.choicesOf(labelOf(order)), () => tooLateSheet(app, order.id), 'link'));
  return orders.map(({ id, buyer }) => [
    button(words.choices, () => tooLateSheet(app, id), 'link'),
    button(words.tell(buyer), () => tooLateSheet(app, id, { tell: true }), 'link'),
  ]);
}

/** What the clock changes in it. */
export function lateKey({ data, clock }) {
  const now = clock.now();
  const dough = doughToAsk(data, now).map((one) => `${one.id} ${waitedFor(one)}`);
  return [...dough, askedNow(data, now).map(({ id }) => id).join() || String(stepsBehind(data, now).length > 0)].join();
}

function tellMade(app) {
  toast(words.told, { label: common.undo, run: app.tellMade() });
}

/** Every step whose hour has come, ticked. Taking a tick off takes off what comes after it in the same load. */
function lateSheet(app) {
  const { data, clock } = app;
  const kitchen = openKitchen(data);
  const now = clock.now();
  const steps = stepsBehind(data, now);
  const undone = new Set();
  const boxes = new Map();
  const days = [...new Set(steps.map(({ start }) => dayOf(start)))];
  const isDayNamed = days.some((day) => day !== dayOf(now)); // "13.30" of yesterday is not an hour of today

  function set(step, isMade) {
    const own = steps.filter(({ loadId }) => loadId === step.loadId);
    const place = own.indexOf(step);
    own.forEach(({ id }, index) => {
      if (isMade ? index > place : index < place) return;
      if (isMade) undone.delete(id);
      else undone.add(id);
      boxes.get(id).checked = isMade;
    });
    // Dough that is ready for a load that did not go into the oven: whether it is used, she wants to know.
    const dough = steps.filter((one) => one.step === 'tool' && undone.has(one.id) && !undone.has(`${one.loadId}/prep`));
    const isOld = (one) => isOldDough(kitchen, { ...one.loads[0], tool: null }, clock.now());
    const namesOf = (list) => [...new Set(list.map((one) => kitchen.menu(one.menuId).name))].join(', ');
    const old = dough.filter(isOld);
    const good = dough.filter((one) => !isOld(one));
    note.textContent = [good.length && words.doughStays(namesOf(good)), old.length && words.doughIsOld(namesOf(old))].filter(Boolean).join(' ');
    save.disabled = !undone.size;
  }

  const line = (step) => {
    const box = el('input', { type: 'checkbox', checked: true, onchange: () => set(step, box.checked) });
    boxes.set(step.id, box);
    return el('li', {}, el('label', { class: 'tick' }, box,
      el('span', {}, el('span', { class: 'when' }, rowTime(step)), ' ', rowText(kitchen, step), !step.isOver && [' ', el('strong', { class: 'now-mark' }, words.goesOn)])));
  };
  const note = el('p', { class: 'quiet-text', role: 'status' });
  const save = button(words.recount, () => { sheet.close(); app.recount(undone); }, 'main');
  save.disabled = true;
  const sheet = openSheet(words.title, el('div', { class: 'late' },
    el('p', {}, words.hint),
    days.map((day) => [isDayNamed && el('h3', {}, shortDate(day)), el('ul', { class: 'steps' }, steps.filter(({ start }) => dayOf(start) === day).map(line))]),
    note, el('div', { class: 'save-line' }, el('div', { class: 'actions' }, save))), common.close, { stays: true });
}
