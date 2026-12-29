// A text to read before it goes anywhere: copied, or sent with WhatsApp.
import { button, el, openSheet, toast } from '../dom.js';
import { whatsappLink } from '../texts.js';
import { common, share as words } from '../words.js';

const LETTERS = 32; // about what a line takes on a narrow phone

/** phone: whom WhatsApp opens for; below(close): something more to do about the text */
export function shareSheet(title, text, { phone = '', below } = {}) {
  const lines = text.split('\n').reduce((sum, line) => sum + Math.ceil((line.length + 1) / LETTERS), 0);
  const box = el('textarea', { readonly: true, rows: Math.min(12, lines + 1), 'aria-label': title, value: text });
  const failed = el('p', { class: 'problem', role: 'alert', hidden: true }, common.copyFailed);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      failed.hidden = false;
      box.focus();
      box.select();
      return;
    }
    sheet.close(); // the message would stand under the sheet
    toast(common.copied);
  }

  const sheet = openSheet(title, el('div', {}, box, failed, below?.(() => sheet.close()),
    el('div', { class: 'actions' }, button(words.copy, copy, 'main'), button(words.send, () => window.open(whatsappLink(text, phone), '_blank', 'noopener')))), common.close);
}
