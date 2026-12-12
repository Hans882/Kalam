// Finale features 2-7: marks and word count, fingerprint, scribe check, review room, soundcheck, formulas, scribe habits, rough work.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { interpretUtterance, parseReviewChoice } from '../app/js/commands.js';
import { P, spellCode } from '../app/js/prompts.js';
import { wordStats } from '../app/js/state.js';
import { canonicalJSON, sha256Hex, shortCode, buildResult, fingerprint, verifyRecord, codeMatches } from '../app/js/fingerprint.js';

const cmd = (s) => interpretUtterance(s, []).cmd || {};
const allForms = (p) => [p.ta, p.roman, p.en];

export const tests = [
  // ---------- 2. marks and word count ----------
  ['marks / words / total commands in all three forms', () => {
    for (const s of ['Kalam, how many marks?', 'Kalam, எத்தனை மார்க்?', 'Kalam, ethanai mark']) assert.equal(cmd(s).intent, 'MARKS', s);
    for (const s of ['Kalam, how many words?', 'Kalam, எத்தனை வார்த்தை?', 'Kalam, ethanai vaarthai']) assert.equal(cmd(s).intent, 'WORD_COUNT', s);
    for (const s of ['Kalam, total marks?', 'கலாம், மொத்த மார்க்', 'Kalam, mottha mark']) assert.equal(cmd(s).intent, 'TOTAL_MARKS', s);
    assert.deepEqual(cmd('Kalam, marks for question 34'), { intent: 'MARKS', n: 34 });
  }],
  ['marks / words / total replies are exact facts', () => {
    assert.equal(P.marksOf('34', 5).en, 'Question 34 is 5 marks.');
    assert.equal(P.marksOf('1', 1).en, 'Question 1 is 1 mark.');
    assert.equal(P.marksOf('14', null).en, 'Question 14 has no marks given.');
    assert.equal(P.wordCount(62, 4).en, '62 words, 4 lines.');
    assert.equal(P.wordCount(1, 1).en, '1 word, 1 line.');
    assert.equal(P.totalMarks(6, 18, 4).en, '6 questions, 18 marks. 4 answered.');
    assert.match(P.wordCount(62, 4).ta, /வார்த்தை/);
  }],
  ['marks and word-count replies never judge the answer', () => {
    const judgement = /short|long|enough|more|less|good|bad|better|should|need|add |write more|too |only|சின்ன|பெரிய|போதும்|போதாது|நல்ல|kammi|jaasthi|pothum/i;
    for (const p of [P.marksOf('34', 5), P.marksOf('14', null), P.wordCount(3, 1), P.wordCount(500, 40), P.totalMarks(6, 18, 0), P.totalMarks(6, 18, 6)]) {
      for (const t of allForms(p)) assert.doesNotMatch(t, judgement, t);
    }
  }],
  ['wordStats counts words and lines', () => {
    assert.deepEqual(wordStats([{ text: 'Plants make food.' }, { text: 'V = I × R' }]), { words: 6, lines: 2 });
    assert.deepEqual(wordStats([{ text: 'ஒளிச்சேர்க்கை என்பது உணவு தயாரித்தல்' }]), { words: 4, lines: 1 });
    assert.deepEqual(wordStats([]), { words: 0, lines: 0 });
  }],
  ['a fingerprint code is read one character at a time', () => {
    assert.equal(spellCode('4F2A-91C7').en, 'four, F, two, A, dash, nine, one, C, seven');
    assert.match(spellCode('4F').ta, /^நான்கு, F$/);
  }],
  ['review-room commands and answers', () => {
    for (const s of ['Kalam, review', 'கலாம், சரிபார்', 'Kalam, check my answers', 'Kalam, saripaar']) assert.equal(cmd(s).intent, 'REVIEW', s);
    assert.equal(cmd('Kalam, stop review').intent, 'STOP_REVIEW');
    const want = { keep: 'keep', yes: 'keep', 'வெச்சுக்கோங்க': 'keep', spell: 'spell', delete: 'delete', 'நீக்குங்க': 'delete', next: 'next', 'Kalam, next': 'next', 'stop review': 'stop', hmm: null };
    for (const [s, v] of Object.entries(want)) assert.equal(parseReviewChoice(s), v, s);
  }],
  ['formula, paragraph and rough-work commands in all three forms', () => {
    for (const s of ['Kalam, formula', 'கலாம், சூத்திரம்', 'Kalam, soothiram']) assert.equal(cmd(s).intent, 'FORMULA', s);
    for (const s of ['Kalam, new paragraph', 'கலாம், புது paragraph', 'கலாம், புது பத்தி', 'Kalam, pudhu paragraph']) assert.equal(cmd(s).intent, 'NEW_PARAGRAPH', s);
    for (const s of ['Kalam, rough work', 'கலாம், rough வேலை', 'Kalam, rough velai']) assert.equal(cmd(s).intent, 'ROUGH', s);
    for (const s of ['Kalam, back to answer', 'கலாம், பதிலுக்கு போ', 'Kalam, badhilukku po']) assert.equal(cmd(s).intent, 'BACK_TO_ANSWER', s);
    assert.equal(cmd('Kalam, read rough work').intent, 'READ_ROUGH');
    assert.equal(cmd('Kalam, new point').intent, 'NEW_POINT'); // unchanged
    assert.equal(cmd('Kalam, previous question').intent, 'PREV_Q'); // "back" did not take it over
  }],
  ['every new reply has three forms and is short', () => {
    const t = { ta: 'x', roman: 'x', en: 'x' };
    const replies = [P.marksOf('34', 5), P.wordCount(62, 4), P.totalMarks(6, 18, 4), P.scribeKeepYours('a', 'b'), P.scribeMissing('a'), P.scribeExtra('a'),
      P.scribeChanged(), P.reviewCount(3), P.reviewNone(), P.reviewAsk(), P.reviewDone(), P.reviewStopped(), P.submitUnchecked(2), P.formulaStart(),
      P.formulaRetry(), P.formulaNotRead(), P.formulaSaved(), P.homophoneNumber(2), P.homophoneKeep('their'), P.nameSpell('Ravi'), P.newParagraph(),
      P.roughOn(), P.roughOff(), P.roughEmpty(), P.whyWord('x'), P.whyUnclear(), P.whyScribe(), P.reviewNoWord(), P.scribeNoStudent(), P.codeIs(t)];
    for (const p of replies) {
      for (const k of ['ta', 'roman', 'en']) assert.ok(p[k] && p[k].length, `${k} missing in ${JSON.stringify(p)}`);
      assert.ok(p.en.split(/\s+/).length <= 9, `too long: ${p.en}`);
    }
  }],
];

