// v7: first-time yes/no explanation, "where am I", remembered speed, and the spoken start + practice (guide.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDictation } from '../app/js/dictation.js';
import { createExam, answer } from '../app/js/state.js';
import { createGuide } from '../app/js/guide.js';
import { interpretUtterance } from '../app/js/commands.js';
import { P, G, helpSeconds, HELP_GROUP_COUNT } from '../app/js/prompts.js';
import { stepRate, loadRate, saveRate, RATES, DEFAULT_RATE } from '../app/js/rate.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const paper = { subject: 'Science', questions: [{}, {}] };
const alts = (...t) => t.map((transcript) => ({ transcript, confidence: 0.5 }));

// ---------- dictation rig ----------
function rig() {
  const exam = createExam({ name: 'T', medium: 'en', minutes: 10, paper });
  const said = [];
  const dict = createDictation({
    exam: () => exam, glossaryIndex: [], recognizer: { setLang() {} },
    say: (p) => { said.push(p.en); return Promise.resolve({ cancelled: false }); },
    log() {}, changed() {}, render() {}, runCommand: async () => {}, medium: () => 'en', isPaused: () => false,
    commitPauseMs: 5, answerTimeoutMs: 400,
  });
  return { exam, dict, said, lines: () => answer(exam).lines };
}

// ---------- guide rig ----------
function guideRig(over = {}) {
  const said = [];
  const rates = [];
  const tones = [];
  const media = [];
  const guide = createGuide({
    // the prompt counts as said when it has FINISHED, which is when the student starts to answer
    say: async (p) => { await wait(1); said.push(p.en); return { cancelled: false }; },
    setMedium: async (m) => { media.push(m); return m; },
    onRate: (d) => { rates.push(d); return true; },
    sound: { beep: () => tones.push('beep'), saved: () => tones.push('saved'), success: () => tones.push('success') },
    stepMs: 90, langMs: 90, gapMs: 0, sleep: () => Promise.resolve(),
    ...over,
  });
  const spoke = (frag) => said.some((s) => s.includes(frag));
  const until = async (frag, ms = 1500) => {
    const t0 = Date.now();
    while (!spoke(frag)) { if (Date.now() - t0 > ms) throw new Error(`never said "${frag}". Said: ${said.join(' | ')}`); await wait(2); }
  };
  const say = (text, extra = {}) => guide.feed({ text, alternatives: [{ transcript: text }], ...extra });
  return { guide, said, rates, tones, media, until, say, spoke };
}

