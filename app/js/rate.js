// rate.js — speaking speed steps and remembering the student's choice (pure functions, testable in Node).
// Blind users often listen much faster than sighted ones, so "faster" goes well past normal speech.

export const RATES = [0.6, 0.75, 0.9, 1.05, 1.2, 1.4, 1.6, 1.8];
export const DEFAULT_RATE = 0.9;
export const RATE_KEY = 'kalam.rate';

const nearest = (r) => RATES.reduce((best, x, i) => (Math.abs(x - r) < Math.abs(RATES[best] - r) ? i : best), 0);

/** One step faster (dir > 0) or slower (dir < 0). Returns the same rate at either end. */
export function stepRate(current, dir) {
  const i = nearest(current) + (dir > 0 ? 1 : -1);
  return RATES[Math.min(RATES.length - 1, Math.max(0, i))];
}

/** The saved speed, or the default when nothing sensible is saved. `storage` is localStorage (or a stand-in). */
export function loadRate(storage) {
  try {
    const v = parseFloat(storage.getItem(RATE_KEY));
    return v >= 0.5 && v <= 2 ? RATES[nearest(v)] : DEFAULT_RATE;
  } catch {
    return DEFAULT_RATE;
  }
}

export function saveRate(storage, rate) {
  try { storage.setItem(RATE_KEY, String(rate)); } catch { /* private mode etc.: the choice just is not remembered */ }
}
