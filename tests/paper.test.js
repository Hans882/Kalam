// Real board paper format: the data model, the old-format loader, the text parser, and the voice commands for it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizePaper, parsePaperText, loadPaper, paperStats, questionGroups, findSlot, unansweredGroups, doubleAnswered, matchOption } from '../app/js/paper.js';
import { interpretUtterance, parseLetter, tokens } from '../app/js/commands.js';
import { P, lab, numTa } from '../app/js/prompts.js';

const sample = normalizePaper(JSON.parse(readFileSync(new URL('../app/data/paper.json', import.meta.url), 'utf8')));
const SPEC_TEXT = `Section I [1 mark each]
1. The unit of resistance is
a) volt  b) ampere  c) ohm  d) watt
Section II [2 marks each]
14. What is photosynthesis?
Section III [5 marks each]
34. (a) Explain Ohm's law with its formula.
OR
(b) Name the parts of the human heart.`;
const labels = (p) => p.questions.map((q) => q.label);
const ans = (n, filled) => Array.from({ length: n }, (_, i) => ({ lines: filled.includes(i) ? [{ text: 'x' }] : [] }));
const cmd = (s) => interpretUtterance(s, []).cmd || {};

export const tests = [
  // ---- data model ----
  ['sample paper: 3 MCQs, 2 short, 1 either/or; 6 questions, 12 marks', () => {
    assert.deepEqual(labels(sample), ['1', '2', '3', '14', '15', '34 (a)', '34 (b)']);
    assert.deepEqual(sample.questions.map((q) => q.type), ['mcq', 'mcq', 'mcq', 'short', 'short', 'choice', 'choice']);
    assert.deepEqual(paperStats(sample), { questions: 6, marks: 12, missingMarks: 0 });
    assert.equal(sample.questions[0].options.length, 4);
    assert.equal(sample.questions[0].options[2].ta, 'ஓம்');
  }],
  ['the old flat paper format still loads', () => {
    const p = normalizePaper({ subject: 'Class 10 Science', minutes: 30, questions: [{ id: 1, en: 'What is photosynthesis?', ta: 'ஒளிச்சேர்க்கை என்றால் என்ன?' }, { id: 2, en: 'Name the parts of the heart.' }] });
    assert.deepEqual(labels(p), ['1', '2']);
    assert.equal(p.questions[1].ta, 'Name the parts of the heart.'); // one language: used for both
    assert.equal(p.questions[0].type, 'short');
  }],
  ['marks come from the question, else from the section', () => {
    const p = normalizePaper({ sections: [{ id: 'II', marks_each: 2, questions: [{ id: '14', en: 'a' }, { id: '15', marks: 3, en: 'b' }] }] });
    assert.deepEqual(p.questions.map((q) => q.marks), [2, 3]);
  }],
  ['an empty paper is an error', () => {
    assert.throws(() => normalizePaper({ questions: [] }));
    assert.throws(() => normalizePaper(null));
  }],
  // ---- text parser ----
  ['parses the spec example exactly', () => {
    const { paper, errors, warnings } = parsePaperText(SPEC_TEXT);
    assert.deepEqual(errors, []);
    assert.deepEqual(warnings, []);
    assert.deepEqual(labels(paper), ['1', '14', '34 (a)', '34 (b)']);
    assert.deepEqual(paper.questions[0].options.map((o) => `${o.key}:${o.en}`), ['a:volt', 'b:ampere', 'c:ohm', 'd:watt']);
    assert.deepEqual(paper.questions.map((q) => q.marks), [1, 2, 5, 5]);
    assert.equal(paper.questions[3].en, 'Name the parts of the human heart.');
    assert.equal(paper.sections[2].id, 'III');
  }],
  ['options on separate lines', () => {
    const { paper, errors } = parsePaperText('Section I [1 mark each]\n2. The gas released in photosynthesis is\n(a) carbon dioxide\n(b) oxygen\n(c) nitrogen\n(d) hydrogen');
    assert.deepEqual(errors, []);
    assert.equal(paper.questions[0].type, 'mcq');
    assert.deepEqual(paper.questions[0].options.map((o) => o.en), ['carbon dioxide', 'oxygen', 'nitrogen', 'hydrogen']);
  }],
  ['messy spacing, blank lines and a wrapped question', () => {
    const { paper, errors } = parsePaperText('   SECTION  II   [ 2 marks each ]  \n\n\n 14 .   What is\n   photosynthesis?  \n\n15)Define   current.');
    assert.deepEqual(errors, []);
    assert.deepEqual(labels(paper), ['14', '15']);
    assert.equal(paper.questions[0].en, 'What is photosynthesis?');
    assert.equal(paper.questions[1].en, 'Define current.');
    assert.deepEqual(paper.questions.map((q) => q.marks), [2, 2]);
  }],
  ['missing marks: parsed, with a warning, marks unknown', () => {
    const { paper, errors, warnings } = parsePaperText('14. What is photosynthesis?\n15. Define current. (3 marks)');
    assert.deepEqual(errors, []);
    assert.deepEqual(paper.questions.map((q) => q.marks), [null, 3]);
    assert.deepEqual(warnings, ['Question 14: no marks given']);
    assert.deepEqual(paperStats(paper), { questions: 2, marks: 3, missingMarks: 1 });
  }],
  ['Tamil "அல்லது" marks an either/or, and Tamil text is kept', () => {
    const { paper, errors } = parsePaperText('பகுதி III [5 marks each]\n34. (a) ஓம் விதியை விளக்குக.\nஅல்லது\n(b) இதயத்தின் பாகங்களை குறிப்பிடுக.');
    assert.deepEqual(errors, []);
    assert.deepEqual(labels(paper), ['34 (a)', '34 (b)']);
    assert.equal(paper.questions[0].ta, 'ஓம் விதியை விளக்குக.');
  }],
  ['an OR question whose first part has no (a)', () => {
    const { paper, errors } = parsePaperText('34. Explain Ohm\'s law. [5]\nOR\n(b) Name the parts of the heart.');
    assert.deepEqual(errors, []);
    assert.deepEqual(labels(paper), ['34 (a)', '34 (b)']);
    assert.equal(paper.questions[0].marks, 5);
  }],
  ['lines it cannot read are reported with their line number', () => {
    const { errors } = parsePaperText('Section I [1 mark each]\nb) stray option\n1. Real question');
    assert.equal(errors.length, 1);
    assert.equal(errors[0].line, 2);
  }],
  ['no numbered questions is an error', () => {
    const { paper, errors } = parsePaperText('just some words');
    assert.equal(paper, null);
    assert.ok(errors.length);
  }],
  ['loadPaper accepts JSON (new and old) and text', () => {
    assert.deepEqual(labels(loadPaper(JSON.stringify({ sections: [{ id: 'I', questions: [{ id: '5', marks: 1, en: 'x' }] }] })).paper), ['5']);
    assert.deepEqual(labels(loadPaper(JSON.stringify({ questions: [{ id: 1, en: 'x' }] })).paper), ['1']);
    assert.deepEqual(labels(loadPaper(SPEC_TEXT).paper), ['1', '14', '34 (a)', '34 (b)']);
    assert.ok(loadPaper('{ bad json').errors[0].reason.startsWith('JSON'));
    assert.ok(loadPaper('   ').errors.length);
  }],
  // ---- slots and groups ----
  ['findSlot by paper number and part', () => {
    assert.equal(findSlot(sample, 14), 3);
    assert.equal(findSlot(sample, '34'), 5);
    assert.equal(findSlot(sample, '34', 'b'), 6);
    assert.equal(findSlot(sample, '34', null, 'b'), 6); // the part she chose earlier
    assert.equal(findSlot(sample, '34', 'c'), -1);
    assert.equal(findSlot(sample, 99), -1);
  }],
  ['questionGroups: an either/or is one question with two slots', () => {
    const g = questionGroups(sample);
    assert.equal(g.length, 6);
    assert.deepEqual(g[5], { id: '34', type: 'choice', marks: 5, slots: [5, 6] });
  }],
  ['unanswered questions with marks; an either/or counts as answered if one part is', () => {
    assert.deepEqual(unansweredGroups(sample, ans(7, [0, 1, 2, 3, 6])), [{ id: '15', marks: 2 }]);
    assert.deepEqual(unansweredGroups(sample, ans(7, [0, 1, 2, 3, 4])), [{ id: '34', marks: 5 }]);
  }],
  ['both parts of an either/or answered is detected', () => {
    assert.deepEqual(doubleAnswered(sample, ans(7, [5, 6])), [{ id: '34', parts: ['a', 'b'] }]);
    assert.deepEqual(doubleAnswered(sample, ans(7, [5])), []);
  }],
  // ---- voice commands (English, romanised Tamil, Tamil script) ----
  ['"question 34" in all three forms', () => {
    for (const s of ['Kalam, question 34', 'Kalam, 34-vadhu kelvi', 'Kalam, 34-வது கேள்வி', 'கலாம், 34-வது கேள்வி படிங்க']) assert.deepEqual(cmd(s), { intent: 'READ_QUESTION', n: 34 }, s);
    assert.deepEqual(cmd('Kalam, question 34 b'), { intent: 'READ_QUESTION', n: 34, part: 'b' });
  }],
  ['choosing a part in all three forms', () => {
    for (const s of ["Kalam, I'm answering 34 (b)", 'Kalam, I am answering 34b', 'Kalam, 34 b ezhudhuren', 'கலாம், 34 b எழுதுறேன்', 'கலாம், 34 பி எழுதுறேன்']) {
      assert.deepEqual(cmd(s), { intent: 'CHOOSE_PART', part: 'b', n: 34 }, s);
    }
    for (const s of ['Kalam, part b', 'கலாம், பார்ட் பி', 'Kalam, bart b']) assert.deepEqual(cmd(s), { intent: 'CHOOSE_PART', part: 'b' }, s);
  }],
  ['multiple choice in all three forms', () => {
    for (const s of ['Kalam, option c', 'Kalam, answer c', 'Kalam, opshan c', 'கலாம், ஆப்ஷன் c', 'கலாம், ஆப்ஷன் சி', 'Kalam, option see']) assert.deepEqual(cmd(s), { intent: 'OPTION', option: 'c' }, s);
  }],
  ['the letter "a" works even though "a" is also a filler word', () => {
    assert.deepEqual(cmd('Kalam, part a'), { intent: 'CHOOSE_PART', part: 'a' });
    assert.deepEqual(cmd('Kalam, option a'), { intent: 'OPTION', option: 'a' });
    assert.deepEqual(cmd('Kalam, I am answering 34 a'), { intent: 'CHOOSE_PART', part: 'a', n: 34 });
    assert.equal(cmd('Kalam, read a line').intent, 'READ_LINE');
  }],
  ['the "I" of "I am answering" is never taken as a letter', () => {
    assert.equal(parseLetter(tokens('i am answering 34 b')), 'b');
    assert.equal(parseLetter(tokens('i am answering')), null);
  }],
  ['older commands keep their meaning', () => {
    assert.equal(cmd('Kalam, read my answer').intent, 'READ_ANSWER');
    assert.equal(cmd('Kalam, delete whole answer').intent, 'DELETE_ANSWER');
    assert.equal(cmd('Kalam, read all answers').intent, 'READ_ALL');
    assert.deepEqual(cmd('Kalam, read question one'), { intent: 'READ_QUESTION', n: 1 });
    assert.deepEqual(cmd('Kalam, help option'), { intent: 'HELP', topic: 'paper' });
  }],
  // ---- multiple choice: only an option is accepted ----
  ['an MCQ answer by letter, letter name, Tamil letter or "option c"', () => {
    const q1 = sample.questions[0];
    for (const s of ['c', 'C', 'see', 'option c', 'the answer is c', 'சி', 'ஆப்ஷன் சி', 'c ohm']) assert.deepEqual(matchOption(q1, [s]), { key: 'c', by: 'letter' }, s);
  }],
  ['an MCQ answer by the option text, in English or Tamil', () => {
    const q1 = sample.questions[0];
    for (const s of ['ohm', 'Ohm.', 'the answer is ohm', 'ஓம்']) assert.deepEqual(matchOption(q1, [s]), { key: 'c', by: 'text' }, s);
    assert.equal(matchOption(q1, ['watts']).key, 'd'); // close enough
    assert.equal(matchOption(sample.questions[2], ['left ventricle']).key, 'd');
  }],
  ['anything else is not an answer: free text, a missing letter, or two options equally close', () => {
    const q1 = sample.questions[0];
    for (const s of ['the heart has four chambers', 'x', 'option z', 'home']) assert.equal(matchOption(q1, [s]), null, s);
    assert.equal(matchOption(sample.questions[2], ['atrium']), null); // right atrium or left atrium?
    assert.equal(matchOption(sample.questions[3], ['c']), null); // not an MCQ
  }],
  ['the recogniser\'s second guess can supply the option', () => {
    assert.deepEqual(matchOption(sample.questions[0], ['home', 'ohm']), { key: 'c', by: 'text' });
  }],
  ['"Say A, B, C or D." in all three forms', () => {
    const p = P.sayAnOption(['a', 'b', 'c', 'd']);
    assert.equal(p.en, 'Say A, B, C or D.');
    assert.equal(p.ta, 'A, B, C அல்லது D சொல்லுங்க.');
    assert.equal(p.roman, 'A, B, C alladhu D sollunga.');
  }],
  // ---- spoken replies ----
  ['labels are spoken as words: 34 (b) -> "முப்பத்தி நான்கு B"', () => {
    assert.equal(lab('34 (b)', numTa), 'முப்பத்தி நான்கு B');
    assert.equal(lab(14, numTa), 'பதினான்கு');
    assert.equal(lab('34 (b)'), '34 B');
  }],
  ['question replies say the marks, in all three forms', () => {
    const p = P.questionMarks('14', 2, { ta: 'ஒளிச்சேர்க்கை என்றால் என்ன?', roman: 'Olicherkkai endraal enna?', en: 'What is photosynthesis?' });
    assert.equal(p.en, 'Question 14, 2 marks. What is photosynthesis?');
    assert.match(p.ta, /பதினான்கு, இரண்டு மார்க்/);
    assert.equal(P.choiceIntro('34', 5).en, 'Question 34, 5 marks. Choose A or B.');
    assert.equal(P.emptyWithMarks([{ id: '15', marks: 2 }]).en, 'Question 15, 2 marks, is empty.');
    assert.equal(P.optionConfirm('c', { ta: 'ஓம்', roman: 'ohm', en: 'ohm' }).en, 'C, ohm. Correct?');
    assert.equal(P.noSuchQNum(99).en, 'There is no question 99.');
  }],
  ['every new reply has Tamil, romanised and English forms', () => {
    const t = { ta: 'x', roman: 'x', en: 'x' };
    for (const p of [P.questionMarks('1', 1, t), P.choiceIntro('34', 5), P.lettered('a', t), P.choosePartHint('34'), P.partChosen('34 (b)'), P.noPart('34', 'c'),
      P.notChoice(), P.notMcq(), P.noOption('z'), P.optionConfirm('a', t), P.optionSaved(), P.bothAnswered('34'), P.partCounts('34 (a)'),
      P.emptyWithMarks([{ id: '15', marks: 2 }]), P.noSuchQNum(99)]) {
      for (const k of ['ta', 'roman', 'en']) assert.ok(p[k] && p[k].length, `${k} missing`);
    }
  }],
];
