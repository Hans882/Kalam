// paper.js — exam paper model, loader and text parser. Pure functions (unit-tested, no DOM).
//
// A paper has sections; each section has questions: "mcq" (with options), "short"/"long", or "choice"
// (an either/or question with parts a, b). The rest of the app works on a flat list of ANSWER SLOTS
// (paper.questions): one slot per question, and one slot per part of an either/or question, so
// "34 (a)" and "34 (b)" each get their own answer. A slot keeps its paper number in `id` and its
// display name in `label` ("14", "34 (b)").

import { letterOf, normalize } from './commands.js';
import { similarity } from './glossary.js';

const TAMIL = /[஀-௿]/;
const trim = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Text in all three forms the speaker may need. Pasted text is in one language: use it for every form. */
function texts(o) {
  const en = trim(o.en || o.text || o.ta || '');
  const ta = trim(o.ta || o.en || o.text || '');
  return { en, ta, roman: trim(o.roman || '') || (TAMIL.test(en) ? '' : en) };
}

const numOrNull = (x) => (x === undefined || x === null || x === '' || Number.isNaN(Number(x)) ? null : Number(x));

/**
 * Normalise either format into { title, board, subject, short, minutes, sections, questions(slots) }.
 * Accepts the new sectioned format and the old flat one ({ questions: [{ id, en, ta, roman }] }).
 */
export function normalizePaper(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Paper is empty');
  let sections = raw.sections;
  if (!Array.isArray(sections)) {
    if (!Array.isArray(raw.questions) || !raw.questions.length) throw new Error('Paper has no questions');
    sections = [{ id: '', title: '', marks_each: null, questions: raw.questions.map((q, i) => ({ ...q, id: q.id ?? i + 1, type: q.type || 'short' })) }];
  }
  const out = {
    title: trim(raw.title || `${raw.board ? `${raw.board} ` : ''}${raw.subject || ''}`) || 'Exam paper',
    board: raw.board || '',
    subject: raw.subject || 'Exam',
    short: raw.short || String(raw.subject || 'Exam').replace(/^class \d+\s*/i, ''),
    minutes: numOrNull(raw.minutes) || 30,
    sections: [],
    questions: [],
  };
  for (const s of sections) {
    const sec = { id: String(s.id ?? ''), title: trim(s.title || ''), marks_each: numOrNull(s.marks_each), questions: [] };
    for (const q of s.questions || []) {
      const id = String(q.id ?? '').trim();
      if (!id) throw new Error('A question has no number');
      const marks = numOrNull(q.marks) ?? sec.marks_each;
      const parts = Array.isArray(q.parts) && q.parts.length ? q.parts : null;
      const type = parts ? 'choice' : Array.isArray(q.options) && q.options.length ? 'mcq' : (q.type === 'mcq' || q.type === 'choice' ? 'short' : q.type || 'short');
      const base = { id, type, marks, section: sec.id, sectionTitle: sec.title };
      if (type === 'choice') {
        const ps = parts.map((p) => ({ key: String(p.key).toLowerCase(), ...texts(p) }));
        sec.questions.push({ ...base, parts: ps });
        for (const p of ps) out.questions.push({ ...base, part: p.key, label: `${id} (${p.key})`, en: p.en, ta: p.ta, roman: p.roman, partKeys: ps.map((x) => x.key) });
      } else {
        const t = texts(q);
        const options = type === 'mcq' ? q.options.map((o) => ({ key: String(o.key).toLowerCase(), ...texts(o) })) : undefined;
        sec.questions.push({ ...base, ...t, ...(options ? { options } : {}) });
        out.questions.push({ ...base, part: null, label: id, ...t, ...(options ? { options } : {}) });
      }
    }
    out.sections.push(sec);
  }
  if (!out.questions.length) throw new Error('Paper has no questions');
  return out;
}

/** Number of questions (an either/or counts once) and total marks (unknown marks count as 0). */
export function paperStats(paper) {
  let questions = 0;
  let marks = 0;
  let missingMarks = 0;
  for (const s of paper.sections) for (const q of s.questions) { questions++; if (q.marks == null) missingMarks++; else marks += q.marks; }
  return { questions, marks, missingMarks };
}

