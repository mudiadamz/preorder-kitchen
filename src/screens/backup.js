// S9, the backup: save it, send it, restore it, and take the restore back.
import { backupIsDue, backupOf, comparison, countsOf, fileNameOf, readBackup } from '../backup.js';
import { clockText, dateOfDay, dayOf, minuteOf, shortDate } from '../dates.js';
import { button, el, openSheet, toast } from '../dom.js';
import { backup as words, common } from '../words.js';

const LARGEST = 30_000_000; // letters; ten years of orders stay far below it

/** "Sen 28 Des 08.00"; with the year when it is another one. */
function whenText(moment, now) {
  const year = dateOfDay(dayOf(moment)).slice(0, 4);
  return `${shortDate(dayOf(moment))}${year === dateOfDay(dayOf(now)).slice(0, 4) ? '' : ` ${year}`} ${clockText(minuteOf(moment))}`;
}

/** Safari forgets a page that is not opened for a week, unless it stands on the home screen. */
function isFragile() {
  const apple = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return apple && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
}

const textOf = async (app, now) => JSON.stringify(backupOf(await app.everything(), now));

async function saveBackup(app) {
  const now = app.clock.now();
  try {
    const link = URL.createObjectURL(new Blob([await textOf(app, now)], { type: 'application/json' }));
    el('a', { href: link, download: fileNameOf(now) }).click();
    setTimeout(() => URL.revokeObjectURL(link), 60000);
  } catch {
    return toast(words.notMade);
  }
  app.backedUp(now);
  toast(words.saved(fileNameOf(now)));
}

// Phones share a text file and refuse a .json one; what is in it is the same, and it restores the same.
const shareable = (text, now) => ({ files: [new File([text], fileNameOf(now, 'txt'), { type: 'text/plain' })] });
const canSend = () => Boolean(navigator.canShare?.(shareable('', 0)));

async function sendBackup(app) {
  const now = app.clock.now();
  try {
    await navigator.share(shareable(await textOf(app, now), now));
  } catch (error) {
    if (error.name !== 'AbortError') toast(words.notSent);
    return;
  }
  app.backedUp(now);
}

/** The small line above the orders, or nothing. */
export function backupReminder(app) {
  if (!backupIsDue(app.data, app.clock.now(), { fragile: isFragile() })) return null;
  return el('p', { class: 'example-line backup-line' }, words.reminder, ' ', button(words.save, () => saveBackup(app), 'link'));
}

export function backupScreen(root, app) {
  const { data, clock } = app;
  const last = el('p');
  const problem = el('p', { class: 'problem', role: 'alert', hidden: true });
  const before = el('div');
  const file = el('input', { type: 'file', hidden: true, 'aria-label': words.restore, onchange: () => read(file.files[0]) });
  root.replaceChildren(
    el('section', {},
      el('h2', {}, words.title),
      last,
      el('p', { class: 'quiet-text' }, words.why),
      el('div', { class: 'actions' }, button(words.save, () => saveBackup(app), 'main'), canSend() && button(words.send, () => sendBackup(app))),
      el('div', { class: 'actions' }, button(words.restore, () => file.click())),
      file, problem, before));

  function refresh() {
    const at = data.settings.lastBackupAt;
    last.textContent = words.last(at === undefined ? words.never : whenText(at, clock.now()));
    drawBefore();
  }

  async function drawBefore() {
    const aside = await app.aside();
    before.replaceChildren(...(aside ? [
      el('p', {}, words.before(whenText(aside.at, clock.now()), words.counts(countsOf(aside.stores)))),
      el('div', { class: 'actions' }, button(words.putBack, putBack)),
    ] : []));
  }

  function complain(text) {
    problem.textContent = text;
    problem.hidden = !text;
  }

  async function read(chosen) {
    file.value = ''; // the same file can be chosen again
    if (!chosen) return;
    complain('');
    const text = chosen.size > LARGEST ? '' : await chosen.text().catch(() => '');
    const { stores, problem: wrong } = readBackup(text);
    if (wrong) return complain(words.problems[wrong]);
    ask(stores);
  }

  /** What the file has and what would go, before anything is touched. */
  function ask(stores) {
    const { found, current, missing } = comparison(stores, data);
    const made = stores.settings.lastBackupAt;
    const sheet = openSheet(words.askTitle, el('div', {},
      el('p', {}, words.inFile(words.counts(found), made === undefined ? '' : whenText(made, clock.now()))),
      el('p', {}, current.orders ? words.replaces(current.orders) : words.replacesNumbers),
      missing > 0 && el('p', { class: 'problem' }, words.missing(missing)),
      el('p', { class: 'quiet-text' }, words.canGoBack),
      el('div', { class: 'actions' },
        button(words.replace, () => { sheet.close(); run(() => app.restore(stores), words.restored); }, 'main'),
        button(words.leave, () => sheet.close()))), common.close);
  }

  const putBack = () => run(() => app.putBack(), words.isBack);

  async function run(change, done) {
    try {
      await change();
    } catch {
      return complain(words.failed);
    }
    toast(done, { label: common.undo, run: () => run(() => app.putBack(), words.isBack) });
  }

  return { refresh };
}
