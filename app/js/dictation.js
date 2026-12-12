// dictation.js — sentence buffering, glossary flagging, yes/no confirmation, spelling mode.
// Writes exactly what was recognised: no translation, no grammar fixes, only the first letter of a line is capitalised.
import { interpretUtterance, parseYesNo, parseSpelling, isSpellingLike, tokens, normalize, isWakeOnly, parseReviewChoice } from './commands.js';
import { findHomophone, findNameCandidate } from './habits.js';
import { findFlags } from './glossary.js';
import { addLine, findLine, pushUndo, replaceWord, addHistory, currentLine, answer, deleteCurrentLine, lowConfThreshold, confirmLevel, lineEvent } from './state.js';
import { P, withYesNo } from './prompts.js';
import * as sounds from './sounds.js';

const COMMIT_PAUSE_MS = 2000;
const ANSWER_TIMEOUT_MS = 8000;
/** Default recogniser confidence below which a sentence is read back (the setup "Confirmations" level changes it). */
export const LOW_CONF = 0.75;
const round2 = (n) => Math.round((n || 0) * 100) / 100;

/**
 * ctx: { exam(), glossaryIndex, say(prompt) -> Promise, log(msg), changed(), render(),
 *        runCommand(cmd, raw), recognizer, medium(), isPaused(), commitPauseMs?, answerTimeoutMs?,
 *        heard?(entry), commandWindowOpen?(), closeCommandWindow?() }
 * (the two optional timings exist so tests do not have to wait 2 s / 8 s; the pause length otherwise comes from the exam)
 */
/** One-time explanations already given in this exam (older saved exams may lack the object). */
function toldOf(exam) {
  if (!exam) return null;
  const t = exam.told || (exam.told = {});
  for (const k of ['spellOption', 'spellHow', 'yesNo']) if (!(k in t)) t[k] = false;
  return t;
}

