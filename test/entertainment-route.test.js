import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { CATEGORIES, JOKE_TYPES, createDeck } from '../js/entertainment.js';
import { HANDS_FREE_CATEGORIES, createHandsFreePlayer, createSpeechReader } from '../js/hands-free.js';
import { createVoiceSettings, readPreference, savePreference } from '../js/speech.js';

const source = await readFile(new URL('../js/views/entertain.js', import.meta.url), 'utf8');
const renderSource = source.slice(source.indexOf('export async function renderEntertain'))
  .replace('export async function', 'async function');

function noiseHarness(play = () => Promise.resolve()) {
  const nodes = [], blobs = [], revoked = [], alerts = [];
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { hidden: false });
  let plays = 0, pauses = 0;
  const render = runInNewContext(source.slice(source.indexOf('function noiseWav()'), source.indexOf('async function gamesCard(')) + '\nnoisePlayer;', {
    Blob, URL: {
      createObjectURL(blob) { blobs.push(blob); return 'blob:noise-' + blobs.length; },
      revokeObjectURL(url) { revoked.push(url); }
    },
    window, document, toast: message => alerts.push(message),
    h(tag, attrs = {}, children = []) {
      const node = {
        tag, ...attrs, textContent: typeof children === 'string' ? children : '', events: {},
        addEventListener(name, fn) { this.events[name] = fn; },
        play() { plays++; return play(); }, pause() { pauses++; },
        removeAttribute(name) { delete this[name]; }, load() {}
      };
      nodes.push(node); return node;
    }
  });
  render();
  return { nodes, blobs, revoked, alerts, window, document,
    button: nodes.find(node => node.tag === 'button'),
    audio: nodes.find(node => node.tag === 'audio'),
    plays: () => plays, pauses: () => pauses };
}

test('white noise uses gesture-started local media like Journal, with valid offline WAV and cleanup', async () => {
  const h = noiseHarness();
  const first = h.button.onclick();
  assert.equal(h.plays(), 1, 'media play happens synchronously inside the tap, without Journal playback');
  await first;
  assert.equal(h.audio.loop, true);
  assert.equal(h.audio.volume, 0.4);
  assert.equal(h.blobs[0].type, 'audio/wav');
  const bytes = await h.blobs[0].arrayBuffer();
  const data = new DataView(bytes);
  assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), 'RIFF');
  assert.equal(new TextDecoder().decode(bytes.slice(8, 12)), 'WAVE');
  assert.equal(data.getUint32(4, true), bytes.byteLength - 8);
  assert.equal(data.getUint16(22, true), 1);
  assert.equal(data.getUint16(34, true), 16);
  assert.equal(data.getUint32(40, true), 22050 * 2 * 2);
  assert.ok(new Int16Array(bytes, 44).some(sample => sample !== 0), 'generated media is not silent');
  const volume = h.nodes.find(node => node.type === 'range');
  volume.value = '70'; volume.events.input();
  assert.equal(h.audio.volume, 0.7);
  await h.button.onclick();
  assert.ok(h.pauses() > 0);
  await h.button.onclick();
  assert.equal(h.blobs.length, 1, 'reuse the loop only within this route');
  h.window.dispatchEvent(new Event('emergencyopen'));
  assert.deepEqual(h.revoked, ['blob:noise-1']);
  assert.equal(h.audio.src, undefined);
  const plays = h.plays();
  await h.button.onclick();
  assert.equal(h.plays(), plays, 'disposed controls cannot restart playback');
  const restarted = noiseHarness();
  await restarted.button.onclick();
  assert.equal(restarted.plays(), 1, 'fresh app playback has no prior-recording dependency');
  restarted.window.dispatchEvent(new Event('hashchange'));
});

