import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createShiftStore, shiftDisplay, rowerName, SHIFT_DEFAULTS } from '../js/shift-state.js';
import { primaryTab, parentRoute, EMERGENCY_ROUTES } from '../js/navigation.js';

function storage() {
  let saved = { ...SHIFT_DEFAULTS }, queue = Promise.resolve(), fail = false;
  return {
    async getSettings() { if (fail) throw new Error('Disk unavailable'); return { ...saved }; },
    updateSettings(defaults, reducer) {
      const result = queue.then(() => {
        if (fail) throw new Error('Disk unavailable');
        saved = reducer({ ...saved });
        return { ...saved };
      });
      queue = result.catch(() => {});
      return result;
    },
    fail(value) { fail = value; }
  };
}

test('shared shift state commits Start, duration, Swap and Reset without divergent timers', async () => {
  const db = storage();
  let broadcast = 0;
  const store = createShiftStore(db, { now: () => 1000, broadcast: () => broadcast++ });
  const home = [], strip = [];
  const unsub = store.subscribe(s => home.push(s));
  store.subscribe(s => strip.push(s));
  await store.refresh();
  assert.equal(store.snapshot().state.shiftStart, null);
  await store.change('start');
  await store.change('longer');
  assert.equal(store.snapshot().state.shiftStart, 1000);
  assert.equal(store.snapshot().state.shiftMin, 125);
  await store.change('shorter');
  await store.change('swap');
  assert.equal(store.snapshot().state.shiftStart, 1001);
  assert.equal(store.snapshot().state.activeRower, 'Rower 2');
  await store.change('reset');
  assert.equal(store.snapshot().state.shiftStart, 1002, 'reset restarts the stint running from a fresh ID');
  await store.change('start');
  assert.equal(store.snapshot().state.shiftStart, 1003, 'a new start cannot reuse a same-millisecond ID');
  assert.deepEqual(home, strip, 'both subscribers see exactly the same committed snapshots');
  assert.equal(broadcast, 6);
  unsub();
  const count = home.length;
  store.tick();
  assert.equal(home.length, count, 'leaving Home releases its subscription');
});

test('concurrent tabs modify latest persisted state atomically and refresh by notification', async () => {
  const db = storage();
  const a = createShiftStore(db, { now: () => 1000 });
  const b = createShiftStore(db, { now: () => 1000 });
  await Promise.all([a.refresh(), b.refresh()]);
  await Promise.all([a.change('start'), b.change('swap')]);
  await a.refresh();
  assert.equal(a.snapshot().state.shiftStart, 1001);
  assert.equal(a.snapshot().state.activeRower, 'Rower 2');
  await Promise.all([a.change('longer'), b.change('longer')]);
  await Promise.all([a.refresh(), b.refresh()]);
  assert.deepEqual(a.snapshot(), b.snapshot());
  assert.equal(a.snapshot().state.shiftMin, 130);
  assert.equal(a.snapshot().state.shiftStart, 1001);
});

test('failed persistence exposes error, never publishes an optimistic shift, and supports retry', async () => {
  const db = storage(), store = createShiftStore(db);
  await store.refresh();
  db.fail(true);
  await assert.rejects(store.change('start'), /Disk unavailable/);
  assert.equal(store.snapshot().state.shiftStart, null);
  assert.ok(store.snapshot().error);
  db.fail(false);
  await store.refresh();
  assert.equal(store.snapshot().error, null);
  const invalid = createShiftStore({ getSettings: async () => ({ ...SHIFT_DEFAULTS, shiftMin: null }) });
  await assert.rejects(invalid.refresh(), /invalid/);
  assert.equal(invalid.snapshot().state, null, 'invalid data is not silently replaced with defaults');
});

test('reset of a legacy running shift preserves its ID floor even after the clock moves backwards', async () => {
  const db = storage();
  await db.updateSettings(SHIFT_DEFAULTS, saved => ({ ...saved, shiftStart: 2000 }));
  const store = createShiftStore(db, { now: () => 1000 });
  await store.refresh();
  await store.change('reset');
  await store.change('start');
  assert.equal(store.snapshot().state.shiftStart, 2002);
});

