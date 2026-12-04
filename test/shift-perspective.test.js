import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { getShiftPerspective, SHIFT_PERSPECTIVES } from '../js/shift-perspective.js';
import { createShiftStore, shiftDisplay, rowerName } from '../js/shift-state.js';
import { computeSchedule, formatHours, currentSegment, plannedHandovers } from '../js/shift-schedule.js';
import { currentStint, reconcile, summariseStints } from '../js/stint-log.js';
import { HANDOVER_PRAISE, STINT_ENCOURAGEMENT, fillMessage, nextCycleIndex } from '../js/data/encouragement.js';

function storage() {
  const values = new Map();
  const stores = new Map();
  let queue = Promise.resolve();
  return {
    values,
    async getSetting(key, fallback) { return structuredClone(values.get(key) ?? fallback); },
    async setSetting(key, value) { values.set(key, structuredClone(value)); },
    async put(store, value) {
      if (!stores.has(store)) stores.set(store, new Map());
      stores.get(store).set(value.id, structuredClone(value));
    },
    async all(store) { return [...(stores.get(store)?.values() ?? [])].map(structuredClone); },
    async getSettings(defaults) {
      return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) =>
        [key, values.has(key) ? values.get(key) : fallback]));
    },
    updateSettings(defaults, update) {
      const result = queue.then(async () => {
        const next = update(await this.getSettings(defaults));
        for (const [key, value] of Object.entries(next)) values.set(key, structuredClone(value));
        return next;
      });
      queue = result.catch(() => {});
      return result;
    },
    updateSetting(key, update) {
      const result = queue.then(() => {
        const value = update(structuredClone(values.get(key) ?? null));
        values.set(key, structuredClone(value));
        return value;
      });
      queue = result.catch(() => {});
      return result;
    }
  };
}

test('welcome and actual shift IDs persist through repeated renders without consuming new prompts', async () => {
  const db = storage();
  let choices = 0;
  const random = () => { choices++; return 0; };
  const welcome = await getShiftPerspective(db, null, random);
  assert.equal(welcome.shiftKey, 'welcome');
  for (let index = 0; index < 10; index++)
    assert.deepEqual(await getShiftPerspective(db, null, random), welcome);
  assert.equal(choices, 1);
  const first = await getShiftPerspective(db, 1000, random);
  assert.notEqual(first.id, welcome.id);
  assert.equal(first.shiftKey, 'shift:1000');
  for (let index = 0; index < 10; index++)
    assert.deepEqual(await getShiftPerspective(db, 1000, random), first);
  assert.equal(choices, 2);
  assert.deepEqual(await getShiftPerspective(db, null, random), first, 'reset is not a new shift');
  assert.equal(choices, 2);
});

test('new shifts avoid consecutive repeats; revisiting an old ID does not change the latest assignment', async () => {
  const db = storage();
  const entries = [];
  for (let start = 1; start <= 50; start++) {
    const result = await getShiftPerspective(db, start, () => 0);
    if (entries.length) assert.notEqual(result.id, entries.at(-1).id);
    entries.push(result);
  }
  assert.deepEqual(await getShiftPerspective(db, 1), entries[0]);
  assert.deepEqual(await getShiftPerspective(db, null), entries.at(-1));
  assert.ok(SHIFT_PERSPECTIVES.some(prompt => prompt.id === entries.at(-1).id));
  assert.deepEqual([...db.values.keys()], ['shift-perspective-v1'], 'does not touch entertainment history');
});

test('concurrent Home tabs receive the same assignment for a shift and a failed save is not reported as persisted', async () => {
  const db = storage();
  let choices = 0;
  const results = await Promise.all(Array.from({ length: 10 }, () =>
    getShiftPerspective(db, 123, () => { choices++; return 0.6; })));
  assert.equal(new Set(results.map(result => result.id)).size, 1);
  assert.equal(choices, 1);
  db.updateSetting = async () => { throw new Error('Storage unavailable'); };
  await assert.rejects(getShiftPerspective(db, 124), /Storage unavailable/);
  assert.equal(Object.keys(db.values.get('shift-perspective-v1').assignments).length, 1);
});

