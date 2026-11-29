// Drives the real dictation pipeline (no browser) with a fake speaker, to test voice read-back of uncertain speech.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDictation } from '../app/js/dictation.js';
import { createExam, answer } from '../app/js/state.js';
import { buildIndex } from '../app/js/glossary.js';

const glossary = JSON.parse(readFileSync(new URL('../app/data/glossary.json', import.meta.url), 'utf8'));
const common = JSON.parse(readFileSync(new URL('../app/data/common-words.json', import.meta.url), 'utf8'));
const paper = { subject: 'Science', questions: [{}, {}] };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function rig({ verifyAll = false } = {}) {
  const exam = createExam({ name: 'T', medium: 'en', minutes: 10, paper, verifyAll });
  const said = [];
  const dict = createDictation({
    exam: () => exam,
    glossaryIndex: buildIndex(glossary, common),
    recognizer: { setLang() {} },
    say: (p) => { said.push(p.en); return Promise.resolve({ cancelled: false }); },
    log() {}, changed() {}, render() {},
    runCommand: async () => {},
    medium: () => 'en',
    isPaused: () => false,
    commitPauseMs: 5,
    answerTimeoutMs: 25,
  });
  const lines = () => answer(exam).lines;
  const outcomes = () => exam.history.map((h) => h.outcome);
  return { exam, dict, said, lines, outcomes };
}
const alts = (...t) => t.map((transcript) => ({ transcript, confidence: 0.5 }));

export const tests = [
  ['low-confidence sentence is read back aloud, and "yes" verifies it', async () => {
    const t = rig();
    await t.dict.onFinal('plants make food using sunlight', 0.5, alts('plants make food using sunlight'));
    await wait(40);
    assert.ok(t.said.some((s) => s === 'Plants make food using sunlight. Correct? Say yes or no.'), t.said.join(' | '));
    assert.equal(t.dict.isAsking, true);
    await t.dict.onFinal('yes', 0.9);
    await wait(10);
    assert.equal(t.lines().length, 1);
    assert.equal(t.lines()[0].lowConf, false);
    assert.equal(t.lines()[0].verified, 'voice');
    assert.deepEqual(t.outcomes(), ['verified']);
  }],
  ['"no" offers the second-best transcript; "yes" uses it', async () => {
    const t = rig();
    await t.dict.onFinal('plants make foot', 0.4, alts('plants make foot', 'plants make food'));
    await wait(40);
    await t.dict.onFinal('no', 0.9);
    await wait(10);
    assert.ok(t.said.some((s) => s === 'plants make food?'), t.said.join(' | '));
    await t.dict.onFinal('yes', 0.9);
    await wait(10);
    assert.equal(t.lines().length, 1);
    assert.equal(t.lines()[0].text, 'Plants make food');
    assert.deepEqual(t.outcomes(), ['alternative_chosen']);
  }],
  ['rejecting the sentence and the alternative removes it and asks to repeat', async () => {
    const t = rig();
    await t.dict.onFinal('plants make foot', 0.4, alts('plants make foot', 'plants made foot'));
    await wait(40);
    await t.dict.onFinal('no', 0.9);
    await wait(10);
    await t.dict.onFinal('no', 0.9);
    await wait(10);
    assert.equal(t.lines().length, 0);
    assert.ok(t.said.includes('Please say it again.'));
    assert.deepEqual(t.outcomes(), ['reheard']);
  }],
  ['"no" without an alternative removes the sentence', async () => {
    const t = rig();
    await t.dict.onFinal('plants make foot', 0.4, alts('plants make foot'));
    await wait(40);
    await t.dict.onFinal('illai', 0.9);
    await wait(10);
    assert.equal(t.lines().length, 0);
    assert.deepEqual(t.outcomes(), ['reheard']);
  }],
  ['no answer keeps the words and records them as unverified', async () => {
    const t = rig();
    await t.dict.onFinal('plants make food', 0.5);
    await wait(150);
    assert.equal(t.lines().length, 1);
    assert.equal(t.lines()[0].lowConf, true);
    assert.deepEqual(t.outcomes(), ['unverified_low_confidence']);
    assert.equal(t.dict.isAsking, false);
  }],
  ['confident sentences are not read back', async () => {
    const t = rig();
    await t.dict.onFinal('plants make food using sunlight', 0.93, alts('plants make food using sunlight'));
    await wait(40);
    assert.equal(t.lines().length, 1);
    assert.equal(t.dict.isAsking, false);
    assert.deepEqual(t.outcomes(), []);
  }],
  ['unknown confidence (0) is not read back, so browsers without scores are not nagged', async () => {
    const t = rig();
    await t.dict.onFinal('plants make food', 0, []);
    await wait(40);
    assert.equal(t.dict.isAsking, false);
    assert.equal(t.lines()[0].lowConf, false);
  }],
  ['careful mode reads back every sentence, even confident ones', async () => {
    const t = rig({ verifyAll: true });
    await t.dict.onFinal('plants make food using sunlight', 0.95);
    await wait(40);
    assert.equal(t.dict.isAsking, true);
    await t.dict.onFinal('seri', 0.9);
    await wait(10);
    assert.deepEqual(t.outcomes(), ['verified']);
  }],
  ['after read-back is confirmed, flagged science words are still checked', async () => {
    const t = rig();
    await t.dict.onFinal('the chlorofill absorbs light', 0.5);
    await wait(40);
    await t.dict.onFinal('yes', 0.9);
    await wait(20);
    assert.ok(t.said.some((s) => s.startsWith('chlorophyll?')), t.said.join(' | '));
    await t.dict.onFinal('yes', 0.9);
    await wait(20);
    assert.equal(t.lines()[0].text, 'The chlorophyll absorbs light');
    assert.deepEqual(t.outcomes(), ['verified', 'confirmed']);
  }],
  ['a command that interrupts leaves an unverified record instead of silently dropping it', async () => {
    const t = rig();
    await t.dict.onFinal('plants make food', 0.5);
    t.dict.flush();
    assert.deepEqual(t.outcomes(), ['unverified_low_confidence']);
    assert.equal(t.lines().length, 1);
  }],
];
