/* Offline QR settings: fixed 24/7 or balanced day/night. Day/night handovers follow
   the phone clock; fixed mode shares durations, not the running stopwatch. */

import { normaliseSchedule } from './shift-schedule.js';

export const QR_VERSION = 2;
const QR_TYPE = 'grow-ocean-schedule';

/* Build the compact JSON string that goes into the QR image. */
export function encodeSchedulePayload(settings, { now = Date.now() } = {}) {
  const s = normaliseSchedule(settings);
  return JSON.stringify({
    t: QR_TYPE, v: QR_VERSION,
    sp: s.splitPct, ns: s.nightShiftMin, ds: s.dayShiftMin, st: s.nightStartMin,
    dn: settings.scheduleOn !== false, rev: now
  });
}

/* Legacy v1 codes mean day/night. v2 also shares the chosen timer mode. */
export function decodeSchedulePayload(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (!data || data.t !== QR_TYPE || ![1, 2].includes(data.v) ||
      (data.v === 2 && typeof data.dn !== 'boolean')) return null;
  const s = normaliseSchedule({
    splitPct: data.sp, nightShiftMin: data.ns, dayShiftMin: data.ds, nightStartMin: data.st
  });
  return { ...s, scheduleOn: data.v === 1 || data.dn, rev: Number(data.rev) || 0 };
}
