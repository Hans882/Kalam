// state.js — exam state, lines model and undo stack.
// An answer is a list of lines. `cursor` is the current line (index). A line may start a numbered point.
import { findWord } from './glossary.js';

const UNDO_LIMIT = 50;
let undoStack = [];

export function createExam({ name, medium, minutes, paper }) {
  undoStack = [];
  return {
    version: 1,
    name,
    medium,
    minutes,
    subject: paper.subject,
    startedAt: Date.now(),
    remainingSec: minutes * 60,
    q: 0,
    answers: paper.questions.map(() => ({ lines: [], cursor: -1, nextPoint: false })),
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
  exam.history.push({ time: new Date().toISOString(), question: exam.q + 1, ...entry });
}

export const unanswered = (exam) => exam.answers.map((a, i) => (a.lines.length ? null : i + 1)).filter(Boolean);

/** Compute display numbers for points: returns array (per line) of point number or null. */
export function pointNumbers(lines) {
  let n = 0;
  return lines.map((l) => (l.point ? ++n : null));
}
