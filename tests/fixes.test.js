// Tests for the tester-feedback fixes: layered help, delete whole answer / last N lines, short replies,
// confirmation levels, command recognition (alternatives, aliases, sound-alikes), natural phrasing, mid-speech wake word.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { interpretUtterance, parseCommand, parseYesNo, splitAtWake, phon, phonSim } from '../app/js/commands.js';
import { createDictation } from '../app/js/dictation.js';
import { createHelp } from '../app/js/help.js';
import { P, helpSeconds, HELP_GROUP_COUNT } from '../app/js/prompts.js';
import { createExam, answer, addLine, undo, undoDepth, deleteAnswerLines, deleteLastLines, addHistory, lowConfThreshold, confirmLevel } from '../app/js/state.js';
import { countOutcomes, summarize, summaryText } from '../app/js/report.js';
import { buildIndex } from '../app/js/glossary.js';

const glossary = JSON.parse(readFileSync(new URL('../app/data/glossary.json', import.meta.url), 'utf8'));
const common = JSON.parse(readFileSync(new URL('../app/data/common-words.json', import.meta.url), 'utf8'));
const paper = { subject: 'Science', questions: [{}, {}, {}] };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const alts = (...t) => t.map((transcript) => ({ transcript, confidence: 0.5 }));

/** What Kalam decides for a sentence: the intent, or 'dictation' / 'unmatched'. */
const decide = (s, a = [], opts) => {
  const r = interpretUtterance(s, alts(s, ...a), opts);
  return r.kind === 'command' ? r.cmd.intent : r.kind;
};

function rig(settings = {}, ctxExtra = {}) {
  const exam = createExam({ name: 'T', medium: 'en', minutes: 10, paper, ...settings });
  const said = [];
  const commands = [];
  const heard = [];
  const dict = createDictation({
    exam: () => exam,
    glossaryIndex: buildIndex(glossary, common),
    recognizer: { setLang() {} },
    say: (p) => { said.push(p.en); return Promise.resolve({ cancelled: false }); },
    log() {}, changed() {}, render() {},
    runCommand: async (cmd, raw) => { commands.push(cmd); return raw; },
    medium: () => 'en',
    isPaused: () => false,
    heard: (e) => heard.push(e),
    commitPauseMs: 5,
    answerTimeoutMs: 25,
    ...ctxExtra,
  });
  return { exam, dict, said, commands, heard, lines: () => answer(exam).lines, outcomes: () => exam.history.map((h) => h.outcome) };
}

const words = (s) => s.split(/\s+/).filter(Boolean).length;

