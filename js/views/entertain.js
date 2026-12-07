/* entertain.js — Morale & Media: games, awe prompts, offline white-noise, and the
   live race/weather sub-page. The white-noise generator and game prompts work fully
   offline. Music, podcasts and audiobooks are handled by the native Apple apps, not
   in-app (a PWA can't read those libraries and streaming fails mid-ocean). */

import { h, go, toast, stopSpeaking } from '../app.js';
import { CONTENT } from '../data/content.js';
import { db } from '../db.js';
import { CATEGORIES, JOKE_TYPES, createDeck } from '../entertainment.js';
import { HANDS_FREE_CATEGORIES, createHandsFreePlayer, createSpeechReader } from '../hands-free.js';
import { createVoiceSettings, readPreference, savePreference } from '../speech.js';

/* ---- functional offline white-noise generator ---- */
function noiseWav() {
  const rate = 22050, samples = rate * 2;
  const bytes = new ArrayBuffer(44 + samples * 2);
  const data = new DataView(bytes);
  const text = (offset, value) => [...value].forEach((letter, i) => data.setUint8(offset + i, letter.charCodeAt(0)));
  text(0, 'RIFF'); data.setUint32(4, bytes.byteLength - 8, true);
  text(8, 'WAVE'); text(12, 'fmt '); data.setUint32(16, 16, true);
  data.setUint16(20, 1, true); data.setUint16(22, 1, true);
  data.setUint32(24, rate, true); data.setUint32(28, rate * 2, true);
  data.setUint16(32, 2, true); data.setUint16(34, 16, true);
  text(36, 'data'); data.setUint32(40, samples * 2, true);
  let last = 0;
  for (let i = 0; i < samples; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, last * 3.5 * 0.4)) * 32767), true);
  }
  return new Blob([bytes], { type: 'audio/wav' });
}

function noisePlayer() {
  let url = null, playing = false, disposed = false, generation = 0;
  const audio = h('audio', { loop: true, hidden: true, playsinline: '' });
  const label = h('div', { class: 'hint' }, 'Calming noise for the cabin — works offline.');
  const btn = h('button', { class: 'btn', onclick: toggle }, '▶ Play white noise');
  const vol = h('input', { type: 'range', min: '0', max: '100', value: '40', 'aria-label': 'Volume' });
  vol.addEventListener('input', () => { audio.volume = vol.value / 100; });

  async function toggle() {
    if (disposed) return;
    if (playing) { stop(); return; }
    const token = ++generation;
    playing = true;
    btn.textContent = '⏹ Stop';
    try {
      if (!url) { url = URL.createObjectURL(noiseWav()); audio.src = url; }
      audio.volume = vol.value / 100;
      // Use the same media playback path as Journal recordings, not iOS's
      // separately muted/suspended Web Audio context.
      await audio.play();
      if (token !== generation || disposed) return;
      label.textContent = 'Playing calming noise. Use the phone volume controls on iPhone.';
    } catch (error) {
      if (token !== generation || disposed) return;
      stop();
      label.textContent = 'White noise could not start: ' + error.message;
      toast(label.textContent);
    }
  }
  function stop() {
    generation++;
    audio.pause();
    playing = false; btn.textContent = '▶ Play white noise';
    label.textContent = 'Calming noise for the cabin — works offline.';
  }
  function disposeNoise() {
    disposed = true;
    stop();
    audio.removeAttribute('src'); audio.load();
    if (url) { URL.revokeObjectURL(url); url = null; }
    window.removeEventListener('hashchange', disposeNoise);
    window.removeEventListener('emergencyopen', disposeNoise);
    window.removeEventListener('pagehide', stop);
    document.removeEventListener('visibilitychange', hideNoise);
  }
  function hideNoise() { if (document.hidden) stop(); }
  window.addEventListener('hashchange', disposeNoise);
  window.addEventListener('emergencyopen', disposeNoise);
  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', hideNoise);
  return h('div', { class: 'card' }, [h('h3', {}, '🌊 White noise / Calm'), audio, label, btn, h('label', { class: 'field' }, 'Volume'), vol]);
}

