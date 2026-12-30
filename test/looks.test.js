// What can be held to without a browser: colours that can be read, light and dark; sizes that fit a small phone with
// letters twice as big (320 px / 32 px = 10rem, 9rem between the edges); and what a screen reader is told.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const css = read('style.css').replace(/\/\*[\s\S]*?\*\//g, '');
const NARROW = 9; // rem

const coloursOf = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map(([, name, colour]) => [name, colour]));
const [lightBlock, darkBlock] = [...css.matchAll(/:root\s*\{([^}]*)\}/g)].map(([, block]) => block);
const light = coloursOf(lightBlock);
const dark = coloursOf(darkBlock);

function brightness(colour) {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16) / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
function contrast(one, other) {
  const [low, high] = [brightness(one), brightness(other)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

/** Every rule outside the blocks for special cases: [selector, declarations] */
const rules = [...css.replace(/@media[^{]*\{(?:[^{}]*\{[^}]*\})*[^{}]*\}/g, '').matchAll(/([^{}]+)\{([^}]*)\}/g)].map(([, selector, body]) => [selector.trim(), body]);

test('the way colours are measured: black on white is 21, a colour on itself 1', () => {
  assert.equal(Math.round(contrast('#000000', '#ffffff')), 21);
  assert.equal(contrast('#a8401c', '#a8401c'), 1);
});

test('words can be read on what they stand on, light and dark', () => {
  const pairs = [
    ...['text', 'soft', 'accent', 'no', 'tight', 'fits'].flatMap((ink) => [[ink, 'page'], [ink, 'card']]),
    ...['fits', 'tight', 'no'].flatMap((say) => [[say, `${say}-back`], ['text', `${say}-back`]]),
    ['accent', 'tight-back'], ['soft', 'fits-back'], // a link in a remark; the hour of what goes on now
    ['on-accent', 'accent'], ['page', 'text'], // the main button; the message at the bottom
  ];
  for (const [name, colours] of Object.entries({ light, dark })) {
    for (const [ink, back] of pairs) {
      const found = contrast(colours[ink], colours[back]);
      assert.ok(found >= 4.5, `${name}: ${ink} on ${back} is ${found.toFixed(2)}`);
    }
    for (const back of ['card', 'page']) assert.ok(contrast(colours.field, colours[back]) >= 3, `${name}: the edge of a field on ${back}`);
  }
});

test('dark has every colour that light has, and no rule asks for one that is not there', () => {
  assert.deepEqual(Object.keys(dark), Object.keys(light));
  const known = new Set([...lightBlock.matchAll(/--([\w-]+):/g)].map(([, name]) => name));
  for (const [, name] of css.matchAll(/var\(--([\w-]+)\)/g)) assert.ok(known.has(name), name);
  const outside = css.replace(/:root\s*\{[^}]*\}/g, '');
  assert.deepEqual(outside.match(/#[0-9a-f]{3,8}\b(?=[^{}]*[;}])/g), null, 'a colour of its own does not follow the dark');
});

test('the bar of the phone has the colour of the page, light and dark', () => {
  const html = read('index.html');
  for (const [name, colours] of Object.entries({ light, dark })) assert.ok(html.includes(`content="${colours.page}" media="(prefers-color-scheme: ${name})"`), name);
});

test('nothing is made paler than it can be read, but what cannot be used', () => {
  const pale = rules.filter(([, body]) => /opacity:\s*(0?\.\d+|0)\b/.test(body)).map(([selector]) => selector);
  assert.deepEqual(pale, ['button:disabled']);
});

test('letters twice as big on 320 px: nothing is wider than the page', () => {
  for (const [selector, body] of rules) {
    assert.ok(!/white-space:\s*nowrap/.test(body), `${selector} cannot go on in a next line`);
    for (const [, what, value] of body.matchAll(/(?:^|[;\s])(width|min-width|flex-basis|flex):\s*([^;]+)/g)) {
      if (/min\(|max-width/.test(what === 'width' ? body : value)) continue; // it gives way
      for (const [, size] of value.matchAll(/([\d.]+)rem/g)) assert.ok(Number(size) <= NARROW, `${selector}: ${what} ${value}`);
      for (const [, size] of value.matchAll(/([\d.]+)px/g)) assert.ok(Number(size) <= 144, `${selector}: ${what} ${value}`);
    }
    for (const [, size] of body.matchAll(/minmax\(([\d.]+)rem/g)) assert.ok(Number(size) <= NARROW, `${selector}: a column of ${size}rem`);
  }
});

test('letters are never smaller than 16 px, and grow with the letters of the phone', () => {
  for (const [selector, body] of rules) {
    assert.ok(!/font(-size)?:[^;]*\d(px|pt)/.test(body), `${selector}: a fixed size does not grow`);
    for (const [, size] of body.matchAll(/font-size:\s*(?:min\()?([\d.]+)r?em/g)) assert.ok(Number(size) >= 1, `${selector}: ${size}`);
  }
  assert.doesNotMatch(read('index.html'), /user-scalable|maximum-scale/);
});

// ---- what a screen reader is told

class Node {
  constructor(tag) { Object.assign(this, { tag, attributes: {}, children: [], textContent: '', hidden: false }); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener() {}
  append(...more) { this.children.push(...more); }
}

test('yes is written out, a list is called a list, and a wrong field says so until it is right', async () => {
  globalThis.document = { createElement: (tag) => new Node(tag) };
  const { el, sayWrong } = await import('../src/dom.js');
  assert.equal(el('div', { 'aria-busy': true }).attributes['aria-busy'], 'true');
  assert.equal(el('form', { novalidate: true }).attributes.novalidate, '');
  assert.equal(el('ul').attributes.role, 'list');

  const [input, problem] = [el('input'), el('p', { hidden: true })];
  sayWrong(input, problem, 'Isi angka');
  assert.deepEqual([input.attributes['aria-invalid'], problem.textContent, problem.hidden], ['true', 'Isi angka', false]);
  sayWrong(input, problem, '');
  assert.deepEqual([input.attributes['aria-invalid'], problem.textContent, problem.hidden], [undefined, '', true]);
});

test('a list drawn anew keeps the focus on the same row, and goes on to what comes next when the row is gone', async () => {
  const { keepingFocus } = await import('../src/dom.js');
  const nodeOf = (tagName, textContent, id, disabled = false) => ({
    tagName, textContent, disabled, getAttribute: () => null, closest: () => (id ? { getAttribute: () => id } : null), focus() { document.activeElement = this; },
  });
  const body = nodeOf('BODY', '');
  const next = nodeOf('H1', 'Order');
  let nodes;
  const root = { contains: (node) => nodes.includes(node), querySelectorAll: () => nodes };
  const drawn = (before, at, after) => {
    nodes = before;
    globalThis.document = { activeElement: at };
    keepingFocus(root, () => {
      nodes = after;
      if (before.includes(at) && !after.includes(at)) document.activeElement = body; // as a browser does
    }, () => next);
    return document.activeElement;
  };
  const [rina, budi] = [nodeOf('INPUT', '', 'rina'), nodeOf('INPUT', '', 'budi')];
  const again = [nodeOf('BUTTON', 'Budi', 'budi'), nodeOf('INPUT', '', 'rina'), nodeOf('INPUT', '', 'budi')];
  assert.equal(drawn([rina, budi], budi, again), again[2], 'the box of the same order, not the first box or its button');
  assert.equal(drawn([rina, budi], budi, [again[1]]), next, 'that order is gone');
  const [yes, off, on] = [nodeOf('BUTTON', 'Udah'), nodeOf('BUTTON', 'Udah', null, true), nodeOf('BUTTON', 'Udah')];
  assert.equal(drawn([yes], yes, [off, on]), on, 'a button by its words, one that can be used');
  assert.equal(drawn([rina], body, again), body, 'who was somewhere else stays there');
  assert.equal(drawn([rina, budi], rina, [rina]), rina, 'what was not drawn anew keeps it');
});

test('a sheet that closes gives the focus back to the same row, also when the list was drawn anew behind it', async () => {
  const { comeBackTo } = await import('../src/dom.js');
  const nodeOf = (tagName, textContent, id) => ({
    tagName, textContent, getAttribute: () => null, setAttribute() {}, closest: (selector) => (selector === '[data-id]' && id ? { getAttribute: () => id } : null), focus() { document.activeElement = this; },
  });
  const [body, title, sheetTitle] = [nodeOf('BODY', ''), nodeOf('H1', 'Order'), nodeOf('H2', 'Tempel chat')];
  const [rina, budi, fix] = [nodeOf('BUTTON', 'Rina 2 toples', 'rina'), nodeOf('BUTTON', 'Budi', 'budi'), nodeOf('BUTTON', 'Betulin', 'budi')];
  const partOf = (nodes, heading, hidden = false) => ({ hidden, querySelectorAll: () => nodes, querySelector: (tag) => (heading.tagName.toLowerCase() === tag ? heading : null) });
  const back = (place, { at = body, sheets = [] } = {}) => {
    globalThis.document = {
      body, activeElement: at, querySelectorAll: () => sheets,
      querySelector: () => ({ children: [partOf([budi], nodeOf('H1', 'Jadwal'), true), partOf([rina, budi], title)] }),
    };
    comeBackTo(place);
    return document.activeElement;
  };
  assert.equal(back('BUTTON budi'), budi, 'the row of that order, whatever it says now');
  assert.equal(back('BUTTON gone'), title, 'that row is gone: the title of the open screen');
  assert.equal(back('BUTTON budi', { at: rina }), rina, 'the browser or the next sheet has given it a place');
  assert.equal(back('BUTTON budi', { sheets: [partOf([fix], sheetTitle)] }), fix, 'a sheet below comes before the screen');
  assert.equal(back(null, { sheets: [partOf([fix], sheetTitle)] }), sheetTitle, 'and has a title of its own');
  const gone = { ...rina, closest: () => ({}) };
  assert.equal(back(null, { at: gone }), title, 'the button of a message that has just gone');
});

test('whatever is asked with buttons is a group named by its question', () => {
  for (const name of readdirSync(new URL('../src/screens/', import.meta.url))) {
    const source = readFileSync(new URL(`../src/screens/${name}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /el\('div', \{ class: 'ask' \}/, `${name}: use question() of dom.js`);
  }
});

test('no screen writes an empty yes, and a button that is only a sign has a name', () => {
  const files = [...readdirSync(new URL('../src/screens/', import.meta.url)).map((name) => `src/screens/${name}`), 'src/app.js', 'src/dom.js'];
  for (const name of files) {
    const code = read(name);
    assert.doesNotMatch(code, /toggleAttribute\('aria-/, name); // it writes aria-…="", which means no
    assert.doesNotMatch(code, /button\('(?:[^\p{L}\p{N}']|\\u[\da-f]{4})'/u, `${name}: use el('button', { 'aria-label' … })`);
  }
});
