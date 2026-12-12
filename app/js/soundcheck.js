// soundcheck.js — Soundcheck Passport: a short readiness check before the exam.
// Each check is { id, title, fix, run: async () => ({ status: 'pass' | 'warn' | 'fail', detail }) }. This module runs
// them in order and summarises the results; the checks themselves (microphone, speaker …) are built in main.js.
// Nothing here ever blocks the exam: "Start anyway" is always possible, and the result is logged in the report.

import { normalize } from './commands.js';

export const ICON = { pass: '✅', warn: '⚠️', fail: '❌', running: '…', waiting: '○' };

/** Run checks one after another. onUpdate(result) is called when each check starts and ends. A check that throws fails. */
export async function runChecks(checks, onUpdate = () => {}) {
  const results = [];
  for (const c of checks) {
    onUpdate({ id: c.id, title: c.title, status: 'running', detail: '' });
    let r;
    try {
      r = await c.run();
    } catch (e) {
      r = { status: 'fail', detail: (e && e.message) || 'Check failed' };
    }
    const status = ['pass', 'warn', 'fail'].includes(r && r.status) ? r.status : 'fail';
    const res = { id: c.id, title: c.title, status, detail: (r && r.detail) || '', fix: status === 'pass' ? '' : (r && r.fix) || c.fix || '' };
    results.push(res);
    onUpdate(res);
  }
  return results;
}

/** "Ready: 7 of 7 checks passed", or what still needs fixing. ready is false only when a check failed. */
export function summarizeChecks(results) {
  const total = results.length;
  const passed = results.filter((r) => r.status === 'pass').length;
  const failed = results.filter((r) => r.status === 'fail');
  const warned = results.filter((r) => r.status === 'warn');
  const ready = failed.length === 0;
  let text;
  if (passed === total) text = `Ready: ${passed} of ${total} checks passed`;
  else if (ready) text = `Ready with warnings: ${passed} of ${total} passed. Check: ${warned.map((r) => r.title).join(', ')}`;
  else text = `Not ready: ${passed} of ${total} passed. Fix: ${failed.map((r) => r.title).join(', ')}`;
  return { total, passed, warned: warned.length, failed: failed.length, ready, text };
}

/** Microphone: did any level (0..1, RMS) rise above the threshold while the student was asked to speak? */
export const heardSpeech = (levels, threshold = 0.03) => levels.some((v) => v >= threshold);

/**
 * Echo: while Kalam spoke a sentence, did its own words come back through the microphone?
 * Returns the share (0..1) of Kalam's words found in what was heard; 0.4 or more means "use headphones".
 */
export function echoShare(spoken, heard) {
  const said = new Set(normalize(spoken).split(' ').filter((w) => w.length > 2));
  const got = normalize((heard || []).join(' ')).split(' ').filter((w) => w.length > 2);
  if (!said.size || !got.length) return 0;
  return [...said].filter((w) => got.includes(w)).length / said.size;
}
export const ECHO_LIMIT = 0.4;

/** Test dictation: how close was what Kalam heard to the sentence she was asked to say (0..1, word overlap). */
export function dictationMatch(expected, heard) {
  const want = normalize(expected).split(' ').filter(Boolean);
  const got = new Set(normalize(heard).split(' ').filter(Boolean));
  return want.length ? want.filter((w) => got.has(w)).length / want.length : 0;
}
