/* reminders.js — the reminder engine.
   Plain English: TWO modes.
   • NATIVE (Capacitor app): reminders are scheduled with the phone's OS, so they
     fire reliably even when the screen is off / app closed. We schedule a rolling
     window of upcoming occurrences and top them up whenever the app is reopened.
   • WEB (plain PWA): while the app is open it checks the clock every 30 seconds and
     pops a web notification + in-app banner. (Web cannot fire alarms when closed.)
   The native path is what makes background/sleep-mode alarms reliable. */

import { db, uid } from './db.js';
import { CONTENT } from './data/content.js';
import { isNative, ensureNotifPermission, scheduleNative, cancelNative, clearNativeSchedule, NATIVE_LIMIT, appPlugin } from './notify.js';

const CHECK_MS = 30 * 1000;
// Native rolling-schedule window. iOS caps pending notifications at ~64, so keep
// the total small, including when the crew adds their own reminders.
const NATIVE_WINDOW_H = 24;
const MAX_PER = 4;
let timer = null;
let nativeQueue = Promise.resolve();
const builtInIds = new Set(CONTENT.scheduled.map(r => r.id));

export function isPersonalReminder(reminder) {
  return !builtInIds.has(reminder.id);
}

export async function listScheduled() {
  const saved = await db.all('reminderState');
  const definitions = new Map(CONTENT.scheduled.map(r => [r.id, r]));
  for (const state of saved) {
    if (state.deleted) definitions.delete(state.id);
    else if (state.reminder) definitions.set(state.id, state.reminder);
  }
  return [...definitions.values()].sort((a, b) => Number(isPersonalReminder(b)) - Number(isPersonalReminder(a)));
}

export async function findScheduled(id) {
  return (await listScheduled()).find(r => r.id === id);
}

async function requireReminder(id) {
  const reminder = await findScheduled(id);
  if (!reminder) throw new Error('This reminder no longer exists.');
  return reminder;
}

async function checkNativeCapacity(id, on) {
  if (!isNative() || !on) return;
  const reminders = await listScheduled();
  const states = await Promise.all(reminders.filter(r => r.id !== id).map(r => getReminderState(r.id)));
  if (states.filter(s => s?.on).length >= NATIVE_LIMIT)
    throw new Error('Turn off another reminder first. The native app supports 60 active reminders.');
}

export async function saveReminder(id, fields) {
  const previous = id ? await requireReminder(id) : null;
  const title = String(fields.title ?? '').trim();
  const detail = String(fields.detail ?? '').trim();
  const category = String(fields.category ?? '').trim() || 'Personal';
  if (!title || title.length > 120) throw new Error('Enter a title of 1 to 120 characters.');
  if (detail.length > 1000 || category.length > 60)
    throw new Error('Use at most 1,000 characters for details and 60 for the category.');
  const reminder = { id: previous?.id || 'custom-' + uid(), title, detail, category,
    voice: previous?.voice || false, on: Boolean(fields.on) };
  if (fields.time != null) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(fields.time)) throw new Error('Enter a valid daily time.');
    reminder.time = fields.time;
  } else {
    const hours = Number(fields.intervalH);
    if (!Number.isFinite(hours) || hours < 1 / 60 || hours > 8760)
      throw new Error('Choose an interval between 1 minute and 8,760 hours.');
    reminder.intervalH = hours;
  }
  await checkNativeCapacity(reminder.id, reminder.on);
  const oldState = previous ? await getReminderState(id) : null;
  const sameSchedule = previous && previous.time === reminder.time && previous.intervalH === reminder.intervalH;
  await db.put('reminderState', {
    id: reminder.id, reminder, on: reminder.on,
    nextDue: reminder.on ? (sameSchedule && oldState.on ? oldState.nextDue : computeNextDue(reminder)) : null,
    lastFired: oldState?.lastFired ?? null
  });
  await syncAfterChange();
  return reminder;
}

export async function deleteReminder(id) {
  await requireReminder(id);
  // Keep a tombstone so deleted built-ins do not return after an update/restart.
  await db.put('reminderState', { id, deleted: true, on: false, nextDue: null, lastFired: null });
  await syncAfterChange();
}

async function syncAfterChange() {
  if (!isNative()) return;
  try {
    await rescheduleAllNative();
  } catch (error) {
    const failure = new Error('Changes saved on this device, but phone notifications could not be updated. ' + error.message);
    failure.saved = true;
    throw failure;
  }
}

function nextFromInterval(intervalH, from = Date.now()) { return from + intervalH * 3600 * 1000; }
function nextFromDailyTime(time, from = new Date()) {
  const [hh, mm] = time.split(':').map(Number);
  const d = new Date(from);
  d.setHours(hh, mm, 0, 0);
  if (d.getTime() <= from.getTime()) d.setDate(d.getDate() + 1);
  return d.getTime();
}
export function computeNextDue(r, from = Date.now()) {
  return r.time ? nextFromDailyTime(r.time, new Date(from)) : nextFromInterval(r.intervalH, from);
}