/** Questions as the student moves through them: one entry per paper question, listing its slot indexes. */
export function questionGroups(paper) {
  const groups = [];
  paper.questions.forEach((s, i) => {
    const last = groups[groups.length - 1];
    if (last && last.id === s.id) last.slots.push(i);
    else groups.push({ id: s.id, type: s.type, marks: s.marks, slots: [i] });
  });
  return groups;
}

/** Slot index for paper number `id` (and part letter). Without a part, a choice question gives `preferPart` or its first part. -1 if none. */
export function findSlot(paper, id, part = null, preferPart = null) {
  const sid = String(id);
  const slots = paper.questions.map((q, i) => ({ q, i })).filter((x) => x.q.id === sid);
  if (!slots.length) return -1;
  const want = part || preferPart;
  if (want) {
    const hit = slots.find((x) => x.q.part === String(want).toLowerCase());
    if (hit) return hit.i;
    if (part) return -1; // a part that does not exist
  }
  return slots[0].i;
}

/** Index of the group a slot belongs to. */
export const groupOf = (paper, slot) => questionGroups(paper).findIndex((g) => g.slots.includes(slot));

/**
 * Unanswered questions, with marks: an either/or counts as answered if any part has lines.
 * answers[i].lines must line up with paper.questions.
 */
export function unansweredGroups(paper, answers) {
  return questionGroups(paper).filter((g) => g.slots.every((i) => !(answers[i] && answers[i].lines.length))).map((g) => ({ id: g.id, marks: g.marks }));
}

/** Either/or questions where more than one part has an answer: [{ id, parts: ['a','b'] }]. */
export function doubleAnswered(paper, answers) {
  return questionGroups(paper).filter((g) => g.type === 'choice')
    .map((g) => ({ id: g.id, parts: g.slots.filter((i) => answers[i] && answers[i].lines.length).map((i) => paper.questions[i].part) }))
    .filter((g) => g.parts.length > 1);
}

// ---------------------------------------------------------------------------------------------
// Text format (what an invigilator pastes):
//   Section I [1 mark each]
//   1. The unit of resistance is
//   a) volt  b) ampere  c) ohm  d) watt
//   Section II [2 marks each]
//   14. What is photosynthesis?
//   Section III [5 marks each]
//   34. (a) Explain Ohm's law with its formula.
//   OR
//   (b) Name the parts of the human heart.
// Options may be on one line or on separate lines. "OR" / "அல்லது" marks an either/or. A question can
// carry its own marks: "15. Define current. (2 marks)" or "[2]".
// ---------------------------------------------------------------------------------------------

const SECTION_RE = /^(?:section|part|பகுதி|பிரிவு)\s*[-–:]?\s*([ivx]+|\d+|[a-z])\b\.?\s*(.*)$/i;
const MARKS_RE = /[[(]\s*(\d+)\s*(?:marks?|மதிப்பெண்(?:கள்)?)?\s*(?:each|வீதம்)?\s*[\])]/i;
const QUESTION_RE = /^(?:q\.?\s*)?(\d{1,3})\s*[.):]\s*(.*)$/i;
const OPTION_START_RE = /^\(?([a-dA-D])\s*[).]\s*(.*)$/;
const OR_RE = /^(?:or|அல்லது|\(or\))$/i;

/** Split "a) volt b) ampere c) ohm d) watt" (or one option) into [{key,text}]; null if it is not an options line. */
function splitOptions(line) {
  const s = line.trim();
  if (!OPTION_START_RE.test(s)) return null;
  const parts = s.split(/(?:^|\s+)\(?([a-dA-D])\s*[).]\s+/).filter((x, i) => i > 0);
  const opts = [];
  for (let i = 0; i + 1 < parts.length; i += 2) opts.push({ key: parts[i].toLowerCase(), text: trim(parts[i + 1]) });
  return opts.length ? opts : null;
}

function takeMarks(text) {
  const m = text.match(MARKS_RE);
  return m ? { text: trim(text.replace(MARKS_RE, '')), marks: Number(m[1]) } : { text: trim(text), marks: null };
}

