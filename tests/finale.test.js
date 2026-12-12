// Finale features 2-7: marks and word count, fingerprint, scribe check, review room, soundcheck, formulas, scribe habits, rough work.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { interpretUtterance, parseReviewChoice } from '../app/js/commands.js';
import { P, spellCode } from '../app/js/prompts.js';
import { wordStats, lineStatus, reviewQueue, createExam, addLine, roughOf, deleteCurrentLine } from '../app/js/state.js';
import { compareLines, alignScribeLine, applyChoices, buildEquivalents } from '../app/js/scribecheck.js';
import { runChecks, summarizeChecks, heardSpeech, echoShare, ECHO_LIMIT, dictationMatch } from '../app/js/soundcheck.js';
import { parseFormula } from '../app/js/formula.js';
import { findHomophone, findNameCandidate } from '../app/js/habits.js';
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

// ---------- 4. Scribe Check ----------
const glossary = JSON.parse(readFileSync(new URL('../app/data/glossary.json', import.meta.url), 'utf8'));
const equiv = buildEquivalents(glossary);
const sc = (s, w, o = {}) => compareLines(s, w, { equiv, ...o });
tests.push(
  ['scribe check: identical lines are not flagged (punctuation and capitals ignored)', () => {
    const r = sc('Plants make food', 'plants make food.');
    assert.equal(r.flagged, false);
    assert.equal(r.similarity, 1);
  }],
  ['scribe check: one substitution is one question with both words', () => {
    const r = sc('The mitochondria is the powerhouse of the cell', 'The mitochondrion is the powerhouse of the cell.');
    assert.equal(r.flagged, true);
    assert.deepEqual(r.chunks.map((c) => [c.said, c.written]), [['mitochondria', 'mitochondrion']]);
    assert.equal(applyChoices(r.ops, r.chunks, ['student']), 'The mitochondria is the powerhouse of the cell.');
    assert.equal(applyChoices(r.ops, r.chunks, ['scribe']), 'The mitochondrion is the powerhouse of the cell.');
  }],
  ['scribe check: a dropped word ("not") is flagged and can be put back', () => {
    const r = sc('the current is not zero', 'the current is zero');
    assert.deepEqual(r.chunks.map((c) => [c.said, c.written]), [['not', '']]);
    assert.equal(applyChoices(r.ops, r.chunks, ['student']), 'the current is not zero');
  }],
  ['scribe check: an added word is flagged and can be removed', () => {
    const r = sc('plants make food', 'plants make their food');
    assert.deepEqual(r.chunks.map((c) => [c.said, c.written]), [['', 'their']]);
    assert.equal(applyChoices(r.ops, r.chunks, ['student']), 'plants make food');
  }],
  ['scribe check: number words equal digits; glossary variants are equal (English / Tamil)', () => {
    assert.equal(sc('The heart has four chambers', 'The heart has 4 chambers').flagged, false);
    assert.equal(sc('photosynthesis needs light', 'ஒளிச்சேர்க்கை needs light').flagged, false);
  }],
  ['scribe check: low recognition confidence is not flagged, only logged as unsure', () => {
    const r = sc('mumble words', 'Totally different', { confidence: 0.3 });
    assert.equal(r.unsure, true);
    assert.equal(r.flagged, false);
    assert.equal(sc('mumble words', 'Totally different', { confidence: 0 }).flagged, true); // 0 = unknown, still compared
  }],
  ['scribe check: one scribe line can cover two student sentences', () => {
    const p = [{ text: 'Plants make food.', confidence: 0.9 }, { text: 'They use sunlight.', confidence: 0.9 }, { text: 'Next.', confidence: 0.9 }];
    assert.equal(alignScribeLine(p, 'Plants make food, they use sunlight.', { equiv }).take, 2);
    assert.equal(alignScribeLine(p, 'Plants make food.', { equiv }).take, 1);
    assert.equal(alignScribeLine([], 'anything'), null); // scribe ahead of the student
  }],
  ['scribe check: background noise at the front of the queue is skipped and reported as not written', () => {
    const p = [{ text: 'Clean Master option in the India', confidence: 0.4 }, { text: 'The mitochondria is the powerhouse of the cell', confidence: 0.9 }];
    const al = alignScribeLine(p, 'The mitochondrion is the powerhouse of the cell.', { equiv });
    assert.equal(al.skip, 1);
    assert.equal(al.take, 2);
    assert.deepEqual(al.skipped.map((s) => s.text), ['Clean Master option in the India']);
    assert.deepEqual(al.cmp.chunks.map((c) => [c.said, c.written]), [['mitochondria', 'mitochondrion']]);
  }],
);

