// Starts the app: the clock, what is kept on the phone, the tabs; and the one way in which orders change.
import { letGo } from './ahead.js';
import { asideFor } from './backup.js';
import { createClock, readAddress } from './clock.js';
import { dayOf } from './dates.js';
import { openDesk } from './desk.js';
import { hideToast, toast } from './dom.js';
import { openWatch } from './effects.js';
import { exampleKitchen } from './examples.js';
import { openKitchen } from './kitchen.js';
import { answerDough, outcomeOf, recount } from './late.js';
import { createKeeper, keepForOffline, startNewest, watchForNewer } from './offline.js';
import { startOf } from './planner.js';
import { clearedAway, isComplete, isCrowded, planRecord, stateFor } from './progress.js';
import { changeNotice } from './screens/change-notice.js';
import { fitScreen } from './screens/fit.js';
import { installInvitation } from './screens/install.js';
import { kitchenScreen } from './screens/kitchen.js';
import { noticeLine } from './screens/notices.js';
import { ordersScreen } from './screens/orders.js';
import { scheduleScreen } from './screens/schedule.js';
import { shoppingScreen } from './screens/shopping.js';
import { ChangedElsewhere, openStore } from './store.js';
import { bought, notBought, putBack, settle } from './stock.js';
import { isInOrder, tick, untick } from './ticks.js';
import { change as changeWords, common, orders as orderWords, phone as phoneWords, problems } from './words.js';

const TABS = ['fit', 'orders', 'schedule', 'shopping', 'kitchen'];
const KITCHEN = ['settings', 'tools', 'menus'];
const WAIT = 400; // ms after a number of the kitchen changed, before the schedule is made again

