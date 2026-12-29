// The invitation to put the app on the home screen: once, after the first order of her own.
import { button, el, openSheet } from '../dom.js';
import { openMemory, wayToInstall } from '../phone.js';
import { common, phone as words } from '../words.js';
import { saveBackup } from './backup.js';

/** early: what index.html kept from before the app was there ({ offer, onoffer }), missing in tests. */
export function installInvitation(app, notices, early = {}) {
  const memory = openMemory(() => localStorage);
  const close = () => {
    memory.see();
    refresh();
  };

  async function ask() {
    const { offer } = early;
    early.offer = null; // a browser takes its question only once
    close();
    await offer.prompt();
  }

  function refresh() {
    const way = !memory.isSeen() && app.data.orders.some((order) => !order.isExample) && wayToInstall(early.offer);
    notices.set('install', way && {
      text: words.install[way],
      action: way === 'ask' ? { label: words.installNow, run: ask } : { label: words.howTo, run: () => stepsSheet(app) },
      onclose: close,
    });
  }
  early.onoffer = refresh;
  return { refresh };
}

/** On an iPhone the app on the home screen may not see what Safari kept: the backup comes first. */
function stepsSheet(app) {
  const [first, second, third] = words.steps;
  openSheet(words.stepsTitle, el('ol', { class: 'install-steps' },
    el('li', {}, el('p', {}, first), button(words.saveFirst, () => saveBackup(app), 'main')),
    el('li', {}, el('p', {}, second)),
    el('li', {}, el('p', {}, third))), common.close);
}
