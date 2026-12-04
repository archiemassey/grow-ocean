import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { CONTENT } from '../js/data/content.js';
import { RULES_ARTICLES, RULES_DOCUMENT } from '../js/rules.js';
import { ACTION_CONDITIONS } from '../js/safety.js';
import { PLAN, FLOW_CHART, allProcedures, searchProcedures } from '../js/procedures.js';
import { readerActions, readerSource } from '../js/reader.js';

const source = await readFile(new URL('../js/views/wiki.js', import.meta.url), 'utf8');
const renderSource = source.slice(source.indexOf('async function renderArticle('),
  source.indexOf('/* ---------- edit / new form'));
const plain = html => html.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39|nbsp);/g,
  (_match, entity) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: '\u00a0' }[entity]));

async function reader(article) {
  const nodes = [], spoken = [];
  let stopped = 0;
  const h = (tag, attrs = {}, children = []) => {
    const node = { tag, ...attrs, children, text: typeof children === 'string' ? children : '' };
    nodes.push(node);
    return node;
  };
  const render = runInNewContext(renderSource + '\nrenderArticle;', {
    h, getArticle: async () => article,
    ACTION_CONDITIONS, RULES_DOCUMENT, stripHtml: plain, readerActions, readerSource,
    speak: text => spoken.push(text), stopSpeaking: () => stopped++, toast() {}, go() {},
    location: { hash: '#/wiki/' + article.id }, window: new EventTarget(),
    createVoiceSettings: () => ({ element: h('div', {}, 'Voice choices'), dispose() {} }),
    // Sentinels make accidental reintroduction of the old v8 prefixes fail exact-output checks.
    SAFETY_NOTICE: 'GLOBAL_APPROVAL_NOTICE',
    RULES_NOTICE: 'GLOBAL_RULES_REVIEW_NOTICE',
    PAIR_REVIEW: { [article.id]: 'GLOBAL_PAIR_REVIEW_NOTICE' }
  });
  const content = [];
  await render({ append(...items) { content.push(...items); } }, article.id);
  return { nodes, content, spoken, stopped: () => stopped };
}

test('every Wiki Read aloud button speaks exactly title, action conditions and body, including Stargazing', async () => {
  assert.ok(CONTENT.wiki.some(article => article.id === 'stars'));
  for (const article of [...CONTENT.wiki, ...RULES_ARTICLES]) {
    const ui = await reader(article);
    assert.deepEqual(ui.spoken, [], article.id + ': rendering must not autoplay');
    ui.nodes.find(node => node.tag === 'button' && node.text === 'Read aloud').onclick();
    const expected = [article.title, ACTION_CONDITIONS[article.id], plain(article.body)]
      .filter(Boolean).join('. ');
    assert.deepEqual(ui.spoken, [expected], article.id + ': exact spoken content');
    assert.doesNotMatch(ui.spoken[0], /GLOBAL_(APPROVAL|RULES_REVIEW|PAIR_REVIEW)_NOTICE/);
    assert.equal(ui.nodes.find(node => node.class === 'article card').html, article.body);
    const renderedText = ui.nodes.map(node => node.text + (node.html ? plain(node.html) : '')).join('\n');
    assert.doesNotMatch(renderedText, /GLOBAL_(APPROVAL|RULES_REVIEW|PAIR_REVIEW)_NOTICE|Reference \/ preparation notes/);
    ui.nodes.find(node => node.text === 'Stop').onclick();
    assert.equal(ui.stopped(), 1);
  }
});

test('saved Stargazing and procedure prose is spoken and displayed unchanged, not keyword-stripped', async () => {
  for (const id of ['stars', 'mob']) {
    const article = {
      ...CONTENT.wiki.find(item => item.id === id), _edited: true,
      title: 'Our saved ' + id,
      body: '<p>Our crew approval notes: review this together.</p><p>Keep this saved sentence &amp; its wording.</p>'
    };
    const ui = await reader(article);
    ui.nodes.find(node => node.text === 'Read aloud').onclick();
    assert.deepEqual(ui.spoken, [
      article.title + '. Our crew approval notes: review this together.Keep this saved sentence & its wording.'
    ]);
    assert.equal(ui.nodes.find(node => node.class === 'article card').html, article.body);
  }
});