const newId = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`; // no randomUUID on plain http

async function start() {
  if (await startNewest(navigator.serviceWorker, () => location.reload())) return;
  const store = await openStore();
  const clock = createClock(location, { storage: safeSessionStorage() });
  const { fill } = readAddress(location);
  if (fill) {
    const { filled } = await import('./fills.js');
    const stores = filled(fill, clock.now());
    if (stores) await store.write(stores);
    forgetFill();
  }

  const kept = await store.read();
  const data = {
    ...(kept.settings ? { settings: kept.settings, tools: kept.tools, menus: kept.menus } : exampleKitchen()),
    orders: kept.orders,
    plan: kept.plan,
    ingredients: kept.ingredients,
    stockMoves: kept.stockMoves,
    shoppingExtras: kept.shoppingExtras,
  };
  const desk = openDesk();
  const watch = openWatch(data);
  const screens = {};
  let shown = null;
  let page = ''; // within a tab: 'menus' of #kitchen/menus
  let planning = false;
  let replanTimer;
  let lateNews = null; // what came of "belum": it holds as long as the schedule it tells of

  const keep = createKeeper(store.kept ? navigator.storage : undefined);
  const notices = noticeLine(document.querySelector('#notice'));
  const showKept = (isKept) => notices.set('kept', !isKept && { text: common.notKept });
  let isOld = false; // another page wrote since this one read: nothing of this one is kept any more

  // One write after the other, and only the last state of a store: typing makes many.
  let writing = Promise.resolve();
  const waiting = new Set();
  function write(names) {
    if (isOld) return tellOld();
    // A first change keeps the whole kitchen: half of it alone could not be read back.
    for (const name of kept.settings ? names : [...names, ...KITCHEN]) waiting.add(name);
    kept.settings ??= data.settings;
    writing = writing.then(async () => {
      if (!waiting.size) return;
      const names = [...waiting];
      const changes = structuredClone(Object.fromEntries(names.map((name) => [name, data[name]])));
      waiting.clear();
      try {
        await store.write(changes);
      } catch (error) {
        for (const name of names) waiting.add(name); // the next write tries them again
        throw error;
      }
      showKept(store.kept);
      if (!changes.orders) return;
      keep(changes.orders);
      invitation.refresh();
    }).catch((error) => {
      if (error instanceof ChangedElsewhere) return tellOld();
      const isFull = error?.name === 'QuotaExceededError';
      if (isFull) notices.set('kept', { text: phoneWords.full, action: { label: phoneWords.again, run: () => write([]) } });
      else showKept(false);
      toast(isFull ? phoneWords.full : common.notKept); // the notice may be above what she sees
    });
  }

  function tellOld() {
    isOld = true;
    waiting.clear();
    const action = { label: phoneWords.reload, run: () => location.reload() };
    notices.set('changed', { text: phoneWords.changed, action });
    toast(phoneWords.changed, action);
  }

  /** She comes back to this page: after an hour, the next day, or from another tab in which she wrote something down. */
  async function comeBack() {
    await writing;
    if (waiting.size) write([]); // the phone was full, and she may have made room
    else if ((isOld || await store.isBehind()) && !document.querySelector('dialog[open]')) return location.reload(); // nothing is half written
    changed(); // hours have gone by, and an order may have been picked up
    lookForNewer();
  }

  /** The newer version that stands ready, now that she says so. */
  async function startNewer() {
    await writing;
    if (!(await startNewest(navigator.serviceWorker, () => location.reload()))) toast(phoneWords.closeOthers);
  }
  let lookForNewer = () => {};

  /** The stock follows the work: every change of the schedule, and the clock. */
  function settleStock() {
    if (document.hidden || isOld) return; // the page she looks at does it: two at once would be in each other's way
    const lists = settle(data, clock.now());
    if (!lists) return;
    Object.assign(data, lists);
    write(Object.keys(lists));
  }

  const changed = () => {
    settleStock();
    screens[shown]?.refresh(page);
  };

  /** Orders that lost their room to spare, and the loads that make them all. */
  function keepPlan(loads, squeezed = []) {
    if (squeezed.length) data.orders = data.orders.map((order) => (squeezed.includes(order.id) ? { ...order, slack: 1 } : order));
    data.plan = planRecord(data, loads, clock.now(), newId);
    write(['orders', 'plan']);
  }

  /** then: called when the new schedule is kept. */
  function replan(then) {
    clearTimeout(replanTimer);
    planning = true;
    desk.ask('replan', { data: { settings: data.settings, tools: data.tools, menus: data.menus }, state: stateFor(data, clock.now()) }, {
      planned({ plan, squeezed }) {
        planning = false;
        keepPlan(plan.loads, squeezed);
        const effect = watch.effect(clock.now());
        if (effect) {
          hideToast(); // "saved", with the same way back
          notice.show(effect);
        } else notice.hide();
        changed();
        then?.();
      },
      failed() {
        planning = false;
        changed();
      },
    });
  }

  /** No schedule is being made any more: the one that is here is the one. */
  function stopPlanning() {
    clearTimeout(replanTimer);
    desk.forget('replan');
    planning = false;
  }

  /** The kitchen as it was before the change that the notice tells of, with its schedule. */
  function takeBack() {
    document.activeElement?.blur(); // or the field she typed in would keep its number
    stopPlanning();
    watch.goBack();
    write([...KITCHEN, 'orders', 'plan']);
    toast(changeWords.isBack);
    changed();
  }

  /** Every store as it is now, also what no screen shows yet. */
  async function everything() {
    await writing;
    return structuredClone({ ...(await store.read()), ...data });
  }

  /** All data at once, or nothing: when it cannot be written the old data stays, here and on the phone. */
  async function replaceAll(stores, beforeRestore) {
    stopPlanning();
    try {
      await store.write({ ...stores, beforeRestore });
      const { settings, tools, menus, orders, plan, ingredients, stockMoves, shoppingExtras } = structuredClone(stores);
      Object.assign(data, { settings, tools, menus, orders, plan, ingredients, stockMoves, shoppingExtras });
      kept.settings = settings;
      invitation.refresh();
      watch.settle();
      notice.hide();
      openScreens();
    } catch (error) {
      if (error instanceof ChangedElsewhere) tellOld();
      throw error;
    } finally {
      if (data.orders.length && !isComplete(data)) replan();
      changed();
    }
  }

  /** Plans again from what she said (see late.js), and tells what came of it. were: the schedule with the work that was late. */
  function planFrom({ plan, state }, were, undone) {
    stopPlanning();
    const before = { orders: data.orders, plan: data.plan };
    data.plan = plan; // a tick or a change that comes before the answer starts from what she said
    planning = true;
    desk.ask('replan', { data: { settings: data.settings, tools: data.tools, menus: data.menus }, state }, {
      planned({ plan: { loads }, squeezed, clashes }) {
        planning = false;
        keepPlan(loads, squeezed);
        watch.settle();
        notice.hide();
        const after = { orders: data.orders, plan: data.plan };
        const close = () => { lateNews = null; changed(); };
        lateNews = {
          ...outcomeOf({ before: were, undone, orders: data.orders, clashes, squeezed }),
          plan: data.plan,
          close,
          undo() {
            if (data.orders !== after.orders || data.plan !== after.plan) return close(); // an order changed since: there is no way back
            Object.assign(data, before);
            write(['orders', 'plan']);
            watch.settle();
            toast(changeWords.isBack);
            close();
          },
        };
        changed();
      },
      failed() {
        planning = false;
        data.plan = before.plan;
        toast(problems.failed);
        changed();
      },
    });
    changed();
  }

  const app = {
    data,
    desk,
    clock,
    newId,
    isPlanning: () => planning,

    save(names) {
      write(names);
      if (!data.orders.length || !names.some((name) => KITCHEN.includes(name))) return;
      watch.touch(Date.now());
      clearTimeout(replanTimer);
      desk.forget('replan'); // a schedule for the old numbers must not be kept as one for the new
      replanTimer = setTimeout(() => {
        if (!watch.cameBack(clock.now())) return replan();
        stopPlanning();
        write(['orders', 'plan']);
        notice.hide();
        changed();
      }, WAIT);
    },

    /** The menus from now on, with a tool that came with them (addTool). Gives the way back. */
    setMenus(menus) {
      write(['tools']);
      return app.setKitchen({ menus });
    },

    /**
     * Settings, tools or menus from now on; what is planned with them follows. Gives the way back: orders that lost
     * their room to spare to these numbers get it back with them.
     */
    setKitchen(changes) {
      const names = Object.keys(changes);
      const before = Object.fromEntries(names.map((name) => [name, data[name]]));
      const slacks = new Map(data.orders.map(({ id, slack }) => [id, slack]));
      const use = (stores) => {
        Object.assign(data, stores);
        app.save(names);
        changed();
      };
      watch.begin();
      use(changes);
      return () => {
        data.orders = data.orders.map((order) => (slacks.has(order.id) ? { ...order, slack: slacks.get(order.id) } : order));
        write(['orders']);
        use(before);
      };
    },

    settleStock,

    /** { shopName, payText }: they stand in the bill, the schedule does not know them. */
    setShop(fields) {
      Object.assign(data.settings, fields);
      write(['settings']);
      changed();
    },

    /** Items and goods of the shopping list go into the stock. Gives the way back. */
    bought(list) {
      settleStock();
      return app.keep(bought(data, clock.now(), list, newId));
    },
    /** Gives the way back, for this ingredient alone: she may have ticked others since. */
    notBought(id) {
      const before = { ingredients: data.ingredients, stockMoves: data.stockMoves };
      const { ingredientId } = data.stockMoves.find((move) => move.id === id);
      app.keep(notBought(data, id));
      return () => app.keep(putBack(data, before, ingredientId));
    },

    /** Lists that no schedule hangs on, from now on: ingredients, stockMoves, shoppingExtras. Gives the way back. */
    keep(changes) {
      // The stock goes back together with what moved it: what was used in the meantime is taken off again.
      const names = [...new Set([...Object.keys(changes), ...('ingredients' in changes ? ['stockMoves'] : [])])];
      const before = Object.fromEntries(names.map((name) => [name, data[name]]));
      const use = (lists) => {
        Object.assign(data, lists);
        write(names);
        changed();
      };
      use(changes);
      return () => use(before);
    },

    /** Kept together with the menu that needs it. */
    addTool(kind, name, trays) {
      const tool = { id: newId(), kind, name, trays, count: 1 };
      data.tools.push(tool);
      return tool;
    },

    /** The orders from now on. With loads: the schedule that answered for them is the one that is kept. */
    setOrders(orders, { loads, squeezed, then } = {}) {
      data.orders = orders;
      if (loads) {
        desk.forget('replan');
        planning = false;
        keepPlan(loads, squeezed);
        watch.settle();
      } else {
        watch.forget();
        write(['orders', 'plan']);
        replan(then);
      }
      notice.hide(); // it told of the orders as they were
      changed();
    },

    /** The same work at other hours. Gives the way back; when the schedule is another one by then, only the pins go. */
    moveWork(loads) {
      const before = data.plan.loads;
      const own = new Set(loads.filter((load) => load.pinned && !before.includes(load)).map(({ id }) => id));
      app.setOrders(data.orders, { loads });
      const after = data.plan;
      return () => {
        if (data.plan === after) return app.setOrders(data.orders, { loads: before });
        data.plan = { ...data.plan, loads: data.plan.loads.map((load) => (own.has(load.id) ? { ...load, pinned: false } : load)) };
        app.setOrders(data.orders);
      };
    },

    /** Work she put into today goes back to where it belongs. When only today has room for it by now, it stays: done(true). */
    letGoOf(ids, done) {
      const taken = data.plan.loads.filter(({ id }) => ids.includes(id));
      const keys = new Set(taken.flatMap((load) => load.for.map(({ key }) => key)));
      const today = dayOf(clock.now());
      const madeToday = (loads) => loads.filter((load) => dayOf(startOf(load)) === today).flatMap((load) => load.for).filter(({ key }) => keys.has(key)).reduce((sum, { share }) => sum + share, 0);
      const others = madeToday(data.plan.loads.filter((load) => !taken.includes(load))); // the same order may have work of its own today
      data.plan = { ...data.plan, loads: letGo(data.plan.loads, ids) };
      app.setOrders(data.orders, { then: () => done(madeToday(data.plan.loads) > others + 0.001) });
    },

    redraw: changed,

    /** A remark on an order that changes nothing in the kitchen. */
    note(orders) {
      data.orders = orders;
      write(['orders']);
      changed();
    },

    /** Work she did, or did not do after all: `parts` of a row in the schedule. The rest of it stays where it is. */
    tick(parts, isDone) {
      const kitchen = openKitchen(data);
      const now = clock.now();
      const before = data.plan.loads;
      const ticked = isDone ? tick(kitchen, before, parts, now, newId()) : untick(before, parts);
      // Its oven may have moved since: work that is not made after all is then planned from the beginning.
      const loads = ticked.filter((load) => isDone || before.includes(load) || isInOrder(kitchen, load));
      data.plan = { ...data.plan, loads };
      write(['plan']);
      // A way back from before this tick would lose it.
      hideToast();
      notice.hide();
      const givenAway = !isDone && (loads.length < ticked.length || isCrowded(kitchen, loads, now)); // its hours have other work in them by now
      if (isComplete(data) && !givenAway) watch.settle();
      else watch.forget();
      if (planning || givenAway) replan(); // what is being worked out does not know of it
      changed();
    },

    updateOrder(id, fields) {
      app.setOrders(data.orders.map((order) => (order.id === id ? { ...order, ...fields } : order)));
    },

    /** Gives the way back. The old schedule returns with the orders, unless something else changed since. */
    removeOrders(ids) {
      const gone = data.orders.filter((order) => ids.includes(order.id));
      const before = { orders: data.orders, loads: data.plan?.loads };
      data.plan = clearedAway(data.plan, gone, clock.now());
      const after = data.orders.filter((order) => !ids.includes(order.id));
      app.setOrders(after);
      return () => {
        if (data.orders === after && before.loads) app.setOrders(before.orders, { loads: before.loads });
        else app.setOrders([...data.orders, ...gone]);
      };
    },

    lateNews: () => (lateNews?.plan === data.plan ? lateNews : null),

    /** She said that all is made that should be. Gives the way back. */
    tellMade() {
      const before = data.plan;
      const after = { ...before, toldAt: clock.now() };
      const use = (plan) => { data.plan = plan; write(['plan']); changed(); };
      use(after);
      return () => data.plan === after && use(before);
    },

    /** These steps (their ids, see late.js) are not made: they, and all that is still to come, are planned from now on. */
    recount: (undone) => planFrom(recount(data, clock.now(), undone), data.plan, undone),

    /** Dough that waited too long (see doughToAsk): she uses it all the same, or makes it again. */
    answerDough: (dough, isUsed) => planFrom(answerDough(data, clock.now(), dough, isUsed), { loads: [dough.load] }, new Set([`${dough.id}/tool`])),

    /** The first screen, asking about this date. */
    askForDay(day) {
      screens.fit.useDay(day);
      location.hash = 'fit';
    },

    everything,
    aside: () => store.aside(),

    /** A backup was made of all there is now. */
    backedUp(now) {
      data.settings.lastBackupAt = now;
      write(['settings']);
      changed();
    },

    async restore(stores) {
      await replaceAll(stores, asideFor(stores, await everything(), await store.aside(), clock.now()));
    },

    /** Changes places with the data that was set aside: what is here now can be put back in the same way. */
    async putBack() {
      const before = await store.aside();
      if (before) await replaceAll(before.stores, { at: clock.now(), stores: await everything() });
    },

    removeExamples() {
      const undo = app.removeOrders(data.orders.filter((order) => order.isExample).map((order) => order.id));
      toast(orderWords.examplesGone, { label: common.undo, run: undo });
    },
  };

  const notice = changeNotice(document.querySelector('#change'), app, { look: () => { location.hash = 'orders'; }, undo: takeBack });

  function openScreens() {
    screens.fit = fitScreen(document.querySelector('#fit-content'), app);
    screens.orders = ordersScreen(document.querySelector('#orders-content'), app);
    screens.schedule?.leave();
    screens.schedule = scheduleScreen(document.querySelector('#schedule-content'), app);
    screens.shopping = shoppingScreen(document.querySelector('#shopping-content'), app);
    screens.kitchen = kitchenScreen(document.querySelector('#kitchen-content'), app);
  }
  const invitation = installInvitation(app, notices, globalThis.early);
  openScreens();
  showKept(store.kept);
  if (store.kept) invitation.refresh();
  keep(data.orders);

  function showTab(event) {
    const [asked, inside = ''] = location.hash.slice(1).split('/');
    const current = TABS.includes(asked) ? asked : TABS[0];
    if (shown !== current) screens[shown]?.leave?.();
    shown = current;
    page = inside;
    for (const tab of TABS) {
      document.querySelector(`#${tab}`).hidden = tab !== current;
      const link = document.querySelector(`nav a[href="#${tab}"]`);
      if (tab === current) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    changed();
    scrollTo(0, 0);
    if (!event) return; // just opened: nothing to tell yet
    // A screen reader reads the title of what she came to, and Tab goes on from there, not from a link that is gone.
    const title = screens[current].title?.() ?? document.querySelector(`#${current} h1`);
    title.setAttribute('tabindex', '-1');
    title.focus({ preventScroll: true });
  }
  addEventListener('hashchange', showTab);
  if (globalThis.early) removeEventListener('hashchange', globalThis.early.tab);
  document.addEventListener('visibilitychange', () => !document.hidden && comeBack());
  if (data.orders.length && !isComplete(data)) replan(); // closed before the schedule was made
  else watch.settle();
  showTab();
  const registration = await keepForOffline(navigator.serviceWorker, location);
  lookForNewer = watchForNewer(registration, navigator.serviceWorker, () => notices.set('newer', { text: phoneWords.newer, action: { label: phoneWords.reload, run: startNewer } }));
}

function forgetFill() {
  const url = new URL(location);
  url.searchParams.delete('fill');
  history.replaceState(null, '', url);
}

function safeSessionStorage() {
  try {
    return sessionStorage;
  } catch {
    return undefined;
  }
}

start().catch((error) => {
  document.querySelector('#failed').hidden = false;
  throw error;
});
