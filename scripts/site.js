// Copies what goes online into site/, with the list of files that the service worker keeps for use without internet.
// The files stay as they are, nothing is bundled: the list and its version cannot be forgotten this way.
import { createHash } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SHOWN = ['index.html', 'style.css', 'manifest.webmanifest', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png']; // with all of src/: the app itself
const ONLINE_ONLY = ['service-worker.js', 'docs/og.png'];

/** { files, version }: every file of the app, and a version that changes when one of them does. */
export function offlineFiles(root) {
  const code = readdirSync(join(root, 'src'), { recursive: true }).map((name) => `src/${String(name).replaceAll('\\', '/')}`).filter((name) => name.endsWith('.js')).sort();
  const names = [...SHOWN, ...code];
  const hash = createHash('sha256');
  for (const name of names) hash.update(`${name}\n`).update(readFileSync(join(root, name))).update('\n');
  return { version: hash.digest('hex').slice(0, 12), files: names.map((name) => (name === 'index.html' ? './' : name)) };
}

export function makeSite(root, out) {
  const list = offlineFiles(root);
  rmSync(out, { recursive: true, force: true });
  const names = list.files.map((name) => (name === './' ? 'index.html' : name));
  for (const name of [...names, ...ONLINE_ONLY]) cpSync(join(root, name), join(out, name));
  writeFileSync(join(out, 'offline-files.js'), `self.OFFLINE = ${JSON.stringify(list, null, 1)};\n`);
  return list;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const { version, files } = makeSite(root, join(root, 'site'));
  console.log(`site/ is ready: ${files.length} files for offline use, version ${version}`);
}
