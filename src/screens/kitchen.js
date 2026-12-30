// S7, the kitchen: a page of places to go, each with an address of its own (#kitchen/menus), so the back gesture works.
import { dayOf } from '../dates.js';
import { button, el, keepingFocus, nextQuestion, openSheet } from '../dom.js';
import { plainMenu } from '../examples.js';
import { examplesLeft } from '../menus.js';
import { rupiah } from '../money.js';
import { goodsText, isPackage, newPackage, partsText } from '../packages.js';
import { specialSummary } from '../special-days.js';
import { inHerTools } from '../tools.js';
import { choicesOf, lowestPrice } from '../variants.js';
import { about as aboutWords, common, ingredients as ingredientWords, kitchen as kitchenWords, menus as words, orders as orderWords, packages as packageWords, shop as shopWords, specialDays as dayWords, tools as toolWords, variants as variantWords } from '../words.js';
import { aboutPage } from './about.js';
import { backupScreen } from './backup.js';
import { ingredientsPage } from './ingredients.js';
import { menuEditor } from './menu-editor.js';
import { shopPage, shopSummary } from './shop.js';
import { specialDaysPage } from './special-days.js';
import { tablesPart } from './tables.js';
import { toolsPage, toolsSummary } from './tools.js';

/** refresh(page): 'menus', 'tools', 'days', 'ingredients', 'bill', 'about', or nothing for the first page */
export function kitchenScreen(root, app) {
  const { data } = app;
  const counts = el('span', { class: 'what' });
  const hours = el('span', { class: 'what' });
  const special = el('span', { class: 'what' });
  const bought = el('span', { class: 'what' });
  const shop = el('span', { class: 'what' });
  const backupBox = el('div');
  const place = (page, title, what) => el('li', {}, el('a', { class: 'place', href: `#kitchen/${page}` }, el('span', { class: 'who' }, title), what));
  const home = el('div', {},
    el('ul', { class: 'places' }, place('menus', words.title, counts), place('tools', toolWords.title, hours), place('days', dayWords.title, special), place('ingredients', ingredientWords.title, bought), place('bill', shopWords.title, shop), place('about', aboutWords.title, el('span', { class: 'what' }, aboutWords.short))),
    backupBox, tablesPart(app));
  const backup = backupScreen(backupBox, app);
  const pages = { menus: menusPage(app), tools: toolsPage(app), days: specialDaysPage(app), ingredients: ingredientsPage(app), bill: shopPage(app, words.back), about: aboutPage(app, words.back) };
  root.replaceChildren(home, ...Object.values(pages).map(({ node }) => node));
  let open = null;

  /** Drawn anew too when a schedule is ready, a moment after a menu or a tool was saved. */
  const refresh = (page) => keepingFocus(root, () => draw(page), () => nextQuestion(root, 'kitchen'));

  function draw(page) {
    open = Object.hasOwn(pages, page) ? pages[page] : null;
    home.hidden = Boolean(open);
    for (const one of Object.values(pages)) one.node.hidden = one !== open;
    if (open) return open.refresh();
    counts.textContent = countText(data.menus);
    hours.textContent = toolsSummary(data);
    special.textContent = specialSummary(data.settings, dayOf(app.clock.now())) || dayWords.noneShort;
    bought.textContent = data.ingredients.length ? ingredientWords.count(data.ingredients.length) : ingredientWords.noneShort;
    shop.textContent = shopSummary(data.settings);
    backup.refresh();
  }
  /** The title of the page within this tab, or null on its first one. */
  return { refresh, title: () => open?.node.querySelector('h2') };
}

const shown = (menus) => menus.filter((menu) => !menu.hidden);
const countText = (menus) => words.counts(shown(menus).filter((menu) => !isPackage(menu)).length, shown(menus).filter(isPackage).length);

function menusPage(app) {
  const { data } = app;
  const examples = el('p', { class: 'quiet-text' }, words.examplesHere);
  const list = el('ul', { class: 'orders' });
  const packages = el('section', {});
  const hiddenCount = el('summary');
  const hiddenList = el('ul', { class: 'orders' });
  const hidden = el('details', { class: 'more' }, hiddenCount, hiddenList);
  const node = el('div', { class: 'menus' },
    el('p', {}, el('a', { class: 'back', href: '#kitchen' }, words.back)),
    el('h2', {}, words.title),
    el('div', { class: 'actions' }, button(words.add, () => add(false), 'main'), button(packageWords.add, () => add(true))),
    examples, list, packages, hidden);

  /** Which oven, when there is more than one to choose from. */
  function bakesText(menu) {
    const { kind, name } = data.tools.find(({ id }) => id === menu.toolId);
    return words.bakes(menu.bake, kind, data.tools.filter((tool) => tool.kind === kind).length > 1 && name);
  }

  function rowOf(menu) {
    const parts = isPackage(menu)
      ? [partsText(menu, data.menus)]
      : [
          !(menu.unit === kitchenWords.trays && menu.units === menu.trays) && `${menu.toolId ? kitchenWords.makes(menu.trays) : kitchenWords.makesWithoutTool} ${menu.units} ${menu.unit}`,
          menu.toolId && bakesText(menu),
          words.early(menu.earliestDaysBefore),
        ].filter(Boolean);
    const { price, varies } = lowestPrice(menu);
    const choices = choicesOf(menu).map(({ name }) => name);
    return el('li', { 'data-id': menu.id }, el('button', { type: 'button', class: 'order', onclick: () => menuEditor(app, menu) },
      el('strong', { class: 'who' }, menu.name),
      el('span', { class: 'state' }, menu.isExample && el('span', {}, orderWords.example), el('span', {}, !price ? words.noPrice : varies ? variantWords.from(rupiah(price)) : rupiah(price))),
      el('span', { class: 'what' }, parts.join(', ')),
      menu.goods?.length > 0 && el('span', { class: 'what' }, goodsText(menu.goods)),
      choices.length > 0 && el('span', { class: 'what' }, `${menu.variantLabel}: ${choices.join(', ')}`)));
  }

  /** From an example, or from nothing. */
  function add(wantsPackage) {
    const blank = () => menuEditor(app, wantsPackage ? newPackage(data.menus, app.newId) : inHerTools({ ...plainMenu, id: app.newId(), name: '', shortNames: [], variants: [] }, data.tools));
    const left = examplesLeft(data.menus).filter((example) => isPackage(example) === wantsPackage);
    if (!left.length) return blank();
    const choose = (start) => () => { sheet.close(); start(); };
    const sheet = openSheet(wantsPackage ? packageWords.newTitle : words.newTitle, el('div', {},
      el('div', { class: 'actions' }, button(words.blank, choose(blank), 'main')),
      el('p', { class: 'small-title' }, words.fromExample),
      el('div', { class: 'choices' }, left.map((example) => button(example.name, choose(() => menuEditor(app, inHerTools(example, data.tools))))))), common.close);
  }

  function refresh() {
    const seen = shown(data.menus);
    const away = data.menus.filter((menu) => menu.hidden);
    examples.hidden = !seen.some((menu) => menu.isExample);
    list.replaceChildren(...seen.filter((menu) => !isPackage(menu)).map(rowOf));
    const sets = seen.filter(isPackage);
    packages.replaceChildren(...(sets.length ? [el('h3', {}, words.packages), el('ul', { class: 'orders' }, sets.map(rowOf))] : []));
    hidden.hidden = !away.length;
    hiddenCount.textContent = words.hiddenOnes(away.length);
    hiddenList.replaceChildren(...away.map(rowOf));
  }
  return { node, refresh };
}
