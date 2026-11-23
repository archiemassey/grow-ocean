import { solarTimesUTC } from './star-math.js';

export function createUtcClock(clock, sun) {
  let sunKey;
  return (now, pos) => {
    clock.textContent = now.toISOString().slice(11, 16) + ' UTC';
    const day = now.toISOString().slice(0, 10);
    const key = day + ':' + pos?.lat + ':' + pos?.lon;
    if (key === sunKey) return;
    sunKey = key;
    if (!pos) {
      sun.textContent = 'Sunrise / sunset: location needed';
      sun.title = 'Allow location access, or use Mark position in Home Shift settings.';
      return;
    }
    const times = solarTimesUTC(now, pos.lat, pos.lon);
    const format = time => time ? '~' + time.toISOString().slice(11, 16) : 'none today';
    sun.textContent = 'Sunrise ' + format(times.sunrise) + ' / Sunset ' + format(times.sunset);
    sun.title = 'Approximate times for ' + day + ' UTC at the last known GPS position. ' +
      'Use Mark position in Home Shift settings to refresh.';
  };
}