test('white noise reports failed starts and does not restart after hiding during a pending play', async () => {
  const failed = noiseHarness(() => Promise.reject(new Error('Playback not allowed')));
  await failed.button.onclick();
  assert.match(failed.alerts[0], /Playback not allowed/);
  assert.equal(failed.button.textContent, '▶ Play white noise');
  failed.window.dispatchEvent(new Event('hashchange'));
  let finish;
  const h = noiseHarness(() => new Promise(resolve => { finish = resolve; }));
  const pending = h.button.onclick();
  h.document.hidden = true;
  h.document.dispatchEvent(new Event('visibilitychange'));
  finish();
  await pending;
  assert.equal(h.button.textContent, '▶ Play white noise');
  assert.ok(h.pauses() > 0);
  assert.ok(!h.nodes.some(node => node.textContent.startsWith('Playing calming noise.')));
  h.window.dispatchEvent(new Event('hashchange'));
});

test('a delayed entertainment response cannot append to a different route', async () => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const children = [];
  let replacements = 0;
  const view = {
    set innerHTML(value) { children.length = 0; },
    append(...nodes) { children.push(...nodes); },
    contains(node) { return children.includes(node); }
  };
  const context = {
    h: () => ({ replaceWith() { replacements++; } }),
    go() {},
    noisePlayer: () => ({}),
    mediaCard: () => ({}),
    gamesCard: () => pending
  };
  const render = runInNewContext(renderSource + '\nrenderEntertain;', context);
  const completion = render(view);
  assert.equal(children.length, 2, 'player is first; extras share one compact secondary section');
  view.innerHTML = '';
  const wiki = {};
  view.append(wiki);
  finish({});
  await completion;
  assert.deepEqual(children, [wiki]);
  assert.equal(replacements, 0);
});

test('a loaded entertainment card replaces its own loading placeholder', async () => {
  let replacements = 0;
  const children = [];
  const view = {
    set innerHTML(value) { children.length = 0; },
    append(...nodes) { children.push(...nodes); },
    contains(node) { return children.includes(node); }
  };
  const render = runInNewContext(renderSource + '\nrenderEntertain;', {
    h: () => ({ replaceWith() { replacements++; } }),
    go() {},
    noisePlayer: () => ({}),
    mediaCard: () => ({}),
    gamesCard: async () => ({})
  });

  await render(view);
  assert.equal(replacements, 1);
  assert.equal(children.length, 2);
});