// ---------- 4a. line status and review queue ----------
tests.push(
  ['line status: needs_check, spelled, corrected, confirmed, plain', () => {
    assert.equal(lineStatus({ text: 'x', lowConf: true }), 'needs_check');
    assert.equal(lineStatus({ text: 'x', lowConf: true, verified: 'voice' }), 'confirmed');
    assert.equal(lineStatus({ text: 'x', flags: [{ word: 'a', status: 'pending' }] }), 'needs_check');
    assert.equal(lineStatus({ text: 'x', flags: [{ word: 'a', status: 'kept' }] }), 'needs_check');
    assert.equal(lineStatus({ text: 'x', flags: [{ word: 'a', status: 'spelled' }] }), 'spelled');
    assert.equal(lineStatus({ text: 'x', corrected: true }), 'corrected');
    assert.equal(lineStatus({ text: 'x', homophone: { word: 'to', status: 'pending' } }), 'needs_check');
    assert.equal(lineStatus({ text: 'x', scribe: { status: 'pending' } }), 'needs_check');
    assert.equal(lineStatus({ text: 'x', scribe: { status: 'resolved' } }), 'confirmed');
    assert.equal(lineStatus({ text: 'x', lowConf: true, reviewed: true }), 'confirmed');
    assert.equal(lineStatus({ text: 'x' }), 'plain');
  }],
  ['reviewQueue lists lines that need checking, in paper order, with the reason', () => {
    const exam = { labels: ['1', '14', '34 (a)'], answers: [
      { lines: [{ id: 1, text: 'fine' }] },
      { lines: [{ id: 2, text: 'unclear one', lowConf: true }, { id: 3, text: 'the chlorofill', flags: [{ word: 'chlorofill', status: 'kept' }] }] },
      { lines: [{ id: 4, text: 'scribe', scribe: { status: 'pending' } }, { id: 5, text: 'checked', lowConf: true, reviewed: true }], rough: { lines: [{ id: 6, text: 'rough', lowConf: true }] } },
    ] };
    const q = reviewQueue(exam);
    assert.deepEqual(q.map((x) => [x.id, x.label, x.reason.type]), [[2, '14', 'unclear'], [3, '14', 'word'], [4, '34 (a)', 'scribe']]);
    assert.equal(q[1].reason.word, 'chlorofill');
  }],
);

// ---------- 4b. soundcheck passport ----------
tests.push(
  ['soundcheck: checks run in order; a throwing check fails; summary counts', async () => {
    const seen = [];
    const results = await runChecks([
      { id: 'a', title: 'A', run: async () => ({ status: 'pass', detail: 'ok' }) },
      { id: 'b', title: 'B', fix: 'do X', run: async () => ({ status: 'warn', detail: 'hmm' }) },
      { id: 'c', title: 'C', fix: 'do Y', run: async () => { throw new Error('boom'); } },
    ], (r) => seen.push(`${r.id}:${r.status}`));
    assert.deepEqual(seen, ['a:running', 'a:pass', 'b:running', 'b:warn', 'c:running', 'c:fail']);
    assert.equal(results[2].fix, 'do Y');
    assert.equal(results[0].fix, '');
    const s = summarizeChecks(results);
    assert.deepEqual([s.passed, s.warned, s.failed, s.ready], [1, 1, 1, false]);
    assert.match(s.text, /^Not ready: 1 of 3 passed\. Fix: C$/);
  }],
  ['soundcheck: all passed / warnings only', () => {
    const p = (id, status) => ({ id, title: id, status });
    assert.equal(summarizeChecks([p('a', 'pass'), p('b', 'pass')]).text, 'Ready: 2 of 2 checks passed');
    const w = summarizeChecks([p('a', 'pass'), p('Echo', 'warn')]);
    assert.equal(w.ready, true);
    assert.match(w.text, /warnings.*Echo/);
  }],
  ['soundcheck: microphone level, echo and dictation verdicts', () => {
    assert.equal(heardSpeech([0.001, 0.002, 0.05]), true);
    assert.equal(heardSpeech([0.001, 0.002]), false);
    assert.ok(echoShare('Kalam echo check. Plants make food using sunlight.', ['plants make food using sunlight']) >= ECHO_LIMIT);
    assert.ok(echoShare('Kalam echo check. Plants make food using sunlight.', ['hello']) < ECHO_LIMIT);
    assert.equal(dictationMatch('Plants make food using sunlight', 'plants make food using sunlight'), 1);
  }],
);

