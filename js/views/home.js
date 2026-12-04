/* Home — Deep Horizon hero (dial + wave + inspiration) over a calm layout, with the
   shift controls tucked into a rising sheet behind the ⚙️ cog. Perspective stays
   first-class, Emergency + reminders always visible. */
import { h, go, toast, openCalendarFile } from '../app.js';
import { db } from '../db.js';
import { getReminderState, listScheduled, isPersonalReminder } from '../reminders.js';
import { APP_RELEASE, checkForUpdates } from '../updates.js';
import { getShiftPerspective } from '../shift-perspective.js';
import { shiftStore, shiftDisplay, rowerName } from '../shift-state.js';
import { buildWakeupICS, buildCancelICS } from '../shift-ics.js';
import { computeSchedule, formatHours, currentSegment, plannedHandovers } from '../shift-schedule.js';
import { currentStint, reconcile, summariseStints } from '../stint-log.js';
import { HANDOVER_PRAISE, STINT_ENCOURAGEMENT, fillMessage, nextCycleIndex } from '../data/encouragement.js';
import { rememberBoatPosition } from '../theme.js';

const clock = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const otherRower = r => (r === 'Rower 1' ? 'Rower 2' : 'Rower 1');
const timeLabel = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
/* Saved schedule fields with the same fallbacks the schedule screen uses. */
const schedFields = (s = {}) => ({
  scheduleOn: !!s.scheduleOn,
  nightShiftMin: Number.isFinite(s.nightShiftMin) ? s.nightShiftMin : 180,
  dayShiftMin: Number.isFinite(s.dayShiftMin) ? s.dayShiftMin : 120,
  splitPct: Number.isFinite(s.splitPct) ? s.splitPct : 50,
  nightStartMin: Number.isFinite(s.nightStartMin) ? s.nightStartMin : 1200
});