// Natural phrasings per intent: Tamil script, romanised Tamil and English, with filler words.
const NATURAL = {
  READ_QUESTION: ['kalam please read question two', 'Kalam, can you read the third question', 'கலாம் கொஞ்சம் இரண்டாவது கேள்வி படிங்க',
    'kalam konjam moonaavadhu kelvi sollunga', 'kalam question 4 read pannunga', 'Kalam, tell me question five', 'Kalam, will you read question one please'],
  REPEAT: ['Kalam, read the question again', 'kalam, repeat the question please', 'kalam konjam thirumba padinga', 'கலாம் மறுபடியும் கேள்வி படிங்க',
    'kalam once more', 'kalam meendum sollunga', 'kalam replay question'],
  READ_LINE: ['Kalam, read this line', 'kalam read last line please', 'kalam konjam indha vari padinga', 'கலாம் கடைசி வரி படிங்க', 'kalam andha line sollunga',
    'Kalam, can you read that line again'],
  DELETE_LINE: ['Kalam, remove this line', 'kalam please delete the last line', 'Kalam konjam andha last line-a remove pannunga', 'கலாம் இந்த வரியை நீக்குங்க',
    'kalam andha vari neekku', 'kalam erase that line', 'kalam indha point-a eduthudunga'],
  DELETE_ANSWER: ['Kalam, delete whole answer', 'kalam delete everything', 'kalam clear answer', 'Kalam, indha badhil muzhusa delete pannunga',
    'kalam ella vari-yum delete', 'kalam badhil-a clear pannunga', 'கலாம் இந்த பதில் முழுசா delete பண்ணுங்க', 'Kalam, erase the entire answer'],
  DELETE_LINES: ['Kalam, delete last 3 lines', 'kalam delete the last two lines', 'kalam kadaisi rendu vari delete', 'kalam kadaisi 4 vari delete pannunga',
    'கலாம் கடைசி மூன்று வரி delete பண்ணுங்க', 'Kalam, remove last five lines please'],
  UNDO: ['Kalam, undo', 'kalam please undo that', 'Kalam, and', 'கலாம் undo பண்ணுங்க', 'kalam andu', 'கலாம் அண்டு'],
  NEXT_Q: ['Kalam, next question', 'kalam go to the next question', 'kalam adutha kelvi', 'கலாம் அடுத்த கேள்விக்கு போங்க', 'kalam next',
    'kalam, move on to next question'],
  PREV_Q: ['Kalam, previous question', 'kalam go back', 'kalam munthaya kelvi', 'கலாம் முந்தைய கேள்வி', 'kalam go to the previous question please',
    'kalam munnadi kelvi padinga'],
  TIME_LEFT: ['Kalam, how much time is left', 'kalam evvalavu neram irukku', 'கலாம் எவ்வளவு நேரம் இருக்கு', 'kalam time', 'kalam how many minutes left',
    'kalam innum evvalavu nimisham'],
  PENDING: ['Kalam, which questions are left', 'kalam pending questions', 'கலாம் எந்த கேள்வி பாக்கி', 'kalam endha kelvi baaki irukku', 'kalam, remaining questions'],
  READ_ANSWER: ['Kalam, read my answer', 'kalam please read the answer', 'கலாம் என் பதில் படிங்க', 'kalam en badhil padinga', 'kalam answer read pannunga'],
  NEW_POINT: ['Kalam, new point', 'kalam please new point', 'கலாம் புது point', 'kalam pudhu point', 'kalam, new line'],
};