test('pause freezes the remaining time and resume continues from exactly where it stopped', async () => {
  const db = storage();
  let clock = 1_000_000;
  const store = createShiftStore(db, { now: () => clock });
  await store.refresh();
  await store.change('start');
  assert.equal(shiftDisplay(store.snapshot().state, clock).time, '120:00');

  clock += 30 * 60000; // 30 minutes of rowing
  await store.change('pause');
  let display = shiftDisplay(store.snapshot().state, clock);
  assert.equal(display.paused, true);
  assert.equal(display.running, false);
  assert.equal(display.status, 'paused');
  assert.equal(display.time, '90:00', 'paused clock freezes with 90 minutes left');
  assert.equal(store.snapshot().state.shiftStart, null, 'paused shift has no running start');

  clock += 45 * 60000; // time passes while paused — must not drain the timer
  display = shiftDisplay(store.snapshot().state, clock);
  assert.equal(display.time, '90:00', 'the frozen time does not drain while paused');

  await store.change('start'); // resume
  display = shiftDisplay(store.snapshot().state, clock);
  assert.equal(display.paused, false);
  assert.equal(display.running, true);
  assert.equal(display.time, '90:00', 'resume continues from the frozen 90 minutes');
});

test('reset restarts a running stint to full length without rotating the shift identity', async () => {
  const db = storage();
  let clock = 2_000_000;
  const store = createShiftStore(db, { now: () => clock });
  await store.refresh();
  await store.change('start');
  const stintId = store.snapshot().state.shiftLastStart;
  clock += 70 * 60000;
  assert.equal(shiftDisplay(store.snapshot().state, clock).time, '50:00');
  await store.change('reset');
  const after = store.snapshot().state;
  assert.equal(shiftDisplay(after, clock).time, '120:00', 'reset returns to the full configured length');
  assert.equal(after.running ?? true, true);
  assert.equal(shiftDisplay(after, clock).running, true, 'reset leaves the stint running');
  assert.equal(after.shiftLastStart, stintId, 'reset keeps the same shift identity (perspective)');
});

test('a quick control in schedule mode seeds the manual stopwatch from the current stint', async () => {
  const db = storage();
  const now = Date.UTC(2026, 0, 9, 12, 0, 0);
  await db.updateSettings(SHIFT_DEFAULTS, saved => ({
    ...saved, scheduleOn: true, splitPct: 50, nightShiftMin: 180, dayShiftMin: 90, nightStartMin: 1200
  }));
  const store = createShiftStore(db, { now: () => now });
  await store.refresh();
  assert.equal(store.snapshot().state.manualOn, false, 'schedule mode starts clock-driven');
  const scheduled = shiftDisplay(store.snapshot().state, now);
  assert.ok(scheduled.running, 'the deterministic schedule is running');

  await store.change('swap');
  const state = store.snapshot().state;
  assert.equal(state.manualOn, true, 'the quick control takes over the dial');
  assert.notEqual(state.activeRower, scheduled.rower, 'swap puts the other rower on oars');
  assert.equal(shiftDisplay(state, now).rower, state.activeRower, 'the dial now follows the manual rower');
});

test('disabling a schedule restores two-hour shifts instead of reusing its calculated 108-minute stints', async () => {
  for (const takeover of ['none', 'swap', 'pause']) {
    const db = storage();
    let clock = new Date(2026, 0, 9, 12).getTime();
    const store = createShiftStore(db, { now: () => clock });
    await store.refresh();
    await store.setSchedule({ scheduleOn: true, dayShiftMin: 120 });
    if (takeover !== 'none') {
      await store.change(takeover);
      assert.equal(store.snapshot().state.shiftMin, 108, 'reproduce the calculated schedule length');
    }
    await store.setSchedule({ scheduleOn: false });
    assert.equal(store.snapshot().state.shiftMin, 120);
    assert.equal(store.snapshot().state.manualOn, false);
    const reopened = createShiftStore(db, { now: () => clock });
    await reopened.refresh();
    for (let shift = 0; shift < 4; shift++) {
      clock += 1000;
      await reopened.change('swap');
      assert.equal(shiftDisplay(reopened.snapshot().state, clock).time, '120:00');
    }
  }
});