/**
 * Parse pasted text into a raw paper object (then normalizePaper it).
 * Returns { paper, errors, warnings }: errors are lines that could not be understood.
 */
export function parsePaperText(text, meta = {}) {
  const errors = [];
  const warnings = [];
  const sections = [];
  let sec = null;
  let q = null; // the question being built
  let orPending = false;
  const ensureSection = () => {
    if (!sec) { sec = { id: '', title: '', marks_each: null, questions: [] }; sections.push(sec); }
    return sec;
  };
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  lines.forEach((rawLine, n) => {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line) return;
    const no = n + 1;
    let m = line.match(SECTION_RE);
    if (m && !QUESTION_RE.test(line)) {
      const { text: title, marks } = takeMarks(m[2]);
      sec = { id: m[1].toUpperCase(), title: title.replace(/^[-–:]\s*/, ''), marks_each: marks, questions: [] };
      sections.push(sec);
      q = null;
      orPending = false;
      return;
    }
    if (OR_RE.test(line)) {
      if (q && q.parts) orPending = true;
      else if (q) { q.parts = [{ key: 'a', text: q.text }]; delete q.text; orPending = true; } // "34. Explain …" OR "(b) …"
      else errors.push({ line: no, text: rawLine.trim(), reason: '"OR" without a question before it' });
      return;
    }
    m = line.match(QUESTION_RE);
    if (m) {
      const { text: body, marks } = takeMarks(m[2]);
      q = { id: m[1], marks };
      const part = body.match(OPTION_START_RE);
      if (part && /^\(/.test(body)) q.parts = [{ key: part[1].toLowerCase(), text: trim(part[2]) }]; // "34. (a) Explain …"
      else q.text = body;
      ensureSection().questions.push(q);
      orPending = false;
      return;
    }
    const opts = splitOptions(line);
    if (opts) {
      if (!q) { errors.push({ line: no, text: rawLine.trim(), reason: 'Option or part without a question before it' }); return; }
      if (q.parts && (orPending || opts.length === 1)) {
        // the next part of an either/or: "(b) Name the parts of the human heart."
        const { text: t, marks } = takeMarks(opts.map((o) => o.text).join(' '));
        q.parts.push({ key: opts[0].key, text: t });
        if (marks && q.marks == null) q.marks = marks;
        orPending = false;
        return;
      }
      q.options = [...(q.options || []), ...opts];
      return;
    }
    // A line with no number: the question text wrapped onto a new line.
    if (q) {
      if (q.parts) q.parts[q.parts.length - 1].text = trim(`${q.parts[q.parts.length - 1].text} ${line}`);
      else if (q.options) q.options[q.options.length - 1].text = trim(`${q.options[q.options.length - 1].text} ${line}`);
      else q.text = trim(`${q.text} ${line}`);
      return;
    }
    if (!sections.length && !meta.title) { meta = { ...meta, title: line }; return; } // a heading above everything: the paper title
    errors.push({ line: no, text: rawLine.trim(), reason: 'Not a section, question, option or OR' });
  });
  // checks
  for (const s of sections) {
    for (const x of s.questions) {
      if (x.parts && x.parts.length < 2) errors.push({ line: 0, text: `Question ${x.id}`, reason: 'Either/or question needs two parts, (a) OR (b)' });
      if (x.options && x.options.length < 2) errors.push({ line: 0, text: `Question ${x.id}`, reason: 'Multiple-choice question needs at least two options' });
      if (x.marks == null && s.marks_each == null) warnings.push(`Question ${x.id}: no marks given`);
      if (!x.parts && !x.options && !x.text) errors.push({ line: 0, text: `Question ${x.id}`, reason: 'Question has no text' });
    }
  }
  const raw = {
    title: meta.title || 'Pasted paper',
    board: meta.board || '',
    subject: meta.subject || meta.title || 'Exam',
    minutes: meta.minutes || 30,
    sections: sections.filter((s) => s.questions.length).map((s) => ({
      ...s,
      questions: s.questions.map((x) => ({
        id: x.id,
        marks: x.marks,
        ...(x.parts ? { type: 'choice', parts: x.parts.map((p) => ({ key: p.key, en: p.text })) } : {}),
        ...(x.options ? { type: 'mcq', en: x.text, options: x.options.map((o) => ({ key: o.key, en: o.text })) } : {}),
        ...(!x.parts && !x.options ? { type: 'short', en: x.text } : {}),
      })),
    })),
  };
  let paper = null;
  if (raw.sections.length) {
    try { paper = normalizePaper(raw); } catch (e) { errors.push({ line: 0, text: '', reason: e.message }); }
  } else errors.push({ line: 0, text: '', reason: 'No numbered questions found (e.g. "1. What is …")' });
  return { paper, errors, warnings };
}

