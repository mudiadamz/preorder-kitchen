// What people see before they open the app: the title, the card of the link, the README and its moving picture.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { demoStory, written } from '../scripts/demo.js';
import { INDEXNOW_KEY_FILE } from '../scripts/site.js';
import { answer } from '../src/answer.js';
import { MON8, WED16, kitchen, order, said } from './helpers.js';

const root = new URL('../', import.meta.url);
const read = (name) => readFileSync(new URL(name, root), 'utf8').replaceAll('\r\n', '\n');
const page = read('index.html');
const readme = read('README.md');
const HOME = 'https://dapur.admuiux.com/';
const meta = (name) => new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)">`).exec(page)?.[1];
const sizeOf = (png) => [png.readUInt32BE(16), png.readUInt32BE(20)];

test('the title and the description are whole in a search result', () => {
  const title = /<title>([^<]*)<\/title>/.exec(page)[1];
  assert.ok(title.includes('Dapur PO') && title.length <= 60, `${title.length}`);
  assert.ok(meta('description').length >= 70 && meta('description').length <= 160, `${meta('description').length}`);
});

test('the app is open to everyone: it may be found, says what it is for before any script runs, and no longer calls itself unfinished', () => {
  assert.doesNotMatch(page + read('vercel.json'), /noindex|X-Robots-Tag/i);
  assert.match(page, /<section id="fit"><h1>[^<]+<\/h1><p id="intro"[^>]*>Buat yang open PO makanan\.<\/p>/);
  for (const text of [page, readme, read('src/words.js')]) assert.doesNotMatch(text, /masih dibangun|versi percobaan/i);
});

test('search engines: robots.txt blocks nothing and names the sitemap, which has the one address of the page', () => {
  const robots = read('robots.txt');
  assert.match(robots, /^User-agent: \*$/m);
  assert.doesNotMatch(robots, /^\s*(?:Disallow|Noindex)/im);
  assert.deepEqual([...robots.matchAll(/^Sitemap: (.+)$/gm)].map(([, address]) => address), [`${HOME}sitemap.xml`]);
  const canonical = /<link rel="canonical" href="([^"]*)">/.exec(page)[1];
  assert.deepEqual([...read('sitemap.xml').matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, address]) => address), [canonical]);
});

test('the IndexNow key file holds its own name', () => {
  assert.match(INDEXNOW_KEY_FILE, /^[0-9a-f]{32}\.txt$/);
  assert.equal(`${read(INDEXNOW_KEY_FILE)}.txt`, INDEXNOW_KEY_FILE);
});

test('the about page names who made it, with the link', () => {
  assert.match(read('src/screens/about.js'), /words\.madeBy, ' ', el\('a', \{[^}]*href: 'https:\/\/admuiux\.com\/'[^}]*\}, 'Adam Mudianto'\)/);
});

test('every tab has its word, and an icon that is not read out', () => {
  const tabs = [.../<nav[\s\S]*<\/nav>/.exec(page)[0].matchAll(/<a href="#(\w+)"[^>]*><svg [^>]*aria-hidden="true">.+?<\/svg><span>([^<]+)<\/span><\/a>/g)];
  assert.deepEqual(tabs.map(([, id, word]) => [id, word]), [['fit', 'Muat?'], ['orders', 'Order'], ['schedule', 'Jadwal'], ['shopping', 'Belanja'], ['kitchen', 'Dapur']]);
});

test('the card of the link: one address, and a picture of the size it says', () => {
  assert.equal(/<link rel="canonical" href="([^"]*)">/.exec(page)[1], HOME);
  assert.equal(meta('og:url'), HOME);
  for (const name of ['og:title', 'og:description', 'og:image:alt', 'og:site_name']) assert.ok(meta(name), name);
  assert.ok(meta('og:title').length <= 65 && meta('og:description').length <= 125);
  assert.ok(meta('og:image').startsWith(HOME));
  const picture = readFileSync(new URL(meta('og:image').slice(HOME.length), root));
  assert.deepEqual(sizeOf(picture), [Number(meta('og:image:width')), Number(meta('og:image:height'))]);
  assert.ok(picture.length < 300_000, 'WhatsApp shows no large picture');
});

test('what the picture of the card says is what the app answers', () => {
  const { say, startsAt } = answer(kitchen(), { orders: [], now: MON8 }, order([['nastar', 12]], WED16));
  assert.equal(say, 'fits');
  assert.equal(said(startsAt), 'Sel 11.00');
  assert.match(meta('og:image:alt'), /MUAT\. 12 toples Nastar buat Rabu jam 16\.00\. Mulai paling lambat Selasa jam 11\.00\./);
});

test('the moving picture tells what the app says today (npm run demo, then scripts/demo.py)', () => {
  assert.equal(read('docs/demo.json'), written(demoStory()));
});

test('the README: what people get and a link to try it first, the code after that; no file in it is missing', () => {
  const places = ['docs/demo.gif', 'Coba di HP-mu', '## Yang kamu dapat', '## Buat developer'].map((part) => readme.indexOf(part));
  assert.ok(places.every((place, index) => place > (places[index - 1] ?? -1)), String(places));
  const files = [...readme.matchAll(/`((?:src|scripts|docs)\/[\w./-]+\.\w+|service-worker\.js)`|(?:src="|\]\()((?!https?:)[^")]+)/g)].map(([, code, link]) => code ?? link);
  assert.ok(files.length > 15, `${files.length}`);
  for (const name of files) assert.ok(existsSync(new URL(name, root)), name);
  const { scripts, license } = JSON.parse(read('package.json'));
  for (const [, name] of readme.matchAll(/`npm run (\w+)`/g)) assert.ok(scripts[name], name);
  assert.ok(license === 'MIT' && read('LICENSE').startsWith('MIT License'));
});
