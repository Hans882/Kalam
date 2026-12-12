// formula.js — turn a spoken formula into symbols, and read a formula back in words. Pure functions (no DOM).
// Only used in formula mode ("Kalam, formula"): normal dictation is never converted.
//   "V equals I into R"                         -> "V = I × R"
//   "x squared plus 2 x plus 1"                 -> "x² + 2x + 1"
//   "square root of b squared minus 4 a c"      -> "√(b² − 4ac)"
//   "V சமம் I பெருக்கல் R"                        -> "V = I × R"

const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', n: 'ⁿ', x: 'ˣ', '-': '⁻', '+': '⁺', i: 'ⁱ', m: 'ᵐ', k: 'ᵏ' };
const NUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, hundred: 100,
  'ஒன்று': 1, 'இரண்டு': 2, 'மூன்று': 3, 'நான்கு': 4, 'ஐந்து': 5, 'பத்து': 10 };
const LETTER_WORD = { see: 'c', bee: 'b', why: 'y', ex: 'x', are: 'r', you: 'u', tea: 't', pea: 'p', eye: 'i', em: 'm', en: 'n', el: 'l', aitch: 'h', dee: 'd', vee: 'v', jay: 'j', kay: 'k', gee: 'g', zed: 'z', zee: 'z', oh: 'o', ay: 'a' };

// Multi-word phrases first (longest first). Each maps to a token.
const PHRASES = [
  [['is', 'equal', 'to'], '='], [['equal', 'to'], '='], [['equals', 'to'], '='], [['is', 'equals', 'to'], '='],
  [['multiplied', 'by'], '×'], [['divided', 'by'], '/'], [['to', 'the', 'power', 'of'], '^'], [['to', 'the', 'power'], '^'], [['raised', 'to'], '^'],
  [['square', 'root', 'of'], '√'], [['square', 'root'], '√'], [['cube', 'root', 'of'], '∛'],
  [['open', 'bracket'], '('], [['close', 'bracket'], ')'], [['opening', 'bracket'], '('], [['closing', 'bracket'], ')'],
  [['the', 'whole', 'squared'], ')²'], [['whole', 'squared'], ')²'],
];
const WORDS = {
  equals: '=', equal: '=', is: null, 'சமம்': '=', 'சமன்': '=', samam: '=',
  plus: '+', add: '+', 'கூட்டல்': '+', koottal: '+',
  minus: '−', subtract: '−', 'கழித்தல்': '−', kazhithal: '−',
  into: '×', times: '×', multiply: '×', x: null, 'பெருக்கல்': '×', perukkal: '×',
  by: '/', over: '/', divide: '/', upon: '/', 'வகுத்தல்': '/', vaguthal: '/',
  squared: '²', square: '²', cubed: '³', cube: '³',
  '=': '=', '+': '+', '-': '−', '−': '−', '×': '×', '*': '×', '/': '/', '(': '(', ')': ')',
};
const OPS = new Set(['=', '+', '−', '×', '/']);
const GREEK = { rho: 'ρ', theta: 'θ', lambda: 'λ', omega: 'Ω', pi: 'π', delta: 'Δ', mu: 'μ', alpha: 'α', beta: 'β', gamma: 'γ', sigma: 'σ', epsilon: 'ε', phi: 'φ', eta: 'η', tau: 'τ' };