export function createDictation(ctx) {
  let buffer = [];
  let commitTimer = null;
  let pending = null; // active yes/no question
  let spelling = null; // active spelling session

  // ---------- yes / no ----------
  /** Ask a yes/no question. kind: 'destructive' | 'flag'. Resolves { answer: yes|no|timeout|cancel|spell, letters? }. */
  function ask(prompt, kind = 'destructive') {
    // The first yes/no question of an exam says how to answer ("Say yes or no."). A flagged-word question explains
    // its own options (confirmWordFirst), so it only marks this as told. The retry after a silence repeats the full prompt.
    const told = toldOf(ctx.exam());
    if (told && !told.yesNo) {
      told.yesNo = true;
      if (kind !== 'flag') prompt = withYesNo(prompt);
    }
    return new Promise((resolve) => {
      if (pending) finishAsk({ answer: 'cancel' });
      const p = { prompt, kind, resolve, tries: 0, timer: null };
      pending = p;
      ctx.render();
      ctx.say(prompt).then(() => { if (pending === p) arm(p); });
    });
  }
  function arm(p) {
    clearTimeout(p.timer);
    p.timer = setTimeout(async () => {
      if (pending !== p) return;
      if (ctx.isPaused()) return arm(p);
      if (p.tries === 0) {
        p.tries = 1;
        await ctx.say(p.prompt);
        if (pending === p) arm(p);
      } else finishAsk({ answer: 'timeout' });
    }, ctx.answerTimeoutMs ?? ANSWER_TIMEOUT_MS);
  }
  function finishAsk(result) {
    const p = pending;
    if (!p) return;
    clearTimeout(p.timer);
    pending = null;
    ctx.render();
    p.resolve(result);
  }
  async function answerInput(text, alts = []) {
    const cands = [text, ...alts.map((a) => a.transcript)];
    if (pending.kind === 'review') { // Review Room: keep / spell / delete / next / stop
      const choice = cands.map((c) => parseReviewChoice(c || '')).find(Boolean);
      if (choice) return finishAsk({ answer: choice });
    }
    // Yes/no (with its mis-hearing aliases) is only accepted while Kalam is actually waiting for it.
    const yn = cands.map((c) => parseYesNo(c || '')).find(Boolean);
    if (yn) return finishAsk({ answer: yn });
    const said = interpretUtterance(text, alts, { waiting: true });
    if (pending.kind === 'flag') {
      const own = said.kind === 'command' ? tokens(said.cmd.intent === 'SPELL' ? 'spell' : '') : [];
      if (own.length || (said.kind !== 'dictation' && tokens(text).some((t) => t.startsWith('spell') || t.startsWith('ஸ்பெல்')))) return finishAsk({ answer: 'spell' });
      if (said.kind === 'dictation' && isSpellingLike(text)) return finishAsk({ answer: 'spell', letters: parseSpelling(text) });
    }
    if (said.kind === 'command') {
      const p = pending;
      if (said.cmd.intent === 'HELP') { // while waiting for yes/no, help is only about yes/no
        ctx.heard && ctx.heard({ text, alts: alts.map((a) => a.transcript), decision: 'command:HELP (yes/no help)' });
        await ctx.say(P.sayYesNo());
        if (pending === p) arm(p);
        return;
      }
      ctx.heard && ctx.heard({ text, alts: alts.map((a) => a.transcript), decision: `command:${said.cmd.intent}` });
      finishAsk({ answer: 'cancel' });
      return ctx.runCommand(said.cmd, text);
    }
    const p = pending;
    await ctx.say(P.sayYesNo());
    if (pending === p) arm(p);
  }

  // ---------- dictation ----------
  const pauseMs = () => ctx.commitPauseMs ?? ctx.exam()?.pauseMs ?? COMMIT_PAUSE_MS;

  function onInterim() {
    if (buffer.length && !pending && !spelling) { clearTimeout(commitTimer); commitTimer = setTimeout(commit, pauseMs()); }
  }

  /**
   * Main entry for every final transcript. `alternatives` = [{ transcript, confidence }] from the recogniser, best first.
   * opts.forceCommand: the student held Space, so the whole utterance is a command.
   */
  async function onFinal(text, confidence, alternatives = [], opts = {}) {
    const heard = (decision) => ctx.heard && ctx.heard({ text, alts: alternatives.map((a) => a.transcript), confidence, decision });
    if (pending) return answerInput(text, alternatives);
    if (spelling) return spellInput(text, alternatives);
    const r = interpretUtterance(text, alternatives, { forced: !!opts.forceCommand, windowed: !opts.forceCommand && !!(ctx.commandWindowOpen && ctx.commandWindowOpen()) });
    if (r.kind === 'command') {
      heard(`command:${r.cmd.intent}${r.via ? ` (alternative ${r.via + 1})` : ''}${r.windowed ? ' (follow-up window)' : ''}`);
      if (r.pre) buffer.push({ text: r.pre, confidence, alts: [] }); // said before "Kalam": that part is still dictation
      flush();
      return ctx.runCommand(r.cmd, text);
    }
    if (r.kind === 'unmatched' && r.atStart && isWakeOnly(text) && ctx.armCommand) {
      // "Kalam" … pause … "read question one": Chrome often sends "Kalam" as its own result. Wait for the command.
      heard('wake word only');
      flush();
      return ctx.armCommand();
    }
    if (r.kind === 'unmatched' && r.atStart) {
      heard('no-match');
      flush();
      return ctx.runCommand({ intent: 'UNKNOWN' }, text);
    }
    // Formula mode: the next thing said is a formula (only after 'Kalam, formula'; never automatic)
    if (text.trim() && ctx.formulaInput && ctx.formulaInput(text, alternatives)) {
      heard('formula');
      return;
    }
    // A multiple-choice question takes only an option (letter or option text), confirmed first; never free text.
    if (text.trim() && ctx.answerMcq && ctx.answerMcq(text, alternatives)) {
      heard('mcq answer');
      return;
    }
    // Plain dictation. A "Kalam" in the middle that matched no command stays part of the sentence.
    if (!text.trim() || (confidence > 0 && confidence < 0.4)) {
      ctx.log(`Noise / low confidence (${confidence.toFixed(2)}): "${text}"`);
      heard('noise');
      return ctx.say(P.noisy());
    }
    heard(r.kind === 'unmatched' ? 'dictation (wake word inside, no command matched)' : 'dictation');
    ctx.closeCommandWindow && ctx.closeCommandWindow();
    buffer.push({ text: text.trim(), confidence, alts: alternatives });
    ctx.render();
    clearTimeout(commitTimer);
    commitTimer = setTimeout(commit, pauseMs());
  }

  /** Second-best recogniser transcript, only when the line is a single recognised phrase. */
  function pickAlternative(parts) {
    if (parts.length !== 1) return null;
    const { text, alts = [] } = parts[0];
    const same = normalize(text);
    const alt = alts.slice(1).map((a) => (a.transcript || '').trim()).find((t) => t && normalize(t) !== same);
    return alt || null;
  }

  /** Commit the buffer now without asking about flags (used before a command runs). */
  function flush() {
    if (buffer.length) commit({ askFlags: false });
  }

  function capitaliseFirst(s) {
    return s.replace(/^([a-z])/, (m) => m.toUpperCase());
  }

  /** Write text as a new line, flag glossary near-matches, then ask about each flag. */
  function commit({ askFlags = true, textOverride = null, confOverride = 0 } = {}) {
    clearTimeout(commitTimer);
    const parts = textOverride ? [{ text: textOverride, confidence: confOverride }] : buffer;
    buffer = [];
    if (!parts.length) return;
    const exam = ctx.exam();
    const text = capitaliseFirst(parts.map((p) => p.text).join(' '));
    const confs = parts.map((p) => p.confidence).filter((c) => c > 0);
    const minConf = confs.length ? Math.min(...confs) : 0; // 0 = the browser gave no confidence value
    const alt = textOverride ? null : pickAlternative(parts);
    // Scribe Check mode: the scribe writes the answer; what the student said is kept to compare with it.
    if (!textOverride && ctx.isScribeMode && ctx.isScribeMode()) {
      sounds.saved();
      ctx.onStudentSentence({ text, confidence: round2(minConf) });
      return;
    }
    pushUndo(exam, 'write line');
    const lowConf = minConf > 0 && minConf < lowConfThreshold(exam);
    const line = addLine(exam, text, { lowConf, confidence: round2(minConf) });
    // rough work is never checked: no glossary flags, no read-back, no questions
    line.flags = exam.inRough ? [] : findFlags(text, ctx.glossaryIndex).map((f) => ({ word: f.word, suggestion: f.suggestion, status: 'pending' }));
    if (line.flags.length) lineEvent(line, 'flagged', line.flags.map((f) => f.word).join(', '));
    if (line.lowConf) lineEvent(line, 'unsure');
    sounds.saved();
    ctx.log(`Saved line ${answer(exam).cursor + 1}: "${text}"${line.lowConf ? ` (low confidence ${line.confidence})` : ''}`);
    line.flags.forEach((f) => ctx.log(`Flagged: ${f.word} → ${f.suggestion}?`));
    ctx.changed();
    const lineNo = answer(exam).cursor + 1;
    if (!askFlags) {
      // A command interrupted: nothing was read back, so record what is still unverified.
      if (line.lowConf) addHistory(exam, { line: lineNo, heard: text, suggestion: '', outcome: 'unverified_low_confidence', confidence: line.confidence });
      line.flags.forEach((f) => addHistory(exam, { line: lineNo, heard: f.word, suggestion: f.suggestion, outcome: 'kept_unconfirmed' }));
      return;
    }
    if (exam.inRough) return;
    const readBack = confirmLevel(exam) === 'careful' || line.lowConf;
    processLine(line.id, readBack, alt);
  }

  /** Read back the sentence first (if uncertain), then ask about each flagged glossary word. */
  async function processLine(lineId, readBack, alt) {
    if (readBack && !(await verifyLine(lineId, alt))) return;
    await processFlags(lineId);
    await processHabits(lineId);
  }

  /**
   * What a trained scribe double-checks, at most one question per sentence: 'to' next to a number or unit may be the
   * number 2; in Careful mode any listed homophone, or an unknown name (offered for spelling once per exam).
   */
  async function processHabits(lineId) {
    if (pending || spelling) return;
    const exam = ctx.exam();
    const found = findLine(exam, lineId);
    if (!found || found.rough) return;
    const careful = confirmLevel(exam) === 'careful';
    const h = findHomophone(found.line.text, { careful });
    if (h) {
      found.line.homophone = { word: h.word, kind: h.kind, status: 'pending' };
      ctx.changed();
      const r = await ask(h.kind === 'number' ? P.homophoneNumber(h.number) : P.homophoneKeep(h.word), h.kind === 'number' ? 'destructive' : 'flag');
      const now = findLine(ctx.exam(), lineId);
      if (!now || !now.line.homophone) return;
      const hp = now.line.homophone;
      const lineNo = now.i + 1;
      if (r.answer === 'yes' && h.kind === 'number') {
        pushUndo(ctx.exam(), 'homophone');
        replaceWord(now.line, h.word, h.number);
        hp.status = 'resolved';
        now.line.corrected = true;
        lineEvent(now.line, 'replaced', `${h.word} -> ${h.number}`);
        addHistory(ctx.exam(), { line: lineNo, heard: h.word, suggestion: h.number, outcome: 'homophone_changed' });
        ctx.changed();
        return ctx.say(P.scribeChanged());
      }
      if (r.answer === 'yes' || (r.answer === 'no' && h.kind === 'number')) {
        hp.status = 'resolved';
        addHistory(ctx.exam(), { line: lineNo, heard: h.word, suggestion: '', outcome: 'homophone_kept' });
        return ctx.changed();
      }
      if (r.answer === 'no' || r.answer === 'spell') {
        const ok = await startSpelling({ lineId, word: h.word, suggestion: '', letters: r.letters || [] });
        const again = findLine(ctx.exam(), lineId);
        if (ok && again && again.line.homophone) { again.line.homophone.status = 'resolved'; ctx.changed(); }
        return;
      }
      addHistory(ctx.exam(), { line: lineNo, heard: h.word, suggestion: '', outcome: 'homophone_unresolved' });
      return ctx.changed(); // timeout: stays marked as needing a check
    }
    if (!careful) return;
    if (!exam.namesOffered) exam.namesOffered = [];
    const offered = new Set(exam.namesOffered);
    const isKnown = (w) => (ctx.glossaryIndex || []).some((f) => f.kind === 'term' && f.form === w.toLowerCase());
    const name = findNameCandidate(found.line.text, { isKnown, offered });
    if (!name) return;
    exam.namesOffered.push(name.toLowerCase());
    const r = await ask(P.nameSpell(name), 'destructive');
    if (r.answer === 'yes') await startSpelling({ lineId, word: name, suggestion: '' });
  }

  /**
   * Voice verification of a sentence the recogniser was unsure about (or every sentence in careful mode).
   * Resolves true if the line is still in the answer and should carry on to flag checks.
   */
  async function verifyLine(lineId, alt) {
    let found = findLine(ctx.exam(), lineId);
    if (!found) return false;
    const heard = found.line.text;
    const conf = found.line.confidence;
    const r = await ask(P.verifyLine(heard), 'verify');
    found = findLine(ctx.exam(), lineId);
    if (!found) return false;
    const exam = ctx.exam();
    const line = found.line;
    const lineNo = found.i + 1;
    if (r.answer === 'yes') {
      line.lowConf = false;
      line.verified = 'voice';
      addHistory(exam, { line: lineNo, heard, suggestion: '', outcome: 'verified', confidence: conf });
      ctx.log(`Verified by student: line ${lineNo}`);
      ctx.changed();
      return true;
    }
    if (r.answer === 'no') {
      if (alt) {
        const r2 = await ask(P.verifyAlt(alt), 'verify');
        const again = findLine(ctx.exam(), lineId);
        if (!again) return false;
        if (r2.answer === 'yes') {
          pushUndo(exam, 'use alternative');
          again.line.text = capitaliseFirst(alt);
          again.line.lowConf = false;
          again.line.verified = 'voice';
          again.line.flags = findFlags(again.line.text, ctx.glossaryIndex).map((f) => ({ word: f.word, suggestion: f.suggestion, status: 'pending' }));
          addHistory(exam, { line: again.i + 1, heard, suggestion: alt, outcome: 'alternative_chosen', confidence: conf });
          ctx.log(`Alternative chosen: "${alt}"`);
          ctx.changed();
          return true;
        }
        if (r2.answer === 'cancel') return false;
      }
      const now = findLine(ctx.exam(), lineId);
      if (!now) return false;
      pushUndo(exam, 'reject line');
      exam.q = now.q;
      answer(exam).cursor = now.i;
      deleteCurrentLine(exam);
      addHistory(exam, { line: now.i + 1, heard, suggestion: '', outcome: 'reheard', confidence: conf });
      ctx.log(`Rejected by student, asked to repeat: "${heard}"`);
      ctx.changed();
      await ctx.say(P.verifyRetry());
      return false;
    }
    // timeout (no answer) or a command interrupted the question: keep the words, record that nobody confirmed them
    addHistory(exam, { line: lineNo, heard, suggestion: '', outcome: 'unverified_low_confidence', confidence: conf });
    ctx.log(`Not verified: line ${lineNo}`);
    ctx.changed();
    if (r.answer === 'cancel') return false;
    await ctx.say(P.keptWord());
    return true;
  }

  async function processFlags(lineId) {
    for (;;) {
      const exam = ctx.exam();
      const found = findLine(exam, lineId);
      if (!found) return;
      const flag = found.line.flags.find((f) => f.status === 'pending');
      if (!flag) return;
      const lineNo = found.i + 1;
      // The spelling option is explained the first time only; after that the question is just the word.
      const told = toldOf(exam);
      const first = !told.spellOption;
      told.spellOption = true;
      const r = await ask(first ? P.confirmWordFirst(flag.suggestion) : P.confirmWord(flag.suggestion), 'flag');
      const now = findLine(ctx.exam(), lineId);
      const f = now && now.line.flags.find((x) => x.word === flag.word && x.status === 'pending');
      if (!f) return;
      if (r.answer === 'yes') {
        pushUndo(ctx.exam(), 'confirm word');
        replaceWord(now.line, f.word, f.suggestion);
        f.status = 'confirmed';
        lineEvent(now.line, 'confirmed', f.suggestion);
        addHistory(ctx.exam(), { line: lineNo, heard: f.word, suggestion: f.suggestion, outcome: 'confirmed' });
        ctx.log(`Confirmed: ${f.word} → ${f.suggestion}`);
        ctx.changed();
        await ctx.say(P.confirmedWord(f.suggestion));
      } else if (r.answer === 'no' || r.answer === 'spell') {
        const ok = await startSpelling({ lineId, word: f.word, suggestion: f.suggestion, letters: r.letters || [] });
        if (!ok) return;
      } else {
        f.status = 'kept';
        addHistory(ctx.exam(), { line: lineNo, heard: f.word, suggestion: f.suggestion, outcome: 'kept_unconfirmed' });
        ctx.log(`Kept unconfirmed: ${f.word}`);
        ctx.changed();
        if (r.answer === 'cancel') return; // a command interrupted; leave remaining flags marked
        await ctx.say(P.keptWord());
      }
    }
  }

  // ---------- spelling ----------
  /**
   * Spell a word. target: { lineId?, word?, suggestion?, letters? }.
   * With word: replaces that word in the line. Without: appends to the current line (or a new line).
   * Resolves true when a word was written, false if abandoned.
   */
  function startSpelling(target) {
    return new Promise((resolve) => {
      spelling = { ...target, letters: [...(target.letters || [])], resolve };
      ctx.recognizer.setLang('en-IN');
      ctx.log(`Spelling mode${target.word ? ` for "${target.word}"` : ''}`);
      ctx.render();
      const exam = ctx.exam();
      const told = toldOf(exam);
      ctx.say(told.spellHow ? P.spellPrompt() : P.spellStart()); // how it works is said once per exam
      told.spellHow = true;
    });
  }

  function endSpelling(result) {
    const s = spelling;
    spelling = null;
    ctx.recognizer.setLang(ctx.medium() === 'ta' ? 'ta-IN' : 'en-IN');
    ctx.render();
    if (s) s.resolve(result);
  }

  const spokenLetters = (letters) => letters.map((l) => (l === ' ' ? 'space' : l.toUpperCase())).join(', ');

  async function spellInput(text, alts = []) {
    const r = interpretUtterance(text, alts, { waiting: true });
    const toks = tokens(text);
    const bare = toks.length === 1 ? toks[0] : null; // a plain "done" or "undo" without "Kalam"
    const intent = r.kind === 'command' ? r.cmd.intent : bare === 'undo' ? 'UNDO' : ['done', 'finished'].includes(bare) ? 'SPELL_END' : null;
    if (r.kind !== 'dictation') ctx.heard && ctx.heard({ text, alts: alts.map((a) => a.transcript), decision: r.kind === 'command' ? `spelling:${intent}` : 'no-match' });
    if (intent === 'UNDO') {
      spelling.letters.pop();
      ctx.render();
      return ctx.say(P.letterRemoved(spokenLetters(spelling.letters) || '-'));
    }
    if (intent === 'SPELL_END') return finishSpelling();
    if (intent === 'HELP') return ctx.say(P.spellHelp()); // in spelling mode help is only about spelling
    if (r.kind !== 'dictation') return ctx.say(P.spellingOnly());
    const letters = parseSpelling(text);
    if (!letters.length) return;
    spelling.letters.push(...letters);
    sounds.click();
    ctx.render();
  }

  async function finishSpelling() {
    const s = spelling;
    if (!s.letters.length) return ctx.say(P.spellEmpty());
    const word = s.letters.join('').trim();
    const r = await ask(P.spellReadback(spokenLetters(s.letters), word), 'destructive');
    if (spelling !== s) return;
    if (r.answer !== 'yes') {
      s.letters = [];
      ctx.render();
      if (r.answer === 'cancel') return endSpelling(false);
      return ctx.say(P.spellStart());
    }
    const exam = ctx.exam();
    pushUndo(exam, 'spelled word');
    const found = s.lineId ? findLine(exam, s.lineId) : null;
    if (found && s.word && replaceWord(found.line, s.word, word)) {
      const f = found.line.flags.find((x) => x.word === s.word && (x.status === 'pending' || x.status === 'kept'));
      if (f) { f.status = 'spelled'; f.word = word; }
      found.line.spelled = true;
      lineEvent(found.line, 'spelled', word);
      addHistory(exam, { line: found.i + 1, heard: s.word, suggestion: s.suggestion || '', outcome: 'spelled', spelled: word });
    } else {
      const line = currentLine(exam);
      if (line) line.text = `${line.text} ${word}`;
      else addLine(exam, word);
      addHistory(exam, { line: answer(exam).cursor + 1, heard: '', suggestion: '', outcome: 'spelled', spelled: word });
    }
    ctx.log(`Spelled: ${word}`);
    ctx.changed();
    endSpelling(true);
    await ctx.say(P.spellSaved(word));
    return true;
  }

  return {
    onFinal,
    onInterim,
    flush,
    ask,
    /** Test hook: commit the buffer now, asking about flags and read-back. */
    commitNow: () => commit(),
    startSpelling,
    /** Write an utterance verbatim (used for "should I write it?" after a misheard command). */
    writeVerbatim: (text, confidence) => commit({ textOverride: text, confOverride: confidence }),
    cancelSpelling: () => spelling && endSpelling(false),
    spellingUndo: () => { if (spelling) { spelling.letters.pop(); ctx.render(); } },
    get bufferText() { return buffer.map((b) => b.text).join(' '); },
    get isAsking() { return !!pending; },
    get askKind() { return pending ? pending.kind : null; },
    /** Answer the question being asked from the keyboard (Review Room buttons). */
    answerWith: (answer) => { if (pending) finishAsk({ answer }); },
    get isSpelling() { return !!spelling; },
    get spellingLetters() { return spelling ? spelling.letters.join('') : ''; },
    reset() { clearTimeout(commitTimer); buffer = []; if (pending) finishAsk({ answer: 'cancel' }); if (spelling) endSpelling(false); },
  };
}
