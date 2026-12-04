import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createShiftStore, rowerName } from '../js/shift-state.js';
import { computeSchedule, formatHours, currentSegment, plannedHandovers } from '../js/shift-schedule.js';

const source = (await readFile(new URL('../js/views/schedule.js', import.meta.url), 'utf8'))
  .replace(/^import .*;\r?\n/gm, '').replace('export async function', 'async function');

async function schedule() {
  let saved = {}, fail = false;
  const nodes = [];
  const storage = {
    async getSettings(defaults) { return { ...defaults, ...saved }; },
    async updateSettings(defaults, update) {
      if (fail) throw new Error('Storage unavailable');
      saved = update({ ...defaults, ...saved });
      return saved;
    }
  };
  const store = createShiftStore(storage);
  const h = (tag, attrs = {}, children = []) => {
    const node = {
      tag, checked: false, ...attrs, children: Array.isArray(children) ? children : [children],
      textContent: typeof children === 'string' ? children : '',
      addEventListener(name, callback) { this['on' + name] = callback; },
      dispatchEvent(event) { this['on' + event.type]?.(event); },
      setAttribute(name, value) { this[name] = value; },
      append(...items) { this.children.push(...items); },
      replaceChildren(...items) { this.children = items; }
    };
    nodes.push(node);
    return node;
  };
  const render = vm.runInNewContext(source + '\nrenderSchedule;', {
    h, shiftStore: store, rowerName, computeSchedule, formatHours, currentSegment, plannedHandovers,
    document: { createElement: () => ({ getContext: () => ({}) }) },
    qrcode: () => ({ addData() {}, make() {}, createSvgTag: () => '<svg></svg>' }),
    encodeSchedulePayload: settings => JSON.stringify(settings),
    readPreference: (_key, fallback) => fallback, savePreference() {}, toast() {}, Event
  });
  await render({ append() {} }, '', new AbortController().signal);
  return {
    nodes, store,
    fail() { fail = true; },
    get: id => nodes.find(node => node.id === id),
    save: () => nodes.find(node => node.tag === 'button' && node.textContent === 'Save & Apply')
  };
}

test('schedule page shows the 24-hour plan openly and distinguishes preview changes from saving', async () => {
  const ui = await schedule();
  const plan = ui.nodes.find(node => node['aria-label'] === 'Next 24 hours');
  assert.equal(plan.tag, 'section');
  assert.ok(plan.children[1].children.length > 0);
  assert.equal(ui.save().disabled, true);
  const durationLabel = id => ui.nodes.find(node => node.tag === 'label' &&
    node.children.includes(ui.get(id))).children[2];
  assert.equal(durationLabel('schedNight').textContent, '3h 00m');
  assert.equal(durationLabel('schedDay').textContent, '2h 00m');
  assert.equal(ui.get('schedTimerMode').textContent, 'Fixed duration 24/7');
  assert.equal(ui.get('schedNight').disabled, true);
  assert.ok(!JSON.stringify(plan.children).includes('🌙'));
  const before = ui.store.snapshot().state;
  const slider = ui.get('schedDay');
  slider.value = '95';
  slider.oninput();
  assert.equal(durationLabel('schedDay').textContent, '1h 35m');
  assert.ok(ui.nodes.some(node => node.textContent.startsWith('Every shift: 1h 35m')));
  assert.equal(ui.store.snapshot().state.dayShiftMin, before.dayShiftMin);
  assert.equal(ui.save().disabled, false);
  await ui.save().onclick();
  assert.equal(ui.store.snapshot().state.shiftMin, 95, 'fixed save uses the exact selected length, without snapping');
  const toggle = ui.get('schedOn');
  toggle.checked = true;
  toggle.onchange();
  assert.equal(ui.get('schedTimerMode').textContent, 'Day/night');
  assert.equal(ui.get('schedNight').disabled, false);
  slider.value = '120';
  slider.oninput();
  assert.ok(ui.nodes.some(node => node.textContent.startsWith('Actual day stint ≈ 1h 48m')));
  assert.equal(ui.store.snapshot().state.scheduleOn, false);
  await ui.save().onclick();
  assert.equal(ui.store.snapshot().state.scheduleOn, true);
  assert.equal(ui.store.snapshot().state.dayShiftMin, Number(slider.value));
  assert.equal(ui.save().disabled, true);
  await ui.store.change('swap');
  toggle.checked = false;
  toggle.onchange();
  await ui.save().onclick();
  assert.equal(ui.store.snapshot().state.scheduleOn, false);
  assert.equal(ui.store.snapshot().state.shiftMin, 120);
});

test('schedule page reports an unsuccessful save and keeps the preview available to retry', async () => {
  const ui = await schedule();
  ui.get('schedOn').checked = true;
  ui.get('schedOn').onchange();
  ui.fail();
  await ui.save().onclick();
  assert.equal(ui.store.snapshot().state.scheduleOn, false);
  assert.equal(ui.save().disabled, false);
  assert.ok(ui.nodes.some(node => node.textContent.includes('Changes have not been applied')));
});
