// The real service worker, run against the real site/, with a made-up browser around it.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { makeSite, offlineFiles } from '../scripts/site.js';
import { createKeeper, keepForOffline, startNewest, worksOffline } from '../src/offline.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const HOME = 'https://kitchen.test/';
const folder = mkdtempSync(join(tmpdir(), 'preorder-kitchen-'));
after(() => rmSync(folder, { recursive: true, force: true }));
const site = join(folder, 'site');
const list = makeSite(ROOT, site);

/** The internet, the caches of a phone, and the service worker of `from` in them. */
function browser({ from = site, caches = new Map(), pages = 1 } = {}) {
  const net = { on: true, asked: [] };
  const say = { skipped: false, claimed: false };
  const listeners = {};
  const fullUrl = (asked) => new URL(asked.url ?? asked, HOME).href;
  const fetched = async (request) => {
    const url = new URL(fullUrl(request));
    net.asked.push(url.pathname);
    if (!net.on) throw new TypeError('no internet');
    const file = join(from, url.pathname === '/' ? 'index.html' : url.pathname);
    return existsSync(file) ? { ok: true, body: readFileSync(file, 'utf8') } : { ok: false, body: '' };
  };
  const cacheOf = (name) => ({
    async addAll(requests) {
      const got = await Promise.all(requests.map(async (request) => [fullUrl(request), await fetched(request)]));
      if (got.some(([, response]) => !response.ok)) throw new TypeError('a file is missing');
      for (const [url, response] of got) caches.get(name).set(url, response);
    },
    async match(asked, { ignoreSearch }) {
      const url = new URL(fullUrl(asked));
      if (ignoreSearch) url.search = '';
      return caches.get(name).get(url.href);
    },
  });
  const self = {
    registration: { scope: HOME },
    addEventListener: (type, run) => { listeners[type] = run; },
    skipWaiting: async () => { say.skipped = true; },
    clients: { claim: async () => { say.claimed = true; }, matchAll: async () => Array(pages).fill({}) },
  };
  const world = vm.createContext({
    self,
    URL,
    fetch: fetched,
    Request: class { constructor(url, options) { Object.assign(this, { url, ...options }); } },
    importScripts: (name) => vm.runInContext(readFileSync(join(from, name), 'utf8'), world),
    caches: {
      open: async (name) => { if (!caches.has(name)) caches.set(name, new Map()); return cacheOf(name); },
      keys: async () => [...caches.keys()],
      delete: async (name) => caches.delete(name),
    },
  });
  vm.runInContext(readFileSync(join(from, 'service-worker.js'), 'utf8'), world);

  async function happens(type, event = {}) {
    let work;
    listeners[type]({ ...event, waitUntil: (promise) => { work = promise; } });
    await work;
  }
  /** The response, or undefined when the service worker leaves the request to the browser. */
  async function get(path, method = 'GET') {
    let response;
    listeners.fetch({ request: { url: new URL(path, HOME).href, method }, respondWith: (promise) => { response = promise; } });
    return response;
  }
  return { net, say, caches, happens, get };
}