// ---------- 3. fingerprint (async tests) ----------
const fpExam = () => ({
  name: 'Kavya', medium: 'en', subject: 'Science', startedAt: Date.UTC(2026, 11, 13, 4, 0), endedAt: Date.UTC(2026, 11, 13, 4, 30),
  chosen: { 34: 'b' }, counted: {},
  answers: [{ lines: [{ text: '(c) ohm' }], option: 'c' }, { lines: [{ text: 'Plants make food.' }] }, { lines: [] }, { lines: [{ text: 'The heart has four chambers.' }], rough: { lines: [{ text: 'atria, ventricles' }] } }],
});
const fpPaper = { title: 'Sample', board: 'TN', subject: 'Science', questions: [{ id: '1' }, { id: '14' }, { id: '34', part: 'a' }, { id: '34', part: 'b' }] };

tests.push(
  ['canonical JSON sorts keys at every level and has no whitespace', () => {
    assert.equal(canonicalJSON({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: 'x' } }), '{"a":{"c":"x","d":[2,{"y":2,"z":1}]},"b":1}');
    assert.equal(canonicalJSON({ a: undefined, b: null }), '{"b":null}');
  }],
  ['SHA-256 of a known string', async () => {
    assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  }],
  ['same answers give the same fingerprint; key order does not matter', async () => {
    const r = buildResult(fpExam(), fpPaper);
    const a = await fingerprint(r);
    const flip = (v) => (Array.isArray(v) ? v.map(flip) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).reverse().map((k) => [k, flip(v[k])])) : v);
    const b = await fingerprint(flip(r)); // same data, every key in reverse order
    assert.equal(a.sha256, b.sha256);
    assert.equal(a.sha256, (await fingerprint(buildResult(fpExam(), fpPaper))).sha256);
    assert.match(a.short, /^[0-9A-F]{4}-[0-9A-F]{4}$/);
  }],
  ['one changed character, option, part or rough-work line changes the fingerprint', async () => {
    const base = (await fingerprint(buildResult(fpExam(), fpPaper))).sha256;
    const changed = [
      (e) => { e.answers[1].lines[0].text = 'Plants make food!'; },
      (e) => { e.answers[0].option = 'b'; },
      (e) => { e.chosen = { 34: 'a' }; },
      (e) => { e.answers[3].rough.lines[0].text = 'atria'; },
      (e) => { e.name = 'Kavya S'; },
    ];
    for (const f of changed) { const e = fpExam(); f(e); assert.notEqual((await fingerprint(buildResult(e, fpPaper))).sha256, base); }
  }],
  ['verifyRecord: a matching file passes, an edited file fails, a file without a fingerprint is explained', async () => {
    const result = buildResult(fpExam(), fpPaper);
    const fp = await fingerprint(result);
    assert.equal((await verifyRecord({ result, fingerprint: fp })).ok, true);
    const edited = JSON.parse(JSON.stringify(result));
    edited.questions[1].lines[0] = 'Plants make food and oxygen.';
    const v = await verifyRecord({ result: edited, fingerprint: fp });
    assert.equal(v.ok, false);
    assert.match(v.reason, /Changed/);
    assert.equal((await verifyRecord({ history: [] })).ok, false);
  }],
  ['shortCode and handwritten code comparison', () => {
    assert.equal(shortCode('4f2a91c7aa'), '4F2A-91C7');
    assert.ok(codeMatches('4f2a 91c7', '4F2A-91C7'));
    assert.ok(codeMatches('4F2A-91C7', '4F2A-91C7'));
    assert.ok(!codeMatches('4F2A-91C8', '4F2A-91C7'));
    assert.ok(!codeMatches('4F2A', '4F2A-91C7'));
  }],
);

export { readFileSync };