test('Garmin readers expose each full offline PDF separately from the editable guide', async () => {
  const guides = CONTENT.wiki.filter(article => article.category === 'Garmin devices');
  assert.equal(guides.length, 2);
  for (const article of guides) {
    for (const body of [article.body, '<p>Our edited guide.</p>']) {
      const { nodes } = await reader({ ...article, body });
      const open = nodes.find(node => node.text === 'Open original PDF');
      const save = nodes.find(node => node.text === 'Save PDF');
      assert.equal(open?.href, article.manual.file);
      assert.equal(save?.href, article.manual.file);
      assert.equal(save?.download, article.manual.filename);
      assert.equal(nodes.find(node => node.class === 'article card').html, body);
    }
  }
});

test('all Wiki readers keep content ahead of collapsed source/settings and use quiet compact controls', async () => {
  for (const article of [...CONTENT.wiki, ...RULES_ARTICLES]) {
    const ui = await reader(article);
    const controls = ui.nodes.find(node => node['aria-label'] === 'Reading controls');
    assert.ok(controls);
    for (const button of controls.children.filter(node => node && node.tag === 'button')) {
      assert.equal(button.class, 'reader-control');
      assert.equal(button.type, 'button');
    }
    assert.equal(ui.nodes.some(node => node.text === 'Edit'), !article.readOnly);
    const details = ui.nodes.find(node => node.tag === 'details' && node.class === 'card reader-details');
    const body = ui.nodes.find(node => node.class === 'article card');
    assert.ok(ui.content.indexOf(body) < ui.content.indexOf(details));
    assert.ok(!details.open, article.id + ': settings must start collapsed');
    const pdf = article.manual || (article.readOnly ? { file: RULES_DOCUMENT.file } : null);
    if (pdf) {
      assert.equal(details.children[0].text, 'Original PDF & voice settings');
      const open = ui.nodes.find(node => node.text === 'Open original PDF');
      const save = ui.nodes.find(node => node.text === 'Save PDF');
      assert.equal(open.href, article.readOnly ? article.ref : pdf.file);
      assert.equal(save.href, pdf.file);
      assert.equal(details.children[1].children.includes(open), true);
      assert.equal(details.children[1].children.includes(save), true);
    } else {
      assert.equal(ui.nodes.some(node => node.text === 'Open original PDF'), false);
    }
  }
});

async function wikiIndex(articles = [...CONTENT.wiki, ...RULES_ARTICLES]) {
  const h = (tag, attrs = {}, children = []) => ({
    tag, ...attrs, value: '', children: Array.isArray(children) ? [...children] : [children],
    append(...items) { this.children.push(...items); },
    set innerHTML(_value) { this.children = []; },
    addEventListener(name, callback) { this[name] = callback; },
    scrollIntoView() { this.scrolled = true; },
    focus() { this.focused = true; }
  });
  const location = { hash: '#/wiki' };
  const view = h('main');
  const render = runInNewContext(source.slice(source.indexOf('const WIKI_SECTIONS'),
    source.indexOf('/* ---------- entry')) + '\nrenderList;', {
    h, getAllWiki: async () => articles, location, PLAN, FLOW_CHART, RULES_DOCUMENT,
    allProcedures, searchProcedures, stripHtml: plain, toolbar: () => h('div')
  });
  await render(view);
  const walk = node => typeof node === 'object' && node !== null
    ? [node, ...node.children.flatMap(walk)] : [];
  return { view, location, nodes: () => walk(view) };
}

