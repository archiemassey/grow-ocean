import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { CONTENT } from '../js/data/content.js';

const engineSource = (await readFile(new URL('../js/reminders.js', import.meta.url), 'utf8'))
  .replace(/^import .*;\r?$/gm, '').replaceAll('export ', '');
const viewSource = (await readFile(new URL('../js/views/reminders.js', import.meta.url), 'utf8'))
  .replace(/^import [\s\S]*?;\r?$/gm, '').replaceAll('export ', '');
const fields = { title: 'Personal check', detail: 'Check the kit', category: 'Personal', intervalH: 2, on: true };
const HOUR = 3600000;

function harness({ records = new Map(), native = false } = {}) {
  let now = new Date(2026, 11, 4, 12).getTime(), serial = 0, resume, interval, failWrite = false;
  const pending = new Map(), cancellations = [], notifications = [];
  let scheduleFailure = false, permission = true;
  const db = {
    async all() { return structuredClone([...records.values()]); },
    async get(store, id) { return structuredClone(records.get(id)); },
    async put(store, record) {
      if (failWrite) throw new Error('Storage unavailable');
      records.set(record.id, structuredClone(record));
    }
  };
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const banner = { textContent: '', classList: { add() {}, remove() {} } };
  const context = {
    db, CONTENT, Date: Clock, uid: () => String(++serial),
    isNative: () => native, ensureNotifPermission: async () => permission, NATIVE_LIMIT: 60,
    clearNativeSchedule: async () => pending.clear(),
    cancelNative: async id => { pending.delete(id); cancellations.push(id); },
    scheduleNative: async (reminder, occurrences) => {
      if (scheduleFailure) throw new Error('OS scheduling failed');
      pending.set(reminder.id, { reminder, occurrences });
    },
    appPlugin: () => ({ addListener(name, callback) { resume = callback; } }),
    setInterval(callback) { interval = callback; return 1; }, clearInterval() {},
    setTimeout() {}, console, window: {},
    document: { getElementById: () => banner }
  };
  class Notification {
    static permission = 'granted';
    constructor(title, options) { notifications.push({ title, ...options }); }
  }
  context.Notification = Notification;
  context.window.Notification = Notification;
  const api = runInNewContext(engineSource + `\n({
    listScheduled, findScheduled, isPersonalReminder, saveReminder, deleteReminder, getReminderState,
    setReminderEnabled, snooze, markDoneNow, initReminderEngine, rescheduleAllNative, computeOccurrences
  });`, context);
  return {
    ...api, records, pending, cancellations, notifications, banner, context,
    advance(ms) { now += ms; },
    async tick() { await interval(); await new Promise(resolve => setImmediate(resolve)); },
    async resume() { await resume(); },
    failStorage() { failWrite = true; },
    failSchedule(value) { scheduleFailure = value; },
    permit(value) { permission = value; }
  };
}

test('custom reminders, built-in edits and deletions survive a fresh engine without altering defaults', async () => {
  const fixture = harness();
  await fixture.initReminderEngine();
  const original = structuredClone(CONTENT.scheduled);
  const personal = await fixture.saveReminder(null, fields);
  await fixture.saveReminder('skinclean', { ...fields, title: 'My skin reminder', time: '09:15' });
  await fixture.deleteReminder('suncream');
  await fixture.deleteReminder(personal.id);
  const retained = await fixture.saveReminder(null, { ...fields, title: 'Keep me' });
  const reloaded = harness({ records: fixture.records });
  await reloaded.initReminderEngine();
  const reminders = await reloaded.listScheduled();
  assert.equal(reminders.some(r => r.id === personal.id || r.id === 'suncream'), false);
  const edited = reminders.find(r => r.id === 'skinclean');
  assert.equal(edited.title, 'My skin reminder');
  assert.equal(edited.time, '09:15');
  assert.equal(edited.intervalH, undefined);
  assert.equal(reminders.find(r => r.id === retained.id).title, 'Keep me');
  assert.deepEqual(CONTENT.scheduled, original);
});

test('editing text keeps the deadline, changing schedule resets it, and on/off retains the definition', async () => {
  const fixture = harness();
  const reminder = await fixture.saveReminder(null, fields);
  const due = (await fixture.getReminderState(reminder.id)).nextDue;
  fixture.advance(HOUR);
  await fixture.saveReminder(reminder.id, { ...fields, title: 'Changed title' });
  assert.equal((await fixture.getReminderState(reminder.id)).nextDue, due);
  await fixture.saveReminder(reminder.id, { ...fields, intervalH: 3 });
  assert.equal((await fixture.getReminderState(reminder.id)).nextDue, due + 2 * HOUR);
  await fixture.setReminderEnabled(reminder.id, false);
  await fixture.markDoneNow(reminder.id);
  assert.equal((await fixture.getReminderState(reminder.id)).nextDue, null);
  await assert.rejects(fixture.snooze(reminder.id), /Turn this reminder on/);
  await fixture.setReminderEnabled(reminder.id, true);
  assert.equal((await fixture.findScheduled(reminder.id)).intervalH, 3);
  await fixture.snooze(reminder.id);
  assert.equal((await fixture.getReminderState(reminder.id)).nextDue, due - HOUR + 15 * 60000);
  await fixture.markDoneNow(reminder.id);
  assert.equal((await fixture.getReminderState(reminder.id)).nextDue, due + 2 * HOUR);
});

