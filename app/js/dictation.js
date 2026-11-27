// dictation.js — sentence buffering, glossary flagging, yes/no confirmation, spelling mode.
// Writes exactly what was recognised: no translation, no grammar fixes, only the first letter of a line is capitalised.
import { stripWake, parseCommand, parseYesNo, parseSpelling, isSpellingLike, tokens } from './commands.js';
import { findFlags } from './glossary.js';
import { addLine, findLine, pushUndo, replaceWord, addHistory, currentLine, answer } from './state.js';
import { P } from './prompts.js';
import * as sounds from './sounds.js';

const COMMIT_PAUSE_MS = 2000;
const ANSWER_TIMEOUT_MS = 8000;

/**
 * ctx: { exam(), glossaryIndex, say(prompt) -> Promise, log(msg), changed(), render(),
 *        runCommand(cmd, raw), recognizer, medium(), isPaused() }
 */
export function createDictation(ctx) {
  let buffer = [];
  let commitTimer = null;
  let pending = null; // active yes/no question
  let spelling = null; // active spelling session

  // ---------- yes / no ----------
  /** Ask a yes/no question. kind: 'destructive' | 'flag'. Resolves { answer: yes|no|timeout|cancel|spell, letters? }. */
  function ask(prompt, kind = 'destructive') {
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
    }, ANSWER_TIMEOUT_MS);
  }
  function finishAsk(result) {
    const p = pending;
    if (!p) return;
    clearTimeout(p.timer);
    pending = null;
    ctx.render();
    p.resolve(result);
  }
  async function answerInput(text) {
    const w = stripWake(text);
    const yn = parseYesNo(text);
    if (yn) return finishAsk({ answer: yn });
    if (pending.kind === 'flag') {
      if (tokens(w.rest).some((t) => t.startsWith('spell') || t.startsWith('ஸ்பெல்'))) return finishAsk({ answer: 'spell' });
      if (!w.isCommand && isSpellingLike(text)) return finishAsk({ answer: 'spell', letters: parseSpelling(text) });
    }
    if (w.isCommand) {
      const cmd = parseCommand(w.rest);
      if (cmd.intent !== 'UNKNOWN') { finishAsk({ answer: 'cancel' }); return ctx.runCommand(cmd, text); }
    }
    const p = pending;
    await ctx.say(P.sayYesNo());
    if (pending === p) arm(p);
  }

  // ---------- dictation ----------
  function onInterim() {
    if (buffer.length && !pending && !spelling) { clearTimeout(commitTimer); commitTimer = setTimeout(commit, COMMIT_PAUSE_MS); }
  }

  /** Main entry for every final transcript. */
  async function onFinal(text, confidence) {
    if (pending) return answerInput(text);
    if (spelling) return spellInput(text);
    const w = stripWake(text);
    if (w.isCommand) {
      flush();
      return ctx.runCommand(parseCommand(w.rest), text);
    }
    if (!text.trim() || (confidence > 0 && confidence < 0.4)) {
      ctx.log(`Noise / low confidence (${confidence.toFixed(2)}): "${text}"`);
      return ctx.say(P.noisy());
    }
    buffer.push({ text: text.trim(), confidence });
    ctx.render();
    clearTimeout(commitTimer);
    commitTimer = setTimeout(commit, COMMIT_PAUSE_MS);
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
    const minConf = confs.length ? Math.min(...confs) : 0;
    pushUndo(exam, 'write line');
    const line = addLine(exam, text, { lowConf: minConf > 0 && minConf < 0.75, confidence: minConf });
    line.flags = findFlags(text, ctx.glossaryIndex).map((f) => ({ word: f.word, suggestion: f.suggestion, status: 'pending' }));
    sounds.click();
    ctx.log(`Saved line ${answer(exam).cursor + 1}: "${text}"${line.lowConf ? ' (low confidence)' : ''}`);
    line.flags.forEach((f) => ctx.log(`Flagged: ${f.word} → ${f.suggestion}?`));
    ctx.changed();
    if (!askFlags) {
      line.flags.forEach((f) => addHistory(exam, { line: answer(exam).cursor + 1, heard: f.word, suggestion: f.suggestion, outcome: 'kept_unconfirmed' }));
      return;
    }
    if (line.flags.length) processFlags(line.id);
  }

  async function processFlags(lineId) {
    for (;;) {
      const exam = ctx.exam();
      const found = findLine(exam, lineId);
      if (!found) return;
      const flag = found.line.flags.find((f) => f.status === 'pending');
      if (!flag) return;
      const lineNo = found.i + 1;
      const r = await ask(P.confirmWord(flag.suggestion), 'flag');
      const now = findLine(ctx.exam(), lineId);
      const f = now && now.line.flags.find((x) => x.word === flag.word && x.status === 'pending');
      if (!f) return;
      if (r.answer === 'yes') {
        pushUndo(ctx.exam(), 'confirm word');
        replaceWord(now.line, f.word, f.suggestion);
        f.status = 'confirmed';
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
      ctx.say(P.spellStart());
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

  async function spellInput(text) {
    const w = stripWake(text);
    const toks = tokens(w.rest);
    const intent = w.isCommand ? parseCommand(w.rest).intent : toks.length === 1 && ['done', 'finished', 'undo'].includes(toks[0]) ? (toks[0] === 'undo' ? 'UNDO' : 'SPELL_END') : null;
    if (intent === 'UNDO') {
      spelling.letters.pop();
      ctx.render();
      return ctx.say(P.letterRemoved(spokenLetters(spelling.letters) || '-'));
    }
    if (intent === 'SPELL_END') return finishSpelling();
    if (w.isCommand) return ctx.say(P.spellingOnly());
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
    startSpelling,
    /** Write an utterance verbatim (used for "should I write it?" after a misheard command). */
    writeVerbatim: (text, confidence) => commit({ textOverride: text, confOverride: confidence }),
    cancelSpelling: () => spelling && endSpelling(false),
    spellingUndo: () => { if (spelling) { spelling.letters.pop(); ctx.render(); } },
    get bufferText() { return buffer.map((b) => b.text).join(' '); },
    get isAsking() { return !!pending; },
    get isSpelling() { return !!spelling; },
    get spellingLetters() { return spelling ? spelling.letters.join('') : ''; },
    reset() { clearTimeout(commitTimer); buffer = []; if (pending) finishAsk({ answer: 'cancel' }); if (spelling) endSpelling(false); },
  };
}