const homeSource = (await readFile(new URL('../js/views/home.js', import.meta.url), 'utf8'))
  .replace(/^import .*;\r?\n/gm, '').replace('export async function', 'async function');

function homeHarness(db) {
  let now = 1000, nodes = [], controller;
  // Real Date subclass so home.js's clock()/new Date(ms) work in the sandbox, while
  // Date.now() stays pinned to the deterministic fixture clock.
  class FakeDate extends Date { static now() { return now; } }
  const shiftStore = createShiftStore(db, { now: () => now });
  const render = vm.runInNewContext(homeSource + '\nrenderHome;', {
    db, getShiftPerspective, shiftStore, shiftDisplay, rowerName, computeSchedule, formatHours,
    currentSegment, plannedHandovers,
    currentStint, reconcile, summariseStints,
    HANDOVER_PRAISE, STINT_ENCOURAGEMENT, fillMessage, nextCycleIndex,
    rememberBoatPosition() {},
    buildWakeupICS: () => '', buildCancelICS: () => '', openCalendarFile() {},
    window: { confirm: () => true },
    APP_RELEASE: 'fixture', checkForUpdates: async () => 'No update',
    Date: FakeDate, clearInterval() {}, setInterval() { return 1; },
    CONTENT: {
      scheduled: [], meta: { disclaimer: 'Fixture notice' },
      live: ['speed', 'vmg24', 'dist', 'made'].map(id => ({ id, label: id, value: 1, unit: 'unit' }))
    },
    getReminderState() {}, go() {}, toast() {},
    h(tag, attrs = {}, children = []) {
      const node = {
        tag, style: {}, dataset: {}, ...attrs,
        addEventListener(name, callback) { this['on' + name] = callback; },
        setAttribute(name, value) { this[name] = value; },
        replaceChildren(...children) { this.children = children; },
        children: Array.isArray(children) ? children : [children],
        textContent: typeof children === 'string' ? children : ''
      };
      nodes.push(node);
      return node;
    }
  });
  return {
    time(value) { now = value; },
    async render() {
      controller?.abort();
      controller = new AbortController();
      nodes = [];
      const view = { children: [], append(...children) { this.children.push(...children); } };
      await render(view, '', controller.signal);
      return view;
    },
    text: () => nodes.find(node => node.id === 'shift-perspective').textContent,
    button: label => nodes.find(node => node.tag === 'button' && node.textContent === label),
    nodes: () => nodes
  };
}

test('Home shows saved schedule status, keeps the full 24-hour plan visible and applies previews only on Save', async () => {
  const db = storage(), home = homeHarness(db);
  await home.render();
  const indicator = home.nodes().find(node => node.class === 'hero-schedule');
  const plan = home.nodes().find(node => node['aria-label'] === 'Next 24 hours');
  assert.equal(plan.tag, 'section');
  assert.ok(plan.children[1].children.length > 0);
  assert.equal(indicator.hidden, true);
  const durationLabel = id => home.nodes().find(node => node.tag === 'label' &&
    node.children.some(child => child.id === id)).children[2];
  assert.equal(durationLabel('homeNight').textContent, '3h 00m');
  assert.equal(durationLabel('homeDay').textContent, '2h 00m');
  assert.equal(home.nodes().find(node => node.id === 'homeTimerMode').textContent, 'Fixed duration 24/7');
  assert.equal(home.nodes().find(node => node.id === 'homeNight').disabled, true);
  const toggle = home.nodes().find(node => node.id === 'homeSchedOn');
  const save = home.button('Save & Apply');
  assert.equal(save.disabled, true);
  const day = home.nodes().find(node => node.id === 'homeDay');
  day.value = '105';
  day.oninput();
  assert.equal(durationLabel('homeDay').textContent, '1h 45m');
  assert.ok(home.nodes().some(node => node.textContent.startsWith('Every shift: 1h 45m')));
  toggle.checked = true;
  toggle.onchange();
  assert.equal(home.nodes().find(node => node.id === 'homeTimerMode').textContent, 'Day/night');
  assert.equal(home.nodes().find(node => node.id === 'homeNight').disabled, false);
  assert.ok(home.nodes().some(node => node.textContent.startsWith('Actual day stint ≈ 1h 48m')));
  assert.equal(save.disabled, false);
  assert.equal(indicator.hidden, true, 'unsaved preview must not claim schedule is enabled');
  assert.notEqual(await db.getSetting('scheduleOn'), true);
  await save.onclick();
  assert.equal(await db.getSetting('scheduleOn'), true);
  assert.equal(indicator.hidden, false);
  assert.equal(indicator['aria-label'], 'Schedule enabled for timer and alarms');
  assert.equal(save.disabled, true);
  await home.button('⏸').onclick();
  assert.equal(indicator['aria-label'], 'Schedule enabled for alarms; timer is manual');
  toggle.checked = false;
  toggle.onchange();
  await save.onclick();
  assert.equal(indicator.hidden, true);
  assert.equal(await db.getSetting('scheduleOn'), false);
  assert.equal(await db.getSetting('shiftMin'), 105);
  await home.button('⇄').onclick();
  assert.equal(await db.getSetting('shiftMin'), 105);
});

