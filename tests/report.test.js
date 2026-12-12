import assert from 'node:assert/strict';
import { countOutcomes, needsReview, summarize, summaryText } from '../app/js/report.js';

const exam = (answers, history = []) => ({ answers, history });
const line = (text, extra = {}) => ({ id: 1, text, flags: [], lowConf: false, ...extra });

export const tests = [
  ['countOutcomes tallies every outcome type', () => {
    const c = countOutcomes([
      { outcome: 'confirmed' }, { outcome: 'confirmed' }, { outcome: 'spelled' }, { outcome: 'replaced' }, { outcome: 'deleted' },
      { outcome: 'verified' }, { outcome: 'alternative_chosen' }, { outcome: 'reheard' }, { outcome: 'kept_unconfirmed' },
      { outcome: 'unverified_low_confidence' }, { outcome: 'option_chosen' }, { outcome: 'choice_counted' }, { outcome: 'something_else' },
    ]);
    assert.deepEqual(c, { confirmed: 2, spelled: 1, replaced: 1, deleted: 1, deletedAnswer: 0, deletedLines: 0, verified: 1, alternativeChosen: 1, reheard: 1, keptUnconfirmed: 1, unverified: 1, optionChosen: 1, choiceCounted: 1, formula: 0, homophone: 0, reviewKept: 0, scribeResolved: 0, scribeMatch: 0 });
  }],
  ['needsReview lists unverified low-confidence lines', () => {
    const r = needsReview(exam([{ lines: [line('Plants make food', { lowConf: true })] }, { lines: [] }]));
    assert.equal(r.length, 1);
    assert.equal(r[0].q, 1);
    assert.equal(r[0].line, 1);
  }],
  ['a verified line does not need review', () => {
    assert.deepEqual(needsReview(exam([{ lines: [line('Plants make food', { lowConf: false, verified: 'voice' })] }])), []);
  }],
  ['flagged words kept as spoken need review; confirmed ones do not', () => {
    const l = line('Chlorofill absorbs light', { flags: [{ word: 'Chlorofill', suggestion: 'chlorophyll', status: 'kept' }, { word: 'light', suggestion: 'x', status: 'confirmed' }] });
    const r = needsReview(exam([{ lines: [l] }]));
    assert.equal(r.length, 1);
    assert.match(r[0].reason, /Chlorofill/);
  }],
  ['a flag whose word was later edited out is not reported', () => {
    const l = line('Chlorophyll absorbs light', { flags: [{ word: 'Chlorofill', suggestion: 'chlorophyll', status: 'pending' }] });
    assert.deepEqual(needsReview(exam([{ lines: [l] }])), []);
  }],
  ['summarize counts student confirmations and lines', () => {
    const s = summarize(exam([{ lines: [line('a'), line('b')] }, { lines: [] }], [{ outcome: 'verified' }, { outcome: 'confirmed' }, { outcome: 'spelled' }, { outcome: 'deleted' }]));
    assert.equal(s.lines, 2);
    assert.equal(s.answered, 1);
    assert.equal(s.confirmedByStudent, 3);
  }],
  ['summaryText is plain language', () => {
    const t = summaryText(summarize(exam([{ lines: [line('a')] }], [{ outcome: 'verified' }, { outcome: 'confirmed' }])));
    assert.match(t, /1 sentence read back and confirmed/);
    assert.match(t, /1 word confirmed/);
    assert.match(t, /Nothing needs review/);
    assert.match(summaryText(summarize(exam([{ lines: [line('a', { lowConf: true })] }]))), /1 item needs the invigilator/);
  }],
];
