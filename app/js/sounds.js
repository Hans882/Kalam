// sounds.js — short cues made with the Web Audio API (no audio files).
let ctx = null;

/** Must be called from a user gesture (the Start click). */
export function unlockAudio() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
}

function tone(freq, start, dur, gain = 0.15, type = 'sine') {
  if (!ctx) return;
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** Short high beep: command understood. */
export const beep = () => tone(1046, 0, 0.12, 0.18);
/** Soft low click: one spelled letter heard. */
export const click = () => tone(320, 0, 0.05, 0.12, 'triangle');
/** Double low beep: command not understood. */
export const errorBeep = () => { tone(220, 0, 0.14, 0.2, 'square'); tone(220, 0.2, 0.14, 0.2, 'square'); };
/** Two soft rising notes: a dictated line was saved. Different from the single high command beep. */
export const saved = () => { tone(660, 0, 0.09, 0.16); tone(880, 0.09, 0.12, 0.16); };
/** Three rising notes: a practice section finished. */
export const success = () => { tone(660, 0, 0.1, 0.14); tone(880, 0.1, 0.1, 0.14); tone(1175, 0.2, 0.16, 0.14); };
