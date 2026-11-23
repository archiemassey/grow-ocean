import test from 'node:test';
import assert from 'node:assert/strict';
import { createUtcClock } from '../js/utc-clock.js';

test('header clock uses UTC and sun times omit a repeated UTC suffix', () => {
  const clock = {}, sun = {}, update = createUtcClock(clock, sun);
  update(new Date('2026-06-21T08:30:00+12:00'), { lat: 51.48, lon: 0 });
  assert.equal(clock.textContent, '20:30 UTC');
  assert.equal(sun.textContent, 'Sunrise ~03:42 / Sunset ~20:20');
  assert.match(sun.title, /2026-06-20 UTC/);
});

test('header handles missing GPS and refreshes on minute, UTC date and position changes', () => {
  const clock = {}, sun = {}, update = createUtcClock(clock, sun);
  update(new Date('2026-06-21T23:59:59Z'), null);
  assert.equal(clock.textContent, '23:59 UTC');
  assert.equal(sun.textContent, 'Sunrise / sunset: location needed');
  const pos = { lat: 51.48, lon: 0 };
  update(new Date('2026-06-21T23:59:59Z'), pos);
  assert.equal(sun.textContent, 'Sunrise ~03:42 / Sunset ~20:20');
  update(new Date('2026-06-22T00:00:01Z'), pos);
  assert.equal(clock.textContent, '00:00 UTC');
  assert.match(sun.title, /2026-06-22 UTC/);
  update(new Date('2026-06-22T00:00:02Z'), { lat: 90, lon: 0 });
  assert.equal(sun.textContent, 'Sunrise none today / Sunset none today');
});