test('the category UI distinguishes restored items from Next unseen item and labels the content release', async () => {
    const pack = {
      schemaVersion: 1, version: 'route-fixture', items: [
        { id: 'first', category: 'jokes', jokeType: 'animals', prompt: 'First joke', answer: 'First answer', source: 'Fixture' },
        { id: 'second', category: 'jokes', jokeType: 'food', prompt: 'Second joke', source: 'Fixture' },
        { id: 'choice', category: 'wyr', prompt: 'Choice', source: 'Fixture' },
        { id: 'game', category: 'games', prompt: 'Play together', source: 'Fixture', instructions: 'Take turns until both finish.' },
        { id: 'reflection', category: '2027-question', prompt: 'Reflect before 2027', source: 'Fixture' }
      ]
    };
    const nodes = [], saved = new Map();
    let speechPrimes = 0;
    const audioCalls = [];
    let timerId = 0;
    const jobs = new Map();
    const timers = {
      setTimeout(fn) { jobs.set(++timerId, fn); return timerId; },
      clearTimeout(id) { jobs.delete(id); }
    };
    async function tick(seconds) {
      for (let i = 0; i < seconds; i++) {
        const pending = [...jobs.values()]; jobs.clear(); pending.forEach(fn => fn());
        await new Promise(resolve => setImmediate(resolve));
      }
    }
    const document = Object.assign(new EventTarget(), { hidden: false });
    const window = Object.assign(new EventTarget(), { confirm: () => false });
    function h(tag, attrs = {}, children = []) {
      const node = {
        tag, ...attrs, textContent: typeof children === 'string' ? children : '',
        children: Array.isArray(children) ? children : [children], events: {},
        append(...values) { this.children.push(...values); },
        replaceChildren(...values) { this.children = values; },
        setAttribute(name, value) { this[name] = value; },
        addEventListener(name, handler) { this.events[name] = handler; }
      };
      if (tag === 'select') node.value = (node.children.find(child => child.selected) || node.children[0])?.value;
      nodes.push(node);
      return node;
    }
    const gamesSource = source.slice(source.indexOf('async function gamesCard('), source.indexOf('function mediaCard()'))
      .replaceAll('import.meta.url', JSON.stringify('https://example.test/js/views/entertain.js'));
    const render = runInNewContext(gamesSource + '\ngamesCard;', {
      h, CATEGORIES, JOKE_TYPES, createDeck: (content, storage) => createDeck(content, storage, () => 0),
      HANDS_FREE_CATEGORIES, createHandsFreePlayer: options => createHandsFreePlayer({ ...options, timers }),
      createSpeechReader: () => ({ ...createSpeechReader(), prime() { speechPrimes++; audioCalls.push('prime'); } }),
      createVoiceSettings, readPreference, savePreference,
      db: {
        async getSetting(key, fallback) { return structuredClone(saved.get(key) ?? fallback); },
        async updateSetting(key, update) {
          const value = update(structuredClone(saved.get(key) ?? null));
          saved.set(key, structuredClone(value));
          return value;
        }
      },
      fetch: async () => ({ ok: true, json: async () => pack }),
      URL, AbortController, speak() {}, stopSpeaking() { audioCalls.push('stop'); }, toast() {}, window, document, location: { hash: '#/entertain' }
    });
    const card = await render();
    assert.equal(card['aria-label'], 'Entertainment player');
    assert.equal(nodes.filter(node => node.id === 'entertainment-category').length, 1);
    assert.equal(nodes.filter(node => /Reveal answer|Read current|Start hands-free/.test(node.textContent)).length, 0);
    assert.equal(nodes.some(node => node.textContent === '⏹ Stop reading'), false);
    const details = nodes.find(node => node.class === 'player-details');
    assert.equal(details.open, undefined, 'secondary information is collapsed by default');
    const next = nodes.find(node => node.textContent === 'Next');
    const selector = nodes.find(node => node.id === 'entertainment-category');
    const progress = nodes.find(node => node.role === 'status');
    assert.ok(nodes.some(node => node.textContent.includes('Content route-fixture')));
    assert.match(progress.textContent, /^0 of 2 seen/);
    await nodes.find(node => node.textContent === 'Test voice').onclick();
    assert.match(nodes.find(node => node.class === 'hint player-status').textContent, /Voice test failed: Speech is unavailable/);
    const firstDraw = next.onclick();
    assert.equal(speechPrimes, 1, 'Next unlocks iPhone speech synchronously within the tap');
    assert.deepEqual(audioCalls.slice(-2), ['stop', 'prime'], 'stop old speech before, never after, unlocking Safari');
    await firstDraw;
    assert.match(progress.textContent, /^1 of 2 seen/);
    const measure = nodes.find(node => node.class === 'player-answer-measure');
    assert.equal(measure['aria-hidden'], 'true');
    assert.equal(measure.textContent, 'First answer', 'answer space is reserved before reveal');
    assert.equal(nodes.find(node => node.class === 'player-answer-copy').hidden, true);
    await tick(3);
    assert.equal(nodes.find(node => node.class === 'player-answer-copy').textContent, 'First answer');
    assert.equal(nodes.find(node => node.class === 'player-answer-copy').hidden, false);
    assert.match(progress.textContent, /^1 of 2 seen/, 'Auto off reveals without advancing');
    selector.value = 'wyr';
    await selector.events.change();
    selector.value = 'jokes';
    await selector.events.change();
    assert.match(progress.textContent, /saved current item/);
    assert.match(progress.textContent, /^1 of 2 seen/);
    assert.ok(nodes.some(node => node.textContent === 'First joke'));
    const audio = nodes.find(node => node.type === 'checkbox');
    audio.checked = false;
    const jokeSelector = nodes.find(node => node.id === 'joke-type');
    const jokeFilter = nodes.find(node => node.children.includes(jokeSelector));
    assert.equal(jokeFilter.hidden, false);
    assert.ok(jokeSelector.children.some(node => node.textContent === 'Animals (1)'));
    jokeSelector.value = 'food';
    await jokeSelector.events.change();
    assert.match(progress.textContent, /^0 of 1 seen/);
    assert.equal(measure.textContent, '', 'changing joke type clears the previous answer');
    const primesBeforeSilentDraw = speechPrimes;
    await next.onclick();
    assert.equal(speechPrimes, primesBeforeSilentDraw, 'audio off must not prime speech');
    audio.checked = true;
    assert.ok(nodes.some(node => node.textContent === 'Second joke'));
    assert.equal(next.disabled, true);
    assert.match(progress.textContent, /All seen. Reset/);
    jokeSelector.value = 'all';
    await jokeSelector.events.change();
    assert.match(progress.textContent, /^2 of 2 seen/);
    assert.equal(next.disabled, true, 'switching back to all cannot repeat a joke');
    const primary = nodes.find(node => node.class === 'player-primary');
    assert.equal(nodes.some(node => node.class === 'player-secondary'), false);
    const controls = [...primary.children];
    selector.value = 'games';
    await selector.events.change();
    assert.equal(jokeFilter.hidden, true, 'only jokes show the type filter');
    assert.equal(primary.children[1].disabled, true, 'games stay manual in the same Auto slot');
    await next.onclick();
    assert.ok(nodes.some(node => node.textContent === 'Take turns until both finish.'));
    assert.deepEqual([...primary.children], controls, 'category changes keep the same two controls');
    assert.ok(selector.children.some(node => node.textContent === '2027 Question (1)'));
    selector.value = '2027-question';
    await selector.events.change();
    assert.equal(jokeFilter.hidden, true);
    assert.equal(primary.children[1].disabled, true, 'reflection questions do not auto-advance');
    await next.onclick();
    assert.ok(nodes.some(node => node.textContent === 'Reflect before 2027'));
    assert.equal(next.disabled, true, 'the question remains visible when its category is exhausted');
    selector.value = 'games';
    await selector.events.change();
    selector.value = '2027-question';
    await selector.events.change();
    assert.ok(nodes.some(node => node.textContent === 'Reflect before 2027'));
    assert.match(progress.textContent, /^1 of 1 seen/);
    selector.value = 'wyr';
    await selector.events.change();
    const start = nodes.find(node => node.textContent === 'Auto Off');
    assert.equal(start.disabled, false);
    start.onclick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(start.textContent, 'Auto On');
    assert.equal(start['aria-pressed'], 'true');
    selector.value = 'jokes';
    await selector.events.change();
    assert.equal(start.textContent, 'Auto Off', 'changing category stops Auto');
    jokeSelector.value = 'animals';
    await jokeSelector.events.change();
    assert.equal(start.textContent, 'Auto Off', 'changing joke type keeps Auto off');
    selector.value = 'wyr';
    await selector.events.change();
    start.onclick();
    await new Promise(resolve => setImmediate(resolve));
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(start.textContent, 'Auto Off');
    assert.ok(nodes.some(node => node.textContent.includes('Paused while away')));
    assert.equal(jobs.size, 0);
    document.hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(start.textContent, 'Auto Off', 'returning to foreground never resumes Auto');
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pageshow'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(start.textContent, 'Auto Off', 'back-forward page restoration never resumes Auto');
    start.onclick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(start.textContent, 'Auto On');
    window.dispatchEvent(new Event('emergencyopen'));
    assert.equal(jobs.size, 0, 'emergency click disposes playback before hash navigation');
    window.dispatchEvent(new Event('hashchange'));
    assert.equal(jobs.size, 0);
    const before = structuredClone([...saved]);
    start.onclick();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual([...saved], before, 'a disposed route cannot start another draw');
});
