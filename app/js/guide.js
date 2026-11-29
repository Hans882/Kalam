// guide.js — the spoken start of Kalam: choose the language by voice, hear how to use it, practise, then begin.
// Everything is spoken and everything can be answered by voice or by one key, so a student who cannot see the
// screen can get from "page loaded" to "exam started" alone. Nothing here is timed or saved.
//
// This module has no DOM and no browser API: speech, sounds and the language switch are injected, so the whole
// flow is tested in Node (tests/guide.test.js). main.js wires it to the real recogniser and speaker.
import { interpretUtterance, parseYesNo, tokens } from './commands.js';
import { P, G } from './prompts.js';

const TAMIL_WORDS = ['tamil', 'thamizh', 'tamizh', 'thamil', 'தமிழ்', 'தமிழ'];
const ENGLISH_WORDS = ['english', 'inglish', 'ஆங்கில', 'இங்கிலீஷ்', 'இங்கிலிஷ்', 'இங்லீஷ்'];
const SAMPLE_LINE = 'Plants make food using sunlight.';

const cap = (s) => s.replace(/^([a-z])/, (m) => m.toUpperCase());
const wordCount = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

/**
 * deps: say(prompt) -> Promise<{cancelled}>, stopSpeaking(), setMedium(m) -> Promise<m>, onRate(dir) -> boolean (changed),
 *       sound { beep, saved, success }, log(msg), interpret, yesNo,
 *       timings (tests make them short): stepMs, langMs, gapMs, sleep
 */