export const tests = [
  // ---- first-time yes/no ----
  ['the first yes/no question says how to answer; later ones are short', async () => {
    const t = rig();
    await t.dict.onFinal('plants make food', 0.5, alts('plants make food'));
    await wait(40);
    assert.ok(t.said.some((s) => s === 'plants make food. Correct? Say yes or no.' || s === 'Plants make food. Correct? Say yes or no.'), t.said.join(' | '));
    await t.dict.onFinal('yes', 0.9);
    await wait(10);
    await t.dict.onFinal('plants need water', 0.5, alts('plants need water'));
    await wait(40);
    assert.ok(t.said.some((s) => s === 'Plants need water. Correct?'), t.said.join(' | '));
    assert.equal(t.exam.told.yesNo, true);
  }],
  ['an exam saved by an older version (no told.yesNo) still gets the explanation once', async () => {
    const t = rig();
    delete t.exam.told.yesNo;
    await t.dict.onFinal('plants make food', 0.5, alts('plants make food'));
    await wait(40);
    assert.ok(t.said.some((s) => s.endsWith('Say yes or no.')), t.said.join(' | '));
  }],
  ['the retry after a silence repeats the full question, including how to answer', async () => {
    const t = rig();
    await t.dict.onFinal('plants make food', 0.5, alts('plants make food'));
    await wait(40);
    const before = t.said.filter((s) => s.endsWith('Say yes or no.')).length;
    await wait(500); // answerTimeoutMs 400 -> asked again
    assert.ok(t.said.filter((s) => s.endsWith('Say yes or no.')).length > before);
  }],
  ['withYesNo adds the instruction in all three speaking modes', () => {
    const p = P.verifyLine('x');
    for (const k of ['ta', 'roman', 'en']) assert.ok(p[k].length > 0);
    assert.ok(P.sayYesNo().en === 'Say yes or no.');
  }],

  // ---- where am I ----
  ['"Kalam, where am I?" is a command in English, Tamil and romanised Tamil', () => {
    for (const s of ['Kalam, where am I', 'Kalam where am I?', 'கலாம், நான் எங்க இருக்கேன்', 'Kalam, naan enga irukken', 'Kalam, status']) {
      const r = interpretUtterance(s);
      assert.equal(r.kind, 'command', s);
      assert.equal(r.cmd.intent, 'WHERE_AM_I', s);
    }
  }],
  ['"where am I" also works inside the follow-up window and with Space', () => {
    assert.equal(interpretUtterance('where am I', [], { windowed: true }).cmd?.intent, 'WHERE_AM_I');
    assert.equal(interpretUtterance('where am I', [], { forced: true }).cmd?.intent, 'WHERE_AM_I');
  }],
  ['"where am I" does not swallow ordinary dictation', () => {
    assert.equal(interpretUtterance('where do plants get their food').kind, 'dictation');
  }],
  ['whereAmI is one short sentence group in every mode, with counts and time', () => {
    const p = P.whereAmI(3, 5, 4, 12);
    assert.equal(p.en, 'Question 3 of 5. 4 lines written. 12 minutes left.');
    assert.ok(p.roman.includes('moonu') && p.ta.length > 10);
    assert.equal(P.whereAmI(1, 5, 0, 1).en, 'Question 1 of 5. Nothing written yet. 1 minute left.');
    assert.equal(P.whereAmI(1, 5, 1, 30).en, 'Question 1 of 5. 1 line written. 30 minutes left.');
  }],
  ['help layer "moving around" lists where-am-I and is still short enough to listen to', () => {
    assert.ok(P.helpGroup(2).some((g) => g.en.includes('where am I')));
    for (let g = 0; g < HELP_GROUP_COUNT; g++) assert.ok(helpSeconds(g, 'en') <= 12.5 && helpSeconds(g, 'roman') <= 12.5 && helpSeconds(g, 'ta') <= 12.5, `group ${g}`);
  }],

  // ---- speed ----
  ['faster/slower step through the speeds and stop at both ends', () => {
    assert.equal(stepRate(0.9, 1), 1.05);
    assert.equal(stepRate(0.9, -1), 0.75);
    assert.equal(stepRate(RATES.at(-1), 1), RATES.at(-1));
    assert.equal(stepRate(RATES[0], -1), RATES[0]);
    let r = DEFAULT_RATE;
    for (let i = 0; i < 20; i++) r = stepRate(r, 1);
    assert.equal(r, 1.8);
  }],
  ['the chosen speed is remembered, and bad saved values fall back to the default', () => {
    const mem = {};
    const storage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; } };
    assert.equal(loadRate(storage), DEFAULT_RATE);
    saveRate(storage, 1.4);
    assert.equal(loadRate(storage), 1.4);
    mem['kalam.rate'] = 'banana';
    assert.equal(loadRate(storage), DEFAULT_RATE);
    mem['kalam.rate'] = '99';
    assert.equal(loadRate(storage), DEFAULT_RATE);
    assert.equal(loadRate({ getItem() { throw new Error('blocked'); } }), DEFAULT_RATE);
    assert.doesNotThrow(() => saveRate({ setItem() { throw new Error('blocked'); } }, 1.2));
  }],

  // ---- spoken start: language ----
  ['say "Tamil": the language is set and practice is offered', async () => {
    const t = guideRig();
    const run = t.guide.run({ medium: 'en' });
    await t.until('Say Tamil, or say English');
    t.say('Tamil');
    await t.until('short practice first');
    assert.deepEqual(t.media, ['ta']);
    t.say('no');
    const res = await run;
    assert.deepEqual(res, { start: true, medium: 'ta' });
    assert.ok(t.spoke('Starting the exam'));
  }],
  ['press E: English, with the keyboard only', async () => {
    const t = guideRig();
    const run = t.guide.run({ medium: 'ta' });
    await t.until('Say Tamil, or say English');
    t.guide.key('e');
    await t.until('short practice first');
    assert.deepEqual(t.media, ['en']);
    t.guide.key('s');
    assert.deepEqual(await run, { start: true, medium: 'en' });
  }],
  ['a key pressed while Kalam is still speaking is not lost', async () => {
    const slow = guideRig({ say: async () => { await wait(40); return { cancelled: false }; } });
    const run = slow.guide.run({ medium: 'ta' });
    await wait(5);
    slow.guide.key('t'); // pressed during the welcome
    await wait(80);
    slow.guide.key('s');
    await wait(5);
    slow.guide.key('s');
    const res = await Promise.race([run, wait(900).then(() => 'hung')]);
    assert.notEqual(res, 'hung');
    assert.equal(res.medium, 'ta');
  }],
  ['Tamil words and ASR spellings are understood', async () => {
    for (const [said, want] of [['தமிழ்', 'ta'], ['English please', 'en'], ['ஆங்கிலம்', 'en'], ['thamizh', 'ta']]) {
      const t = guideRig();
      const run = t.guide.run({ medium: 'en' });
      await t.until('Say Tamil, or say English');
      t.say(said);
      await t.until('short practice first');
      assert.deepEqual(t.media, [want], said);
      t.guide.key('s');
      await run;
    }
  }],
  ['silence twice: the setup screen language is used and said out loud', async () => {
    const t = guideRig();
    const run = t.guide.run({ medium: 'ta' });
    await t.until('Using Tamil', 1500);
    await wait(10);
    assert.deepEqual(t.media, ['ta']);
    t.guide.key('s');
    assert.equal((await run).start, true);
  }],
  ['nobody answers the practice offer: practice starts (it is untimed), never the exam', async () => {
    const t = guideRig();
    const run = t.guide.run({ medium: 'en' });
    await t.until('Say Tamil, or say English');
    t.guide.key('e');
    await t.until('Let us practice', 2000);
    assert.ok(t.spoke('Here is how Kalam works'));
    t.guide.cancel();
    assert.equal((await run).start, false);
  }],

  // ---- spoken start: the explanation ----
  ['the explanation says: speak, Kalam + command, hold Space, yes/no, help', async () => {
    const t = guideRig();
    const run = t.guide.run({ medium: 'en' });
    await t.until('Say Tamil, or say English');
    t.guide.key('e');
    await t.until('short practice first');
    t.guide.key('p');
    await t.until('Nothing here is timed or saved');
    const text = t.said.join(' ');
    for (const frag of ['Speak your answer', 'say Kalam, then the command', 'hold the Space bar', 'do not need to say Kalam', 'say yes or no', 'Kalam, help']) {
      assert.ok(text.includes(frag), `missing: ${frag}`);
    }
    t.guide.cancel();
    await run;
  }],
  ['Enter skips the explanation', async () => {
    const said = [];
    const t2 = guideRig({ say: async (p) => { said.push(p.en); await wait(20); return { cancelled: false }; } });
    const run = t2.guide.run({ medium: 'en' });
    await wait(10);
    t2.guide.key('e');
    await wait(60);
    t2.guide.key('p');
    await wait(40);
    t2.guide.key('Enter'); // while the first line is being spoken
    await wait(200);
    assert.ok(said.some((s) => s.includes('Step one')), said.join(' | '));
    assert.ok(!said.some((s) => s.includes('Let us practice. Nothing here is timed')), 'the rest of the explanation was skipped');
    t2.guide.cancel();
    await run;
  }],

  // ---- practice steps ----
  ['the whole practice, step by step', async () => {
    const t = guideRig({ stepMs: 600, langMs: 600 });
    const run = t.guide.run({ medium: 'en', questions: 5, minutes: 30 });
    await t.until('Say Tamil, or say English');
    t.guide.key('e');
    await t.until('short practice first');
    t.say('yes');
    await t.until('Step one');
    t.say('Plants make food using sunlight');
    await t.until('Written: Plants make food using sunlight.');
    await t.until('Step two');
    t.say('Kalam, read my answer');
    await t.until('1. Plants make food using sunlight');
    await t.until('Good. That is a command.');
    await t.until('Step three');
    t.say('Kalam, read my answer'); // without Space: it works but the step is about Space
    await t.until('hold the Space bar while you speak');
    t.say('read my answer', { forced: true });
    await t.until('With Space you never need to say Kalam');
    await t.until('Step four');
    t.say('yes');
    await t.until('Step five');
    t.say('Kalam, delete this line');
    await t.until('Plants make food using sunlight. Delete?');
    t.say('yes');
    await t.until('Deleted.');
    await t.until('Now take it back');
    t.say('Kalam, undo');
    await t.until('Your line is back.');
    await t.until('Step six');
    t.say('Kalam, faster');
    await t.until('Reading faster.');
    assert.deepEqual(t.rates, [1]);
    await t.until('Step seven');
    t.say('Kalam, where am I?');
    await t.until('Question 1 of 5. 1 line written. 30 minutes left.');
    await t.until('Practice is finished');
    assert.ok(t.tones.includes('success'));
    t.say('yes');
    assert.deepEqual(await run, { start: true, medium: 'en' });
    assert.ok(t.tones.includes('saved') && t.tones.includes('beep'));
  }],
  ['"no" at the end practices again from the explanation', async () => {
    const t = guideRig({ stepMs: 600, langMs: 600 });
    const run = t.guide.run({ medium: 'en' });
    await t.until('Say Tamil, or say English');
    t.guide.key('e');
    await t.until('short practice first');
    t.guide.key('p');
    await t.until('Step one');
    t.guide.key('Escape'); // leave the practice
    await t.until('Practice is finished');
    t.say('no');
    await wait(30);
    await t.until('Here is how Kalam works');
    assert.equal(t.said.filter((s) => s.includes('Here is how Kalam works')).length, 2);
    t.guide.cancel();
    await run;
  }],
  ['saying a command without "Kalam" gets a hint, not a failure', async () => {
    const t = guideRig({ stepMs: 600, langMs: 600 });
    const run = t.guide.run({ medium: 'en' });
    await t.until('Say Tamil, or say English');
    t.guide.key('e');
    await t.until('short practice first');
    t.guide.key('p');
    await t.until('Step one');
    t.say('Plants make food');
    await t.until('Step two');
    t.say('read my answer');
    await t.until('Start with the word Kalam.');
    t.say('Kalam, read my answer');
    await t.until('Good. That is a command.');
    t.guide.cancel();
    await run;
  }],
  ['"Kalam, skip" and the Enter key move past a step', async () => {
    const t = guideRig({ stepMs: 600, langMs: 600 });
    const run = t.guide.run({ medium: 'en' });
    await t.until('Say Tamil, or say English');
    t.guide.key('e');
    await t.until('short practice first');
    t.guide.key('p');
    await t.until('Step one');
    t.say('Kalam, skip');
    await t.until('Step two');
    t.guide.key('Enter');
    await t.until('Step three');
    t.say('Kalam, help'); // help repeats the instruction
    await wait(30);
    assert.equal(t.said.filter((s) => s.includes('Step three')).length, 2);
    t.guide.cancel();
    await run;
  }],
  ['a step nobody answers is repeated once, then skipped', async () => {
    const t = guideRig({ stepMs: 40, langMs: 600 });
    const run = t.guide.run({ medium: 'en' });
    await t.until('Say Tamil, or say English');
    t.guide.key('e');
    await t.until('short practice first');
    t.guide.key('p');
    await t.until('Step two', 2000);
    assert.equal(t.said.filter((s) => s.includes('Step one')).length, 2);
    assert.ok(t.spoke('I did not hear you'));
    assert.ok(t.spoke('Let us move on'));
    t.guide.cancel();
    await run;
  }],
  ['skipping step one still leaves a practice line for the later steps', async () => {
    const t = guideRig({ stepMs: 600, langMs: 600 });
    const run = t.guide.run({ medium: 'en' });
    await t.until('Say Tamil, or say English');
    t.guide.key('e');
    await t.until('short practice first');
    t.guide.key('p');
    await t.until('Step one');
    t.guide.key('Enter');
    await t.until('Step two');
    t.say('Kalam, read my answer');
    await t.until('1. Plants make food using sunlight.');
    t.guide.cancel();
    await run;
  }],
  ['saying no to the practice delete leaves the line alone', async () => {
    const t = guideRig({ stepMs: 600, langMs: 600 });
    const run = t.guide.run({ medium: 'en' });
    await t.until('Say Tamil, or say English');
    t.guide.key('e');
    await t.until('short practice first');
    t.guide.key('p');
    for (const n of ['Step one', 'Step two', 'Step three', 'Step four']) { await t.until(n); t.guide.key('Enter'); }
    await t.until('Step five');
    t.say('Kalam, delete this line');
    await t.until('Delete?');
    t.say('no');
    await t.until('No change.');
    assert.ok(!t.spoke('Now take it back'));
    t.guide.cancel();
    await run;
  }],
  ['the exam never starts by itself: the ready question keeps waiting', async () => {
    const t = guideRig({ stepMs: 600, langMs: 40 });
    const run = t.guide.run({ medium: 'en' });
    await t.until('Say Tamil, or say English');
    t.guide.key('e');
    await t.until('short practice first');
    t.guide.key('p');
    await t.until('Step one');
    t.guide.key('Escape');
    await t.until('Practice is finished');
    await wait(400); // many langMs periods
    let settled = false;
    run.then(() => { settled = true; });
    await wait(20);
    assert.equal(settled, false, 'must not start on silence');
    t.say('yes');
    assert.equal((await run).start, true);
  }],
  ['cancel stops everything and does not start the exam', async () => {
    const t = guideRig();
    const run = t.guide.run({ medium: 'en' });
    await t.until('Say Tamil, or say English');
    t.guide.cancel();
    assert.equal((await run).start, false);
  }],
  ['every spoken guide prompt exists in Tamil, romanised Tamil and English and is not empty', () => {
    const all = [G.welcome(), G.welcomeAgain(), G.offer(), G.noHear(), G.skipStep(), G.startingPractice(), G.starting(), G.sayKalam(), ...G.intro(),
      G.s1(), G.s1ok('x'), G.s2(), G.s2ok(), G.s3(), G.s3hint(), G.s3ok(), G.s4(), G.s4ok(), G.s5(), G.s5undo(), G.s5back(), G.s6(), G.s7(), G.ready(),
      G.langDefault('ta'), G.langDefault('en'), P.whereAmI(1, 2, 3, 4), P.rateFastest(), P.rateSlowest()];
    for (const p of all) for (const k of ['ta', 'roman', 'en']) assert.ok(typeof p[k] === 'string' && p[k].trim().length > 2, JSON.stringify(p));
    assert.equal(G.intro().length, 7);
  }],
  ['the spoken explanation is short: under 40 seconds in every mode', () => {
    const words = (t) => t.split(/\s+/).filter(Boolean).length;
    for (const k of ['ta', 'roman', 'en']) {
      const secs = G.intro().reduce((n, p) => n + words(p[k]) / 2.8 + 0.45, 0);
      assert.ok(secs < 40, `${k}: ${secs.toFixed(1)} s`);
    }
  }],
];