/** Spoken words to a list of formula tokens; null if nothing formula-like was said. */
function lex(text) {
  const raw = String(text || '').replace(/([=+×*/()−])/g, ' $1 ').split(/\s+/).filter(Boolean);
  const words = raw.map((w) => w.replace(/[.,!?;:'"]/g, '')).filter(Boolean);
  const out = [];
  let cap = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const lw = w.toLowerCase();
    const phrase = PHRASES.find(([p]) => p.every((x, k) => (words[i + k] || '').toLowerCase() === x));
    if (phrase) { out.push({ t: 'op', v: phrase[1] }); i += phrase[0].length - 1; continue; }
    if (lw === 'capital' || lw === 'big') { cap = true; continue; }
    if (lw === 'small' || lw === 'the' || lw === 'of' || lw === 'a' && false) continue;
    if (/^\d+(\.\d+)?$/.test(w)) { out.push({ t: 'num', v: w }); continue; }
    if (lw in NUM) { out.push({ t: 'num', v: String(NUM[lw]) }); continue; }
    if (lw in WORDS && WORDS[lw] !== null) { out.push({ t: 'op', v: WORDS[lw] }); continue; }
    if (lw === 'is' || lw === 'and') continue;
    if (GREEK[lw]) { out.push({ t: 'var', v: cap && lw === 'delta' ? 'Δ' : GREEK[lw] }); cap = false; continue; }
    // a single letter (or a letter name said in spelling style) is a variable
    if (/^[a-z]$/i.test(w) || LETTER_WORD[lw]) {
      const l = /^[a-z]$/i.test(w) ? w : LETTER_WORD[lw];
      out.push({ t: 'var', v: cap ? l.toUpperCase() : l });
      cap = false;
      continue;
    }
    // a short symbol name written as one word ("VIR" is three variables only if every letter is a letter: keep as a name)
    out.push({ t: 'name', v: cap ? w.toUpperCase() : w });
    cap = false;
  }
  return out;
}

const superscript = (s) => [...String(s)].map((c) => SUP[c.toLowerCase()] || c).join('');

/**
 * Parse spoken words into a formula. Returns { ok, formula, words } where words is the read-back in English words.
 * ok is false when there is nothing that looks like a formula (no operator, no power, no root).
 */
export function parseFormula(text) {
  const toks = lex(text);
  if (!toks.length) return { ok: false, formula: '', words: '' };
  // join: operators get spaces; adjacent numbers/variables are written together (2 x -> 2x, 4 a c -> 4ac)
  let s = '';
  let prev = null;
  let openRoot = 0;
  for (let k = 0; k < toks.length; k++) {
    const tk = toks[k];
    if (tk.t === 'op') {
      if (tk.v === '^') {
        const nxt = toks[k + 1];
        if (nxt && (nxt.t === 'num' || nxt.t === 'var')) { s += superscript(nxt.v); k++; prev = 'term'; }
        continue;
      }
      if (tk.v === '²' || tk.v === '³' || tk.v === ')²') { s += tk.v; prev = 'term'; continue; }
      if (tk.v === '√' || tk.v === '∛') { if (prev === 'term') s += ' × '; s += `${tk.v}(`; openRoot++; prev = 'open'; continue; }
      if (tk.v === '(') { if (prev === 'term') s += ' × '; s += '('; prev = 'open'; continue; }
      if (tk.v === ')') { s += ')'; prev = 'term'; continue; }
      if (tk.v === '−' && (prev === null || prev === 'op' || prev === 'open')) { s += '−'; prev = 'open'; continue; } // a leading minus: −b
      if (OPS.has(tk.v)) {
        if (tk.v === '=' && openRoot) { s += ')'.repeat(openRoot); openRoot = 0; }
        s += ` ${tk.v} `;
        prev = 'op';
        continue;
      }
    }
    // a term
    if (prev === 'term') s += tk.t === 'name' ? ' ' : '';
    s += tk.v;
    prev = 'term';
  }
  s += ')'.repeat(openRoot);
  // √(x) with one simple term reads better as √x
  s = s.replace(/√\(([\p{L}\p{N}]+)\)/gu, '√$1').replace(/\s+/g, ' ').trim();
  const hasMath = /[=+−×/²³√∛⁰¹⁴⁵⁶⁷⁸⁹ⁿ]/.test(s);
  return { ok: hasMath, formula: s, words: hasMath ? formulaWords(s) : '' };
}

const SAY = { '=': 'equals', '+': 'plus', '−': 'minus', '×': 'times', '/': 'divided by', '(': 'open bracket', ')': 'close bracket', '√': 'square root of', '∛': 'cube root of', '²': 'squared', '³': 'cubed' };
for (const [name, c] of Object.entries(GREEK)) SAY[c] = name; // ρ is read back as rho
const UNSUP = Object.fromEntries(Object.entries(SUP).map(([k, v]) => [v, k]));

/** A formula read back in words: "V = I × R" -> "V equals I times R". */
export function formulaWords(f) {
  const out = [];
  const chars = [...String(f)];
  const stack = []; // for each open bracket: was it a root's bracket?
  let word = '';
  const flush = () => {
    if (!word) return;
    // 4ac -> 4 a c, mc -> m c (short letter groups are separate variables); longer names stay whole
    out.push(word.length <= 4 ? word.replace(/(\d)(?=\p{L})|(\p{L})(?=[\p{L}\d])/gu, (m) => `${m} `) : word);
    word = '';
  };
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c === ' ') { flush(); continue; }
    if (c === '(') { flush(); const root = chars[i - 1] === '√' || chars[i - 1] === '∛'; stack.push(root); if (!root) out.push('open bracket'); continue; }
    if (c === ')') { flush(); if (!stack.pop()) out.push('close bracket'); continue; }
    if (c === '−' && (i === 0 || chars[i - 1] === ' ' && /[=+−×/(]/.test(chars[i - 2] || '='))) { flush(); out.push('minus'); continue; }
    if (SAY[c]) { flush(); out.push(SAY[c]); continue; }
    if (UNSUP[c] !== undefined) {
      flush();
      let p = '';
      while (i < chars.length && UNSUP[chars[i]] !== undefined) p += UNSUP[chars[i++]];
      i--;
      out.push(`to the power ${p}`);
      continue;
    }
    word += c;
  }
  flush();
  return out.join(' ').replace(/\s+/g, ' ').trim();
}
