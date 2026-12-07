import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { db } from '../js/db.js';
import { CONTENT } from '../js/data/content.js';
import { RULES_ARTICLES } from '../js/rules.js';
import { ACTION_CONDITIONS } from '../js/safety.js';
import { getArticle, getEditable, saveArticle, exportWiki, importWiki, resetArticle } from '../js/wikiStore.js';
import { WATERMAKER_ARTICLES } from '../js/data/watermaker-guide.js';
import { GARMIN_ARTICLES } from '../js/data/garmin-guides.js';

// Only entity decoding is needed by the store's plain-text editor conversion.
globalThis.document = { createElement: () => ({
  innerHTML: '',
  get value() { return this.innerHTML.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'); }
}) };
const records = new Map();
db.all = async () => [...records.values()];
db.get = async (_store, id) => records.get(id);
db.put = async (_store, record) => records.set(record.id, record);
db.delete = async (_store, id) => records.delete(id);

test('MOB quick actions put the throw bag first and GPS second, then follow the crew sequence', () => {
  const article = CONTENT.wiki.find(item => item.id === 'mob');
  const steps = [...article.body.matchAll(/<li>([\s\S]*?)<\/li>/g)]
    .map(match => match[1].replace(/<[^>]*>/g, ' '));
  const actions = [
    /throw bag/i,
    /Press.*MOB.*GPS/i,
    /Activate MOB.*Vesper handheld/i,
    /Activate.*EPIRB/i,
    /drogues.*sea anchor/i,
    /AIS.*on/i,
    /Contact.*Safety Team/i
  ];
  assert.equal(steps.length, actions.length);
  actions.forEach((action, index) => assert.match(steps[index], action, 'step ' + (index + 1)));
  assert.match(steps[1], /position.*first notice/i);
  assert.match(steps[1], /GPS 73.*More Functions &gt; Man Overboard/i);
  assert.match(article.body, /does not transmit a distress alert/);
  assert.match(article.body, /Mayday.*VHF channel 16/);
  assert.match(article.body, /initial marked position.*not.*live location/);
  assert.match(article.body, /href="#\/procedures\/flow"/);
  assert.match(article.body, /href="#\/wiki\/gps73"/);
  assert.match(article.body, /href="#\/wiki\/vhf"/);
  assert.match(article.body, /href="#\/procedures\/4"/);
});

test('built-in safety upgrades preserve crew edits and keep review records in the repository', async () => {
  await saveArticle('mob', { title: 'Our recovery notes', body: 'Crew-approved training notes', summary: 'Local', category: 'Safety' });
  const article = await getArticle('mob');
  assert.equal(article.title, 'Our recovery notes');
  assert.ok(article.body.includes('Crew-approved training notes'));
  assert.equal(article._edited, true);
  const review = await readFile(new URL('../docs/safety-review.md', import.meta.url), 'utf8');
  assert.match(review, /withdrawn generic sequence/);
  assert.match(review, /ONE rescuer/);
  await resetArticle('mob');
  assert.match((await getArticle('mob')).body, /only rescuer/);
  assert.match((await getArticle('mob')).body, /Use your practised boat-specific recovery method/);
  assert.match((await getArticle('mob')).body, /href="#\/wiki\/vhf"/);
  assert.doesNotMatch((await getArticle('mob')).body, /approval|UNAPPROVED|adviser|withdrawn|not a technical|reference only/i);
  assert.doesNotMatch(CONTENT.wiki.find(a => a.id === 'mob').body, /Keep pointing|Press\.|wake\/alert/);
  for (const id of ['hatch', 'tools']) {
    await saveArticle(id, { title: 'Our equipment plan', body: 'Our saved locations and review notes', summary: 'Local', category: 'Admin' });
    const saved = await getArticle(id);
    assert.equal(saved.title, 'Our equipment plan');
    assert.match(saved.body, /Our saved locations and review notes/);
    await resetArticle(id);
    assert.doesNotMatch((await getArticle(id)).body, /\[location\]|\[contents\]/);
  }
});

test('action-critical facts remain while placeholders and editorial review prose are removed', () => {
  const vhf = CONTENT.wiki.find(a => a.id === 'vhf');
  const beacon = CONTENT.wiki.find(a => a.id === 'epirb');
  assert.match(vhf.body, /hold times vary/);
  assert.match(vhf.body, /Two crew in total/);
  assert.doesNotMatch(vhf.body, /hold 5s|approved communications/);
  assert.match(beacon.body, /differ by model/);
  assert.match(beacon.body, /Not all beacons float/);
  assert.doesNotMatch(beacon.body, /same activate|press &amp; hold/);
  assert.match(ACTION_CONDITIONS.anchor, /both rowers to be capable/);
  assert.match(ACTION_CONDITIONS.liferaft, /One casualty leaves one person/);
  for (const article of CONTENT.wiki)
    assert.doesNotMatch(article.body, /UNAPPROVED|preparation review|aide-memoire only|\[location\]|\[contents\]|Customise this|Fill in real locations/i);
});

test('repository review documentation is not linked, precached or copied into the app', async () => {
  const worker = await readFile(new URL('../service-worker.js', import.meta.url), 'utf8');
  const build = await readFile(new URL('../tools/build-www.mjs', import.meta.url), 'utf8');
  const paths = ['home', 'wiki', 'checklists', 'reminders'];
  for (const path of paths) {
    const source = await readFile(new URL(`../js/views/${path}.js`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /safety-review\.md|Reference \/ preparation notes|SAFETY_NOTICE|PAIR_REVIEW|RULES_NOTICE|meta\.disclaimer/);
  }
  assert.doesNotMatch(worker, /safety-review|['"]\.\/docs/);
  assert.doesNotMatch(build, /['"]docs['"]/);
});

test('official reference and every extracted page are immutable even with a legacy override', async () => {
  for (const article of RULES_ARTICLES) {
    records.set(article.id, { id: article.id, deleted: true, body: 'Fake rules', plain: true });
    const actual = await getArticle(article.id);
    assert.equal(actual.readOnly, true);
    assert.equal(actual.body, article.body);
    assert.equal(await getEditable(article.id), null);
    await assert.rejects(saveArticle(article.id, { body: 'Changed' }), /read-only/);
    await assert.rejects(resetArticle(article.id), /read-only/);
    records.delete(article.id);
  }
});

test('wiki imports validate all records before writing and cannot replace official rules', async () => {
  const wrap = overrides => JSON.stringify({ type: 'grow-ocean-wiki', version: 1, overrides });
  await assert.rejects(importWiki(wrap([{ id: 'valid-note', body: 'Fine', isNew: true }, { id: 'official-rules', body: 'Fake' }])));
  assert.equal(records.has('valid-note'), false);
  await assert.rejects(importWiki(wrap([{ id: 'bad', body: {} }])));
  await importWiki(wrap([{ id: 'test-note', title: 'Test', body: '<img src=x onerror=alert(1)>', plain: true, isNew: true, ref: 'javascript:alert(1)' }]));
  const article = await getArticle('test-note');
  assert.ok(article.body.includes('&lt;img'));
  assert.equal(article.ref, '');
  records.clear();
});

test('water maker topics resolve offline, preserve crew notes and round-trip through sharing', async () => {
  for (const base of WATERMAKER_ARTICLES) {
    const article = await getArticle(base.id);
    assert.equal(article.body, base.body);
    assert.ok(await getEditable(base.id));
    for (const [, id] of article.body.matchAll(/href="#\/wiki\/([^"]+)"/g))
      assert.ok(await getArticle(id), 'missing guide topic: ' + id);
  }
  await saveArticle('watermaker-run', {
    title: 'Our daily water run', summary: 'Crew notes', category: 'Water maker',
    body: 'Our installer confirmed the fitted shutdown control.'
  });
  assert.match((await getArticle('watermaker-run')).body, /installer confirmed/);
  assert.equal((await getArticle('watermaker-faults'))._edited, false);
  const exported = await exportWiki();
  await resetArticle('watermaker-run');
  assert.equal((await getArticle('watermaker-run'))._edited, false);
  await importWiki(exported);
  assert.equal((await getArticle('watermaker-run')).title, 'Our daily water run');
  await resetArticle('watermaker-run');
});

test('water maker gives direct instructions without editorial source commentary', () => {
  for (const article of WATERMAKER_ARTICLES) {
    const text = [article.title, article.summary, article.body].join(' ');
    assert.doesNotMatch(text, /call summary|the call\b|transcript|primary source|source order|for traceability|crew has selected|summary appears/i);
  }
});

test('Garmin guides resolve through the editable wiki and retain their manuals after edits', async () => {
  for (const base of GARMIN_ARTICLES) {
    const original = await getArticle(base.id);
    assert.equal(original.body, base.body);
    assert.ok(await getEditable(base.id));
    await saveArticle(base.id, {
      title: 'Our device notes', summary: 'Crew setup', category: base.category,
      body: 'Our saved contacts and settings.'
    });
    const edited = await getArticle(base.id);
    assert.match(edited.body, /Our saved contacts/);
    assert.deepEqual(edited.manual, base.manual);
    const exported = await exportWiki();
    await resetArticle(base.id);
    await importWiki(exported);
    assert.match((await getArticle(base.id)).body, /Our saved contacts/);
    await resetArticle(base.id);
    assert.equal((await getArticle(base.id)).body, base.body);
  }
});

test('water maker retains rowing procedures and safety boundaries in plain English', async () => {
  const overview = (await getArticle('watermaker')).body;
  const run = (await getArticle('watermaker-run')).body;
  const care = (await getArticle('watermaker-care')).body;
  const faults = (await getArticle('watermaker-faults')).body;
  const help = (await getArticle('watermaker-sources')).body;
  assert.match(overview, /simple pressure-switch\/relay controller/);
  assert.match(overview, /unpressurised container/);
  assert.match(run, /Stop on a clunk/);
  assert.match(run, /at least 12 volts/);
  assert.match(run, /6-8 bar/);
  assert.match(run, /first output to waste for a minute or two/);
  assert.doesNotMatch(run, /wait about one second|6\.5-7\.5 bar/);
  assert.match(run, /limit does not apply to a 24 V unit/);
  assert.match(run, /Do not dilute salty startup water/);
  assert.match(run, /Only collect drinking water once it passes the water-quality checks/);
  assert.match(care, /through\s+<strong>once<\/strong>/);
  assert.match(care, /exact treatment and pack size/);
  assert.match(care, /80-100 running hours/);
  assert.match(care, /Do not recirculate it/);
  assert.match(care, /Confirm the dose before mixing/);
  assert.match(care, /Keep preservative out of drinking-water storage/);
  assert.match(help, /tel:\+441934517288/);
  assert.match(faults, /Do not adjust the pressure switch/);
  assert.match(faults, /reset valve and pressure-release control are different controls/);
  assert.match(faults, /Ask Mactra to identify them and confirm the\s+reset sequence/);
  assert.doesNotMatch(faults, /2 flashes|Flashing buttons/);
  assert.match(faults, /Isolate electrical power and\s+release pressure/);
  assert.match(faults, /brine discharge outside the\s+feed bucket/);
});