async function gamesCard(signal) {
  const card = h('section', { class: 'card entertainment-player', 'aria-label': 'Entertainment player' },
    h('header', { class: 'player-heading' }, [
      h('p', { class: 'player-eyebrow' }, 'A moment for you'),
      h('h2', {}, 'Your downtime')
    ]));
  const enteredRoute = location.hash;
  try {
    const response = await fetch(new URL('../data/entertainment-pack.json', import.meta.url));
    if (!response.ok) throw new Error('Content pack unavailable');
    const pack = await response.json();
    const deck = createDeck(pack, db);
    const selector = h('select', { id: 'entertainment-category', 'aria-label': 'Entertainment category' },
      Object.entries(CATEGORIES).map(([id, label]) => h('option', { value: id },
        `${label} (${pack.items.filter(item => item.category === id).length})`)));
    const jokeSelector = h('select', { id: 'joke-type', 'aria-label': 'Joke type' }, [
      h('option', { value: 'all' }, 'All jokes'),
      ...Object.entries(JOKE_TYPES).map(([id, label]) => h('option', { value: id },
        `${label} (${pack.items.filter(item => item.category === 'jokes' && item.jokeType === id).length})`))
    ]);
    const jokeFilter = h('div', { class: 'player-joke-filter' }, [
      h('label', { class: 'field', for: 'joke-type' }, 'Choose your joke type'), jokeSelector,
      h('p', { class: 'hint' }, 'Community-collected jokes. Changing type does not repeat jokes already seen.')
    ]);
    const progress = h('p', { class: 'hint', role: 'status', 'aria-live': 'polite' });
    const position = h('p', { class: 'hint player-position' });
    const prompt = h('p', { class: 'player-prompt', 'aria-live': 'polite', 'aria-atomic': 'true' });
    const instructions = h('p', { class: 'player-instructions' });
    const answer = h('p', { class: 'player-answer-copy', 'aria-live': 'polite', 'aria-atomic': 'true' });
    const answerMeasure = h('p', { class: 'player-answer-measure', 'aria-hidden': 'true' });
    const answerPlaceholder = h('p', { class: 'player-answer-placeholder' });
    const source = h('p', { class: 'hint', style: 'overflow-wrap:anywhere' });
    const next = h('button', { class: 'btn secondary', 'aria-label': 'Next unseen item',
      onclick: () => {
        if (busy || disposed || document.hidden) return;
        return act(() => deck.next({ freshOnly: true }), true, true);
      } }, 'Next');
    const reset = h('button', { class: 'btn ghost', onclick: () => {
      if (window.confirm(deck.snapshot().category === 'jokes'
        ? 'Start a new cycle for all jokes, across every joke type? Previously seen jokes may repeat.'
        : 'Start a new cycle for this category? Previously seen items may repeat.'))
        act(() => deck.reset());
    } }, 'Reset this category');
    let busy = false, disposed = false, lifecycle = 0, voiceTest = null;
    const speech = createSpeechReader();
    const audio = h('input', { type: 'checkbox', checked: readPreference('grow-ocean-audio', true) });
    const pace = h('select', { id: 'hands-free-pace', 'aria-label': 'Hands-free timing' }, [
      h('option', { value: 'short' }, 'Short — half the pauses'),
      h('option', { value: 'normal', selected: true }, 'Normal — jokes 3s, trivia 10s'),
      h('option', { value: 'long' }, 'Long — double the pauses')
    ]);
    const playbackStatus = h('p', { class: 'hint player-status', role: 'status', 'aria-live': 'polite' });
    const savedPace = readPreference('grow-ocean-pace', 'normal');
    pace.value = ['short', 'normal', 'long'].includes(savedPace) ? savedPace : 'normal';
    const settings = (auto = false, read = true) => ({ auto, audio: read && audio.checked, pace: pace.value });
    const start = h('button', { id: 'hands-free-toggle', class: 'btn', 'aria-pressed': 'false', onclick: () => {
      if (busy || disposed || document.hidden) return;
      if (player.snapshot().mode !== 'running') {
        voiceTest?.abort();
        speech.cancelPrime();
        stopSpeaking();
        if (audio.checked) speech.prime();
      }
      player.setAuto(!player.snapshot().auto, settings());
    } }, 'Auto Off');
    const player = createHandsFreePlayer({
      deck, speech,
      onItem: state => { if (!disposed) draw(state); },
      onStatus: state => {
        if (disposed) return;
        playbackStatus.textContent = state.remaining !== null
          ? `${state.message} ${state.remaining}s` : state.message;
        draw(deck.snapshot());
      }
    });
    const voiceSettings = createVoiceSettings(h, changeSettings);
    function dispose() {
      disposed = true; lifecycle++;
      voiceTest?.abort();
      speech.cancelPrime();
      player.stop(); stopSpeaking();
      voiceSettings.dispose();
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('hashchange', dispose);
      window.removeEventListener('emergencyopen', dispose);
      window.removeEventListener('pagehide', pagehide);
      window.removeEventListener('pageshow', visibility);
      signal?.removeEventListener('abort', dispose);
    }
    async function visibility() {
      if (document.hidden) {
        lifecycle++;
        voiceTest?.abort();
        speech.cancelPrime();
        player.stop('Paused while away. Auto is off.');
        stopSpeaking();
      } else {
        const token = lifecycle;
        await player.settled();
        if (!disposed && !busy && !document.hidden && token === lifecycle) player.present(settings(false, false));
      }
    }
    function pagehide() {
      lifecycle++;
      voiceTest?.abort();
      speech.cancelPrime();
      player.stop('Paused while away. Auto is off.');
      stopSpeaking();
    }
    // A delayed pack load must not attach playback handlers to a route already left.
    if (signal?.aborted || location.hash !== enteredRoute) { dispose(); return card; }
    signal?.addEventListener('abort', dispose, { once: true });
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('hashchange', dispose);
    window.addEventListener('emergencyopen', dispose);
    window.addEventListener('pagehide', pagehide);
    window.addEventListener('pageshow', visibility);
    async function testVoice() {
      if (busy || disposed || document.hidden) return;
      voiceTest?.abort();
      speech.cancelPrime();
      player.stop(); stopSpeaking();
      const controller = new AbortController();
      voiceTest = controller;
      playbackStatus.textContent = 'Starting voice test…';
      try {
        await createSpeechReader().say('This is the gROW Ocean voice test.', controller.signal, () => {
          if (!disposed && !controller.signal.aborted) playbackStatus.textContent = 'Voice test started by the device.';
        });
        if (!disposed && !controller.signal.aborted) playbackStatus.textContent = 'Voice test finished.';
      } catch (error) {
        if (!disposed && !controller.signal.aborted)
          playbackStatus.textContent = 'Voice test failed: ' + error.message;
      }
    }
    function changeSettings() {
      savePreference('grow-ocean-audio', audio.checked);
      savePreference('grow-ocean-pace', pace.value);
      return act(async () => deck.snapshot());
    }
    pace.addEventListener('change', changeSettings);
    audio.addEventListener('change', changeSettings);
    function draw(state) {
      if (disposed) return;
      jokeFilter.hidden = state.category !== 'jokes';
      if (state.category === 'jokes') jokeSelector.value = state.jokeType;
      reset.textContent = state.category === 'jokes' ? 'Reset all jokes' : 'Reset this category';
      prompt.textContent = state.total ? state.prompt : 'No items published in this category yet. Choose another category.';
      instructions.textContent = state.instructions;
      instructions.hidden = !state.instructions;
      answer.textContent = state.answer;
      answer.hidden = !state.answer;
      // Reserve the real answer's height without exposing it to assistive tech.
      // Revealing a punchline must not move the controls under a rower's thumb.
      answerMeasure.textContent = state.item?.answer || '';
      answerPlaceholder.textContent = state.item?.answer
        ? 'A little thinking time…' : state.item ? 'Enjoy this one at your own pace.' : 'Ready when you are.';
      answerPlaceholder.hidden = !!state.answer;
      source.textContent = state.item
        ? (state.canReveal ? 'Source shown with the answer to avoid spoilers.' : 'Source: ' + state.item.source) : '';
      progress.textContent = `${state.seen} of ${state.total} seen · cycle ${state.cycle}` +
        (!state.total ? ' · No items available.' :
          state.exhausted ? ' · All seen. Reset when you want another round.' : ' · Next draws an unseen item.') +
        (state.item ? ' · Showing the saved current item; reopening this category is not a new draw.' : '');
      position.textContent = `${state.seen} / ${state.total} seen` +
        (!state.total ? ' · No items available.' : state.exhausted ? ' · All seen — reset is in settings.' :
          !HANDS_FREE_CATEGORIES.has(state.category) ? ' · Manual activity; take as long as you need.' : '');
      next.disabled = busy || state.exhausted;
      reset.disabled = busy || !state.seen;
      const playback = player.snapshot();
      start.disabled = busy || !HANDS_FREE_CATEGORIES.has(state.category) ||
        (state.exhausted && !state.canReveal && playback.mode === 'idle');
      start.textContent = playback.auto ? 'Auto On' : 'Auto Off';
      start.setAttribute('aria-pressed', String(playback.auto));
    }
    async function act(action, continueAuto = false, unlockAudio = false) {
      if (busy || disposed || document.hidden) return;
      const auto = continueAuto && player.snapshot().auto;
      const token = lifecycle;
      busy = true;
      voiceTest?.abort();
      player.stop();
      speech.cancelPrime();
      stopSpeaking();
      if (unlockAudio && audio.checked) speech.prime();
      answer.hidden = true;
      source.textContent = '';
      [selector, jokeSelector, next, start, reset].forEach(control => control.disabled = true);
      try {
        await player.settled();
        if (!disposed && !document.hidden && token === lifecycle) {
          const result = await action();
          if (!disposed && !document.hidden) player.present(settings(!!result && token === lifecycle && auto, !!result && token === lifecycle && continueAuto));
        }
      }
      catch { toast('Could not save progress on this device. Please try again.'); }
      finally {
        busy = false; selector.disabled = false; jokeSelector.disabled = false;
        selector.value = deck.snapshot().category;
        if (!disposed) draw(deck.snapshot());
      }
    }
    const selectCategory = () => {
      const category = selector.value;
      const type = category === 'jokes' ? jokeSelector.value : 'all';
      return act(() => deck.select(category, type));
    };
    selector.addEventListener('change', selectCategory);
    jokeSelector.addEventListener('change', selectCategory);
    card.append(
      h('div', { class: 'player-category' }, [
        h('label', { class: 'field', for: 'entertainment-category' }, 'Choose your category'), selector, jokeFilter
      ]),
      h('div', { class: 'player-content' }, [
        position, prompt, instructions,
        h('div', { class: 'player-answer', role: 'group', 'aria-label': 'Answer area' }, [
          h('span', { class: 'player-eyebrow' }, 'The reveal'),
          h('div', { class: 'player-answer-body' }, [answerMeasure, answer, answerPlaceholder])
        ])
      ]),
      h('div', { class: 'player-controls', role: 'group', 'aria-label': 'Playback controls' }, [
        playbackStatus,
        h('div', { class: 'player-primary' }, [next, start])
      ]),
      h('p', { class: 'hint player-footnote' }, 'Foreground only · Boat and watch duties first'),
      ...(!speech.available ? [h('p', { class: 'hint' },
        'Read-aloud isn’t available here. Answers still appear on screen.')] : []),
      h('details', { class: 'player-details' }, [
        h('summary', {}, 'Playback settings, progress & source'),
        h('label', { class: 'field player-audio' }, [audio, ' Read aloud after Next / Auto']),
        voiceSettings.element,
        h('button', { class: 'btn secondary', onclick: testVoice }, 'Test voice'),
        h('label', { class: 'field', for: 'hands-free-pace' }, 'Thinking / next-item pauses'), pace,
        h('p', { class: 'hint' }, 'Answers appear automatically, even with Auto off. Normal pauses: jokes 3s, trivia 10s, conversation/choices 20s; 3s after an answer. Auto moves on after reading finishes. Next skips ahead and keeps Auto going. Games, challenges and 2027 Question stay at your pace.'),
        h('p', { class: 'hint' }, 'Leaving or locking the screen stops speech and turns Auto off. Returning shows answers silently; tap Next or Auto to read aloud again. Changing category, joke type, voice or timing also turns Auto off. Audio trouble falls back to on-screen answers.'),
        progress, reset, source,
        h('a', { href: new URL('../../references/joke-sources.txt', import.meta.url).href }, 'Joke collection credits & licence'),
        h('p', { class: 'hint' }, `Content ${pack.version} · ${pack.items.length.toLocaleString()} offline items. Progress stays on this device; only an explicit reset permits repeated draws.`)
      ])
    );
    draw(await deck.select('jokes'));
    if (!disposed && !document.hidden) player.present(settings(false, false));
  } catch {
    card.append(h('p', { role: 'alert' }, 'Entertainment could not load. Open once online to finish downloading the app, then try again. Other morale features remain available.'));
  }
  return card;
}