// ---------- 5. formulas ----------
tests.push(
  ['formula: the spec examples', () => {
    const f = (s) => parseFormula(s).formula;
    assert.equal(f('V equals I into R'), 'V = I × R');
    assert.equal(f('x squared plus 2 x plus 1'), 'x² + 2x + 1');
    assert.equal(f('a by b'), 'a / b');
    assert.equal(f('square root of b squared minus 4 a c'), '√(b² − 4ac)');
    assert.equal(f('V சமம் I பெருக்கல் R'), 'V = I × R');
  }],
  ['formula: more physics forms', () => {
    const f = (s) => parseFormula(s).formula;
    assert.equal(f('E is equal to m c squared'), 'E = mc²');
    assert.equal(f('P equals V squared over R'), 'P = V² / R');
    assert.equal(f('R equals rho l by A'), 'R = ρl / A');
    assert.equal(f('x to the power n'), 'xⁿ');
    assert.equal(f('open bracket a plus b close bracket squared'), '(a + b)²');
    assert.equal(f('capital V equals capital I multiplied by capital R'), 'V = I × R');
    assert.equal(f('x equals minus b'), 'x = −b');
  }],
  ['formula: read back in words, and ordinary sentences are not formulas', () => {
    assert.equal(parseFormula('V equals I into R').words, 'V equals I times R');
    assert.equal(parseFormula('square root of b squared minus 4 a c').words, 'square root of b squared minus 4 a c');
    assert.equal(parseFormula('the heart has four chambers').ok, false);
  }],
);

// ---------- 6. trained-scribe habits ----------
tests.push(
  ['homophones: "to" next to a number or unit asks about the number 2', () => {
    assert.deepEqual(findHomophone('the voltage is to volts'), { kind: 'number', word: 'to', number: '2', index: 3 });
    assert.equal(findHomophone('the current of too amperes').number, '2');
    assert.equal(findHomophone('I went to the lab'), null);
    assert.equal(findHomophone('their books are here'), null);
  }],
  ['homophones: Careful mode asks about the first listed homophone only', () => {
    const h = findHomophone('their books are here', { careful: true });
    assert.equal(h.word, 'their');
    assert.deepEqual(h.options, ['there', "they're"]);
  }],
  ['names: an unknown capitalised word is offered for spelling once', () => {
    assert.equal(findNameCandidate('The scientist Mendel studied peas'), 'Mendel');
    assert.equal(findNameCandidate('The scientist Mendel studied peas', { offered: new Set(['mendel']) }), null);
    assert.equal(findNameCandidate('Ohm law by Georg Ohm', { isKnown: (w) => ['ohm', 'georg'].includes(w.toLowerCase()) }), null);
    assert.equal(findNameCandidate('Plants make food'), null); // the first word is always capitalised
  }],
);

