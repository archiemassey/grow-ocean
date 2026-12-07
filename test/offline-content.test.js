import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { RULES_DOCUMENT, RULES_ARTICLES } from '../js/rules.js';
import { GARMIN_ARTICLES } from '../js/data/garmin-guides.js';
import { WATERMAKER_ARTICLES, WATERMAKER_MANUAL } from '../js/data/watermaker-guide.js';
import { CONTENT } from '../js/data/content.js';

const root = new URL('../', import.meta.url);

test('Siri and app-icon shift shortcuts open the shift entry form directly', async () => {
  const source = await readFile(new URL('js/views/shortcuts.js', root), 'utf8');
  const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'));
  const nodes = [], navigated = [], copied = [];
  const render = vm.runInNewContext(source.slice(source.indexOf('const ORIGIN'))
    .replace('export async function', 'async function') + '\nrenderShortcuts;', {
    location: { origin: 'https://example.test', pathname: '/grow-ocean/index.html' },
    navigator: { clipboard: { async writeText(text) { copied.push(text); } } },
    h(tag, attrs, children = []) {
      const node = { tag, ...attrs, children };
      nodes.push(node);
      return node;
    },
    go: hash => navigated.push(hash), toast() {}
  });
  await render({ append() {} });
  const text = node => typeof node === 'string' ? node :
    Array.isArray(node) ? node.map(text).join(' ') : text(node.children);
  const card = nodes.find(node => node.class === 'card' && text(node).includes('Hey Siri, Log a shift'));
  assert.ok(card);
  const buttons = card.children.find(node => node.class === 'btnrow').children;
  buttons.find(button => text(button) === 'Preview page').onclick();
  await buttons.find(button => text(button).includes('Copy link')).onclick();
  assert.deepEqual(navigated, ['#/log/shift']);
  assert.deepEqual(copied, ['https://example.test/grow-ocean/#/log/shift']);
  const shortcut = manifest.shortcuts.find(item => item.name === 'Log a shift');
  const hash = new URL(shortcut.url, 'https://example.test/grow-ocean/').hash;
  assert.equal(hash, navigated[0]);
  assert.ok(CONTENT.logTypes.some(type => '#/log/' + type.id === hash));
});

test('rules PDF is unchanged and the searchable text has exact physical page references', async () => {
  const pdf = await readFile(new URL(RULES_DOCUMENT.file, root));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.equal(createHash('sha256').update(pdf).digest('hex'), RULES_DOCUMENT.sha256);
  assert.equal(RULES_DOCUMENT.pages.length, 11);
  RULES_DOCUMENT.pages.forEach((page, index) => {
    assert.equal(page.page, index + 1);
    assert.ok(page.text.length > 100);
    assert.ok(RULES_ARTICLES[index + 1].ref.endsWith('#page=' + (index + 1)));
  });
  assert.match(RULES_DOCUMENT.pages[1].text, /1\.7 Safety at Sea/);
  assert.match(RULES_DOCUMENT.pages[6].text, /2 – 20 LITRES/);
});

test('all precached files exist, including content, rules and PDF', async () => {
  const sw = await readFile(new URL('service-worker.js', root), 'utf8');
  const entries = [...sw.matchAll(/'(\.\/[^']*)'/g)].map(match => match[1]);
  for (const file of entries) await access(new URL(file, root));
  for (const expected of ['./js/data/entertainment-pack.json', './js/entertainment.js', './js/rules.js',
    './js/safety.js', './js/data/rules-data.js', './js/shift-state.js', './js/navigation.js',
    './js/views/boat.js', './references/joke-sources.txt', './' + RULES_DOCUMENT.file])
    assert.ok(entries.includes(expected), expected);
  const build = await readFile(new URL('tools/build-www.mjs', root), 'utf8');
  assert.ok(build.includes("'references'"));
});

