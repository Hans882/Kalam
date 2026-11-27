// commands.js — wake-word detection, intent parsing, yes/no and spelling parsing.
// Pure functions only (no DOM), so they can be unit-tested in Node.

/** Wake-word variants (after normalisation). Extend here. */
export const WAKE_WORDS = ['kalam', 'kalaam', 'kalam,', 'கலாம்', 'காலம்', 'calm', 'column', 'kalan', 'colum'];

export const YES_WORDS = ['aam', 'aama', 'aamaa', 'aamam', 'ama', 'amam', 'seri', 'sari', 'saree', 'ok', 'okay',
  'yes', 'yeah', 'yep', 'ya', 'correct', 'right', 'ஆம்', 'ஆமா', 'ஆமாம்', 'சரி', 'ஓகே', 'எஸ்'];
export const NO_WORDS = ['illai', 'illa', 'ille', 'illey', 'vendam', 'vendaam', 'venam', 'no', 'nope', 'not', 'wrong',
  'இல்லை', 'இல்ல', 'வேண்டாம்', 'வேணாம்', 'நோ'];

const TAMIL = /[஀-௿]/;
export const isTamil = (s) => TAMIL.test(s);

/** Lowercase, drop punctuation (hyphens become spaces), collapse whitespace. Tamil kept as-is. */
export function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[-–—]/g, ' ')
    .replace(/[.,!?'"“”‘’;:()]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const tokens = (s) => (normalize(s) ? normalize(s).split(' ') : []);

/** Does an utterance start with the wake word? Returns the remainder too. */
export function stripWake(text) {
  const t = tokens(text);
  if (t.length && WAKE_WORDS.includes(t[0])) return { isCommand: true, rest: t.slice(1).join(' ') };
  return { isCommand: false, rest: t.join(' ') };
}

// Tamil keywords are stems: they match any token that starts with them (case suffixes).
// Short Latin keywords (<= 3 chars) must match exactly; longer ones match as prefixes.
function tokMatch(tok, kw) {
  if (isTamil(kw)) return tok.startsWith(kw);
  if (kw.length <= 3) return tok === kw;
  return tok.startsWith(kw);
}
const hasAny = (toks, group) => group.some((kw) => toks.some((t) => tokMatch(t, kw)));

const K = {
  question: ['கேள்வி', 'kelvi', 'kaelvi', 'kelvy', 'question'],
  read: ['படி', 'வாசி', 'padi', 'padikka', 'vaasi', 'read'],
  repeat: ['திரும்ப', 'மறுபடி', 'thirumba', 'thirumbi', 'marupadi', 'repeat', 'again'],
  slow: ['மெல்ல', 'மெது', 'mella', 'medhu', 'methu', 'slow'],
  fast: ['வேக', 'vega', 'fast', 'quick'],
  line: ['வரி', 'பாயிண்ட', 'பாய்ண்ட', 'vari', 'line', 'point'],
  thisLast: ['இந்த', 'அந்த', 'கடைசி', 'indha', 'intha', 'andha', 'antha', 'kadaisi', 'this', 'that', 'last', 'current'],
  delete: ['நீக்க', 'அழி', 'டெலி', 'டிலீ', 'டெலீ', 'neekku', 'neeku', 'azhi', 'delete', 'remove', 'erase'],
  new: ['புது', 'புதிய', 'pudhu', 'puthu', 'pudhiya', 'new'],
  undo: ['அன்டு', 'அண்டு', 'அன்டூ', 'அன்டோ', 'undo', 'undue', 'andu'],
  next: ['அடுத்த', 'adutha', 'aduththa', 'next'],
  prev: ['முந்தைய', 'முந்தின', 'முன்', 'munthaya', 'mundhaya', 'mundhina', 'previous', 'back', 'before'],
  time: ['நேர', 'நிமிட', 'neram', 'nimisham', 'time', 'minute'],
  left: ['பாக்கி', 'மீதி', 'baaki', 'baki', 'bakki', 'meedhi', 'left', 'remaining', 'pending'],
  answer: ['பதில', 'badhil', 'bathil', 'pathil', 'padhil', 'answer'],
  my: ['என்', 'en', 'my', 'ennoda', 'enoda'],
  all: ['எல்லா', 'ella', 'all', 'every'],
  stop: ['நில்', 'நிறுத்த', 'nillu', 'nil', 'niruthu', 'stop', 'wait'],
  spell: ['ஸ்பெல்', 'spell'],
  done: ['முடிஞ்ச', 'முடிந்த', 'முடிச்ச', 'mudinj', 'mudinch', 'mudinth', 'done', 'finish', 'complete', 'over'],
  help: ['உதவி', 'udhavi', 'uthavi', 'help', 'commands'],
  submit: ['சப்மிட', 'submit', 'sabmit'],
};
K.readish = [...K.read, ...K.repeat];

/** Intent table: all `req` groups must match; `opt` groups add to the score. Order breaks ties. */
const INTENTS = [
  { intent: 'READ_QUESTION', req: ['question', 'NUMBER'], opt: ['read'] },
  { intent: 'READ_LINE', req: ['line', 'readish'], opt: ['thisLast'] },
  { intent: 'DELETE_LINE', req: ['delete'], opt: ['line', 'thisLast'] },
  { intent: 'NEW_POINT', req: ['new', 'line'], opt: [] },
  { intent: 'READ_ALL', req: ['all', 'answer'], opt: ['read'] },
  { intent: 'READ_ANSWER', req: ['answer', 'read'], opt: ['my'] },
  { intent: 'PENDING', req: ['left', 'question'], opt: [] },
  { intent: 'NEXT_Q', req: ['next', 'question'], opt: [] },
  { intent: 'PREV_Q', req: ['prev', 'question'], opt: [] },
  { intent: 'REPEAT', req: ['question', 'read'], opt: [] },
  { intent: 'REPEAT', req: ['repeat'], opt: ['question', 'read'] },
  { intent: 'SLOWER', req: ['slow'], opt: ['read'] },
  { intent: 'FASTER', req: ['fast'], opt: ['read'] },
  { intent: 'UNDO', req: ['undo'], opt: [] },
  { intent: 'TIME_LEFT', req: ['time'], opt: ['left'] },
  { intent: 'STOP', req: ['stop'], opt: [] },
  { intent: 'SPELL', req: ['spell'], opt: [] },
  { intent: 'SPELL_END', req: ['done'], opt: [] },
  { intent: 'HELP', req: ['help'], opt: [] },
  { intent: 'SUBMIT', req: ['submit'], opt: [] },
];

const NUMBERS = [
  [1, ['முதல', 'ஒன்ற', 'ஒண்ணு', 'ஒன்னு'], ['onnu', 'mudhal', 'muthal', 'modhal', 'first', 'one', 'won']],
  [2, ['இரண்ட', 'ரெண்ட', 'இரெண்ட'], ['rendu', 'irandu', 'randu', 'irandavadhu', 'rendavadhu', 'second', 'two']],
  [3, ['மூன்ற', 'மூணு', 'மூனு'], ['moonu', 'moondru', 'munu', 'moondravadhu', 'third', 'three', 'tree']],
  [4, ['நான்க', 'நாலு', 'நாலாவது'], ['naalu', 'nangu', 'fourth', 'four']],
  [5, ['ஐந்த', 'அஞ்சு'], ['anju', 'aindhu', 'fifth', 'five']],
];

/** Find a question number in tokens (digits, Tamil, romanised Tamil, English). */
export function parseNumber(toks) {
  for (const t of toks) {
    if (/^\d+$/.test(t)) return parseInt(t, 10);
    const d = t.match(/^(?:q|question)(\d+)$/);
    if (d) return parseInt(d[1], 10);
    for (const [n, ta, lat] of NUMBERS) {
      if (ta.some((s) => t.startsWith(s)) || lat.includes(t)) return n;
    }
  }
  return null;
}

const INSTEAD = ['பதிலா', 'பதிலாக', 'badhila', 'bathila', 'pathila', 'padhila', 'badhilaa', 'pathilaa'];
const DATIVE = ['க்கு', 'கு', 'kku', 'ku', 'ukku', 'uku'];
const PUT = /^(போடு|போட்டு|வை|எழுது|podu|pottu|vai|ezhudh|ezhuth|put|write|pannu|பண்ணு)/;

function parseReplace(toks) {
  const s = toks.join(' ');
  let m = s.match(/^replace (.+?) (?:with|by) (.+)$/);
  if (m) return { x: m[1], y: m[2] };
  m = s.match(/^instead of (.+?) (?:put|write|say) (.+)$/);
  if (m) return { x: m[1], y: m[2] };
  m = s.match(/^(?:put |write )?(.+?) instead of (.+)$/);
  if (m) return { x: m[2], y: m[1] };
  const i = toks.findIndex((t) => INSTEAD.includes(t));
  if (i > 0) {
    let xs = toks.slice(0, i);
    let ys = toks.slice(i + 1);
    if (xs.length > 1 && DATIVE.includes(xs[xs.length - 1])) xs = xs.slice(0, -1);
    xs[xs.length - 1] = xs[xs.length - 1].replace(/க்கு$/, '');
    while (ys.length > 1 && PUT.test(ys[ys.length - 1])) ys = ys.slice(0, -1);
    if (xs.join('') && ys.length) return { x: xs.join(' '), y: ys.join(' ') };
  }
  return null;
}

/** Parse the text after the wake word into { intent, ...params }. */
export function parseCommand(rest) {
  const toks = tokens(rest);
  if (!toks.length) return { intent: 'UNKNOWN' };
  const rep = parseReplace(toks);
  if (rep) return { intent: 'REPLACE', ...rep };
  const num = parseNumber(toks);
  let best = null;
  for (const def of INTENTS) {
    const ok = def.req.every((g) => (g === 'NUMBER' ? num !== null : hasAny(toks, K[g])));
    if (!ok) continue;
    const score = def.req.length * 2 + def.opt.filter((g) => hasAny(toks, K[g])).length;
    if (!best || score > best.score) best = { def, score };
  }
  if (!best) return { intent: 'UNKNOWN' };
  const out = { intent: best.def.intent };
  if (out.intent === 'READ_QUESTION') out.n = num;
  return out;
}

/** 'yes' | 'no' | null. "No" wins if both appear ("not correct"). */
export function parseYesNo(text) {
  const w = stripWake(text);
  const toks = tokens(w.rest);
  if (!toks.length || toks.length > 5) return null;
  const m = (list) => toks.some((t) => list.some((kw) => (isTamil(kw) ? t.startsWith(kw.replace(/்$/, '')) : t === kw)));
  if (m(NO_WORDS)) return 'no';
  if (m(YES_WORDS)) return 'yes';
  return null;
}

const LETTER_NAMES = {
  ay: 'a', aye: 'a', bee: 'b', be: 'b', see: 'c', sea: 'c', cee: 'c', dee: 'd', ee: 'e', ef: 'f', eff: 'f',
  gee: 'g', ji: 'g', aitch: 'h', edge: 'h', eye: 'i', jay: 'j', kay: 'k', el: 'l', ell: 'l', em: 'm', en: 'n',
  oh: 'o', pee: 'p', pea: 'p', queue: 'q', cue: 'q', are: 'r', ar: 'r', ess: 's', es: 's', tea: 't', tee: 't',
  you: 'u', vee: 'v', ex: 'x', why: 'y', zed: 'z', zee: 'z',
};
const FILLER = new Set(['and', 'then', 'the', 'is', 'letter', 'next', 'small', 'kalam', 'ok', 'okay']);

/** Turn spelt speech ("C for cat", "capital C", "double L", "C H L O") into letters. */
export function parseSpelling(text) {
  const toks = String(text || '').toLowerCase().replace(/[.,!?'"]/g, ' ').split(/\s+/).filter(Boolean);
  const out = [];
  let cap = false;
  let times = 1;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t === 'double' && toks[i + 1] === 'you') { out.push(cap ? 'W' : 'w'); cap = false; i++; continue; }
    if (t === 'capital' || t === 'caps' || t === 'big') { cap = true; continue; }
    if (t === 'double') { times = 2; continue; }
    if (t === 'triple') { times = 3; continue; }
    if ((t === 'for' || t === 'as') && i + 1 < toks.length) { i += toks[i + 1] === 'in' ? 2 : 1; continue; }
    if (t === 'space') { out.push(' '); continue; }
    if (t === 'hyphen' || t === 'dash') { out.push('-'); continue; }
    if (FILLER.has(t)) continue;
    let L = null;
    if (/^[a-z0-9]$/.test(t)) L = t;
    else if (LETTER_NAMES[t]) L = LETTER_NAMES[t];
    else if (/^[a-z]+$/.test(t)) { out.push(...t.split('')); cap = false; times = 1; continue; }
    if (!L) continue;
    const s = cap ? L.toUpperCase() : L;
    for (let k = 0; k < times; k++) out.push(s);
    cap = false; times = 1;
  }
  return out;
}

/** True if an utterance looks like letters rather than words (used while asking about a flagged word). */
export function isSpellingLike(text) {
  const toks = String(text || '').toLowerCase().replace(/[.,!?]/g, ' ').split(/\s+/).filter(Boolean);
  if (toks.length < 2) return false;
  const letterish = toks.filter((t) => /^[a-z]$/.test(t) || LETTER_NAMES[t] || ['capital', 'double', 'for'].includes(t));
  return letterish.length / toks.length >= 0.6;
}