test('personal reminders lead every category without treating edited built-ins as personal', async () => {
  const fixture = harness();
  await fixture.initReminderEngine();
  const first = await fixture.saveReminder(null, { ...fields, category: CONTENT.scheduled[0].category });
  const second = await fixture.saveReminder(null, { ...fields, title: 'Second personal', category: 'Other' });
  await fixture.saveReminder(CONTENT.scheduled[0].id, { ...fields, title: 'Edited built-in' });
  const reminders = await fixture.listScheduled();
  assert.deepEqual(Array.from(reminders.slice(0, 2), r => r.id), [first.id, second.id]);
  const ui = viewHarness(fixture);
  await ui.render();
  const text = ui.view.textContent;
  assert.ok(text.indexOf('Second personal') < text.indexOf('Edited built-in'), 'all personal categories precede built-ins');
});

test('invalid inputs and storage errors do not save changes', async () => {
  const fixture = harness();
  for (const invalid of [
    { title: ' ' }, { title: 'x'.repeat(121) }, { intervalH: 0 }, { intervalH: -1 },
    { intervalH: Infinity }, { intervalH: 'nonsense' }, { intervalH: 0.001 },
    { intervalH: 8761 }, { time: '24:00' }, { time: '8:00' }, { time: '12:60' }
  ]) await assert.rejects(fixture.saveReminder(null, { ...fields, ...invalid }));
  assert.equal(fixture.records.size, 0);
  await assert.rejects(fixture.saveReminder('missing', fields), /no longer exists/);
  await assert.rejects(fixture.deleteReminder('missing'), /no longer exists/);
  fixture.failStorage();
  await assert.rejects(fixture.saveReminder(null, fields), /Storage unavailable/);
  assert.equal(fixture.records.size, 0);
});

test('web checker fires saved custom edits, preserves their definitions and ignores deleted reminders', async () => {
  const fixture = harness();
  await fixture.initReminderEngine();
  const reminder = await fixture.saveReminder(null, fields);
  await fixture.saveReminder(reminder.id, { ...fields, title: 'Updated check' });
  const removed = await fixture.saveReminder(null, { ...fields, title: 'Never fire' });
  await fixture.deleteReminder(removed.id);
  fixture.advance(2 * HOUR);
  await fixture.tick();
  assert.ok(fixture.notifications.some(n => n.title === '⏰ Updated check'));
  assert.equal(fixture.notifications.some(n => n.title.includes('Never fire')), false);
  assert.equal((await fixture.findScheduled(reminder.id)).title, 'Updated check');
  assert.equal((await fixture.getReminderState(reminder.id)).nextDue, fixture.context.Date.now() + 2 * HOUR);
});

test('native resume preserves deadlines and snoozes, and edits/deletions update phone notifications', async () => {
  const fixture = harness({ native: true });
  await fixture.initReminderEngine();
  const reminder = await fixture.saveReminder(null, fields);
  const due = fixture.pending.get(reminder.id).occurrences[0];
  fixture.advance(HOUR);
  await fixture.resume();
  assert.equal(fixture.pending.get(reminder.id).occurrences[0], due);
  await fixture.snooze(reminder.id);
  const snoozed = fixture.context.Date.now() + 15 * 60000;
  await fixture.resume();
  assert.equal(fixture.pending.get(reminder.id).occurrences[0], snoozed);
  await fixture.saveReminder(reminder.id, { ...fields, title: 'New notification text' });
  assert.equal(fixture.pending.get(reminder.id).reminder.title, 'New notification text');
  assert.equal(fixture.pending.get(reminder.id).occurrences[0], snoozed);
  await fixture.deleteReminder(reminder.id);
  assert.equal(fixture.pending.has(reminder.id), false);
  assert.ok(fixture.cancellations.includes(reminder.id));
});

test('native schedule shares the iOS budget and refuses a 61st active reminder without saving it', async () => {
  const fixture = harness({ native: true });
  await fixture.initReminderEngine();
  const active = (await fixture.listScheduled()).filter(r => r.on).length;
  for (let i = active; i < 60; i++) await fixture.saveReminder(null, fields);
  assert.equal(fixture.pending.size, 60);
  assert.equal([...fixture.pending.values()].reduce((sum, item) => sum + item.occurrences.length, 0), 60);
  const size = fixture.records.size;
  await assert.rejects(fixture.saveReminder(null, fields), /60 active reminders/);
  assert.equal(fixture.records.size, size);
  await fixture.saveReminder(null, { ...fields, on: false });
  assert.equal(fixture.pending.size, 60, 'disabled reminders use no phone notification slots');
});

