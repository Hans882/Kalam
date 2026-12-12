// state.js — exam state, lines model and undo stack.
// An answer is a list of lines. `cursor` is the current line (index). A line may start a numbered point.
import { findWord } from './glossary.js';

const UNDO_LIMIT = 50;
let undoStack = [];

/**
 * Confirmation levels = recogniser confidence below which a sentence counts as uncertain and is read back.
 * 'careful' reads back every sentence (it still flags only sentences under 0.75 as uncertain).
 */
export const CONFIRM_LEVELS = { fewer: 0.5, normal: 0.75, careful: 0.75 };
export const PAUSE_CHOICES = [2000, 3000, 4000];
/** Level of an exam; older saved exams only had the `verifyAll` flag. */
export const confirmLevel = (exam) => (CONFIRM_LEVELS[exam.confirmLevel] ? exam.confirmLevel : exam.verifyAll ? 'careful' : 'normal');
export const lowConfThreshold = (exam) => CONFIRM_LEVELS[confirmLevel(exam)];

export function createExam({ name, medium, minutes, paper, verifyAll = false, confirmLevel: level = null, pauseMs = 2000 }) {
  undoStack = [];
  const lvl = CONFIRM_LEVELS[level] ? level : verifyAll ? 'careful' : 'normal';
  return {
    version: 1,
    name,
    medium,
    minutes,
    confirmLevel: lvl, // fewer | normal | careful
    verifyAll: lvl === 'careful', // kept for older saved exams
    pauseMs: PAUSE_CHOICES.includes(pauseMs) ? pauseMs : 2000, // silence before a spoken line is saved
    told: { spellOption: false, spellHow: false, yesNo: false }, // one-time explanations already given in this exam
    subject: paper.subject,
    startedAt: Date.now(),
    remainingSec: minutes * 60,
    q: 0,
    answers: paper.questions.map(() => ({ lines: [], cursor: -1, nextPoint: false })),
    paper, // the paper this exam uses (kept so a resumed exam gets the same questions, even a pasted one)
    labels: paper.questions.map((q, i) => q.label || String(i + 1)), // "14", "34 (b)": names used in history and reports
    counted: {}, // either/or questions answered twice: which part counts, e.g. { "34": "a" }
    history: [],
    incidents: [],
    commandsUsed: 0,
    nextId: 1,
    submitted: false,
  };
}

export const answer = (exam, q = exam.q) => exam.answers[q];
export const currentLine = (exam) => {
  const a = answer(exam);
  return a.cursor >= 0 ? a.lines[a.cursor] : null;
};
export function findLine(exam, id) {
  for (let q = 0; q < exam.answers.length; q++) {
    const i = exam.answers[q].lines.findIndex((l) => l.id === id);
    if (i !== -1) return { q, i, line: exam.answers[q].lines[i] };
  }
  return null;
}

/** Snapshot the editable state before a change. */
export function pushUndo(exam, label) {
  undoStack.push({ label, data: JSON.stringify({ answers: exam.answers, q: exam.q, nextId: exam.nextId }) });
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
}

/** Reverse the last change. Returns its label, or null if nothing to undo. */
export function undo(exam) {
  const s = undoStack.pop();
  if (!s) return null;
  const d = JSON.parse(s.data);
  exam.answers = d.answers;
  exam.q = d.q;
  exam.nextId = d.nextId;
  return s.label;
}
export const undoDepth = () => undoStack.length;

/** Insert a line after the current line; it becomes the current line. */
export function addLine(exam, text, extra = {}) {
  const a = answer(exam);
  const line = { id: exam.nextId++, text, point: a.nextPoint, lowConf: false, flags: [], ...extra };
  a.nextPoint = false;
  a.lines.splice(a.cursor + 1, 0, line);
  a.cursor += 1;
  return line;
}

export function deleteCurrentLine(exam) {
  const a = answer(exam);
  if (a.cursor < 0) return null;
  const [removed] = a.lines.splice(a.cursor, 1);
  a.cursor = a.lines.length ? Math.max(0, a.cursor - 1) : -1;
  return removed;
}

/** Remove every line of an answer as ONE undo step. Returns the removed lines. */
export function deleteAnswerLines(exam, q = exam.q) {
  const a = exam.answers[q];
  if (!a.lines.length) return [];
  pushUndo(exam, 'delete answer');
  const removed = a.lines.splice(0);
  a.cursor = -1;
  a.nextPoint = false;
  return removed;
}

/** Remove the last n lines of the current answer as ONE undo step. Returns the removed lines, or null if there are fewer than n. */
export function deleteLastLines(exam, n, q = exam.q) {
  const a = exam.answers[q];
  if (!(n >= 1) || a.lines.length < n) return null;
  pushUndo(exam, 'delete lines');
  const removed = a.lines.splice(a.lines.length - n, n);
  a.cursor = a.lines.length - 1;
  return removed;
}

/** Replace the first whole-word occurrence of `oldWord` in a line. */
export function replaceWord(line, oldWord, newWord) {
  const i = findWord(line.text, oldWord);
  if (i === -1) return false;
  line.text = line.text.slice(0, i) + newWord + line.text.slice(i + oldWord.length);
  return true;
}

/** Drop flags whose word no longer appears in the line. */
export function pruneFlags(line) {
  line.flags = line.flags.filter((f) => findWord(line.text, f.word) !== -1 || f.status !== 'pending');
}

export function addHistory(exam, entry) {
  exam.history.push({ time: new Date().toISOString(), question: qLabel(exam), ...entry });
}

/** The paper name of answer slot q ("14", "34 (b)"); older saved exams fall back to the position. */
export const qLabel = (exam, q = exam.q) => (exam.labels && exam.labels[q]) || q + 1;

export const unanswered = (exam) => exam.answers.map((a, i) => (a.lines.length ? null : qLabel(exam, i))).filter(Boolean);

/** Compute display numbers for points: returns array (per line) of point number or null. */
export function pointNumbers(lines) {
  let n = 0;
  return lines.map((l) => (l.point ? ++n : null));
}

/** Words and lines in a list of answer lines (facts only; used by "Kalam, how many words?"). */
export function wordStats(lines) {
  const words = lines.reduce((n, l) => n + String(l.text || '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length, 0);
  return { words, lines: lines.length };
}