test('refresh repairs a persisted schedule takeover and manual nudges do not change the fixed baseline', async () => {
  const db = storage();
  await db.updateSettings(SHIFT_DEFAULTS, saved => ({
    ...saved, manualTimerDefaultsVersion: 1, scheduleOn: false,
    manualOn: true, shiftMin: 108, shiftStart: 1000, shiftLastStart: 1000
  }));
  const store = createShiftStore(db, { now: () => 2000 });
  await store.refresh();
  assert.equal(store.snapshot().state.shiftMin, 120);
  assert.equal(store.snapshot().state.manualOn, false);
  assert.equal(store.snapshot().state.shiftStart, 1000, 'repair must not restart the current shift');
  await store.change('longer');
  await store.refresh();
  assert.equal(store.snapshot().state.shiftMin, 125, 'explicit manual duration edits still work');
  await store.change('swap');
  assert.equal(shiftDisplay(store.snapshot().state, 2000).time, '120:00');
});

test('fresh defaults are fixed two-hour shifts with a disabled three-hour night; chosen duration applies day and night', async () => {
  const db = storage();
  let clock = new Date(2026, 0, 9, 12).getTime();
  const store = createShiftStore(db, { now: () => clock });
  await store.refresh();
  assert.equal(store.snapshot().state.scheduleOn, false);
  assert.equal(store.snapshot().state.dayShiftMin, 120);
  assert.equal(store.snapshot().state.nightShiftMin, 180);
  await store.setSchedule({ scheduleOn: false, dayShiftMin: 95 });
  await store.change('start');
  assert.equal(shiftDisplay(store.snapshot().state, clock).time, '95:00');
  await store.change('longer');
  assert.equal(store.snapshot().state.shiftMin, 100, 'quick adjustments affect only the current shift');
  clock = new Date(2026, 0, 9, 23).getTime();
  await store.change('swap');
  assert.equal(shiftDisplay(store.snapshot().state, clock).time, '95:00', 'night does not change fixed duration');
  const reopened = createShiftStore(db, { now: () => clock + 1 });
  await reopened.refresh();
  await reopened.change('swap');
  assert.equal(reopened.snapshot().state.shiftMin, 95);
});

test('±5 in schedule mode is a one-off nudge to the current handover only — not a mode switch', async () => {
  const db = storage();
  const now = Date.UTC(2026, 0, 9, 12, 0, 0);
  await db.updateSettings(SHIFT_DEFAULTS, saved => ({
    ...saved, scheduleOn: true, splitPct: 50, nightShiftMin: 180, dayShiftMin: 90, nightStartMin: 1200
  }));
  const store = createShiftStore(db, { now: () => now });
  await store.refresh();
  const baseEnds = shiftDisplay(store.snapshot().state, now).endsAt;

  await store.change('longer');
  let state = store.snapshot().state;
  assert.equal(state.manualOn, false, '±5 never flips to the manual stopwatch');
  assert.equal(state.adjustMin, 5, 'the one-off nudge is recorded in minutes');
  assert.ok(state.adjustSeg > 0, 'the nudge is pinned to the current stint');
  assert.equal(shiftDisplay(state, now).endsAt, baseEnds + 5 * 60000, 'this handover moves +5 min');

  await store.change('longer');
  state = store.snapshot().state;
  assert.equal(state.adjustMin, 10, 'repeated nudges accumulate within the same stint');
  assert.equal(shiftDisplay(state, now).endsAt, baseEnds + 10 * 60000);

  // The nudge is tied to adjustSeg, so it self-expires once the stint changes: a later
  // segment reads the un-nudged schedule.
  const laterStart = state.adjustSeg + 10 * 60 * 60000; // well into a subsequent stint
  assert.equal(shiftDisplay(state, laterStart).endsAt > laterStart, true, 'a later stint still runs');
});