test('native resume advances expired intervals without overwriting stored reminder edits', async () => {
  const fixture = harness({ native: true });
  const reminder = await fixture.saveReminder(null, fields);
  const original = structuredClone(fixture.records.get(reminder.id));
  fixture.advance(5 * HOUR);
  await fixture.rescheduleAllNative();
  assert.equal(fixture.pending.get(reminder.id).occurrences[0], fixture.context.Date.now() + HOUR);
  assert.equal((await fixture.getReminderState(reminder.id)).nextDue, fixture.context.Date.now() + HOUR);
  assert.deepEqual(fixture.records.get(reminder.id), original, 'native scheduling only reads reminder records');
});

test('daily reminders use the next phone-local time and keep it when only details change', async () => {
  const fixture = harness();
  const reminder = await fixture.saveReminder(null, { ...fields, time: '11:30' });
  const due = new Date((await fixture.getReminderState(reminder.id)).nextDue);
  assert.equal(due.getDate(), 5, 'a time before noon today is due tomorrow');
  assert.equal(due.getHours(), 11);
  assert.equal(due.getMinutes(), 30);
  fixture.advance(HOUR);
  await fixture.saveReminder(reminder.id, { ...fields, time: '11:30', detail: 'Updated details' });
  assert.equal((await fixture.getReminderState(reminder.id)).nextDue, due.getTime());
});

test('native notification IDs remain distinct even for reminder IDs with identical legacy hashes', async () => {
  const source = (await readFile(new URL('../js/notify.js', import.meta.url), 'utf8')).replaceAll('export ', '');
  const scheduled = [], cancelled = [];
  const api = runInNewContext(source + '\n({ scheduleNative, clearNativeSchedule, cancelNative });', {
    window: { Capacitor: { Plugins: { LocalNotifications: {
      async schedule({ notifications }) { scheduled.push(...notifications); },
      async cancel({ notifications }) { cancelled.push(...notifications); }
    } } } }
  });
  const times = [Date.now() + HOUR, Date.now() + 2 * HOUR];
  await api.scheduleNative({ ...fields, id: 'Aa' }, times, 0);
  await api.scheduleNative({ ...fields, id: 'BB' }, times, 2);
  assert.equal(new Set(scheduled.map(n => n.id)).size, 4);
  assert.equal(scheduled[0].extra.reminderId, 'Aa');
  assert.equal(scheduled[2].extra.reminderId, 'BB');
  assert.equal(scheduled.every(n => n.schedule.allowWhileIdle), true);
  await assert.rejects(api.scheduleNative({ ...fields, id: 'overflow' }, times, 59), /Too many/);
  await api.clearNativeSchedule();
  assert.equal(cancelled.length, 60);
  for (const item of scheduled) assert.ok(cancelled.some(n => n.id === item.id));
  await api.cancelNative('skinclean');
  assert.equal(cancelled.length, 70, 'upgrades cancel old hashed IDs too');
});

test('native schedule failures report that data was saved and allow a later successful retry', async () => {
  const fixture = harness({ native: true });
  fixture.failSchedule(true);
  await assert.rejects(fixture.saveReminder(null, fields), error => {
    assert.equal(error.saved, true);
    assert.match(error.message, /Changes saved.*OS scheduling failed/);
    return true;
  });
  const reminder = (await fixture.listScheduled()).find(r => r.id.startsWith('custom-'));
  assert.ok(reminder);
  fixture.failSchedule(false);
  await fixture.rescheduleAllNative();
  assert.ok(fixture.pending.has(reminder.id));
  fixture.permit(false);
  await assert.rejects(fixture.deleteReminder(reminder.id), /Allow notifications/);
  assert.equal(fixture.pending.has(reminder.id), false, 'stale notifications are cancelled even without permission');
  assert.equal(await fixture.findScheduled(reminder.id), undefined);
});