// ---------- 7. rough work ----------
tests.push(
  ['rough work: dictation goes to the rough area of the current question, and back', () => {
    const exam = createExam({ name: 'K', medium: 'en', minutes: 30, paper: { subject: 'S', questions: [{ id: '1', label: '1' }, { id: '2', label: '2' }] } });
    addLine(exam, 'answer line');
    exam.inRough = true;
    addLine(exam, 'V = 12, R = 4');
    assert.deepEqual(exam.answers[0].lines.map((l) => l.text), ['answer line']);
    assert.deepEqual(roughOf(exam).map((l) => l.text), ['V = 12, R = 4']);
    deleteCurrentLine(exam); // delete works inside rough work
    assert.equal(roughOf(exam).length, 0);
    exam.inRough = false;
    addLine(exam, 'second answer line');
    assert.equal(exam.answers[0].lines.length, 2);
  }],
  ['rough work is covered by the fingerprint and never by the review queue', async () => {
    const exam = createExam({ name: 'K', medium: 'en', minutes: 30, paper: { subject: 'S', questions: [{ id: '1', label: '1' }] } });
    exam.inRough = true;
    addLine(exam, 'scratch', { lowConf: true });
    exam.inRough = false;
    assert.equal(reviewQueue(exam).length, 0);
    const p = { title: 'T', questions: [{ id: '1' }] };
    const a = (await fingerprint(buildResult(exam, p))).sha256;
    exam.answers[0].rough.lines[0].text = 'scratch 2';
    assert.notEqual((await fingerprint(buildResult(exam, p))).sha256, a);
  }],
  ['new paragraph marks the next line', () => {
    const exam = createExam({ name: 'K', medium: 'en', minutes: 30, paper: { subject: 'S', questions: [{ id: '1', label: '1' }] } });
    addLine(exam, 'first');
    exam.answers[0].nextParagraph = true;
    addLine(exam, 'second');
    assert.deepEqual(exam.answers[0].lines.map((l) => l.paragraph), [false, true]);
    assert.equal(exam.answers[0].lines[1].events[0].type, 'dictated');
  }],
);

// ---------- 8. reliability: off-script input ----------
const kind = (s) => interpretUtterance(s, []).kind;
tests.push(
  ['half or unknown commands are "unmatched" (short help line), never an error', () => {
    for (const s of ['Kalam, umm', 'Kalam, uh', 'Kalam, the', 'Kalam, asdf qwerty']) assert.equal(kind(s), 'unmatched', s);
    assert.equal(kind('Kalam'), 'unmatched');
  }],
  ['new commands in Tamil medium, where Chrome writes the English words in Tamil script', () => {
    const want = { 'களம் ரிவ்யூ': 'REVIEW', 'களம் ஃபார்முலா': 'FORMULA', 'களம் ரஃப் வொர்க்': 'ROUGH', 'களம் நியூ பாராகிராப்': 'NEW_PARAGRAPH',
      'களம் ஹவ் மெனி மார்க்ஸ்': 'MARKS', 'களம் ஹவ் மெனி வேர்ட்ஸ்': 'WORD_COUNT', 'களம் டோட்டல் மார்க்ஸ்': 'TOTAL_MARKS', 'களம் பேக் டு ஆன்சர்': 'BACK_TO_ANSWER',
      'களம் ஆப்ஷன் சி': 'OPTION', 'களம் ஐ ஆம் ஆன்சரிங் 34 பி': 'CHOOSE_PART' };
    for (const [s, intent] of Object.entries(want)) assert.equal(cmd(s).intent, intent, s);
  }],
  ['common mishearings of the new command words', () => {
    assert.equal(cmd('Kalam, reveiw').intent, 'REVIEW');
    assert.equal(cmd('Kalam, formular').intent, 'FORMULA');
    assert.equal(cmd('Kalam, ruff work').intent, 'ROUGH');
  }],
  ['things that do not exist get a clear reply', () => {
    assert.equal(P.noSuchQNum(99).en, 'There is no question 99.');
    assert.equal(P.noOption('z').en, 'There is no option Z.');
    assert.equal(P.noPart('34', 'c').en, 'Question 34 has no part C.');
  }],
);

export { readFileSync };