test('reset in schedule mode reverts to the pure schedule (clears nudge and manual takeover)', async () => {
  const db = storage();
  const now = Date.UTC(2026, 0, 9, 12, 0, 0);
  await db.updateSettings(SHIFT_DEFAULTS, saved => ({
    ...saved, scheduleOn: true, splitPct: 50, nightShiftMin: 180, dayShiftMin: 90, nightStartMin: 1200
  }));
  const store = createShiftStore(db, { now: () => now });
  await store.refresh();
  const scheduled = shiftDisplay(store.snapshot().state, now);

  await store.change('longer'); // one-off nudge
  await store.change('swap');   // manual takeover
  assert.equal(store.snapshot().state.manualOn, true);

  await store.change('reset');
  const state = store.snapshot().state;
  assert.equal(state.manualOn, false, 'reset hands the dial back to the schedule');
  assert.equal(state.adjustMin, 0, 'the one-off nudge is cleared');
  assert.equal(state.adjustSeg, 0);
  assert.equal(state.pausedLeft, 0);
  assert.equal(shiftDisplay(state, now).rower, scheduled.rower, 'the schedule rower is back on oars');
});

test('rowerName falls back to the id, trims custom names and tolerates missing state', () => {
  assert.equal(rowerName({ rower1Name: '', rower2Name: '' }, 'Rower 1'), 'Rower 1');
  assert.equal(rowerName({ rower1Name: 'Jess' }, 'Rower 1'), 'Jess');
  assert.equal(rowerName({ rower2Name: 'Mim' }, 'Rower 2'), 'Mim');
  assert.equal(rowerName({ rower1Name: '  Jess  ' }, 'Rower 1'), 'Jess', 'custom names are trimmed');
  assert.equal(rowerName(null, 'Rower 2'), 'Rower 2', 'no state falls back to the id');
});

test('setNames persists trimmed display names without disturbing the timer', async () => {
  const db = storage();
  const store = createShiftStore(db, { now: () => 1000 });
  await store.refresh();
  await store.change('start');
  await store.setNames('  Jess  ', 'Mim');
  const state = store.snapshot().state;
  assert.equal(state.rower1Name, 'Jess');
  assert.equal(state.rower2Name, 'Mim');
  assert.equal(state.shiftStart, 1000, 'saving names leaves the running shift untouched');
});

test('countdown uses wall-clock timestamps through warnings, zero, overdue and resume across midnight', () => {
  const start = Date.parse('2026-09-17T23:30:00Z');
  const state = { ...SHIFT_DEFAULTS, shiftStart: start };
  assert.equal(shiftDisplay(state, start).time, '120:00');
  assert.equal(shiftDisplay(state, start + 110 * 60000).status, 'warning');
  assert.equal(shiftDisplay(state, start + 120 * 60000).status, 'overdue');
  assert.equal(shiftDisplay(state, start + 122 * 60000).time, '+02:00');
  assert.equal(shiftDisplay(state, Date.parse('2026-09-18T00:15:00Z')).time, '75:00');
  assert.equal(shiftDisplay(SHIFT_DEFAULTS).status, 'idle');
});

test('a saved unscheduled duration survives the two-hour default and starts at its saved length', async () => {
  const db = storage();
  await db.updateSettings(SHIFT_DEFAULTS, saved => ({ ...saved, shiftMin: 75 }));
  const store = createShiftStore(db, { now: () => 1000 });
  await store.refresh();
  await store.change('start');
  assert.equal(shiftDisplay(store.snapshot().state, 1000).time, '75:00');
});

test('legacy idle 90-minute default migrates once to 120 and remains saved after reopening', async () => {
  const db = storage();
  await db.updateSettings(SHIFT_DEFAULTS, saved => ({ ...saved, shiftMin: 90 }));
  const store = createShiftStore(db);
  await store.refresh();
  assert.equal(shiftDisplay(store.snapshot().state).time, '120:00');
  const reopened = createShiftStore(db);
  await reopened.refresh();
  assert.equal(reopened.snapshot().state.shiftMin, 120);
  for (let i = 0; i < 6; i++) await reopened.change('shorter');
  await reopened.refresh();
  assert.equal(reopened.snapshot().state.shiftMin, 90, 'an intentional later 90-minute choice must not migrate again');
});