function viewHarness(fixture) {
  function h(tag, attrs = {}, children = []) {
    const node = {
      tag, ...attrs, children: [], events: {},
      append(...items) { this.children.push(...items); },
      replaceChildren(...items) { this.children = items; },
      set innerHTML(value) { this.children = []; },
      get textContent() { return this.children.map(child => typeof child === 'string' ? child : child.textContent).join(''); },
      set textContent(value) { this.children = [value]; },
      addEventListener(name, callback) { this.events[name] = callback; },
      focus() {}, reportValidity() { return true; }
    };
    node.append(...(Array.isArray(children) ? children : [children]));
    return node;
  }
  let confirm = false;
  const render = runInNewContext(viewSource + '\nrenderReminders;', {
    ...fixture, h, CONTENT, toast() {}, isNative: () => false,
    Date: fixture.context.Date, console, window: { confirm: () => confirm }
  });
  const view = h('div');
  function all(root = view) {
    return [root, ...root.children.filter(child => typeof child !== 'string').flatMap(child => all(child))];
  }
  return {
    view, h, render: () => render(view),
    get: predicate => all().find(predicate),
    button: text => all().find(node => node.tag === 'button' && node.textContent === text),
    confirm(value) { confirm = value; }
  };
}

test('reminder UI adds, edits, cancels and confirms deletion using the saved reminder model', async () => {
  const fixture = harness();
  const ui = viewHarness(fixture);
  await ui.render();
  ui.button('Add reminder').onclick();
  ui.get(n => n.id === 'reminder-title').value = 'Crew custom';
  ui.get(n => n.id === 'reminder-hours').value = '0.5';
  await ui.get(n => n.tag === 'form').events.submit({ preventDefault() {} });
  let reminder = (await fixture.listScheduled()).find(r => r.title === 'Crew custom');
  assert.equal(reminder.intervalH, 0.5);
  assert.ok(ui.get(n => n['aria-label'] === 'Edit Crew custom'));
  ui.get(n => n['aria-label'] === 'Edit Crew custom').onclick();
  ui.get(n => n.id === 'reminder-title').value = 'Discarded edit';
  await ui.button('Cancel').onclick();
  assert.equal((await fixture.findScheduled(reminder.id)).title, 'Crew custom');
  ui.get(n => n['aria-label'] === 'Edit Crew custom').onclick();
  ui.get(n => n.id === 'reminder-title').value = 'Updated crew custom';
  const mode = ui.get(n => n.id === 'reminder-mode');
  mode.value = 'daily';
  mode.events.change();
  assert.equal(ui.get(n => n.id === 'reminder-hours').disabled, true);
  ui.get(n => n.id === 'reminder-time').value = '16:45';
  await ui.get(n => n.tag === 'form').events.submit({ preventDefault() {} });
  reminder = await fixture.findScheduled(reminder.id);
  assert.equal(reminder.title, 'Updated crew custom');
  assert.equal(reminder.time, '16:45');
  assert.equal(reminder.intervalH, undefined);
  await ui.get(n => n['aria-label'] === 'Delete Updated crew custom').onclick();
  assert.ok(await fixture.findScheduled(reminder.id), 'cancelled confirmation preserves the reminder');
  ui.confirm(true);
  await ui.get(n => n['aria-label'] === 'Delete Updated crew custom').onclick();
  assert.equal(await fixture.findScheduled(reminder.id), undefined);
});

test('reminder editor keeps entered values and shows storage failures instead of claiming success', async () => {
  const fixture = harness();
  const ui = viewHarness(fixture);
  await ui.render();
  ui.button('Add reminder').onclick();
  ui.get(n => n.id === 'reminder-title').value = 'Keep my draft';
  fixture.failStorage();
  await ui.get(n => n.tag === 'form').events.submit({ preventDefault() {} });
  assert.equal(ui.get(n => n.id === 'reminder-title').value, 'Keep my draft');
  assert.ok(ui.get(n => n.role === 'alert' && n.textContent === 'Storage unavailable'));
  assert.equal(ui.button('Save reminder').disabled, false);
});

test('Home next reminders includes a custom reminder and excludes a deleted built-in', async () => {
  const fixture = harness();
  await fixture.initReminderEngine();
  await fixture.saveReminder(null, { ...fields, title: 'Crew kit check', intervalH: 24 });
  await fixture.saveReminder('suncream', { ...fields, title: 'Earlier built-in', intervalH: 0.25 });
  await fixture.deleteReminder('hydration');
  const ui = viewHarness(fixture);
  const homeSource = await readFile(new URL('../js/views/home.js', import.meta.url), 'utf8');
  const start = homeSource.indexOf('  const remBody =');
  const end = homeSource.indexOf('  const updateStatus =', start);
  await runInNewContext('(async () => {\n' + homeSource.slice(start, end) + '\n})();', {
    ...fixture, view: ui.view, h: ui.h, signal: null, go() {}, Date: fixture.context.Date
  });
  assert.match(ui.view.textContent, /Crew kit check/);
  assert.match(ui.view.textContent, /Earlier built-in/);
  assert.ok(ui.view.textContent.indexOf('Crew kit check') < ui.view.textContent.indexOf('Earlier built-in'),
    'personal reminders lead even when built-ins are due sooner');
  assert.doesNotMatch(ui.view.textContent, /Hydration & electrolytes/);
});
