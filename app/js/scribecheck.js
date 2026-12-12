// scribecheck.js — Scribe Check mode: compare what the student said with what the human scribe typed.
// Pure functions (no DOM): tokenising, word-level diff, alignment of scribe lines to student sentences, and
// rebuilding the line from the student's choices. Nothing is ever changed without the student's yes.

const NUM_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
  forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000,
  'ஒன்று': 1, 'இரண்டு': 2, 'மூன்று': 3, 'நான்கு': 4, 'ஐந்து': 5, 'ஆறு': 6, 'ஏழு': 7, 'எட்டு': 8, 'ஒன்பது': 9, 'பத்து': 10,
};
export const FLAG_SIMILARITY = 0.85;
export const UNSURE_CONFIDENCE = 0.5;

/** Lowercase, punctuation removed; Tamil kept. */
const clean = (w) => String(w).toLowerCase().replace(/[.,!?'"“”‘’;:()[\]{}\-–—]/g, '').trim();

/**
 * Known variants from the glossary: every single-word form of a term (English, Tamil, common mishearing) maps to
 * one canonical word, so "photosynthesis" and "ஒளிச்சேர்க்கை", or "chlorofill" and "chlorophyll", count as equal.
 */
export function buildEquivalents(glossary) {
  const m = new Map();
  for (const e of glossary || []) {
    const canon = clean(e.en);
    for (const f of [e.en, ...(e.ta || []), ...(e.spoken || [])]) {
      const c = clean(f);
      if (c && !c.includes(' ')) m.set(c, canon);
    }
  }
  return m;
}

/** Tokens of a line: { raw (as written), key (what is compared) }. Number words become digits. */
export function tokenize(text, equiv = null) {
  return String(text || '').split(/\s+/).filter(Boolean).map((raw) => {
    let key = clean(raw);
    if (key in NUM_WORDS) key = String(NUM_WORDS[key]);
    if (equiv && equiv.has(key)) key = equiv.get(key);
    return { raw, key };
  }).filter((t) => t.key);
}

/**
 * Word-level edit script from the student's tokens to the scribe's tokens.
 * ops: { type: 'same' | 'sub' | 'drop' (student said, scribe left out) | 'add' (scribe wrote, student did not say), s, w }.
 */
export function diffTokens(a, b) {
  const n = a.length;
  const m = b.length;
  const d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1].key === b[j - 1].key ? 0 : 1));
    }
  }
  const ops = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    // On ties prefer "same", then a dropped / added word, then a substitution: "the cell" vs "cell extra" is one word
    // left out and one word added, not two substitutions.
    if (i > 0 && j > 0 && a[i - 1].key === b[j - 1].key && d[i][j] === d[i - 1][j - 1]) { ops.push({ type: 'same', s: a[i - 1], w: b[j - 1] }); i--; j--; } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) { ops.push({ type: 'drop', s: a[i - 1], w: null }); i--; } else if (j > 0 && d[i][j] === d[i][j - 1] + 1) { ops.push({ type: 'add', s: null, w: b[j - 1] }); j--; } else { ops.push({ type: 'sub', s: a[i - 1], w: b[j - 1] }); i--; j--; }
  }
  ops.reverse();
  return { ops, distance: d[n][m] };
}

/** Consecutive differences grouped into one question each: { said: 'words', written: 'words', from, to } (op indexes). */
export function groupChunks(ops) {
  const chunks = [];
  let cur = null;
  ops.forEach((op, k) => {
    if (op.type === 'same') { cur = null; return; }
    if (!cur) { cur = { said: [], written: [], from: k, to: k }; chunks.push(cur); }
    if (op.s) cur.said.push(op.s.raw);
    if (op.w) cur.written.push(op.w.raw);
    cur.to = k;
  });
  return chunks.map((c) => ({ said: c.said.join(' '), written: c.written.join(' '), from: c.from, to: c.to }));
}

/**
 * Compare one student sentence with one scribe line.
 * Returns { similarity, ops, chunks, flagged, unsure }. Punctuation and capitals never count. A student sentence the
 * recogniser was unsure of (0 < confidence < 0.5) is not flagged: { unsure: true }.
 */
export function compareLines(student, scribe, { equiv = null, confidence = 0 } = {}) {
  const a = tokenize(student, equiv);
  const b = tokenize(scribe, equiv);
  const { ops, distance } = diffTokens(a, b);
  const similarity = Math.max(a.length, b.length) ? 1 - distance / Math.max(a.length, b.length) : 1;
  const chunks = groupChunks(ops);
  const unsure = confidence > 0 && confidence < UNSURE_CONFIDENCE;
  return { similarity, ops, chunks, unsure, flagged: !unsure && (chunks.length > 0 || similarity < FLAG_SIMILARITY) };
}

/**
 * Match a scribe line to the oldest unmatched student sentences. One scribe line may cover one or two sentences
 * (the scribe often joins them). pending: [{ text, confidence }] oldest first. Returns { take, student, confidence, cmp } or null.
 */
export function alignScribeLine(pending, scribe, opts = {}) {
  if (!pending || !pending.length) return null;
  const option = (skip, k) => {
    const parts = pending.slice(skip, skip + k);
    const student = parts.map((p) => p.text).join(' ');
    const confs = parts.map((p) => p.confidence).filter((c) => c > 0);
    const confidence = confs.length ? Math.min(...confs) : 0;
    return { skip, take: skip + k, skipped: pending.slice(0, skip), student, confidence, cmp: compareLines(student, scribe, { ...opts, confidence }) };
  };
  const one = option(0, 1);
  let best = one;
  if (pending.length >= 2) { const two = option(0, 2); if (two.cmp.similarity > one.cmp.similarity + 0.1) best = two; }
  // Background talk or noise can leave a sentence the scribe never wrote at the front of the queue. If a later sentence
  // matches the scribe's line much better, skip the earlier one(s); they are reported as "not written".
  for (let skip = 1; skip <= 2 && skip < pending.length; skip++) {
    const s = option(skip, 1);
    if (s.cmp.similarity >= 0.75 && s.cmp.similarity >= best.cmp.similarity + 0.3) { best = s; break; }
  }
  return best;
}

/**
 * The final line after the student decided each difference. choices[k]: 'student' | 'scribe' | null (null keeps the scribe's).
 * Words that were the same keep the scribe's spelling and punctuation.
 */
export function applyChoices(ops, chunks, choices) {
  const out = [];
  let k = 0;
  while (k < ops.length) {
    const ci = chunks.findIndex((c) => c.from === k);
    if (ci === -1) { out.push(ops[k].w.raw); k++; continue; }
    const c = chunks[ci];
    const words = choices[ci] === 'student' ? c.said : c.written;
    if (words) out.push(words);
    k = c.to + 1;
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}