test('every runtime JS module under js/ is precached, so no screen 503s offline', async () => {
  // A hand-maintained shell list once let new view modules (e.g. the star guide)
  // ship without being cached, so they failed offline — the one place it matters.
  // This guard fails the build if any js/ module is missing from the precache.
  const sw = await readFile(new URL('service-worker.js', root), 'utf8');
  const entries = new Set([...sw.matchAll(/'(\.\/[^']*)'/g)].map(match => match[1]));
  const files = await readdir(new URL('js/', root), { recursive: true });
  const modules = files
    .map(f => './js/' + String(f).split('\\').join('/'))
    .filter(f => f.endsWith('.js'));
  for (const module of modules) assert.ok(entries.has(module), 'not precached for offline: ' + module);
});

test('both complete Garmin manuals are bundled unchanged and precached with their guides', async () => {
  const sw = await readFile(new URL('service-worker.js', root), 'utf8');
  for (const article of GARMIN_ARTICLES) {
    const pdf = await readFile(new URL(article.manual.file, root));
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.equal(createHash('sha256').update(pdf).digest('hex'), article.manual.sha256);
    assert.ok(sw.includes(`'./${article.manual.file}'`));
  }
});

test('water maker guides use the unchanged bundled manual, including exact offline page links', async () => {
  const bytes = await readFile(new URL(WATERMAKER_MANUAL.file, root));
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), WATERMAKER_MANUAL.sha256);
  const worker = await readFile(new URL('service-worker.js', root), 'utf8');
  assert.ok(worker.includes(`'./${WATERMAKER_MANUAL.file}'`));
  let pageLinks = 0;
  for (const article of WATERMAKER_ARTICLES) {
    assert.equal(article.manual, WATERMAKER_MANUAL);
    assert.doesNotMatch(article.body, /internet to open the full manual|online PDF|PDF page \d+ - online/);
    for (const [, href, page] of article.body.matchAll(/href="([^"]+)#page=(\d+)"/g)) {
      assert.equal(href, WATERMAKER_MANUAL.file);
      assert.ok(Number(page) >= 1 && Number(page) <= WATERMAKER_MANUAL.pages);
      pageLinks++;
    }
  }
  assert.ok(pageLinks > 0);
});

test('Boat contains interactive tools and routines, not wiki or other primary-tab content', async () => {
  const boat = await readFile(new URL('js/views/boat.js', root), 'utf8');
  const nodes = [];
  const render = vm.runInNewContext(boat.slice(boat.indexOf('export function renderBoat'))
    .replace('export function', 'function') + '\nrenderBoat;', {
    h(tag, attrs, children) { const node = { tag, ...attrs, children }; nodes.push(node); return node; },
    screenCard: () => ({})
  });
  render({ append() {} });
  const links = nodes.filter(node => node.tag === 'a').map(node => node.href);
  for (const href of ['#/knots', '#/stars', '#/reminders', '#/breathe', '#/checklists', '#/shortcuts', '#/feedback'])
    assert.ok(links.includes(href), href);
  assert.ok(links.every(href => !/^#\/(wiki|procedures|log|entertain)(\/|$)/.test(href)));
  const worker = await readFile(new URL('service-worker.js', root), 'utf8');
  assert.ok(worker.includes("'./js/data/watermaker-guide.js'"));
});

test('offline missing PDF and JSON return an honest failure, not app HTML', async () => {
  const handlers = {};
  const sw = await readFile(new URL('service-worker.js', root), 'utf8');
  const context = {
    self: { addEventListener: (name, handler) => { handlers[name] = handler; },
      location: { href: 'https://example.test/service-worker.js', origin: 'https://example.test' } },
    caches: { open: async () => ({ match: async () => undefined }) }, URL, Response, Request,
    fetch: async () => { throw new Error('Offline'); }
  };
  vm.runInNewContext(sw, context);
  for (const filename of ['rules.pdf', 'pack.json']) {
    let response;
    handlers.fetch({
      request: { method: 'GET', url: 'https://example.test/' + filename, mode: 'navigate' },
      respondWith: promise => { response = promise; }
    });

    assert.equal((await response).status, 503);
  }
});

test('an offline pack upgrade deletes only older gROW Ocean caches', async () => {
  const handlers = {}, deleted = [];
  const sw = await readFile(new URL('service-worker.js', root), 'utf8');
  const current = sw.match(/const CACHE_VERSION = '([^']+)'/)[1];
  vm.runInNewContext(sw, {
    self: { addEventListener: (name, handler) => { handlers[name] = handler; }, clients: { claim() {} },
      location: { href: 'https://example.test/service-worker.js', origin: 'https://example.test' } },
    URL,
    caches: {
      keys: async () => ['grow-ocean-old-cache', current, 'other-app-v1'],
      delete: async key => { deleted.push(key); }
    }
  });
  let done;
  handlers.activate({ waitUntil: promise => { done = promise; } });
  await done;
  assert.deepEqual(deleted, ['grow-ocean-old-cache']);
});