test('Home keeps a failed schedule preview unsaved and offers a retry', async () => {
  const db = storage(), home = homeHarness(db);
  await home.render();
  const toggle = home.nodes().find(node => node.id === 'homeSchedOn');
  toggle.checked = true;
  toggle.onchange();
  db.updateSettings = async () => { throw new Error('Disk unavailable'); };
  await home.button('Save & Apply').onclick();
  assert.equal(home.nodes().find(node => node.class === 'hero-schedule').hidden, true);
  assert.equal(home.button('Save & Apply').disabled, false);
  assert.ok(home.nodes().some(node => node.textContent.includes('Changes have not been applied')));
});

test('Home starts and swaps update This shift; duration edits, clock changes and navigation do not', async () => {
  const db = storage(), home = homeHarness(db);
  const firstView = await home.render();
  assert.equal(firstView.children[0]['aria-label'], 'Shift timer', 'hero timer is first main content');
  assert.equal(firstView.children[1]['aria-label'], 'This shift', 'inspiration follows the timer');
  assert.ok(!home.nodes().some(node => node.href === '#/stars'));
  const welcome = home.text();
  await home.render();
  assert.equal(home.text(), welcome);
  await home.button('▶').onclick();
  const first = home.text();
  assert.notEqual(first, welcome);
  assert.equal(await db.getSetting('shiftStart'), 1000);
  await home.button('+5').onclick();
  await home.button('−5').onclick();
  assert.equal(home.text(), first);
  await home.render();
  assert.equal(home.text(), first, 'reopening the same running shift preserves its prompt');
  await home.button('⇄').onclick();
  const swapped = home.text();
  assert.notEqual(swapped, first);
  assert.equal(await db.getSetting('shiftStart'), 1001, 'even same-millisecond starts have distinct IDs');
  assert.equal(await db.getSetting('activeRower'), 'Rower 2');
  home.time(9999999);
  await home.render();
  assert.equal(home.text(), swapped, 'wall-clock time is not the perspective key');
  await db.setSetting('activeRower', 'Rower 1');
  await home.render();
  assert.equal(home.text(), swapped, 'rower name alone does not rotate the prompt');
  await home.button('↺').onclick();
  assert.equal(home.text(), swapped, 'reset restarts the stint but keeps this shift’s prompt');
  assert.equal(await db.getSetting('shiftStart'), 9999999, 'reset restarts running from now');
  await home.render();
  assert.equal(home.text(), swapped, 'reopening the reset shift keeps its prompt');
  await home.button('⏸').onclick();
  assert.equal(home.text(), swapped, 'pausing does not rotate the prompt');
  await home.button('▶').onclick();
  assert.equal(home.text(), swapped, 'resuming keeps the same shift prompt');
  assert.equal(Object.keys(db.values.get('shift-perspective-v1').assignments).length, 3);
  assert.ok(![...db.values.keys()].some(key => key.startsWith('entertainment-progress')));
});
