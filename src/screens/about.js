// S7, "Tentang": what is counted, what is not, that it is no promise, and where her data is.
import { aboutFacts } from '../about.js';
import { button, el } from '../dom.js';
import { about as words, backup as backupWords } from '../words.js';
import { saveBackup } from './backup.js';

export function aboutPage(app, back) {
  const place = el('div');
  const node = el('div', { class: 'about' }, el('p', {}, el('a', { class: 'back', href: '#kitchen' }, back)), el('h2', {}, words.title), place);
  const part = (title, lines) => [el('h3', {}, title), el('ul', {}, lines.map((line) => el('li', {}, line)))];

  let drawn = '';

  function refresh() {
    const facts = aboutFacts(app.data);
    if (JSON.stringify(facts) === drawn) return; // who is on its button stays there
    drawn = JSON.stringify(facts);
    const { room, swap, tools, examples } = facts;
    place.replaceChildren(
      ...part(words.counted, [...(tools.length ? [words.turns(tools, swap)] : []), words.hours, words.orders, words.verdicts(room)]),
      ...part(words.notCounted, words.leftOut),
      ...part(words.noPromise, [
        words.yourNumbers,
        ...(examples ? [[words.examples(examples), ' ', el('a', { href: '#kitchen/menus' }, words.changeThem)]] : []),
        words.maybeAnother,
        words.misread,
      ]),
      ...part(words.yourData, words.dataLines),
      el('div', { class: 'actions' }, button(backupWords.save, () => saveBackup(app))),
      el('p', { class: 'quiet-text' }, words.madeBy, ' ', el('a', { class: 'link', href: 'https://admuiux.com/', target: '_blank', rel: 'noopener' }, 'Adam Mudianto')));
  }
  return { node, refresh };
}