test('Wiki indexes every article, official procedure and bundled PDF in named sections', async () => {
  const custom = { id: 'crew-note', title: 'Crew note', category: 'Our custom category', priority: 3, body: '<p>Saved note</p>' };
  const ui = await wikiIndex([...CONTENT.wiki, ...RULES_ARTICLES, custom]);
  const links = ui.nodes().filter(node => node.tag === 'a');
  for (const article of [...CONTENT.wiki, ...RULES_ARTICLES, custom])
    assert.ok(links.some(link => link.href === '#/wiki/' + article.id), article.id);
  for (const proc of allProcedures())
    assert.ok(links.some(link => link.href === '#/procedures/' + proc.id), proc.id);
  for (const file of [PLAN.file, FLOW_CHART.file, RULES_DOCUMENT.file,
    ...CONTENT.wiki.filter(article => article.manual).map(article => article.manual.file)])
    assert.ok(links.some(link => link.href === file && link.target === '_blank'), file);
  assert.deepEqual(ui.nodes().filter(node => node.tag === 'h2').map(node => node.children[0]),
    ['Safety first', 'Medical', 'Equipment', 'Race Rules', 'Boat', 'Other topics']);
  const sections = new Map();
  let section;
  for (const node of ui.nodes()) {
    if (node.tag === 'h2') section = node.children[0];
    if (node.tag === 'a') sections.set(node.href, section);
  }
  for (const [href, expected] of [
    ['#/wiki/mob', 'Safety first'], ['#/procedures/5', 'Medical'],
    ['#/wiki/watermaker', 'Equipment'], ['#/wiki/gps73', 'Equipment'],
    ['#/wiki/official-rules-page-2', 'Race Rules'], ['#/wiki/hatch', 'Boat'],
    ['#/wiki/crew-note', 'Other topics']
  ]) assert.equal(sections.get(href), expected);
});

test('Wiki searches procedure steps and guide bodies; section jumps reset filtering without changing routes', async () => {
  const ui = await wikiIndex();
  const search = ui.nodes().find(node => node.tag === 'input');
  const proc = allProcedures().find(proc => proc.sections.some(section => section.steps.length));
  search.value = proc.sections.find(section => section.steps.length).steps[0].slice(0, 40);
  search.input();
  assert.ok(ui.nodes().some(node => node.href === '#/procedures/' + proc.id));
  search.value = 'active satellite subscription';
  search.input();
  assert.ok(ui.nodes().some(node => node.href === '#/wiki/inreach-mini-2'));
  search.value = 'no-such-wiki-topic-12345';
  search.input();
  assert.ok(ui.nodes().some(node => node.children.includes('No topics match.')));
  const shortcuts = ui.nodes().find(node => node['aria-label'] === 'Wiki sections');
  assert.equal(shortcuts.children.length, 5);
  for (const button of shortcuts.children) {
    button.onclick();
    const heading = ui.nodes().find(node => node.tag === 'h2' && node.children[0] === button.children[0]);
    assert.equal(search.value, '');
    assert.equal(heading.scrolled, true);
    assert.equal(heading.focused, true);
    assert.equal(ui.location.hash, '#/wiki');
  }
});

test('primary dock exposes Home, Wiki, Boat, Log and Entertainment in order', async () => {
  const shell = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.deepEqual([...shell.matchAll(/class="tab" data-tab="([^"]+)"/g)].map(match => match[1]),
    ['home', 'wiki', 'boat', 'log', 'entertain']);
});

test('Equipment keeps each device manual and its guides together with only one PDF link per manual', async () => {
  const ui = await wikiIndex();
  const entries = [];
  let section;
  for (const node of ui.nodes()) {
    if (node.tag === 'h2') section = node.children[0];
    if (section === 'Equipment' && node.tag === 'a') entries.push(node.href);
  }
  const manuals = new Map();
  for (const article of CONTENT.wiki.filter(article => article.manual)) {
    if (!manuals.has(article.manual.file)) manuals.set(article.manual.file, []);
    manuals.get(article.manual.file).push('#/wiki/' + article.id);
  }
  for (const [file, guides] of manuals) {
    assert.equal(entries.filter(href => href === file).length, 1, file);
    const positions = [file, ...guides].map(href => entries.indexOf(href)).sort((a, b) => a - b);
    assert.ok(positions[0] >= 0);
    assert.equal(positions.at(-1) - positions[0] + 1, positions.length, file + ': group must be contiguous');
  }
});
