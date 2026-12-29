// S7, what is in a package: its menus with how many of each, and the things she buys ready.
import { button, el } from '../dom.js';
import { rupiah } from '../money.js';
import { contentsProblem, isOption, nextPart, partOptions, priceApart } from '../packages.js';
import { packages as words } from '../words.js';

/** menu: the package that is being filled in; its parts and goods are changed in place. Gives { node, check }. */
export function packageLines({ menu, menus, newPartId, ontouch }) {
  menu.goods ??= [];
  const partList = el('div', { class: 'items' });
  const goodsList = el('div', { class: 'items' });
  const apart = el('p', { class: 'quiet-text' });
  const problem = el('p', { class: 'problem', role: 'alert', hidden: true });
  const addPart = button(words.addPart, () => {
    menu.parts.push(nextPart(menus, menu.parts, newPartId()));
    changed();
    drawParts();
    partList.lastElementChild.querySelector('select').focus();
  });
  const addGood = button(words.addGoods, () => {
    menu.goods.push({ id: newPartId(), name: '', units: 1 });
    drawGoods();
    goodsList.lastElementChild.querySelector('input').focus();
  });

  function changed() {
    ontouch();
    problem.hidden = true;
    const price = priceApart(menu, menus);
    apart.hidden = price === null;
    apart.textContent = price === null ? '' : words.apart(rupiah(price));
  }

  function amountOf(one, name) {
    const units = el('input', { class: 'number', inputmode: 'numeric', autocomplete: 'off', value: one.units ?? '', 'aria-label': words.amount(name), oninput: () => {
      one.units = /^\d+$/.test(units.value.trim()) ? Number(units.value) : null;
      changed();
    } });
    units.addEventListener('focus', () => units.select());
    return units;
  }

  function rowOf(list, one, name, field, unit, draw, back) {
    const isOnly = list === menu.parts && list.length === 1; // a package without a menu has nothing to plan
    return el('div', { class: 'item', 'data-id': one.id },
      field,
      el('div', { class: 'amount' }, amountOf(one, name), unit && el('span', { class: 'unit' }, unit),
        !isOnly && button(words.remove, () => { list.splice(list.indexOf(one), 1); changed(); draw(); back.focus(); }, 'link')));
  }

  function drawParts() {
    partList.replaceChildren(...menu.parts.map((part, index) => {
      const options = partOptions(menus, menu.parts, part);
      const now = options.findIndex((option) => isOption(option, part));
      const select = el('select', { 'aria-label': words.part, onchange: () => {
        const { menuId, variantId } = options[select.value];
        delete part.variantId;
        Object.assign(part, { menuId, ...(variantId && { variantId }) });
        changed();
        drawParts(); // what is chosen here is not offered in the others
        partList.children[index].querySelector('select').focus();
      } }, options.map(({ label }, at) => el('option', { value: String(at), selected: at === now }, label)));
      return rowOf(menu.parts, part, options[now].label, select, options[now].unit, drawParts, addPart);
    }));
    addPart.hidden = !partOptions(menus, menu.parts).length;
  }

  function drawGoods() {
    goodsList.replaceChildren(...menu.goods.map((good) => {
      const name = el('input', { value: good.name, maxlength: 40, autocomplete: 'off', placeholder: words.goodsExample, 'aria-label': words.goodsName, oninput: () => { good.name = name.value; changed(); } });
      return rowOf(menu.goods, good, good.name || words.goodsName, name, '', drawGoods, addGood);
    }));
  }

  drawParts();
  drawGoods();
  const touch = ontouch;
  ontouch = () => {};
  changed(); // the price line, without a change
  ontouch = touch;

  return {
    node: el('section', { class: 'contents' },
      el('h3', {}, words.title), partList, addPart, apart,
      el('h3', {}, words.goodsTitle), el('p', { class: 'quiet-text' }, words.goodsWhy), goodsList, addGood, problem),
    /** Whether it can be kept; if not it says why, and goes there. */
    check() {
      const wrong = contentsProblem(menu);
      if (!wrong) return true;
      const row = [...partList.children, ...goodsList.children].find((one) => one.dataset.id === wrong.id);
      row.append(problem);
      problem.textContent = words.problems[wrong.kind];
      problem.hidden = false;
      row.querySelector(wrong.kind === 'units' ? '.number' : 'input').focus();
      return false;
    },
  };
}