export async function renderHome(view, param, signal) {
  let busy = false, thoughtKey, thoughtVersion = 0, thoughtPending = Promise.resolve();

  // ---- Shift quick-controls (D-pad beside the dial) ----
  const controls = [];
  function control(label, action, opts = {}) {
    const button = h('button', { class: 'dp ' + (opts.cls || ''), type: 'button',
      'aria-label': opts.aria || label, title: opts.aria || label, disabled: true, onclick: async () => {
      if (busy) return;
      busy = true;
      controls.forEach(b => b.disabled = true);
      try {
        await shiftStore.change(action);
        await thoughtPending;
        // A ⇄ swap's morale message is fired by the stint reconciler below (which also
        // logs the completed stint), so no separate toast here.
      } catch { /* The persistent error below and the shell expose storage failures. */ }
      finally { busy = false; updateControls(shiftStore.snapshot()); }
    } }, label);
    controls.push(button);
    return button;
  }
  // Play / pause toggles between starting (or resuming) and pausing the manual timer.
  // The glyph + action are set from the live display in the subscribe block below.
  let playAction = 'start';
  const playBtn = h('button', { class: 'dp right', type: 'button', 'aria-label': 'Start shift',
    title: 'Start shift', disabled: true, onclick: async () => {
    if (busy) return;
    busy = true;
    controls.forEach(b => b.disabled = true);
    const action = playAction;
    const wasPaused = shiftStore.snapshot().state?.pausedLeft > 0;
    try {
      await shiftStore.change(action);
      await thoughtPending;
      toast(action === 'pause' ? 'Shift paused' : wasPaused ? 'Shift resumed' : 'Shift started');
    } catch { /* storage errors surfaced below */ }
    finally { busy = false; updateControls(shiftStore.snapshot()); }
  } }, '▶');
  controls.push(playBtn);
  function updateControls({ state, error }) {
    controls.forEach(button => button.disabled = busy || !state || !!error);
  }

  // ---- Hero (gradient + conic dial + D-pad + wave) ----
  const kick = h('div', { class: 'hero-kick' }, 'Loading shift…');
  const scheduleIndicator = h('span', { class: 'hero-schedule', hidden: true, role: 'img',
    'aria-label': 'Schedule enabled', title: 'Schedule enabled' }, '▦');
  const ringTime = h('b', {}, '--:--');
  const ringSub = h('span', {}, 'to handover');
  const ring = h('div', { class: 'hero-ring', role: 'img', 'aria-label': 'Shift progress' },
    [h('div', { class: 'hero-ring-t' }, [ringTime, ringSub])]);
  const dpad = h('div', { class: 'dpad', role: 'group', 'aria-label': 'Shift quick controls' }, [
    control('+5', 'longer', { cls: 'up', aria: 'Add 5 minutes to this shift' }),
    control('⇄', 'swap', { cls: 'left', aria: 'Swap rower on oars' }),
    control('↺', 'reset', { cls: 'mid', aria: 'Reset shift timer' }),
    playBtn,
    control('−5', 'shorter', { cls: 'down', aria: 'Shorten this shift by 5 minutes' })
  ]);
  const heroMain = h('div', { class: 'hero-main' }, [ring, dpad]);
  const handoverLine = h('div', { class: 'hero-handover' }, '');
  const cog = h('button', { class: 'hero-cog', type: 'button', 'aria-label': 'Shift settings',
    'aria-haspopup': 'dialog', onclick: openSheet }, '⚙️');
  const waveWrap = h('div', { class: 'hero-wave-wrap', 'aria-hidden': 'true' });
  waveWrap.innerHTML = '<svg class="hero-wave" viewBox="0 0 320 26" preserveAspectRatio="none">' +
    '<path d="M0 14 Q 54 0 107 14 T 214 14 T 322 14 V26 H0 Z"/></svg>';
  const hero = h('section', { class: 'hero', 'aria-label': 'Shift timer' },
    [cog, scheduleIndicator, kick, heroMain, handoverLine, waveWrap]);

  const storageError = h('p', { class: 'callout crit', role: 'status', hidden: true });
  const retry = h('button', { class: 'btn small secondary', hidden: true, onclick: () =>
    shiftStore.refresh().catch(() => {}) }, 'Retry shift storage');

  // ---- Inspiration + primary action ----
  const perspective = h('p', { id: 'shift-perspective', 'aria-live': 'polite' }, 'Loading this shift’s perspective…');
  // Morale lines (praise at a handover; a welcome ~5 min into a fresh stint) are shown as a
  // brief pop-up only — see firePraise / the tick below — so they never clutter the card
  // through the whole stint. The card keeps just an honest on-device tally of stints/hours
  // rowed and, if GPS is on, nautical miles made.
  const totalsLine = h('p', { class: 'totals-line hint', 'aria-live': 'polite', hidden: true });
  const inspiration = h('section', { class: 'card inspiration', 'aria-label': 'This shift' }, [
    perspective, totalsLine
  ]);
  const primary = h('a', { href: '#/log/watch', class: 'btn handover-action primary-home' }, '⬤ Record handover');

  // ---- Per-rower stint log, morale + opt-in GPS "miles made" ----
  // Everything here is on-device and honest: stints are logged as they complete (schedule
  // handovers are back-filled deterministically on reopen), and miles come only from real
  // GPS fixes captured at handovers / "Mark position" (foreground-only on iOS).
  let totals = null, openPtr = null, openId = 'none', reconciling = false, stintFails = 0, stintReady = false;
  let encourageKey = null, gpsOn = false;
  const ptrId = p => (p ? p.mode + ':' + p.startedAt + ':' + p.rower : 'none');

  function renderTotals() {
    const parts = [];
    if (totals && totals.totalStints) parts.push(totals.totalStints + ' stints logged');
    if (totals && totals.totalMinutes) parts.push(formatHours(totals.totalMinutes) + ' on the oars');
    if (totals && totals.milesMade >= 0.1) parts.push(totals.milesMade.toFixed(1) + ' nm made');
    totalsLine.hidden = !parts.length;
    totalsLine.textContent = parts.join(' · ');
  }
  function showMorale(msg) { toast(msg, 20000); }
  async function refreshTotals() {
    try {
      const [records, fixes] = await Promise.all([db.all('stintLog'), db.getSetting('gps-fixes', [])]);
      totals = summariseStints(records, fixes || []);
      renderTotals();
    } catch { /* keep the last good totals on a storage hiccup */ }
  }
  function firePraise(state, rec) {
    const off = rowerName(state, rec.rower);
    const on = rowerName(state, otherRower(rec.rower));
    let msg = fillMessage(HANDOVER_PRAISE[nextCycleIndex('grow-praise', HANDOVER_PRAISE.length)],
      { off, on, n: totals ? totals.totalStints : '', h: totals ? formatHours(totals.totalMinutes) : '' });
    if (totals && totals.milesMade >= 0.1) msg += ' That\u2019s ' + totals.milesMade.toFixed(1) + ' nm made so far.';
    showMorale(msg);
  }
  // Append one real GPS fix (foreground-only). Caller handles permission/timeout failures.
  function getPosition() {
    return new Promise((resolve, reject) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) { reject(new Error('no-geo')); return; }
      navigator.geolocation.getCurrentPosition(
        p => resolve({ at: Date.now(), lat: p.coords.latitude, lon: p.coords.longitude }),
        reject, { enableHighAccuracy: true, maximumAge: 60000, timeout: 15000 });
    });
  }
  async function captureFix() {
    const fix = await getPosition();
    rememberBoatPosition(fix);
    const fixes = (await db.getSetting('gps-fixes', [])) || [];
    fixes.push(fix);
    if (fixes.length > 5000) fixes.splice(0, fixes.length - 5000);
    await db.setSetting('gps-fixes', fixes);
    return fixes;
  }
  // Append newly-completed stints to the on-device ledger. Fires praise only for a stint
  // that just finished in real time (not for ones back-filled after the app was closed).
  async function syncStints(state, now) {
    if (!stintReady || reconciling || stintFails > 4) return;
    const curr = currentStint(state, now);
    if (ptrId(curr) === openId) return;
    reconciling = true;
    try {
      const result = reconcile({ open: openPtr, state, now });
      for (const r of result.records) await db.put('stintLog', r);
      openPtr = result.open; openId = ptrId(openPtr);
      await db.setSetting('stint-open', openPtr);
      if (result.records.length) {
        await refreshTotals();
        const fresh = result.records.filter(r => now - r.end <= 120000);
        if (fresh.length) {
          firePraise(state, fresh[fresh.length - 1]);
          if (gpsOn) { try { await captureFix(); await refreshTotals(); } catch { /* no fix available */ } }
        }
      }
      stintFails = 0;
    } catch { stintFails += 1; }
    finally { reconciling = false; }
  }

  // ---- Embedded day / night schedule (sliders moved into the sheet) ----
  const init = schedFields(shiftStore.snapshot().state || {});
  const schedToggle = h('input', { type: 'checkbox', role: 'switch', id: 'homeSchedOn',
    'aria-describedby': 'homeModeHint', ...(init.scheduleOn ? { checked: true } : {}) });
  const slider = (id, label, min, max, step, value, fmt) => {
    const input = h('input', { type: 'range', id, min: String(min), max: String(max), step: String(step),
      value: String(value), 'aria-label': label });
    const out = h('span', { class: 'bx-val' }, fmt(value));
    input.addEventListener?.('input', () => { out.textContent = fmt(+input.value); updatePreview(); });
    return { row: h('label', { class: 'bx-slider sched-slider' }, [h('span', {}, label), input, out]), input, out, fmt };
  };
  const nightS = slider('homeNight', 'Night stint (one each)', 30, 300, 15, init.nightShiftMin, v => formatHours(v));
  const dayS = slider('homeDay', 'Day / 24-hour shift duration', 20, 180, 5, init.dayShiftMin, v => formatHours(v));
  const splitS = slider('homeSplit', 'Balance · R1 share', 35, 65, 5, init.splitPct,
    v => 'R1 ' + v + '% / R2 ' + (100 - v) + '%');
  const nightStartInput = h('input', { type: 'time', id: 'homeNightStart', value: timeLabel(init.nightStartMin) });
  nightStartInput.addEventListener?.('input', () => updatePreview());
  const modeTitle = h('strong', { id: 'homeTimerMode' });
  const modeHint = h('p', { class: 'hint', id: 'homeModeHint' });
  const nightFields = h('div', {}, [nightS.row, splitS.row,
    h('label', { class: 'sched-field' }, [h('span', {}, 'Night starts at'), nightStartInput])]);
  function currentInputs() {
    const [hh, mm] = (nightStartInput.value || '20:00').split(':').map(n => parseInt(n, 10) || 0);
    return {
      scheduleOn: !!schedToggle.checked,
      splitPct: +splitS.input.value,
      nightShiftMin: +nightS.input.value,
      dayShiftMin: +dayS.input.value,
      nightStartMin: hh * 60 + mm
    };
  }
  function previewSettings() {
    const saved = shiftStore.snapshot().state || {};
    const inputs = currentInputs();
    return { ...saved, ...inputs,
      shiftMin: inputs.dayShiftMin === saved.dayShiftMin ? saved.shiftMin : inputs.dayShiftMin };
  }
  const totalsEl = h('div', { class: 'sched-totals', 'aria-live': 'polite' });
  const actualEl = h('p', { class: 'sched-actual hint', 'aria-live': 'polite' });
  // Preview updates immediately; only Save applies it to the timer.
  const planList = h('div', { class: 'sched-plan-list' });
  const planSummary = h('h3', {}, 'Next 24 hours');
  const planDetails = h('section', { class: 'sched-plan', 'aria-label': 'Next 24 hours' }, [planSummary, planList]);
  const scheduleSaveStatus = h('p', { class: 'hint', role: 'status', 'aria-live': 'polite' });
  let scheduleSaving = false;
  schedToggle.addEventListener?.('change', () => updatePreview());
  function scheduleDirty() {
    const saved = shiftStore.snapshot().state;
    return !saved || (schedToggle.checked && saved.manualOn) || schedToggle.checked !== !!saved.scheduleOn ||
      Object.entries(currentInputs()).some(([key, value]) => value !== saved[key]);
  }
  function updateScheduleStatus() {
    const dirty = scheduleDirty();
    saveBtn.disabled = scheduleSaving || !dirty;
    scheduleSaveStatus.textContent = scheduleSaving ? 'Saving schedule…' : dirty
      ? 'Preview only — press Save & Apply to apply these changes.'
      : 'Schedule settings saved on this phone.';
  }
  const planName = r => {
    const typed = (r === 'Rower 2' ? r2NameInput?.value : r1NameInput?.value || '').trim();
    return typed || (r === 'Rower 2' ? 'Rower 2' : 'Rower 1');
  };
  function renderPlan() {
    const now = Date.now();
    const settings = previewSettings();
    const horizon = now + 24 * 60 * 60 * 1000;
    const rows = [];
    const points = plannedHandovers(settings, { count: 120, now });
    const cur = settings.scheduleOn ? currentSegment(computeSchedule(settings), now)
      : { rower: otherRower(points[0].onNext), part: 'fixed', endsAt: points[0].at };
    if (cur) rows.push({ start: now, end: cur.endsAt, rower: cur.rower, part: cur.part, now: true });
    for (let k = 0; k < points.length - 1; k++) {
      if (points[k].at >= horizon) break;
      rows.push({ start: points[k].at, end: points[k + 1].at, rower: points[k].onNext, part: points[k].part });
    }
    planSummary.textContent = 'Next 24 hours — ' + rows.length + ' stints';
    planList.replaceChildren(...rows.map(r => {
      const dur = Math.max(1, Math.round((r.end - r.start) / 60000));
      return h('div', { class: 'plan-row' + (r.now ? ' now' : '') }, [
        h('span', { class: 'plan-time' }, clock(r.start) + '–' + clock(r.end)),
        h('span', { class: 'plan-rower' }, (r.part === 'fixed' ? '' : r.part === 'night' ? '🌙 ' : '☀️ ') + planName(r.rower)),
        h('span', { class: 'plan-dur' }, (r.now ? 'now · ' : '') + formatHours(dur))
      ]);
    }));
  }
  function updatePreview() {
    const dayNight = !!schedToggle.checked;
    modeTitle.textContent = dayNight ? 'Day/night' : 'Fixed duration 24/7';
    modeHint.textContent = dayNight
      ? 'On: add one night shift each from the chosen night start. Day duration is a target: the balanced 24-hour plan calculates the actual lengths shown below.'
      : 'Off: use the day / 24-hour duration for every shift, all day and night. Press ▶ to start and ⇄ at handover. The plan assumes on-time swaps (or resume now if paused).';
    nightFields.hidden = !dayNight;
    nightS.input.disabled = splitS.input.disabled = nightStartInput.disabled = !dayNight;
    totalsEl.hidden = !dayNight;
    const sched = computeSchedule(currentInputs());
    const r1 = formatHours(sched.perRowerMin['Rower 1']);
    const r2 = formatHours(sched.perRowerMin['Rower 2']);
    const even = Math.abs(sched.perRowerMin['Rower 1'] - sched.perRowerMin['Rower 2']) < 1;
    totalsEl.replaceChildren(
      h('strong', {}, 'Rower 1 ' + r1), h('span', {}, ' · '),
      h('strong', {}, 'Rower 2 ' + r2), h('span', {}, ' ' + (even ? '✓ even' : '· chosen split')));
    actualEl.textContent = dayNight ? 'Actual day stint ≈ ' + formatHours(sched.dayShiftActualMin) +
      ' · ' + (sched.dayPairs * 2) + ' day stints.'
      : 'Every shift: ' + formatHours(+dayS.input.value) + ' · night duration is not used.';
    renderPlan();
    updateScheduleStatus();
  }
  function syncSchedule(state) {
    const f = schedFields(state);
    schedToggle.checked = f.scheduleOn;
    nightS.input.value = String(f.nightShiftMin); nightS.out.textContent = nightS.fmt(f.nightShiftMin);
    dayS.input.value = String(f.dayShiftMin); dayS.out.textContent = dayS.fmt(f.dayShiftMin);
    splitS.input.value = String(f.splitPct); splitS.out.textContent = splitS.fmt(f.splitPct);
    nightStartInput.value = timeLabel(f.nightStartMin);
    r1NameInput.value = state.rower1Name || '';
    r2NameInput.value = state.rower2Name || '';
    updatePreview();
  }
  const saveBtn = h('button', { class: 'btn', onclick: async () => {
    if (scheduleSaving) return;
    scheduleSaving = true;
    updateScheduleStatus();
    try {
      const partial = currentInputs();
      // Hand the dial back to the live schedule so the recalculated stint shows at once
      // (a prior ▶/⏸/↺/±5 would otherwise leave the manual stopwatch owning the timer).
      if (schedToggle.checked) partial.manualOn = false;
      await shiftStore.setSchedule(partial);
      updatePreview();
      toast(schedToggle.checked ? 'Day/night plan applied' : 'Fixed duration 24/7 applied');
    } catch {
      scheduleSaving = false;
      saveBtn.disabled = false;
      scheduleSaveStatus.textContent = 'Could not save the schedule. Changes have not been applied — try Save & Apply again.';
      toast('Could not save the schedule — storage unavailable.');
      return;
    }
    scheduleSaving = false;
    updateScheduleStatus();
  } }, 'Save & Apply');

  // Rower names: optional labels shown instead of “Rower 1 / Rower 2” everywhere.
  const r1NameInput = h('input', { type: 'text', id: 'homeR1Name', maxlength: '24', placeholder: 'Rower 1', 'aria-label': 'Rower 1 name' });
  const r2NameInput = h('input', { type: 'text', id: 'homeR2Name', maxlength: '24', placeholder: 'Rower 2', 'aria-label': 'Rower 2 name' });
  const saveNamesBtn = h('button', { class: 'btn', onclick: async () => {
    try { await shiftStore.setNames(r1NameInput.value, r2NameInput.value); toast('Names saved'); }
    catch { toast('Could not save names — storage unavailable.'); }
  } }, '✓ Save names');

  const names = state => ({ 'Rower 1': rowerName(state, 'Rower 1'), 'Rower 2': rowerName(state, 'Rower 2') });

  const wakeupsBtn = h('button', { class: 'btn small secondary sheet-wakeup', onclick: async () => {
    const { state, error } = shiftStore.snapshot();
    if (error || !state) { toast('Shift storage unavailable — retry first.'); return; }
    const ics = buildWakeupICS(state, { count: 8, leadMin: 10, names: names(state) });
    const shared = await openCalendarFile('grow-ocean-wake-ups.ics', ics);
    if (shared) toast('Opening Calendar — tap “Add All” to set the alarms.');
  } }, '⏰ Wake-up alarms (.ics)');

  // Removes previously-imported gROW alarms via a METHOD:CANCEL .ics (best-effort —
  // see shift-ics.js). Lets the pair clear old alarms before importing a fresh set.
  const cancelBtn = h('button', { class: 'btn small secondary', onclick: async () => {
    const { state, error } = shiftStore.snapshot();
    if (error || !state) { toast('Shift storage unavailable — retry first.'); return; }
    const ics = buildCancelICS(state, { names: names(state) });
    const shared = await openCalendarFile('grow-ocean-remove-alarms.ics', ics);
    if (shared) toast('Opening Calendar — confirm to remove the old gROW alarms.');
  } }, '🗑 Remove gROW alarms (.ics)');

  // Opt-in GPS: captures a position fix at each handover (and on demand) to show real
  // nautical miles made. Foreground-only on iOS — handovers with the app closed are
  // covered by pressing "Mark position" next time it's open. Default OFF.
  const gpsToggle = h('input', { type: 'checkbox', id: 'homeGpsOn' });
  gpsToggle.addEventListener?.('change', async () => {
    gpsOn = gpsToggle.checked;
    try { await db.setSetting('gps-track', gpsOn); } catch { /* storage surfaced elsewhere */ }
    if (gpsOn) {
      try { await captureFix(); await refreshTotals(); toast('GPS on — captured a starting fix.'); }
      catch { toast('GPS on — allow location, then “Mark position” on deck to log miles.'); }
    } else toast('GPS off — no new positions will be recorded.');
  });
  const markBtn = h('button', { class: 'btn small secondary', onclick: async () => {
    markBtn.disabled = true;
    try { await captureFix(); await refreshTotals(); toast('Position marked — miles made updated.'); }
    catch { toast('Couldn’t get a GPS fix — try again on deck with a clear view of the sky.'); }
    finally { markBtn.disabled = false; }
  } }, '📍 Mark position');

  const backdrop = h('div', { class: 'sheet-backdrop', hidden: true, onclick: closeSheet });
  const closeX = h('button', { class: 'sheet-x', type: 'button', 'aria-label': 'Close shift settings',
    onclick: closeSheet }, '✕');
  const sheet = h('div', { class: 'shift-sheet', role: 'dialog', 'aria-modal': 'true',
    'aria-label': 'Shift controls & settings', tabindex: '-1', hidden: true }, [
    h('div', { class: 'sheet-grab', 'aria-hidden': 'true' }),
    h('div', { class: 'sheet-head' }, [h('h3', {}, 'Shift controls & settings'), closeX]),
    h('p', { class: 'hint' }, 'Both of you, together — nothing is sent to the other phone on its own. ' +
      'The +5 / −5 / ▶ keys beside the dial adjust just this phone’s timer.'),
    storageError, retry,
    h('p', { class: 'sheet-lbl' }, 'Rower names'),
    h('label', { class: 'sched-field' }, [h('span', {}, 'Rower 1'), r1NameInput]),
    h('label', { class: 'sched-field' }, [h('span', {}, 'Rower 2'), r2NameInput]),
    h('div', { class: 'btnrow' }, [saveNamesBtn]),
    h('p', { class: 'sheet-lbl' }, 'Shift pattern'),
    modeTitle,
    h('label', { class: 'switch-row' }, [
      h('span', { class: 'switch' }, [schedToggle, h('span', { class: 'slider' })]),
      h('span', {}, 'Day/night: use a different night duration')
    ]),
    modeHint, dayS.row, nightFields, actualEl,
    totalsEl,
    h('div', { class: 'btnrow' }, [saveBtn]),
    scheduleSaveStatus,
    planDetails,
    h('p', { class: 'sheet-lbl' }, 'Sync & alarms'),
    h('a', { href: '#/schedule', class: 'sheet-link', onclick: closeSheet },
      [h('span', {}, '🔗 Show QR / scan partner’s phone'), h('span', { class: 'r' }, '›')]),
    wakeupsBtn, cancelBtn,
    h('p', { class: 'hint' }, '−5 shortens just this shift on this phone — your partner’s wake-up ' +
      'alarm won’t move on its own. Re-share the wake-up alarms after changing the schedule. ' +
      '“Remove gROW alarms” clears a previously-imported set first.'),
    h('p', { class: 'sheet-lbl' }, 'Miles made (GPS)'),
    h('label', { class: 'switch-row' }, [
      h('span', { class: 'switch' }, [gpsToggle, h('span', { class: 'slider' })]),
      h('span', {}, 'Log real nautical miles from GPS fixes')
    ]),
    markBtn,
    h('p', { class: 'hint' }, 'Fixes are taken at each handover while the app is open (iPhone can’t ' +
      'track GPS in the background). Press “Mark position” any time to log where you are now. ' +
      'Nothing leaves the phone.')
  ]);

  let sheetOpen = false, lastFocus = null;
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
    if (e.key !== 'Tab') return;
    const f = [...sheet.querySelectorAll('button:not([disabled]),a[href]')];
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function openSheet() {
    if (sheetOpen) return;
    sheetOpen = true; lastFocus = document.activeElement;
    backdrop.hidden = sheet.hidden = false;
    requestAnimationFrame(() => { backdrop.dataset.open = sheet.dataset.open = '1'; });
    document.addEventListener('keydown', onKey, true);
    (sheet.querySelector('button:not([disabled]),a[href]') || sheet).focus();
  }
  // Closed state (and off-screen slide) is driven entirely by CSS off the data-open
  // flag — no view-owned timer. visibility flips to hidden only after the transition.
  function closeSheet() {
    if (!sheetOpen) return;
    sheetOpen = false;
    backdrop.dataset.open = sheet.dataset.open = '';
    document.removeEventListener('keydown', onKey, true);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  // ---- Emergency (always visible) ----
  const emergency = h('nav', { id: 'emergencyNav', class: 'card emergency-nav', 'aria-label': 'Emergency procedures' }, [
    h('h3', {}, 'Emergency procedures'),
    h('p', {}, 'Official Crisis Ops steps — opens instructions, not an alert.'),
    h('a', { class: 'emergency-flow', href: '#/procedures/flow' }, '🧭 Crisis flow chart — start here'),
    h('div', {}, [
      h('a', { href: '#/procedures/4' }, 'Person overboard'),
      h('a', { href: '#/procedures/12' }, 'Hull breach'),
      h('a', { href: '#/procedures/5' }, 'Medical')
    ]),
    h('a', { class: 'emergency-all', href: '#/procedures' }, 'All emergency procedures →')
  ]);

  view.append(hero, inspiration, primary, emergency, backdrop, sheet);

  const unsubscribe = shiftStore.subscribe(snapshot => {
    if (signal?.aborted) return;
    const { state, error } = snapshot;
    scheduleIndicator.hidden = !state?.scheduleOn || !!error;
    const scheduleLabel = state?.manualOn ? 'Schedule enabled for alarms; timer is manual' : 'Schedule enabled for timer and alarms';
    scheduleIndicator.setAttribute?.('aria-label', scheduleLabel);
    scheduleIndicator.setAttribute?.('title', scheduleLabel);
    const display = shiftDisplay(state);
    ring.dataset.status = error ? 'unavailable' : display.status;
    ring.style.setProperty?.('--frac', error ? '0' : String(display.frac || 0));
    ringTime.textContent = error ? '—' : display.time;
    ringSub.textContent = error ? 'storage error'
      : display.status === 'idle' ? 'ready' : display.status === 'paused' ? 'paused'
      : display.status === 'overdue' ? 'overdue' : 'to handover';
    // Play/pause: pause while a shift is actively running, otherwise start/resume.
    playAction = display.running ? 'pause' : 'start';
    playBtn.textContent = display.running ? '⏸' : '▶';
    const playLbl = display.running ? 'Pause shift' : display.paused ? 'Resume shift' : 'Start shift';
    playBtn.setAttribute?.('aria-label', playLbl);
    if ('title' in playBtn) playBtn.title = playLbl;
    if (error) { kick.textContent = 'Shift unavailable'; handoverLine.textContent = ''; }
    else if (!state) { kick.textContent = 'Loading shift…'; handoverLine.textContent = ''; }
    else {
      const phaseLabel = display.phase ? (display.phase === 'night' ? 'Night shift' : 'Day shift') : '';
      const onName = rowerName(state, display.rower);
      const offName = rowerName(state, otherRower(display.rower));
      if (display.status === 'idle') {
        kick.textContent = phaseLabel || 'No shift running';
        handoverLine.textContent = state.scheduleOn
          ? 'Press ▶ to begin this stint'
          : 'Press ▶ to begin · ' + state.shiftMin + ' min shifts';
      } else if (display.status === 'paused') {
        kick.textContent = phaseLabel || 'Paused';
        handoverLine.textContent = onName + ' on oars · paused — press ▶ to resume';
      } else {
        kick.textContent = phaseLabel || 'On oars';
        handoverLine.textContent = display.status === 'overdue'
          ? 'Handover due now → ' + offName
          : onName + ' on oars · hand to ' + offName +
            ' at ' + (display.endsAt ? clock(display.endsAt) : '—');
      }
    }
    storageError.hidden = retry.hidden = !error;
    storageError.textContent = error ? 'Could not read or save the shift on this device. No new shift change was confirmed. Retry before relying on the timer.' : '';
    updateControls(snapshot);
    if (state && !error && thoughtKey !== state.shiftLastStart) {
      thoughtKey = state.shiftLastStart;
      const version = ++thoughtVersion;
      thoughtPending = getShiftPerspective(db, state.shiftLastStart).then(selected => {
        if (!signal?.aborted && version === thoughtVersion) perspective.textContent = selected.text;
      }).catch(() => {
        if (!signal?.aborted && version === thoughtVersion) {
          perspective.textContent = 'Could not save this shift’s perspective on the device. Retry shift storage to try again.';
          thoughtKey = undefined;
        }
      });
    }
    if (state && !error) {
      const nowMs = Date.now();
      // Warm nudge ~5 min into a fresh running stint (once per stint, this phone only).
      if (display.running && display.startedAt) {
        const elapsed = nowMs - display.startedAt;
        const key = display.rower + '@' + display.startedAt;
        if (elapsed >= 300000 && elapsed < 1200000 && encourageKey !== key) {
          encourageKey = key;
          showMorale(fillMessage(STINT_ENCOURAGEMENT[nextCycleIndex('grow-encourage', STINT_ENCOURAGEMENT.length)],
            { on: rowerName(state, display.rower) }));
        }
      }
      // Log any just-completed stint(s) and fire handover praise. Fire-and-forget: its
      // own in-flight guard keeps the 1 s ticks from overlapping.
      syncStints(state, nowMs);
    }
  });
  function cleanup() { unsubscribe(); if (typeof document !== 'undefined') document.removeEventListener('keydown', onKey, true); }
  signal?.addEventListener('abort', cleanup, { once: true });
  if (signal?.aborted) { cleanup(); return; }
  await shiftStore.refresh().catch(() => {});
  await thoughtPending;
  if (signal?.aborted) return;
  const refreshed = shiftStore.snapshot();
  if (refreshed.state && !refreshed.error) syncSchedule(refreshed.state);

  // Load the persisted stint ledger state so the first tick back-fills any stints that
  // completed while the app was closed, then show the running totals + GPS state.
  try {
    openPtr = (await db.getSetting('stint-open', null)) || null;
    openId = ptrId(openPtr);
    gpsOn = !!(await db.getSetting('gps-track', false));
    gpsToggle.checked = gpsOn;
    await refreshTotals();
  } catch { /* storage errors already surface via the shift error path */ }
  finally { stintReady = true; }
  if (signal?.aborted) return;

  const remBody = h('div', { class: 'hint' }, 'Loading reminders…');
  view.append(h('section', { class: 'card', 'aria-label': 'Next reminders' }, [
    h('h3', {}, '⏰ Next reminders'), remBody,
    h('button', { class: 'btn small secondary', onclick: () => go('#/reminders') }, 'Manage reminders')
  ]));
  try {
    const reminders = await listScheduled();
    const states = await Promise.all(reminders.map(r => getReminderState(r.id)));
    if (signal?.aborted) return;
    const upcoming = states.filter(s => s?.on && s.nextDue)
      .sort((a, b) => Number(isPersonalReminder(b)) - Number(isPersonalReminder(a)) || a.nextDue - b.nextDue).slice(0, 3);
    remBody.replaceChildren(...(upcoming.length ? upcoming.map(s => {
      const reminder = reminders.find(r => r.id === s.id);
      const mins = Math.round((s.nextDue - Date.now()) / 60000);
      return h('div', { class: 'metric' }, [h('span', {}, reminder.title),
        h('span', { class: 'v' }, mins <= 0 ? 'due now' : mins < 60 ? mins + 'm' : Math.round(mins / 60) + 'h')]);
    }) : [h('p', {}, 'No active reminders — turn some on in Reminders.')]));
  } catch { remBody.textContent = 'Could not read saved reminders. Open Reminders to retry.'; }
  if (signal?.aborted) return;
  const updateStatus = h('p', { class: 'hint', role: 'status' },
    'Updates keep saved logs, recordings, crew edits and entertainment progress.');
  const checkUpdate = h('button', { class: 'btn small secondary', onclick: async () => {
    checkUpdate.disabled = true;
    updateStatus.textContent = 'Checking for updates…';
    try { updateStatus.textContent = await checkForUpdates(); }
    finally { checkUpdate.disabled = false; }
  } }, 'Check for updates');
  view.append(h('details', { class: 'card' }, [
    h('summary', {}, 'About & updates'),
    h('p', {}, 'gROW Ocean · Your offline companion for the crossing. Open once online to save the app; live services and external links need a connection.'),
    h('p', { class: 'hint' }, `App release ${APP_RELEASE}`), checkUpdate, updateStatus,
    h('p', {}, [h('a', { href: '#/feedback' }, 'App feedback'), ' · ', h('a', { href: '#/shortcuts' }, 'Siri setup')])
  ]));
}