/* Music, podcasts & audiobooks are intentionally NOT handled in-app: a PWA cannot read
   the Apple Music / Podcasts libraries, and streaming fails mid-Atlantic. The pair use
   the native apps (downloaded for offline before departure) alongside gROW. (Kept as a
   small note card rather than deleted — the route test uses this declaration as a
   source-slice boundary marker.) */
function mediaCard() {
  return h('div', { class: 'card' }, [
    h('h3', {}, '🎧 Music, podcasts & audiobooks'),
    h('p', { class: 'hint' }, 'Use the Apple Music and Apple Podcasts apps for your tunes and shows — download everything for offline before you leave. gROW keeps the white-noise generator above for the cabin.')
  ]);
}

function renderLive(view) {
  view.append(
    h('h2', {}, '📡 Live race data'),
    h('p', { class: 'sub' }, ['Mocked for the prototype ', h('span', { class: 'mock' }, 'MOCK'), ' — wire to YB Tracking / weather router later.']),
    h('div', { class: 'card' }, CONTENT.live.map((m) =>
      h('div', { class: 'metric' }, [h('span', {}, m.label), h('span', { class: 'v' }, [m.value + ' ', h('small', {}, m.unit)])]))),
    h('div', { class: 'card' }, [
      h('h3', {}, '🌦 Weather routing — ' + CONTENT.weather.router),
      h('p', {}, CONTENT.weather.summary),
      h('span', { class: 'mock' }, 'MOCK — from router')
    ]),
    h('button', { class: 'btn secondary', onclick: () => go('#/entertain') }, '← Back to Morale')
  );
}

export async function renderEntertain(view, param, signal) {
  view.innerHTML = '';
  if (param === 'live') { renderLive(view); return; }

  const loading = h('div', { class: 'card', role: 'status' }, 'Loading entertainment...');
  view.append(
    loading,
    h('section', { class: 'morale-more', 'aria-label': 'More ways to unwind' }, [
      h('h2', {}, 'More ways to unwind'),
      h('details', { class: 'morale-disclosure' }, [
        h('summary', {}, '🌊 Sound & media'), noisePlayer(), mediaCard()
      ]),
      h('details', { class: 'morale-disclosure' }, [
        h('summary', {}, '💬 Journal & crossing'),
        h('div', { class: 'player-links' }, [
          h('a', { class: 'btn secondary', href: '#/log/journal' }, '🎙 Voice journal'),
          h('a', { class: 'btn secondary', href: '#/home' }, '🌌 This shift on Home'),
          h('a', { class: 'btn ghost', href: '#/entertain/live' }, 'Race & weather · prototype')
        ])
      ])
    ])
  );
  const games = await gamesCard(signal);
  if (!signal?.aborted && view.contains(loading)) loading.replaceWith(games);
}