/** Load a paper from pasted or uploaded text: JSON (new or old format) or the plain-text format. */
export function loadPaper(text) {
  const s = String(text || '').trim();
  if (!s) return { paper: null, errors: [{ line: 0, text: '', reason: 'Nothing to load' }], warnings: [] };
  if (s.startsWith('{')) {
    try {
      const paper = normalizePaper(JSON.parse(s));
      const warnings = paperStats(paper).missingMarks ? [`${paperStats(paper).missingMarks} question(s) have no marks`] : [];
      return { paper, errors: [], warnings };
    } catch (e) {
      return { paper: null, errors: [{ line: 0, text: '', reason: `JSON: ${e.message}` }], warnings: [] };
    }
  }
  return parsePaperText(s);
}

// ---------------------------------------------------------------------------------------------
// Multiple choice: what she says must be one of the options, never free text.
// ---------------------------------------------------------------------------------------------
// Words around an option that carry no meaning: "option c", "the answer is ohm", "ஆப்ஷன் சி", "விடை ஓம்".
const OPTION_FILLER = new Set(['option', 'options', 'opshan', 'answer', 'answers', 'is', 'its', 'it', 'the', 'my', 'i', 'think', 'choose', 'letter',
  'correct', 'one', 'kalam', 'ஆப்ஷன்', 'ஆப்சன்', 'விடை', 'பதில்', 'சரியான', 'என்', 'vidai', 'badhil', 'sariyaana', 'en']);

/**
 * Which option of an MCQ slot an utterance names: a letter ("c", "see", "சி", "option c") or the option's text
 * ("ohm", "ஓம்", "the answer is ohm"). Tries every recogniser alternative. Returns { key, by: 'letter'|'text' } or null.
 */
export function matchOption(slot, candidates) {
  if (!slot || slot.type !== 'mcq') return null;
  const keys = slot.options.map((o) => o.key);
  for (const c of candidates) {
    const toks = normalize(c).split(' ').filter((t) => t && !OPTION_FILLER.has(t));
    if (!toks.length) continue;
    // a letter on its own, or a letter followed by its option text ("c ohm")
    const l = letterOf(toks[0]);
    if (l && keys.includes(l) && (toks.length === 1 || toks.slice(1).join(' ') === optionWords(slot.options.find((o) => o.key === l)).find(Boolean))) return { key: l, by: 'letter' };
  }
  // the option's text, said exactly or close to it (best match across all alternatives)
  let best = null;
  let tie = false;
  for (const c of candidates) {
    const said = normalize(c).split(' ').filter((t) => t && !OPTION_FILLER.has(t)).join(' ');
    if (!said) continue;
    for (const o of slot.options) {
      for (const w of optionWords(o)) {
        if (!w) continue;
        const s = said === w ? 1 : (` ${said} `.includes(` ${w} `) && w.length >= 3 ? 0.95 : similarity(said, w));
        if (s < 0.75) continue;
        if (!best || s > best.score) { tie = false; best = { key: o.key, score: s }; } else if (s === best.score && o.key !== best.key) tie = true;
      }
    }
  }
  // nothing close, or two options equally close: not an answer
  if (!best || tie) return null;
  return { key: best.key, by: 'text' };
}
const optionWords = (o) => [normalize(o.en), normalize(o.ta), normalize(o.roman)];
