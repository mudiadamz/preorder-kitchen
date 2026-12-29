// S7, the choices within the form of one menu: sizes or toppings, each with its price and the room it takes.
import { button, el, moneyLine, newId, numberLine } from '../dom.js';
import { shortNamesIn, tidyName } from '../menus.js';
import { rupiah } from '../money.js';
import { PLACES, choicesOf, isBlank, newVariant, placeOf, roomOf, variantProblem } from '../variants.js';
import { common, kitchen as kitchenWords, menuForm as formWords, menus as menuWords, variants as words } from '../words.js';

const OWN = 'own';

/**
 * menu: the draft, changed in place. toolKind(): 'oven', 'steamer' or undefined. ontouch(): something was filled in.
 * update(): the price, the unit or the tool of the menu changed. check(): true, or it says what is wrong and goes there.
 */
export function variantLines({ menu, newVariantId, isUsed, toolKind, unitName, ontouch }) {
  menu.variants ??= [];
  const cards = new Map(); // by id: { node, update, refuse }

  const row = (id, label, hint, ...fields) => el('div', { class: 'line' }, el('label', { for: id }, label, hint && el('small', {}, hint)), el('span', { class: 'value wide' }, fields));

  // ---- what the choice is about
  const labelId = newId('variant-label');
  const labelProblem = el('p', { class: 'problem', id: `${labelId}-problem`, role: 'alert', hidden: true });
  const ownLabel = el('input', { maxlength: 20, autocomplete: 'off', placeholder: words.labelExample, 'aria-label': words.label, 'aria-describedby': `${labelId}-problem`, oninput: () => setLabel(ownLabel.value) });
  const label = el('select', { id: labelId, onchange: () => {
    ownLabel.hidden = label.value !== OWN;
    setLabel(label.value === OWN ? ownLabel.value : label.value);
    if (label.value === OWN) ownLabel.focus();
  } }, words.labels.map((value) => el('option', { value }, value)), el('option', { value: OWN }, formWords.otherUnit));
  function setLabel(value) {
    menu.variantLabel = value;
    labelProblem.hidden = true;
    ontouch();
  }
  function showLabel() {
    const isOwn = !words.labels.includes(menu.variantLabel);
    label.value = isOwn ? OWN : menu.variantLabel;
    ownLabel.value = isOwn ? menu.variantLabel ?? '' : '';
    ownLabel.hidden = !isOwn;
  }

  // ---- one choice
  function cardOf(variant) {
    const problem = el('p', { class: 'problem', role: 'alert', hidden: true });
    const nameId = newId('variant');
    const example = words.examples[menu.variantLabel]?.[menu.variants.indexOf(variant)];
    const name = el('input', { id: nameId, value: variant.name, maxlength: 30, autocomplete: 'off', placeholder: example, oninput: () => {
      variant.name = name.value;
      problem.hidden = true;
      card.setAttribute('aria-label', tidyName(name.value) || words.one);
      ontouch();
    } });

    const priceLabel = el('span');
    const price = moneyLine({ label: [priceLabel, el('small', {}, words.priceHint)], value: variant.price, onvalue(amount) {
      if (amount !== null) variant.price = amount;
      ontouch();
    } });

    const placeId = newId('place');
    const placeLabel = el('span');
    const ownPlace = el('div');
    const room = el('p', { class: 'quiet-text' });
    const place = el('select', { id: placeId, onchange: () => {
      if (place.value === OWN) {
        showOwnPlace();
        ownPlace.querySelector('input').focus();
      } else {
        ownPlace.replaceChildren();
        setFactor(PLACES[place.value]);
      }
    } }, Object.entries(words.places).map(([value, text]) => el('option', { value, selected: value === placeOf(variant.factor) }, text)));
    const showOwnPlace = () => ownPlace.replaceChildren(numberLine({
      label: words.ownPlace, hint: words.ownPlaceHint, unit: '%', low: 5, high: 1000, value: Math.round((variant.factor ?? 1) * 100),
      onvalue: (percent) => (percent === null ? ontouch() : setFactor(percent / 100)),
    }));
    if (place.value === OWN) showOwnPlace();
    function setFactor(factor) {
      variant.factor = factor;
      ontouch();
      showRoom();
    }
    function showRoom() {
      const { units, trays } = roomOf(menu, variant.factor);
      room.hidden = !toolKind() || placeOf(variant.factor) === 'same' || unitName() === kitchenWords.trays; // not "1 loyang jadi 2 loyang"
      room.textContent = units ? words.unitsOfTray(units, unitName()) : words.traysOfUnit(trays, unitName());
    }

    const finish = el('div');
    let finishDrawnFor = '';
    function showFinish() {
      const usual = `${unitName()} ${menu.finishPerUnit}`;
      if (finishDrawnFor === usual) return; // what is being typed there stays
      finishDrawnFor = usual;
      finish.replaceChildren(numberLine({
        label: menuWords.finish(unitName()), hint: words.finishHint, unit: kitchenWords.minutes, low: 0, high: 240, value: variant.finishPerUnit ?? '', placeholder: String(menu.finishPerUnit), optional: true,
        onvalue(minutes) {
          if (minutes === undefined) delete variant.finishPerUnit;
          else if (minutes !== null) variant.finishPerUnit = minutes;
          ontouch();
        },
      }));
    }
    const shortId = newId('short');
    const short = el('input', { id: shortId, value: (variant.shortNames ?? []).join(', '), maxlength: 80, autocomplete: 'off', oninput: () => {
      variant.shortNames = shortNamesIn(short.value);
      problem.hidden = true;
      ontouch();
    } });
    const rare = el('details', { class: 'more', open: variant.finishPerUnit !== undefined }, el('summary', {}, words.more),
      finish, row(shortId, menuWords.shortNames, menuWords.shortNamesHint, short));

    const card = el('div', { class: 'item', role: 'group', 'aria-label': tidyName(variant.name) || words.one },
      row(nameId, words.name, '', name), problem,
      price,
      row(placeId, placeLabel, '', place), ownPlace, room,
      rare,
      button(words.remove, () => remove(variant), 'link'));

    return {
      node: card,
      update() {
        priceLabel.textContent = words.price(unitName());
        price.querySelector('input').placeholder = rupiah(menu.price).replace('Rp', '');
        placeLabel.textContent = toolKind() ? words.place : words.placeWithoutTool;
        showFinish();
        showRoom();
      },
      refuse(kind, said) {
        problem.textContent = words.problems[kind];
        problem.hidden = false;
        const isShort = said !== undefined && said !== variant.name;
        if (isShort) rare.open = true;
        (isShort ? short : name).focus();
      },
    };
  }

  /** The line of a removed one. Nothing is lost until the menu is saved, and what an order needs only goes out of sight. */
  function goneOf(variant) {
    const used = isUsed(variant.id);
    const name = tidyName(variant.name) || words.one;
    const back = button(used ? menuWords.show : common.undo, () => {
      delete variant.hidden;
      ontouch();
      show(variant).node.querySelector('input').focus();
    }, 'link');
    return { node: el('div', { class: 'item' }, el('p', { class: 'quiet-text' }, used ? words.isHidden(name) : words.isRemoved(name)), back), update() {} };
  }

  /** Its card, or its line when it is gone: in the place it has already, or behind the others. */
  function show(variant) {
    const before = cards.get(variant.id);
    const card = variant.hidden ? goneOf(variant) : cardOf(variant);
    cards.set(variant.id, card);
    if (before) before.node.replaceWith(card.node);
    else list.append(card.node);
    card.update();
    showParts();
    return card;
  }

  function add() {
    const variant = newVariant(newVariantId());
    menu.variants.push(variant);
    return show(variant);
  }

  function remove(variant) {
    ontouch();
    if (isBlank(variant)) {
      menu.variants.splice(menu.variants.indexOf(variant), 1);
      cards.get(variant.id).node.remove();
      cards.delete(variant.id);
      showParts();
      (list.querySelector('input') ?? starts.querySelector('button')).focus();
    } else {
      variant.hidden = true;
      show(variant).node.querySelector('button').focus();
    }
  }

  // ---- the whole of it
  function start(value) {
    menu.variantLabel = value;
    showLabel();
    const first = add(); // two rows at once: the usual one is a choice as well
    add();
    (value ? first.node.querySelector('input') : ownLabel).focus();
  }
  const starts = el('div', {},
    el('p', { class: 'quiet-text' }, words.why),
    el('div', { class: 'choices' }, words.labels.map((value) => button(value, () => start(value))), button(words.otherLabel, () => start(''))));
  const list = el('div', { class: 'items' });
  const alone = el('p', { class: 'problem', role: 'alert', hidden: true });
  const different = el('p', { class: 'quiet-text' });
  const labelRow = row(labelId, words.label, '', label, ownLabel);
  const more = button(words.add, () => {
    ontouch();
    add().node.querySelector('input').focus();
  });
  const below = el('div', {}, alone, more, different);

  function showParts() {
    const any = choicesOf(menu).length > 0;
    starts.hidden = any;
    labelRow.hidden = !any;
    below.hidden = !any;
    labelProblem.hidden = true;
    alone.hidden = true;
  }

  function update() {
    different.textContent = words.different(toolKind());
    for (const card of cards.values()) card.update();
  }

  function check() {
    const broken = list.querySelector('[aria-invalid]');
    if (broken) {
      const folded = broken.closest('details');
      if (folded) folded.open = true;
      broken.focus();
      return false;
    }
    const problem = variantProblem(menu, isUsed);
    if (!problem) return true;
    if (problem.kind === 'label') {
      labelProblem.textContent = words.problems.label;
      labelProblem.hidden = false;
      ownLabel.focus();
    } else if (problem.kind === 'alone') {
      alone.textContent = words.problems.alone;
      alone.hidden = false;
      more.focus();
    } else {
      cards.get(problem.id).refuse(problem.kind, problem.name);
    }
    return false;
  }

  for (const variant of menu.variants) show(variant);
  showLabel();
  showParts();
  update();
  return { node: el('section', { class: 'variants' }, el('h3', {}, words.title), starts, labelRow, labelProblem, list, below), update, check };
}