export function createGuide(deps) {
  const {
    say, stopSpeaking = () => {}, setMedium = async (m) => m, onRate = () => true, sound = {}, log = () => {},
    interpret = interpretUtterance, yesNo = parseYesNo,
    stepMs = 22000, langMs = 15000, gapMs = 450, sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  } = deps;
  const tone = (name) => { try { sound[name] && sound[name](); } catch { /* sounds are optional */ } };

  let waiter = null; // the one thing we are listening for right now
  let pendingSkip = false; // Enter pressed while Kalam was still speaking
  let pendingKey = null; // T / E / P / S pressed while Kalam was still speaking
  let skipAll = false; // Escape: leave the practice
  let cancelled = false;
  let lines = []; // the practice answer (never saved anywhere)

  // ---------- listening ----------
  function finish(value) {
    const w = waiter;
    if (!w) return;
    waiter = null;
    clearTimeout(w.timer);
    w.resolve(value);
  }

  /** Wait for match(event) to return something. Resolves that value, or 'timeout', 'skip' or 'cancel'. */
  function listen(match, ms, { skippable = false } = {}) {
    return new Promise((resolve) => {
      if (cancelled) return resolve('cancel');
      if (skippable && (pendingSkip || skipAll)) { pendingSkip = false; return resolve('skip'); }
      if (pendingKey) {
        const k = pendingKey;
        pendingKey = null;
        const v = match({ type: 'key', key: k });
        if (v !== undefined) return resolve(v);
      }
      waiter = { match, resolve, skippable, timer: Number.isFinite(ms) ? setTimeout(() => finish('timeout'), ms) : null };
    });
  }

  /** Say a prompt, then listen. Keys pressed during the prompt are kept for the listening that follows. */
  async function prompted(prompt, match, ms, opts) {
    pendingKey = null;
    pendingSkip = false;
    await say(prompt);
    return listen(match, ms, opts);
  }

  const candidates = (ev) => [ev.text, ...(ev.alternatives || []).map((a) => a && a.transcript)].filter(Boolean);
  const answerOf = (ev) => {
    for (const c of candidates(ev)) { const v = yesNo(c); if (v) return v; }
    return undefined;
  };

  /** What was said: a command (with the wake word, or because Space was held), or plain speech. */
  function parse(ev) {
    const r = interpret(ev.text, ev.alternatives, { forced: !!ev.forced });
    if (r.kind === 'command') return { kind: 'command', cmd: r.cmd, viaSpace: !!ev.forced };
    let noWakeCmd = null;
    if (!ev.forced) { // would it have been a command if Space had been held?
      const f = interpret(ev.text, ev.alternatives, { forced: true });
      if (f.kind === 'command') noWakeCmd = f.cmd;
    }
    return { kind: r.kind, noWakeCmd };
  }

  // ---------- language and offer ----------
  async function chooseLanguage(defaultMedium) {
    const match = (ev) => {
      if (ev.type === 'key') return ev.key === 't' ? 'ta' : ev.key === 'e' ? 'en' : undefined;
      for (const c of candidates(ev)) {
        const t = tokens(c);
        if (t.some((w) => TAMIL_WORDS.some((k) => w.startsWith(k)))) return 'ta';
        if (t.some((w) => ENGLISH_WORDS.some((k) => w.startsWith(k)))) return 'en';
      }
      return undefined;
    };
    for (let i = 0; i < 2 && !cancelled; i++) {
      const r = await prompted(i ? G.welcomeAgain() : G.welcome(), match, langMs);
      if (r === 'ta' || r === 'en') return r;
    }
    await say(G.langDefault(defaultMedium));
    return defaultMedium;
  }

  async function offerPractice() {
    const match = (ev) => {
      if (ev.type === 'key') return ev.key === 'p' ? 'practice' : ev.key === 's' ? 'start' : undefined;
      const a = answerOf(ev);
      return a === 'yes' ? 'practice' : a === 'no' ? 'start' : undefined;
    };
    for (let i = 0; i < 2 && !cancelled; i++) {
      const r = await prompted(G.offer(), match, langMs);
      if (r === 'practice' || r === 'start') return r;
      if (i === 0 && r === 'timeout') await say(G.noHear());
    }
    if (cancelled) return 'cancel';
    await say(G.startingPractice()); // nobody answered: practice is the safe choice (it is not timed)
    return 'practice';
  }

  async function askReady() {
    const match = (ev) => {
      if (ev.type === 'key') return ev.key === 's' ? 'start' : ev.key === 'p' ? 'practice' : undefined;
      const a = answerOf(ev);
      return a === 'yes' ? 'start' : a === 'no' ? 'practice' : undefined;
    };
    for (let n = 0; !cancelled; n++) {
      // never start the exam clock without an answer: after three repeats just keep waiting
      const r = await prompted(G.ready(), match, n < 3 ? langMs : Infinity);
      if (r === 'start' || r === 'practice') return r;
      if (r === 'cancel') break;
    }
    return 'cancel';
  }

  // ---------- the explanation ----------
  async function intro() {
    pendingSkip = false;
    for (const line of G.intro()) {
      if (cancelled || pendingSkip || skipAll) break;
      const r = await say(line);
      if (pendingSkip || (r && r.cancelled)) break; // Enter, or the student spoke over it
      await sleep(gapMs);
    }
    pendingSkip = false;
  }

  // ---------- practice steps ----------
  /** Run one step: say it, wait for the right thing, help when it does not come, move on after a few tries. */
  async function runStep(step) {
    let attempts = 0;
    let speakPrompt = true;
    const match = (ev) => {
      const p = ev.type === 'speech' ? parse(ev) : null;
      if (p && p.kind === 'command' && p.cmd.intent === 'NEXT_Q') return 'skip'; // "Kalam, skip" / "Kalam, next"
      if (p && p.kind === 'command' && p.cmd.intent === 'HELP') return 'repeat';
      return step.match(ev, p);
    };
    for (;;) {
      if (cancelled) return 'cancel';
      if (skipAll) return 'skip';
      const r = speakPrompt
        ? await prompted(step.prompt(), match, stepMs, { skippable: true })
        : await listen(match, stepMs, { skippable: true });
      speakPrompt = true;
      if (r === 'cancel') return 'cancel';
      if (r === 'skip') { if (!skipAll) await say(G.skipStep()); return 'skip'; }
      if (r === 'repeat') continue;
      if (r === 'timeout') {
        if (++attempts >= 2) { await say(G.skipStep()); return 'skip'; }
        await say(G.noHear());
        continue;
      }
      if (r && r.hint) {
        if (++attempts >= 3) { await say(G.skipStep()); return 'skip'; }
        await say(r.hint());
        speakPrompt = false;
        continue;
      }
      if (step.beep) tone('beep');
      await step.done(r.ok);
      return 'ok';
    }
  }

  const readLines = async () => {
    if (!lines.length) return say(P.noLine());
    for (let i = 0; i < lines.length; i++) {
      const r = await say(P.lineItem(i + 1, lines[i]));
      if (r && r.cancelled) break;
    }
    return null;
  };

  /** A step that waits for one command. `intent` may be a list. A command said without "Kalam" gets a gentle hint. */
  const commandStep = (prompt, intents, done, { needSpace = false, beep = true } = {}) => ({
    prompt,
    beep,
    match: (ev, p) => {
      if (ev.type !== 'speech') return undefined;
      const want = (c) => c && intents.includes(c.intent);
      if (p.kind === 'command' && want(p.cmd)) {
        if (needSpace && !p.viaSpace) return { hint: G.s3hint }; // it worked, but the step is about the Space bar
        return { ok: p.cmd };
      }
      if (want(p.noWakeCmd)) return { hint: needSpace ? G.s3hint : G.sayKalam };
      return undefined;
    },
    done,
  });

  function buildSteps({ questions, minutes }) {
    return [
      { // 1: speaking writes
        prompt: G.s1,
        match: (ev, p) => (ev.type === 'speech' && p.kind === 'dictation' && wordCount(ev.text) >= 2 ? { ok: ev.text.trim() } : undefined),
        done: async (text) => { lines.push(cap(text)); tone('saved'); await say(G.s1ok(cap(text))); },
      },
      commandStep(G.s2, ['READ_ANSWER'], async () => { await readLines(); await say(G.s2ok()); }),
      commandStep(G.s3, ['READ_ANSWER'], async () => { await readLines(); await say(G.s3ok()); }, { needSpace: true }),
      { // 4: yes / no
        prompt: G.s4,
        match: (ev) => (ev.type === 'speech' && answerOf(ev) ? { ok: answerOf(ev) } : undefined),
        done: async () => { await say(G.s4ok()); },
      },
      commandStep(G.s5, ['DELETE_LINE'], async () => {
        if (!lines.length) lines.push(SAMPLE_LINE);
        const text = lines[lines.length - 1];
        const r = await prompted(P.deleteConfirm(text), (ev) => (ev.type === 'speech' ? answerOf(ev) : undefined), stepMs);
        if (r === 'cancel') return;
        if (r !== 'yes') { await say(P.cancelled()); return; }
        const removed = lines.pop();
        await say(P.deleted());
        await runStep(commandStep(G.s5undo, ['UNDO'], async () => {
          lines.push(removed);
          await say(P.undone());
          await say(G.s5back());
        }));
        if (lines[lines.length - 1] !== removed) lines.push(removed); // skipped the undo step: keep the practice answer whole
      }),
      commandStep(G.s6, ['FASTER', 'SLOWER'], async (cmd) => {
        const dir = cmd.intent === 'FASTER' ? 1 : -1;
        const changed = await onRate(dir);
        await say(changed ? (dir > 0 ? P.rateFast() : P.rateSlow()) : (dir > 0 ? P.rateFastest() : P.rateSlowest()));
      }),
      commandStep(G.s7, ['WHERE_AM_I'], async () => {
        await say(P.whereAmI(1, questions, lines.length, minutes));
      }),
    ];
  }

  // ---------- the whole flow ----------
  /**
   * Resolves { start: true, medium } when the student is ready for the exam, { start: false } if cancelled.
   * opts: medium (the setup screen's choice, used if no language is heard), questions, minutes.
   */
  async function run({ medium: defaultMedium = 'ta', questions = 5, minutes = 30 } = {}) {
    cancelled = false;
    skipAll = false;
    pendingSkip = false;
    pendingKey = null;
    const lang = await chooseLanguage(defaultMedium);
    if (cancelled) return { start: false };
    const medium = (await setMedium(lang)) || lang;
    log(`Guide: language ${medium}`);
    let want = await offerPractice();
    while (want === 'practice' && !cancelled) {
      lines = [];
      skipAll = false;
      log('Guide: practice');
      await intro();
      for (const step of buildSteps({ questions, minutes })) {
        if (cancelled || skipAll) break;
        await runStep(step);
        if (step.prompt === G.s1 && !lines.length) lines.push(SAMPLE_LINE); // step 1 skipped: later steps still have a line
      }
      skipAll = false;
      tone('success');
      want = await askReady();
    }
    if (cancelled || want === 'cancel') return { start: false, medium };
    log('Guide: starting the exam');
    await say(G.starting());
    return { start: true, medium };
  }

  return {
    run,
    /** A final transcript from the recogniser (forced = Space was held, so the whole thing is a command). */
    feed({ text, alternatives = [], forced = false }) {
      if (!waiter || cancelled) return;
      const ev = { type: 'speech', text: text || '', alternatives, forced };
      if (!ev.text.trim()) return;
      const v = waiter.match(ev);
      if (v !== undefined) finish(v);
    },
    /** t / e / p / s / Enter / Escape. Enter skips what Kalam is saying or the current step; Escape leaves the practice. */
    key(k) {
      if (cancelled) return;
      if (waiter) {
        const v = waiter.match({ type: 'key', key: k });
        if (v !== undefined) return finish(v);
        if ((k === 'Enter' || k === 'Escape') && waiter.skippable) { if (k === 'Escape') skipAll = true; return finish('skip'); }
        return undefined;
      }
      if (k === 'Enter') { pendingSkip = true; stopSpeaking(); } else if (k === 'Escape') { skipAll = true; pendingSkip = true; stopSpeaking(); } else { pendingKey = k; stopSpeaking(); }
      return undefined;
    },
    cancel() { cancelled = true; finish('cancel'); stopSpeaking(); },
    get active() { return !cancelled; },
  };
}
