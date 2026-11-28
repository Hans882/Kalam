// In Tamil medium Chrome listens in ta-IN and writes English command words in Tamil script,
// and often writes "Kalam" as களம் / கலம். These must still work as commands.
import assert from 'node:assert/strict';
import { interpretUtterance, parseYesNo, isWakeOnly, hasWakeWord } from '../app/js/commands.js';

const cmd = (s) => {
  const r = interpretUtterance(s, []);
  assert.equal(r.kind, 'command', `"${s}" was ${r.kind}`);
  return r.cmd;
};
const is = (s, intent, extra = {}) => [`Tamil-script: "${s}" -> ${intent}`, () => {
  const c = cmd(s);
  assert.equal(c.intent, intent);
  for (const [k, v] of Object.entries(extra)) assert.equal(c[k], v, k);
}];

export const tests = [
  is('களம் ரீட் கொஸ்டின் ஒன்', 'READ_QUESTION', { n: 1 }),
  is('கலம் ரீட் கொஸ்டின் டூ', 'READ_QUESTION', { n: 2 }),
  is('கலாம் ரீட் க்வெஸ்டின் த்ரீ', 'READ_QUESTION', { n: 3 }),
  is('கலாம் நெக்ஸ்ட் கொஸ்டின்', 'NEXT_Q'),
  is('களம் ப்ரீவியஸ் கொஸ்டின்', 'PREV_Q'),
  is('களம் அன்டு', 'UNDO'),
  is('களம் டெலீட் திஸ் லைன்', 'DELETE_LINE'),
  is('களம் ரீட் லாஸ்ட் லைன்', 'READ_LINE', { last: true }),
  is('களம் ரீட் மை ஆன்சர்', 'READ_ANSWER'),
  is('களம் ரீட் ஆல் ஆன்சர்ஸ்', 'READ_ALL'),
  is('களம் ஸ்டாப்', 'STOP'),
  is('களம் சப்மிட்', 'SUBMIT'),
  is('களம் ஹெல்ப்', 'HELP'),
  is('களம் டைம் லெஃப்ட்', 'TIME_LEFT'),
  is('களம் நியூ பாயிண்ட்', 'NEW_POINT'),
  is('களம் ரிப்பீட்', 'REPEAT'),
  is('களம் ஸ்லோ', 'SLOWER'),
  is('களம் ஸ்பெல்', 'SPELL'),
  is('களம் ரிப்ளேஸ் ஆக்சிஜன் வித் குளுக்கோஸ்', 'REPLACE', { x: 'ஆக்சிஜன்', y: 'குளுக்கோஸ்' }),
  is('Callum read question three', 'READ_QUESTION', { n: 3 }),
  is('kallam undo', 'UNDO'),
  ['Tamil-script yes / no', () => {
    for (const s of ['யெஸ்', 'எஸ்', 'ஓகே', 'கரெக்ட்']) assert.equal(parseYesNo(s), 'yes', s);
    for (const s of ['நோ', 'ராங்']) assert.equal(parseYesNo(s), 'no', s);
  }],
  ['"Kalam" alone is recognised as wake-only', () => {
    for (const s of ['Kalam', 'களம்', 'கலம்.', 'Callum']) assert.ok(isWakeOnly(s), s);
    assert.ok(!isWakeOnly('Kalam undo'));
  }],
  ['hasWakeWord checks every alternative', () => {
    assert.ok(hasWakeWord('the leaf is green', [{ transcript: 'the leaf is green' }, { transcript: 'Kalam undo' }]));
    assert.ok(!hasWakeWord('the leaf is green', [{ transcript: 'the leaves are green' }]));
  }],
  ['களம் inside a dictated sentence is not a command', () => {
    assert.equal(interpretUtterance('போர் களம் ரொம்ப பெரியது', []).kind, 'dictation');
  }],
];