/* Upcoming occurrence timestamps for one reminder, within the native window. */
export function computeOccurrences(r, nextDue = computeNextDue(r), max = MAX_PER) {
  const out = [];
  const now = Date.now();
  let t = nextDue;
  if (t <= now && !r.time) {
    const step = r.intervalH * 3600 * 1000;
    t += (Math.floor((now - t) / step) + 1) * step;
  } else if (t <= now) t = computeNextDue(r, now);
  const end = now + NATIVE_WINDOW_H * 3600 * 1000;
  while (t <= end && out.length < max) { out.push(t); t = computeNextDue(r, t); }
  if (!out.length) out.push(t);
  return out;
}

/* (Re)build the OS schedule for every enabled reminder. Called on native start
   and again each time the app resumes, so the rolling window stays topped up. */
export function rescheduleAllNative() {
  const work = nativeQueue.then(async () => {
    if (!isNative()) return;
    const reminders = await listScheduled();
    const states = await Promise.all(reminders.map(r => getReminderState(r.id)));
    const active = states.filter(s => s?.on).length;
    if (active > NATIVE_LIMIT) throw new Error('Turn off reminders to leave at most 60 active in the native app.');
    const max = Math.min(MAX_PER, Math.floor(NATIVE_LIMIT / Math.max(1, active)));
    const ids = new Set([...CONTENT.scheduled.map(r => r.id), ...(await db.all('reminderState')).map(s => s.id)]);
    await clearNativeSchedule();
    for (const id of ids) await cancelNative(id);
    if (active && !await ensureNotifPermission()) throw new Error('Allow notifications in phone settings.');
    let firstSlot = 0;
    for (let i = 0; i < reminders.length; i++) {
      const state = states[i];
      if (!state?.on) continue;
      const occurrences = computeOccurrences(reminders[i], state.nextDue, max);
      await scheduleNative(reminders[i], occurrences, firstSlot);
      firstSlot += occurrences.length;
    }
  });
  // A failed sync must not prevent a later explicit retry.
  nativeQueue = work.catch(() => {});
  return work;
}

/* Get merged state (defaults from content + stored overrides). */
export async function getReminderState(id) {
  const r = await findScheduled(id);
  if (!r) return null;
  const saved = await db.get('reminderState', id);
  const on = saved ? saved.on : r.on;
  let nextDue = saved ? saved.nextDue : (on ? computeNextDue(r) : null);
  if (isNative() && on && nextDue <= Date.now()) nextDue = computeOccurrences(r, nextDue, 1)[0];
  return {
    ...saved, id, on, nextDue,
    lastFired: saved ? saved.lastFired : null
  };
}

export async function setReminderEnabled(id, on) {
  const r = await requireReminder(id);
  await checkNativeCapacity(id, on);
  const state = { ...await getReminderState(id), id, on, nextDue: on ? computeNextDue(r) : null, lastFired: null };
  await db.put('reminderState', state);
  if (on) {
    await ensureNotifPermission();
  }
  await syncAfterChange();
  return state;
}

export async function snooze(id, minutes = 15) {
  await requireReminder(id);
  const s = await getReminderState(id);
  if (!s.on) throw new Error('Turn this reminder on before snoozing it.');
  s.nextDue = Date.now() + minutes * 60000;
  await db.put('reminderState', s);
  await syncAfterChange();
}

export async function markDoneNow(id) {
  const r = await requireReminder(id);
  const s = await getReminderState(id);
  s.nextDue = s.on ? computeNextDue(r) : null;
  s.lastFired = Date.now();
  await db.put('reminderState', s);
  await syncAfterChange();
}

function fire(r) {
  const title = '⏰ ' + r.title;
  const body = r.detail;
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification(title, { body, tag: r.id, icon: 'icons/icon-192.png' }); } catch (_) {}
  }
  // Always show an in-app banner too.
  const toastEl = document.getElementById('toast');
  if (toastEl) { toastEl.textContent = title + ' — ' + body; toastEl.classList.add('show');
    setTimeout(() => toastEl.classList.remove('show'), 5000); }
}

async function tick() {
  const now = Date.now();
  for (const r of await listScheduled()) {
    const s = await getReminderState(r.id);
    if (!s?.on || !s.nextDue) continue;
    if (s.nextDue <= now) {
      fire(r);
      s.lastFired = now;
      s.nextDue = computeNextDue(r, now);
      await db.put('reminderState', s);
    }
  }
}

export async function initReminderEngine() {
  await ensureNotifPermission();
  // Seed default state for any reminder not yet stored.
  for (const r of await listScheduled()) {
    const saved = await db.get('reminderState', r.id);
    if (!saved) await db.put('reminderState', { id: r.id, on: r.on, nextDue: r.on ? computeNextDue(r) : null, lastFired: null });
  }

  if (isNative()) {
    // OS handles firing while asleep/closed; (re)build the rolling schedule now
    // and again every time the app is reopened to keep the window topped up.
    await rescheduleAllNative();
    const app = appPlugin();
    if (app && app.addListener) app.addListener('resume', () => rescheduleAllNative().catch(reportError));
  } else {
    // Web: poll while open (cannot fire when closed).
    clearInterval(timer);
    timer = setInterval(() => tick().catch(reportError), CHECK_MS);
    await tick();
  }
}

function reportError(error) {
  console.error('Reminder engine failed', error);
  const banner = document.getElementById('toast');
  if (banner) {
    banner.textContent = 'Could not update reminders. Open Reminders to retry. ' + error.message;
    banner.classList.add('show');
  }
}