test('legacy timer migration preserves running, paused and scheduled 90-minute timers', async () => {
  for (const fields of [
    { shiftStart: 1000 }, { pausedLeft: 20 * 60000 }, { scheduleOn: true }
  ]) {
    const db = storage();
    await db.updateSettings(SHIFT_DEFAULTS, saved => ({ ...saved, shiftMin: 90, ...fields }));
    const store = createShiftStore(db);
    await store.refresh();
    assert.equal(store.snapshot().state.shiftMin, 90);
    for (const [key, value] of Object.entries(fields)) assert.equal(store.snapshot().state[key], value);
  }
});

test('legacy default migration exposes failed persistence instead of displaying an unsaved 120-minute timer', async () => {
  const db = storage();
  await db.updateSettings(SHIFT_DEFAULTS, saved => ({ ...saved, shiftMin: 90 }));
  db.updateSettings = async () => { throw new Error('Migration write failed'); };
  const store = createShiftStore(db);
  await assert.rejects(store.refresh(), /Migration write failed/);
  assert.equal(store.snapshot().state, null);
  assert.ok(store.snapshot().error);
});

test('foreground clock has one interval, stops while hidden and refreshes on resume and cross-tab messages', async () => {
  const source = (await readFile(new URL('../js/shift-state.js', import.meta.url), 'utf8'))
    .replace(/^import .*;\r?\n/gm, '').replaceAll('export ', '');
  let reads = 0, ticks = 0, channel;
  const intervals = new Set();
  const document = Object.assign(new EventTarget(), { hidden: false });
  const window = new EventTarget();
  const store = vm.runInNewContext(source + '\ninitShiftClock(); shiftStore;', {
    db: { async getSettings() { reads++; return { ...SHIFT_DEFAULTS, manualTimerDefaultsVersion: 2 }; } },
    document, window,
    BroadcastChannel: class { constructor() { channel = this; } },
    setInterval(fn) { intervals.add(fn); return fn; },
    clearInterval(fn) { intervals.delete(fn); }
  });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await settle();
  store.subscribe(() => ticks++);
  assert.equal(intervals.size, 1);
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('pageshow'));
  await settle();
  assert.equal(intervals.size, 1, 'repeat resumes do not leak intervals');
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(intervals.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
  const before = reads;
  channel.onmessage({ data: 'changed' });
  await settle();
  assert.equal(reads, before + 1);
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(intervals.size, 0);
  assert.ok(ticks > 0);
});

test('five-tab grouping and Back preserve legacy and emergency deep links', () => {
  for (const name of ['checklists', 'reminders', 'feedback', 'shortcuts', 'boat', 'knots', 'stars', 'breathe'])
    assert.equal(primaryTab(name), 'boat');
  assert.equal(primaryTab('log'), 'log');
  assert.equal(primaryTab('entertain'), 'entertain');
  assert.equal(parentRoute('wiki', 'mob'), '#/wiki');
  assert.equal(parentRoute('wiki', 'official-rules-page-2'), '#/wiki/official-rules');
  assert.equal(primaryTab('wiki'), 'wiki');
  assert.equal(parentRoute('wiki'), null);
  assert.equal(parentRoute('checklists', 'grab'), '#/checklists');
  assert.equal(parentRoute('reminders'), '#/boat');
  assert.equal(parentRoute('log', 'watch'), '#/log');
  assert.equal(parentRoute('entertain', 'live'), '#/entertain');
  assert.equal(parentRoute('procedures'), '#/wiki');
  assert.equal(parentRoute('procedures', '4'), '#/procedures');
  assert.equal(parentRoute('procedures', 'flow'), '#/procedures');
  assert.equal(primaryTab('procedures'), 'wiki');
  assert.equal(parentRoute('home'), null);
  assert.deepEqual(EMERGENCY_ROUTES,
    ['#/procedures', '#/procedures/flow', '#/procedures/4', '#/procedures/12', '#/procedures/5', '#/wiki/mob']);
});

test('Back from a wiki editor returns to the article being edited, not the topic list', () => {
  for (const id of ['mob', 'watermaker-run', 'u-crew-notes']) {
    assert.equal(parentRoute('wiki', 'edit/' + id), '#/wiki/' + id);
    assert.equal(parentRoute('wiki', id), '#/wiki');
  }
  assert.equal(parentRoute('wiki', 'new'), '#/wiki');
});
