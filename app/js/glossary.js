// glossary.js — fuzzy matching of dictated words against the subject glossary.
// Pure functions. Near matches are only ever *suggested*; the student must confirm.

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** 1 - distance / max(length). 1 means identical. */
export function similarity(a, b) {
  const m = Math.max(a.length, b.length);
  return m === 0 ? 1 : 1 - levenshtein(a, b) / m;
}

export const normWord = (w) => String(w || '').toLowerCase().replace(/[.,!?'"“”‘’;:()\-–]/g, '').trim();
const stripPunct = (w) => w.replace(/^[.,!?'"“”‘’;:()]+|[.,!?'"“”‘’;:()]+$/g, '');
const TAMIL = /[஀-௿]/;

export const FLAG_THRESHOLD = 0.72;

// Real words (ordinary or scientific) that are close to a glossary term but must never be flagged.
// The big list is data/common-words.json; this set adds science vocabulary a student may genuinely say.
const COMMON = new Set(['value', 'values', 'vote', 'votes', 'bolt', 'bolts', 'resist', 'volume', 'violet', 'valid',
  'sunlit', 'stoma', 'start', 'starts', 'search', 'carbon', 'starch', 'occurs', 'current', 'conduct', 'circle',
  'ventricular', 'platelet', 'capillary', 'refractive', 'chromosomal', 'isotope', 'isotopic', 'photosynthetic', 'epidermal',
  'cerebellar', 'cerebral', 'electrolytic', 'electrolyte', 'electrolytes', 'catalyze', 'catalyse', 'catalysis', 'pollinate',
  'pollinated', 'pollinator', 'pollinators', 'saturate', 'ethane', 'ethene', 'ethyne', 'myosin', 'cytokine', 'cytokines',
  'oxygenation', 'insulate', 'regenerate', 'regenerated', 'regenerating', 'regenerates', 'valence', 'neutron', 'neutrons',
  'electrode', 'electrodes', 'proton', 'protons', 'hormonal', 'hereditary', 'arteries', 'conduction', 'accelerate', 'accelerates',
  'accelerated', 'accelerating', 'accelerator', 'oxidative', 'methanol', 'precipitation', 'ventral', 'neuro']);

/**
 * Flatten glossary.json into searchable forms.
 * `commonWords` (data/common-words.json) lists ordinary English words. They are never flagged as a
 * near-miss of a science term ("reaction" is not "refraction"), unless a glossary entry lists that exact
 * spelling as a known misrecognition.
 */
/**
 * Add the textbook glossary (data/book-glossary.json) to the hand-made one. A term already present gets the book's
 * Tamil forms added; a new term is added. Book entries marked `common` (crop, response …) are ordinary words and are left out.
 */
export function mergeGlossaries(base, book) {
  const out = base.map((e) => ({ ...e, ta: [...(e.ta || [])], spoken: [...(e.spoken || [])] }));
  const byEn = new Map(out.map((e) => [normWord(e.en), e]));
  for (const t of (book && book.terms) || []) {
    if (t.common) continue;
    const have = byEn.get(normWord(t.en));
    if (have) { for (const ta of t.ta || []) if (!have.ta.includes(ta)) have.ta.push(ta); continue; }
    const e = { en: t.en.toLowerCase(), ta: [...(t.ta || [])], spoken: [], source: 'textbook' };
    out.push(e);
    byEn.set(normWord(t.en), e);
  }
  return out;
}

export function buildIndex(glossary, commonWords = []) {
  const forms = [];
  forms.common = new Set(commonWords);
  for (const e of glossary) {
    const add = (f, canonical, kind) => forms.push({ form: normWord(f), display: f, canonical, kind, words: normWord(f).split(/\s+/).length });
    add(e.en, e.en, 'term');
    (e.ta || []).forEach((t) => add(t, t, 'term'));
    (e.spoken || []).forEach((s) => add(s, e.en, 'spoken'));
  }
  return forms;
}

function isExactTerm(norm, f) {
  if (f.kind !== 'term') return false;
  if (norm === f.form) return true;
  // allow plurals / Tamil case endings: "volts", "குளோரோபில்லை"
  const stem = f.form.replace(/்$/, '');
  if (stem.length >= 3 && norm.startsWith(stem)) return norm.length - stem.length <= (TAMIL.test(norm) ? 6 : 3);
  return false;
}

// A genuine mishearing keeps the first sound ("chlorofill", "ventrical"); a different first letter
// ("preparation" vs "respiration") is almost always a different word. Known misrecognitions in the
// glossary's `spoken` lists are matched exactly and are exempt from this rule.
const sameStart = (a, b) => a[0] === b[0];

function bestMatch(norm, forms, minScore = FLAG_THRESHOLD) {
  if (forms.some((f) => isExactTerm(norm, f))) return null;
  let best = null;
  for (const f of forms) {
    const knownSpoken = f.kind === 'spoken' && norm === f.form;
    if (!knownSpoken && !sameStart(norm, f.form)) continue;
    const s = knownSpoken ? 0.99 : similarity(norm, f.form);
    if (s >= minScore && s < 1 && (!best || s > best.score)) best = { suggestion: f.canonical, score: s };
  }
  return best;
}

/**
 * Return the words in `text` that are near (not exact) matches to glossary terms,
 * as [{ word, suggestion, score }]. Two-word terms ("carbon dioxide") are checked first.
 */
export function findFlags(text, index) {
  const raw = String(text || '').split(/\s+/).filter(Boolean);
  const cores = raw.map(stripPunct);
  const norms = cores.map(normWord);
  const single = index.filter((f) => f.words === 1);
  const multi = { 3: index.filter((f) => f.words === 3), 2: index.filter((f) => f.words === 2) };
  const flags = [];
  outer: for (let i = 0; i < norms.length; i++) {
    for (const size of [3, 2]) {
      if (i + size > norms.length || norms.slice(i, i + size).some((w) => !w)) continue;
      const phrase = norms.slice(i, i + size).join(' ');
      if (multi[size].some((f) => isExactTerm(phrase, f))) { i += size - 1; continue outer; }
      const m = bestMatch(phrase, multi[size], 0.8);
      if (m) { flags.push({ word: cores.slice(i, i + size).join(' '), ...m }); i += size - 1; continue outer; }
    }
    const n = norms[i];
    if (n.length < 4 || COMMON.has(n)) continue;
    const m = bestMatch(n, single);
    if (!m) continue;
    if (index.common && index.common.has(n) && m.score < 0.99) continue; // an ordinary word, not a mishearing
    flags.push({ word: cores[i], ...m });
  }
  return flags;
}

/** Find a whole-word occurrence of `word` in `text`. Returns the index or -1. */
export function findWord(text, word, from = 0) {
  let i = text.indexOf(word, from);
  while (i !== -1) {
    const before = i === 0 || /[\s([{"']/.test(text[i - 1]);
    const after = i + word.length >= text.length || /[\s.,!?;:)\]}"']/.test(text[i + word.length]);
    if (before && after) return i;
    i = text.indexOf(word, i + 1);
  }
  return -1;
}

/**
 * Fuzzy-find phrase `x` inside `text` (token windows). Returns { start, end, matched } or null.
 * Used by "replace X with Y".
 */
export function findSpan(text, x, threshold = 0.7) {
  const toks = [...String(text).matchAll(/\S+/g)].map((m) => ({ s: m.index, e: m.index + m[0].length, t: m[0] }));
  const target = normWord(x).replace(/\s+/g, ' ');
  const n = target.split(' ').length;
  let best = null;
  for (let size = Math.max(1, n - 1); size <= n + 1; size++) {
    for (let i = 0; i + size <= toks.length; i++) {
      const win = toks.slice(i, i + size);
      const s = similarity(win.map((w) => normWord(w.t)).join(' '), target);
      if (s >= threshold && (!best || s > best.score)) {
        const last = win[win.length - 1];
        const trail = last.t.match(/[.,!?;:]+$/);
        best = { start: win[0].s, end: last.e - (trail ? trail[0].length : 0), score: s };
      }
    }
  }
  if (best) best.matched = text.slice(best.start, best.end);
  return best;
}