test('every file that the app asks for is kept for use without internet', () => {
  const page = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const wanted = [...page.matchAll(/<(?:script|link)[^>]+(?:src|href)="(?!data:)([^"]+)"/g)].map(([, name]) => name);
  assert.ok(wanted.includes('style.css') && wanted.includes('src/app.js'));
  for (const name of list.files.filter((one) => one.startsWith('src/'))) {
    const code = readFileSync(join(ROOT, name), 'utf8');
    for (const [, path] of code.matchAll(/(?:from |import\(|new URL\()'(\.[^']+\.js)'/g)) {
      const file = posix.join(posix.dirname(name), path);
      if (file !== 'service-worker.js') wanted.push(file);
    }
  }
  assert.ok(wanted.includes('src/planner-worker.js'));
  assert.deepEqual(wanted.filter((name) => !list.files.includes(name)), []);
});

test('site/ holds the app, and nothing of the plan or the tests', () => {
  for (const name of ['index.html', 'service-worker.js', 'offline-files.js', 'docs/og.png', 'src/app.js']) assert.ok(existsSync(join(site, name)), name);
  for (const name of ['PRD.md', 'README.md', 'test', 'scripts', 'package.json']) assert.ok(!existsSync(join(site, name)), name);
});

test('the version changes when one file does, and only then', () => {
  const copy = join(folder, 'copy');
  for (const name of ['index.html', 'style.css', 'src']) cpSync(join(ROOT, name), join(copy, name), { recursive: true });
  assert.equal(offlineFiles(copy).version, list.version);
  writeFileSync(join(copy, 'src/words.js'), `${readFileSync(join(copy, 'src/words.js'), 'utf8')}\n// changed\n`);
  assert.notEqual(offlineFiles(copy).version, list.version);
});

test('after one visit the whole app opens without internet, whatever stands behind the address', async () => {
  const { net, happens, get, say } = browser();
  await happens('install');
  await happens('activate');
  assert.ok(say.claimed);
  net.on = false;
  for (const file of list.files) {
    const response = await get(file);
    assert.equal(response.body, readFileSync(join(site, file === './' ? 'index.html' : file), 'utf8'), file);
  }
  const home = readFileSync(join(site, 'index.html'), 'utf8');
  for (const address of ['', 'index.html', '?utm_source=wa', '?now=2026-12-28T08:00']) assert.equal((await get(address)).body, home, address);
});

test('what is not of the app goes to the internet', async () => {
  const { net, happens, get } = browser();
  await happens('install');
  net.asked.length = 0;
  assert.ok((await get('docs/og.png')).ok);
  assert.deepEqual(net.asked, ['/docs/og.png']);
  assert.equal(await get('https://other.test/a.js'), undefined);
  assert.equal(await get('src/app.js', 'POST'), undefined);
});

test('a cache that the phone threw away does not close the app while there is internet', async () => {
  const { caches, happens, get } = browser();
  await happens('install');
  caches.clear();
  assert.ok((await get('src/app.js')).ok);
});

test('a version with a file missing is not installed', async () => {
  const broken = join(folder, 'broken');
  cpSync(site, broken, { recursive: true });
  rmSync(join(broken, 'src/planner.js'));
  await assert.rejects(browser({ from: broken }).happens('install'));
});

test('a new version keeps to its own files, and clears only the old ones of this app', async () => {
  const caches = new Map([['another-app', new Map()]]);
  const old = browser({ caches });
  await old.happens('install');

  const next = join(folder, 'next');
  cpSync(site, next, { recursive: true });
  writeFileSync(join(next, 'style.css'), 'new');
  writeFileSync(join(next, 'offline-files.js'), `self.OFFLINE = ${JSON.stringify({ ...list, version: 'next' })};`);
  const fresh = browser({ from: next, caches });
  await fresh.happens('install');
  old.net.on = false;
  assert.notEqual((await old.get('style.css')).body, 'new'); // the page that is open goes on as it was

  await fresh.happens('activate');
  assert.deepEqual([...caches.keys()].sort(), ['another-app', 'preorder-kitchen-next']);
  assert.equal((await fresh.get('style.css')).body, 'new');
});

test('a waiting version takes over for the only page, never beside another one', async () => {
  for (const [pages, yes] of [[1, true], [2, false]]) {
    const { happens, say } = browser({ pages });
    const answers = [];
    await happens('message', { data: 'take-over', ports: [{ postMessage: (answer) => answers.push(answer) }] });
    assert.deepEqual(answers, [yes]);
    assert.equal(say.skipped, yes);
  }
});

/** navigator.serviceWorker with a version that waits; answer: what it says, and whether it then really takes over. */
function container({ controller = {}, waits = true, answer = true, comes = true } = {}) {
  const target = new EventTarget();
  const waiting = {
    postMessage(message, [port]) {
      assert.equal(message, 'take-over');
      if (answer === null) return port.close();
      port.postMessage(answer);
      port.close();
      if (answer && comes) setTimeout(() => target.dispatchEvent(new Event('controllerchange')), 5);
    },
  };
  return Object.assign(target, { controller, getRegistration: async () => ({ waiting: waits ? waiting : null }) });
}

test('a page that opens starts the newer version, and else opens as it is', async () => {
  const cases = [
    ['a newer one waits', container(), true],
    ['none waits', container({ waits: false }), false],
    ['another page is open', container({ answer: false }), false],
    ['it never answers', container({ answer: null }), false, 30],
    ['it says yes and does not come', container({ comes: false }), false, 30],
    ['the first visit', container({ controller: null }), false],
    ['no service workers here', undefined, false],
    ['the browser refuses', Object.assign(container(), { getRegistration: async () => { throw new Error('refused'); } }), false],
  ];
  for (const [name, where, expected, patience = 60000] of cases) {
    let reloads = 0;
    assert.equal(await startNewest(where, () => { reloads++; }, patience), expected, name);
    assert.equal(reloads, expected ? 1 : 0, name);
  }
});

test('localhost keeps nothing unless it is asked to, and a refusal does no harm', async () => {
  assert.equal(worksOffline({ hostname: 'dapur.admuiux.com', search: '' }), true);
  assert.equal(worksOffline({ hostname: 'localhost', search: '?now=2026-12-28T08:00' }), false);
  assert.equal(worksOffline({ hostname: '127.0.0.1', search: '?offline=1' }), true);

  const asked = [];
  const register = async (url, options) => { asked.push([String(url), options]); throw new Error('refused'); };
  await keepForOffline({ register }, { hostname: 'localhost', search: '' });
  assert.equal(asked.length, 0);
  await keepForOffline({ register }, { hostname: 'dapur.admuiux.com', search: '' });
  assert.ok(asked[0][0].endsWith('/service-worker.js') && !asked[0][0].includes('/src/'));
  await keepForOffline(undefined, { hostname: 'dapur.admuiux.com', search: '' });
});

test('the phone is asked to keep the data once, from the first order of her own', async () => {
  const storage = { asked: 0, persisted: async () => false, async persist() { this.asked++; return false; } };
  const keep = createKeeper(storage);
  await keep([]);
  await keep([{ isExample: true }]);
  assert.equal(storage.asked, 0);
  await keep([{ isExample: true }, { isExample: false }]);
  await keep([{ isExample: false }]);
  assert.equal(storage.asked, 1);

  const already = { asked: 0, persisted: async () => true, async persist() { this.asked++; } };
  await createKeeper(already)([{}]);
  assert.equal(already.asked, 0);
  await createKeeper(undefined)([{}]);
  await createKeeper({ persisted: async () => { throw new Error('refused'); }, persist: async () => {} })([{}]);
});
