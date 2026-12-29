// A file that is made on the phone and lands in its downloads.
import { el } from '../dom.js';

export function saveFile(text, name, type) {
  const link = URL.createObjectURL(new Blob([text], { type }));
  el('a', { href: link, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(link), 60000);
}