export const tests = [
  // ---------------- P1.4 command recognition ----------------
  ['"Kalam, and" is understood as undo', () => assert.equal(decide('Kalam, and'), 'UNDO')],
  ['"Kalam, read question to" reads question 2', () => assert.deepEqual(parseCommand('read question to'), { intent: 'READ_QUESTION', n: 2 })],
  ['"Kalam, கேள்வி டூ படிங்க" reads question 2', () => {
    const r = interpretUtterance('Kalam, கேள்வி டூ படிங்க');
    assert.deepEqual(r.cmd, { intent: 'READ_QUESTION', n: 2 });
  }],
  ['"column necks question" is next question', () => assert.equal(decide('column necks question'), 'NEXT_Q')],
  ['a command that is only in the third alternative still works', () => {
    assert.equal(decide('kalam bananas', ['kalam bunnies', 'kalam undo']), 'UNDO');
    assert.equal(interpretUtterance('kalam bananas', alts('kalam bananas', 'kalam bunnies', 'kalam undo')).via, 2);
  }],
  ['alternatives without a wake word are never treated as commands', () => {
    assert.equal(decide('plants make food', ['kalam undo']), 'dictation');
  }],
  ['"Puriyala" only when no alternative matches', () => assert.equal(decide('kalam banana', ['kalam bananas']), 'unmatched')],
  ['a wake word with nothing after it matches nothing', () => assert.equal(decide('Kalam'), 'unmatched')],
  ['"adhu vendam" means undo, but only when Kalam is not waiting for yes/no', () => {
    assert.equal(decide('Kalam, adhu vendam'), 'UNDO');
    assert.equal(decide('Kalam, adhu vendam', [], { waiting: true }), 'unmatched');
  }],
  ['yes/no aliases', () => {
    for (const s of ['sariyaa', 'haan', 'correct', 'aamaanga', 'sure']) assert.equal(parseYesNo(s), 'yes', s);
    for (const s of ['illanga', 'nah', 'wrong', 'thappu', 'illeinga']) assert.equal(parseYesNo(s), 'no', s);
  }],
  ['sound-alike: collapses doubles, dh/th/d/t, v/w, aa/a, ee/i, oo/u, trailing vowel', () => {
    assert.equal(phon('thirumba'), phon('dirumba'));
    assert.equal(phon('kelvi'), phon('kelwi'));
    assert.equal(phon('padinga'), phon('paadinga'));
    assert.equal(phon('neekku'), phon('nikku'));
    assert.equal(phon('moonu'), phon('munu'));
    assert.equal(phon('adutha'), phon('aduta'));
  }],
  ['fuzzy matching accepts a near miss (≥ 0.75) but not a stranger', () => {
    assert.ok(phonSim('delete', 'delette') >= 0.75);
    assert.ok(phonSim('delete', 'banana') < 0.75);
    assert.equal(decide('kalam delette this line'), 'DELETE_LINE');
    assert.equal(decide('kalam banana'), 'unmatched');
  }],
  ['exact words win over sound-alikes', () => {
    assert.equal(parseCommand('next question').intent, 'NEXT_Q');
    assert.equal(parseCommand('read question 3').n, 3);
  }],
  ['aliases are never applied to dictation', async () => {
    const t = rig();
    await t.dict.onFinal('the sum of two and three is five to ten', 0.9, alts('the sum of two and three is five to ten'));
    await wait(30);
    assert.equal(t.lines().length, 1);
    assert.equal(t.lines()[0].text, 'The sum of two and three is five to ten');
    assert.equal(t.commands.length, 0);
  }],
  ['dictation that starts with "and", "to" or "two" is written as said', async () => {
    const t = rig();
    for (const s of ['and then the plant grows', 'to make food plants need light', 'two types of cells are found']) {
      await t.dict.onFinal(s, 0.9, alts(s));
      await wait(30);
    }
    assert.deepEqual(t.lines().map((l) => l.text), ['And then the plant grows', 'To make food plants need light', 'Two types of cells are found']);
    assert.equal(t.commands.length, 0);
  }],
  ['dev log: every utterance is recorded with its alternatives and decision', async () => {
    const t = rig();
    await t.dict.onFinal('kalam banana', 0.9, alts('kalam banana', 'kalam bananas'));
    await t.dict.onFinal('kalam bananas', 0.9, alts('kalam bananas', 'kalam undo'));
    assert.equal(t.heard[0].decision, 'no-match');
    assert.deepEqual(t.heard[0].alts, ['kalam banana', 'kalam bananas']);
    assert.match(t.heard[1].decision, /^command:UNDO \(alternative 2\)/);
    assert.deepEqual(t.commands.map((c) => c.intent), ['UNKNOWN', 'UNDO']);
  }],

  // ---------------- P2 natural phrasing ----------------
  ...Object.entries(NATURAL).map(([intent, phrases]) => [`natural phrasing: ${intent} (${phrases.length} ways)`, () => {
    assert.ok(phrases.length >= 5, 'need at least 5 phrasings');
    for (const p of phrases) assert.equal(decide(p), intent, p);
  }]),
  ['fillers are ignored and word order does not matter', () => {
    assert.equal(decide('kalam question two konjam read pannunga please'), 'READ_QUESTION');
    assert.equal(parseCommand('two question read').n, 2);
    assert.equal(decide('kalam last line delete'), 'DELETE_LINE');
    assert.equal(parseCommand('Kalam konjam andha last line-a remove pannunga'.split(/kalam /i)[1]).last, true);
  }],
  ['replace still works with fillers around it', () => {
    assert.deepEqual(parseCommand('konjam replace starch with glucose please'), { intent: 'REPLACE', x: 'starch', y: 'glucose' });
  }],

  // ---------------- P2 wake word anywhere ----------------
  ['wake word in the middle: text before is written as a line, the rest is the command', async () => {
    const t = rig();
    await t.dict.onFinal('plants make food Kalam undo', 0.9, alts('plants make food Kalam undo'));
    assert.deepEqual(t.commands.map((c) => c.intent), ['UNDO']);
    assert.equal(t.lines().length, 1);
    assert.equal(t.lines()[0].text, 'Plants make food');
  }],
  ['wake word in the middle with no matching command: whole sentence is dictation, no "Write it?"', async () => {
    const t = rig();
    await t.dict.onFinal('President Kalam inspired many young students', 0.9, alts('President Kalam inspired many young students'));
    await wait(30);
    assert.equal(t.commands.length, 0);
    assert.equal(t.lines()[0].text, 'President Kalam inspired many young students');
    assert.ok(!t.said.includes('Write it?'));
  }],
  ['"Dr. A.P.J. Abdul Kalam" in an essay is not a wake word', async () => {
    assert.equal(splitAtWake('Dr. A.P.J. Abdul Kalam was a scientist'), null);
    assert.equal(splitAtWake('He wrote about Abdul Kalam undo'), null);
    const t = rig();
    await t.dict.onFinal('Dr. A.P.J. Abdul Kalam was a scientist', 0.9, alts('Dr. A.P.J. Abdul Kalam was a scientist'));
    await wait(30);
    assert.equal(t.commands.length, 0);
    assert.equal(t.lines()[0].text, 'Dr. A.P.J. Abdul Kalam was a scientist');
  }],
  ['"column" and "calm" inside a sentence are ordinary words', async () => {
    assert.equal(splitAtWake('the second column shows the next question'), null);
    assert.equal(splitAtWake('stay calm and undo the mistake'), null);
  }],
  ['wake word at the start with no command: asks as before ("Puriyala")', async () => {
    const t = rig();
    await t.dict.onFinal('Kalam was a great teacher', 0.9, alts('Kalam was a great teacher'));
    assert.deepEqual(t.commands.map((c) => c.intent), ['UNKNOWN']);
  }],
  ['a long tail after a mid-sentence "Kalam" is not a command', () => {
    assert.equal(decide('yesterday I read that Kalam undo the long list of things the teacher said about plants and animals'), 'unmatched');
  }],

  // ---------------- P3 follow-up window and Space ----------------
  ['follow-up window: a short command works without "Kalam"', async () => {
    const t = rig({}, { commandWindowOpen: () => true });
    await t.dict.onFinal('undo', 0.9, alts('undo'));
    await t.dict.onFinal('next question', 0.9, alts('next question'));
    assert.deepEqual(t.commands.map((c) => c.intent), ['UNDO', 'NEXT_Q']);
  }],
  ['follow-up window never accepts delete or submit without "Kalam", and ignores long sentences', async () => {
    const t = rig({}, { commandWindowOpen: () => true });
    await t.dict.onFinal('delete', 0.9, alts('delete'));
    await t.dict.onFinal('submit', 0.9, alts('submit'));
    await t.dict.onFinal('the next question is about plants', 0.9, alts('the next question is about plants'));
    await wait(30);
    assert.equal(t.commands.length, 0);
    assert.equal(t.lines().length, 1); // the three were buffered and saved as one line of dictation
  }],
  ['without the window, "undo" is just dictation', async () => {
    const t = rig({}, { commandWindowOpen: () => false });
    await t.dict.onFinal('undo', 0.9, alts('undo'));
    await wait(30);
    assert.equal(t.commands.length, 0);
    assert.equal(t.lines().length, 1);
  }],
  ['Space held: the utterance is a command without "Kalam"', async () => {
    const t = rig();
    await t.dict.onFinal('read question to', 0.9, alts('read question to'), { forceCommand: true });
    await t.dict.onFinal('delete whole answer', 0.9, [], { forceCommand: true });
    assert.deepEqual(t.commands, [{ intent: 'READ_QUESTION', n: 2 }, { intent: 'DELETE_ANSWER' }]);
  }],

  // ---------------- P1.2 delete whole answer / last N lines ----------------
  ['parse: delete whole answer and last N lines', () => {
    assert.deepEqual(parseCommand('delete whole answer'), { intent: 'DELETE_ANSWER' });
    assert.deepEqual(parseCommand('delete last 3 lines'), { intent: 'DELETE_LINES', n: 3 });
    assert.deepEqual(parseCommand('kadaisi rendu vari delete'), { intent: 'DELETE_LINES', n: 2 });
    assert.deepEqual(parseCommand('delete last nine lines'), { intent: 'DELETE_LINES', n: 9 });
    assert.deepEqual(parseCommand('delete the last line'), { intent: 'DELETE_LINE', last: true }); // one line stays the old command
    assert.deepEqual(parseCommand('delete this line'), { intent: 'DELETE_LINE' });
  }],
  ['delete whole answer is ONE undo step', () => {
    const exam = createExam({ name: 'T', medium: 'en', minutes: 10, paper });
    ['one', 'two', 'three', 'four'].forEach((t) => addLine(exam, t));
    const before = undoDepth();
    const removed = deleteAnswerLines(exam);
    assert.equal(removed.length, 4);
    assert.equal(answer(exam).lines.length, 0);
    assert.equal(undoDepth(), before + 1);
    assert.equal(undo(exam), 'delete answer');
    assert.deepEqual(answer(exam).lines.map((l) => l.text), ['one', 'two', 'three', 'four']);
  }],
  ['delete last N lines is ONE undo step and leaves the earlier lines', () => {
    const exam = createExam({ name: 'T', medium: 'en', minutes: 10, paper });
    ['one', 'two', 'three', 'four', 'five'].forEach((t) => addLine(exam, t));
    const before = undoDepth();
    assert.equal(deleteLastLines(exam, 3).length, 3);
    assert.deepEqual(answer(exam).lines.map((l) => l.text), ['one', 'two']);
    assert.equal(answer(exam).cursor, 1);
    assert.equal(undoDepth(), before + 1);
    undo(exam);
    assert.equal(answer(exam).lines.length, 5);
  }],
  ['delete last N lines refuses when the answer has fewer lines (and changes nothing)', () => {
    const exam = createExam({ name: 'T', medium: 'en', minutes: 10, paper });
    addLine(exam, 'one');
    const before = undoDepth();
    assert.equal(deleteLastLines(exam, 3), null);
    assert.equal(answer(exam).lines.length, 1);
    assert.equal(undoDepth(), before);
  }],
  ['history outcomes deleted_answer and deleted_lines are counted and summarised', () => {
    const exam = createExam({ name: 'T', medium: 'en', minutes: 10, paper });
    addHistory(exam, { line: 0, heard: 'a / b', outcome: 'deleted_answer', count: 2 });
    addHistory(exam, { line: 1, heard: 'c / d', outcome: 'deleted_lines', count: 2 });
    const c = countOutcomes(exam.history);
    assert.equal(c.deletedAnswer, 1);
    assert.equal(c.deletedLines, 1);
    assert.match(summaryText(summarize(exam)), /1 whole answer cleared/);
  }],
  ['confirmation prompts for the two deletions say what will go', () => {
    assert.equal(P.deleteAnswerConfirm(2, 4).en, 'Delete the whole answer to question 2, 4 lines?');
    assert.match(P.deleteAnswerConfirm(2, 4).roman, /^Kelvi rendu badhil muzhusum, naalu vari\. Delete pannalaamaa\?$/);
    assert.equal(P.deleteLinesConfirm(2, 3).en, 'Delete the last 3 lines of question 2?');
  }],

  // ---------------- P1.1 layered help ----------------
  ['help speaks at most 4 commands, with 600 ms between them, then how to hear more', async () => {
    const said = [];
    const gaps = [];
    const h = createHelp({ say: async (p) => { said.push(p.en); return { cancelled: false }; }, sleep: async (ms) => { gaps.push(ms); } });
    assert.equal(await h.speak(), true);
    assert.equal(said.length, 5); // 4 commands + the closing line
    assert.deepEqual(said.slice(0, 4), ['Kalam, read question two.', 'Kalam, read my answer.', 'Kalam, undo.', 'Kalam, submit.']);
    assert.equal(said[4], "Say 'Kalam, help' again for more.");
    assert.deepEqual(gaps, [600, 600, 600, 600]);
  }],
  ['the closing line is the one the testers asked for, in all three languages', () => {
    assert.equal(P.helpMore().roman, "Innum commands venumna, 'Kalam, help' marubadiyum sollunga.");
    assert.equal(P.helpMore().en, "Say 'Kalam, help' again for more.");
    assert.match(P.helpMore().ta, /கலாம், உதவி/);
  }],
  ['saying help again moves through every layer (editing, navigation, spelling, paper, review, writing tools), then starts over', async () => {
    const said = [];
    const h = createHelp({ say: async (p) => { said.push(p.en); return { cancelled: false }; }, sleep: async () => {} });
    const firsts = [];
    for (let i = 0; i < HELP_GROUP_COUNT + 1; i++) { said.length = 0; await h.speak(); firsts.push(said[0]); }
    assert.deepEqual(firsts, ['Kalam, read question two.', 'Kalam, read this line.', 'Kalam, next question.', 'Kalam, spell.', 'Kalam, question 34.', 'Kalam, review.', 'Kalam, formula.', 'Kalam, read question two.']);
  }],
  ['every layer has at most 4 commands and fits in about 12 seconds (Tamil, romanised and English)', () => {
    for (let g = 0; g < HELP_GROUP_COUNT; g++) {
      assert.ok(P.helpGroup(g).length <= 4, `group ${g}`);
      for (const lang of ['ta', 'roman', 'en']) assert.ok(helpSeconds(g, lang) <= 12.5, `group ${g} ${lang}: ${helpSeconds(g, lang).toFixed(1)} s`);
    }
  }],
  ['the editing layer teaches delete whole answer', () => {
    assert.ok(P.helpGroup(1).some((p) => p.en === 'Kalam, delete whole answer.'));
  }],
  ['topic help jumps to that layer', async () => {
    const said = [];
    const h = createHelp({ say: async (p) => { said.push(p.en); return { cancelled: false }; }, sleep: async () => {} });
    await h.speak('edit');
    assert.equal(said[0], 'Kalam, read this line.');
    said.length = 0;
    await h.speak('spell');
    assert.equal(said[0], 'Kalam, spell.');
    said.length = 0;
    await h.speak('nav');
    assert.equal(said[0], 'Kalam, next question.');
  }],
  ['topic help is recognised: help delete / delete help / spelling help / time help', () => {
    assert.deepEqual(parseCommand('help delete'), { intent: 'HELP', topic: 'edit' });
    assert.deepEqual(parseCommand('delete help'), { intent: 'HELP', topic: 'edit' });
    assert.deepEqual(parseCommand('spelling help'), { intent: 'HELP', topic: 'spell' });
    assert.deepEqual(parseCommand('time help'), { intent: 'HELP', topic: 'nav' });
    assert.deepEqual(parseCommand('help'), { intent: 'HELP' });
    assert.deepEqual(parseCommand('udhavi'), { intent: 'HELP' });
  }],
  ['student speech stops help (barge-in): nothing more is said', async () => {
    const said = [];
    let h;
    h = createHelp({
      say: async (p) => { said.push(p.en); if (said.length === 2) h.cancel(); return { cancelled: false }; },
      sleep: async () => {},
    });
    assert.equal(await h.speak(), false);
    assert.equal(said.length, 2);
  }],
  ['a cancelled utterance also stops help', async () => {
    const said = [];
    const h = createHelp({ say: async (p) => { said.push(p.en); return { cancelled: said.length === 1 }; }, sleep: async () => {} });
    assert.equal(await h.speak(), false);
    assert.equal(said.length, 1);
  }],
  ['help while waiting for yes/no only says "Aam, illai, sollunga" and keeps the question open', async () => {
    const t = rig();
    const answerP = t.dict.ask(P.deleteConfirm('Some line'), 'destructive');
    await wait(1);
    await t.dict.onFinal('Kalam, help', 0.9, alts('Kalam, help'));
    assert.equal(t.said[t.said.length - 1], 'Say yes or no.');
    assert.equal(P.sayYesNo().roman, 'Aam, illai, sollunga.');
    assert.equal(t.dict.isAsking, true);
    assert.equal(t.commands.length, 0);
    await t.dict.onFinal('yes', 0.9);
    assert.equal((await answerP).answer, 'yes');
  }],
  ['help in spelling mode only gives spelling instructions', async () => {
    const t = rig();
    t.dict.startSpelling({});
    await wait(1);
    await t.dict.onFinal('Kalam, help', 0.9, alts('Kalam, help'));
    assert.equal(t.said[t.said.length - 1], "Say letters. Say 'Kalam, done' to finish. 'Kalam, undo' removes a letter.");
    assert.equal(t.commands.length, 0);
    assert.equal(t.dict.isSpelling, true);
  }],

  // ---------------- P1.3 shorter replies ----------------
  ['low-confidence read-back is just the sentence and a short question', () => {
    assert.equal(P.verifyLine('Plants make food').en, 'Plants make food. Correct?');
    assert.equal(P.verifyLine('Plants make food').roman, 'Plants make food. Sari-aa?');
  }],
  ['glossary check is just the term', () => {
    assert.equal(P.confirmWord('chlorophyll').en, 'chlorophyll?');
    assert.equal(P.confirmWord('chlorophyll').roman, 'chlorophyll-aa?');
  }],
  ['command acknowledgements are one to three words', () => {
    for (const [k, a] of [['deleted', []], ['undone', []], ['deletedAnswer', []], ['newPoint', []], ['keptWord', []], ['cancelled', []], ['resumed', []], ['paused', []]]) {
      for (const lang of ['en', 'roman', 'ta']) assert.ok(words(P[k](...a)[lang]) <= 3, `${k} ${lang}: ${P[k](...a)[lang]}`);
    }
    assert.equal(P.deleted().roman, 'Delete aachu.');
    assert.equal(P.deleted().en, 'Deleted.');
  }],
  ['everyday prompts are 8 words or fewer (reading questions and answers excepted)', () => {
    const short = { sayYesNo: [], verifyRetry: [], noisy: [], notUnderstood: [], nothingToUndo: [], noLine: [], continueExam: [], spellPrompt: [], spellEmpty: [],
      notSpelling: [], spellingOnly: [], stillWriting: [], micFail: [], leftScreen: [], timeUp: [], submitted: [], shouldWrite: [], submitReview: [],
      allAnswered: [], timeLeft: [5], warn: [5], notEnoughLines: [2], deletedLines: [3], noSuchQ: [], firstQ: [], lastQ: [], rateSlow: [], rateFast: [],
      confirmWord: ['chlorophyll'], verifyAlt: ['plants make food'], replaceConfirm: ['starch', 'glucose'], replaceNotFound: ['starch'] };
    for (const [k, a] of Object.entries(short)) assert.ok(words(P[k](...a).en) <= 8, `${k}: ${P[k](...a).en}`);
  }],
  ['the spelling option is explained once: first term check long, later ones short', async () => {
    const t = rig();
    await t.dict.onFinal('the chlorofill absorbs light', 0.9, alts('the chlorofill absorbs light'));
    await wait(30);
    assert.equal(t.said[0], 'chlorophyll? Say yes. Or say no, then spell it.');
    await t.dict.onFinal('no', 0.9);
    await wait(10);
    assert.equal(t.said[1], "Spell it letter by letter. Then say 'Kalam, done'."); // first spelling: how it works
    await t.dict.onFinal('c h l o r o p h y l l', 0.9);
    t.dict.onFinal('Kalam, done', 0.9); // not awaited: it resolves only when the read-back question is answered
    await wait(10);
    await t.dict.onFinal('yes', 0.9);
    await wait(20);
    assert.equal(t.lines()[0].text, 'The chlorophyll absorbs light');
    // second flagged word later in the exam
    await t.dict.onFinal('the chlorofill is green', 0.9, alts('the chlorofill is green'));
    await wait(30);
    const q = t.said.filter((s) => s.startsWith('chlorophyll?'));
    assert.equal(q[0], 'chlorophyll? Say yes. Or say no, then spell it.');
    assert.equal(q[q.length - 1], 'chlorophyll?');
    await t.dict.onFinal('no', 0.9);
    await wait(10);
    assert.equal(t.said[t.said.length - 1], 'Spell it.');
  }],

  // ---------------- confirmation levels and pause ----------------
  ['confirmation levels: Fewer 0.5, Normal 0.75, Careful = every sentence; default Normal', () => {
    const mk = (confirm) => createExam({ name: 'T', medium: 'en', minutes: 10, paper, confirmLevel: confirm });
    assert.equal(lowConfThreshold(mk('fewer')), 0.5);
    assert.equal(lowConfThreshold(mk('normal')), 0.75);
    assert.equal(confirmLevel(mk('careful')), 'careful');
    assert.equal(confirmLevel(createExam({ name: 'T', medium: 'en', minutes: 10, paper })), 'normal');
    assert.equal(confirmLevel({ verifyAll: true }), 'careful'); // exams saved before this setting existed
    assert.equal(confirmLevel({}), 'normal');
  }],
  ['Normal reads back a 0.6 sentence; Fewer does not', async () => {
    const normal = rig({ confirmLevel: 'normal' });
    await normal.dict.onFinal('plants make food', 0.6, alts('plants make food'));
    await wait(20);
    assert.equal(normal.dict.isAsking, true);
    const fewer = rig({ confirmLevel: 'fewer' });
    await fewer.dict.onFinal('plants make food', 0.6, alts('plants make food'));
    await wait(20);
    assert.equal(fewer.dict.isAsking, false);
    assert.equal(fewer.lines()[0].lowConf, false);
  }],
  ['Fewer still reads back a very unsure (0.45) sentence', async () => {
    const t = rig({ confirmLevel: 'fewer' });
    await t.dict.onFinal('plants make food', 0.45, alts('plants make food'));
    await wait(20);
    assert.equal(t.dict.isAsking, true);
  }],
  ['Careful reads back a confident sentence', async () => {
    const t = rig({ confirmLevel: 'careful' });
    await t.dict.onFinal('plants make food', 0.97, alts('plants make food'));
    await wait(20);
    assert.equal(t.dict.isAsking, true);
    assert.equal(t.lines()[0].lowConf, false); // confident, so not flagged as uncertain; it is just being checked
  }],
  ['pause before saving a line: 2, 3 or 4 seconds (default 2) and the dictation uses the exam setting', async () => {
    const mk = (pauseMs) => createExam({ name: 'T', medium: 'en', minutes: 10, paper, pauseMs });
    assert.equal(mk(undefined).pauseMs, 2000);
    assert.equal(mk(3000).pauseMs, 3000);
    assert.equal(mk(4000).pauseMs, 4000);
    assert.equal(mk(7777).pauseMs, 2000);
    const exam = createExam({ name: 'T', medium: 'en', minutes: 10, paper });
    exam.pauseMs = 60;
    const dict = createDictation({ exam: () => exam, glossaryIndex: [], recognizer: { setLang() {} }, say: async () => ({}), log() {}, changed() {}, render() {},
      runCommand: async () => {}, medium: () => 'en', isPaused: () => false });
    await dict.onFinal('plants make food', 0.9, []);
    await wait(25);
    assert.equal(answer(exam).lines.length, 0, 'still waiting');
    await wait(80);
    assert.equal(answer(exam).lines.length, 1, 'saved after the pause');
  }],
  ['an exam saved before these settings existed still loads with defaults', () => {
    const old = { verifyAll: false };
    assert.equal(lowConfThreshold(old), 0.75);
  }],
];
