// commands.js — wake-word detection, intent parsing, yes/no and spelling parsing.
// Pure functions only (no DOM), so they can be unit-tested in Node.
import { similarity } from './glossary.js';

/** Wake-word variants (after normalisation). Extend here. */
// Chrome's Tamil recogniser often writes "Kalam" as களம் / கலம் (real Tamil words), and the English one as
// "callum", "kallam" etc. Only the FIRST word of an utterance is checked against this list.
export const WAKE_WORDS = ['kalam', 'kalaam', 'kalam,', 'calm', 'column', 'kalan', 'colum', 'callum', 'calum', 'kallam', 'kalum',
  'kalem', 'kalim', 'galam', 'kolam', 'kalaame', 'kalama', 'calam', 'qalam', 'khalam', 'kalamm',
  'கலாம்', 'காலம்', 'களம்', 'கலம்', 'கலாம', 'காலம', 'கழம்', 'கலாமே', 'களாம்', 'காலாம்', 'கல்லம்'];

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

// ---------- aliases and phonetic matching ----------
// data/aliases.json is loaded once at boot (main.js) or by the tests, then set here. Aliases are applied
// to the COMMAND part after the wake word only, never to dictation.
let ALIAS = { commands: {}, commands_not_while_waiting: {}, words: {}, numbers: {}, yes: [], no: [] };
let wordRev = new Map();
let numRev = new Map();
let cmdAlias = [];

export function setAliases(a) {
  ALIAS = { commands: {}, commands_not_while_waiting: {}, words: {}, numbers: {}, yes: [], no: [], ...(a || {}) };
  wordRev = new Map();
  for (const [canon, list] of Object.entries(ALIAS.words)) for (const w of list) wordRev.set(normalize(w), canon);
  numRev = new Map();
  for (const [n, list] of Object.entries(ALIAS.numbers)) for (const w of list) numRev.set(normalize(w), String(n));
  cmdAlias = [];
  for (const [key, notWaiting] of [['commands', false], ['commands_not_while_waiting', true]]) {
    for (const [intent, list] of Object.entries(ALIAS[key])) {
      for (const p of list) cmdAlias.push({ intent, phrase: normalize(p), notWaiting });
    }
  }
}

/**
 * Rough sound-alike form: dh/d/th/t alike, v/w alike, doubled letters collapsed, aa=a, ee=i, oo=u,
 * a trailing u/a dropped. Tamil script is left as is. Used only for command matching.
 */
export function phon(word) {
  let s = String(word || '').toLowerCase();
  if (TAMIL.test(s)) return s;
  s = s.replace(/dh|th|d/g, 't').replace(/w/g, 'v').replace(/aa+/g, 'a').replace(/ee+/g, 'i').replace(/oo+/g, 'u')
    .replace(/(.)\1+/g, '$1');
  const t = s.replace(/[ua]$/, '');
  return t.length >= 2 ? t : s;
}
/** Sound-alike similarity 0..1 (same first sound required). */
export function phonSim(a, b) {
  const x = phon(a);
  const y = phon(b);
  if (!x || !y || x[0] !== y[0]) return 0;
  return similarity(x, y);
}
export const FUZZY = 0.75;

// Words that add nothing to a command ("Kalam, please read the question").
const CMD_FILLER = new Set(['please', 'konjam', 'கொஞ்சம்', 'pannunga', 'பண்ணுங்க', 'pannungal', 'pannunga', 'seri', 'சரி', 'ok', 'okay',
  'the', 'a', 'can', 'could', 'will', 'you', 'ஒரு', 'oru', 'hey']);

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
function fuzzyMatch(tok, kw) {
  return !isTamil(kw) && !isTamil(tok) && kw.length >= 4 && tok.length >= 4 && phonSim(tok, kw) >= FUZZY;
}
const hasAny = (toks, group, fuzzy = false) => group.some((kw) => toks.some((t) => tokMatch(t, kw) || (fuzzy && fuzzyMatch(t, kw))));

const K = {
  question: ['கேள்வி', 'kelvi', 'kaelvi', 'kelvy', 'question'],
  read: ['படி', 'வாசி', 'padi', 'padikka', 'vaasi', 'vasi', 'read', 'sollu', 'சொல்லு', 'tell', 'say', 'speak', 'play'],
  repeat: ['திரும்ப', 'மறுபடி', 'மீண்டும்', 'thirumba', 'thirumbi', 'marupadi', 'marubadi', 'meendum', 'repeat', 'again', 'replay', 'once'],
  slow: ['மெல்ல', 'மெது', 'mella', 'medhu', 'methu', 'slow'],
  fast: ['வேக', 'vega', 'fast', 'quick'],
  line: ['வரி', 'பாயிண்ட', 'பாய்ண்ட', 'vari', 'line', 'point', 'sentence'],
  last: ['கடைசி', 'kadaisi', 'kadasi', 'kadaisiya', 'last', 'final'],
  thisLast: ['இந்த', 'அந்த', 'கடைசி', 'indha', 'intha', 'andha', 'antha', 'kadaisi', 'this', 'that', 'last', 'current'],
  delete: ['நீக்க', 'அழி', 'எடுத்து', 'தூக்கு', 'டெலி', 'டிலீ', 'டெலீ', 'neekku', 'neeku', 'nikku', 'azhi', 'azhichu', 'eduthu', 'thookku',
    'delete', 'remove', 'erase', 'clear', 'scratch', 'cut'],
  new: ['புது', 'புதிய', 'pudhu', 'puthu', 'pudhiya', 'new'],
  undo: ['அன்டு', 'அண்டு', 'அன்டூ', 'அன்டோ', 'undo', 'undue', 'andu'],
  next: ['அடுத்த', 'adutha', 'aduththa', 'next', 'forward', 'following', 'skip'],
  prev: ['முந்தைய', 'முந்தின', 'முன்', 'munthaya', 'mundhaya', 'mundhina', 'munnadi', 'previous', 'back', 'before', 'earlier', 'prior'],
  time: ['நேர', 'நிமிட', 'neram', 'nimisham', 'nimidam', 'time', 'minute', 'clock', 'timer', 'long'],
  left: ['பாக்கி', 'மீதி', 'baaki', 'baki', 'bakki', 'meedhi', 'left', 'remaining', 'pending'],
  answer: ['பதில', 'badhil', 'bathil', 'pathil', 'padhil', 'answer'],
  my: ['என்', 'en', 'my', 'ennoda', 'enoda'],
  all: ['எல்லா', 'ella', 'all', 'every'],
  whole: ['முழு', 'muzhu', 'muluva', 'whole', 'entire', 'full'],
  stop: ['நில்', 'நிறுத்த', 'nillu', 'nil', 'niruthu', 'stop', 'wait'],
  spell: ['ஸ்பெல்', 'spell'],
  done: ['முடிஞ்ச', 'முடிந்த', 'முடிச்ச', 'mudinj', 'mudinch', 'mudinth', 'done', 'finish', 'complete', 'over'],
  where: ['எங்க', 'எங்கே', 'enga', 'engae', 'where', 'status'],
  help: ['உதவி', 'udhavi', 'uthavi', 'help', 'commands'],
  edit: ['replace', 'edit', 'மாற்று', 'maatru', 'maathu', 'change', 'correct'],
  submit: ['சப்மிட', 'submit', 'sabmit'],
  // real board paper: either/or parts and multiple-choice options
  option: ['ஆப்ஷ', 'ஆப்ச', 'option', 'opshan', 'opsan', 'obshan'],
  part: ['பார்ட்', 'பகுதி', 'part', 'paguthi', 'bagam', 'bhagam'],
  answering: ['எழுதுற', 'எழுதறே', 'எழுதப்போற', 'ezhudhur', 'ezhuthur', 'ezhudharen', 'answering', 'choose', 'choosing', 'select', 'pick',
    'attempt', 'attempting', 'doing'],
  // marks and word count (factual only)
  marks: ['மார்க்', 'மதிப்பெண்', 'mark', 'maark', 'mathippen', 'madhippen'],
  total: ['மொத்த', 'total', 'mottham', 'motham', 'mothaa', 'motha', 'mottha', 'motta', 'overall'],
  words: ['வார்த்தை', 'வார்த்த', 'வேர்ட்', 'word', 'vaarthai', 'varthai', 'vaarththai'],
  // review room, formula, paragraph, rough work
  review: ['சரிபார்', 'ரிவ்யூ', 'review', 'saripaar', 'sari paar', 'check', 'verify'],
  formula: ['சூத்திர', 'ஃபார்முல', 'பார்முல', 'formula', 'soothiram', 'suthiram', 'soothram', 'equation'],
  paragraph: ['பத்தி', 'பாரா', 'பாராகிரா', 'paragraph', 'para', 'pathi'],
  rough: ['ரஃப்', 'ராஃப்', 'ரஃப', 'rough', 'raf', 'scratch'],
  goBack: ['போ', 'back', 'return', 'go', 'po', 'thirumbi'],
};
K.readish = [...K.read, ...K.repeat];
K.partword = [...K.part, ...K.answering];

/** Intent table: all `req` groups must match; `opt` groups add to the score. Order breaks ties. */
const INTENTS = [
  { intent: 'TOTAL_MARKS', req: ['total', 'marks'], opt: [] },
  { intent: 'MARKS', req: ['marks', 'NUMBER'], opt: ['question'] },
  { intent: 'MARKS', req: ['marks'], opt: ['question'] },
  { intent: 'READ_ROUGH', req: ['rough', 'readish'], opt: [] },
  { intent: 'BACK_TO_ANSWER', req: ['goBack', 'answer'], opt: [] },
  { intent: 'ROUGH', req: ['rough'], opt: [] },
  { intent: 'NEW_PARAGRAPH', req: ['new', 'paragraph'], opt: [] },
  { intent: 'STOP_REVIEW', req: ['stop', 'review'], opt: [] },
  { intent: 'REVIEW', req: ['review'], opt: ['answer', 'all', 'my'] },
  { intent: 'FORMULA', req: ['formula'], opt: [] },
  { intent: 'CHOOSE_PART', req: ['partword', 'NUMBER', 'LETTER'], opt: ['question'] },
  { intent: 'CHOOSE_PART', req: ['partword', 'LETTER'], opt: [] },
  { intent: 'OPTION', req: ['option', 'LETTER'], opt: ['answer'] },
  { intent: 'OPTION', req: ['answer', 'LETTER'], opt: [] },
  { intent: 'READ_QUESTION', req: ['question', 'NUMBER'], opt: ['read'] },
  { intent: 'DELETE_LINES', req: ['delete', 'last', 'line', 'COUNT'], opt: [] },
  { intent: 'DELETE_LINES', req: ['delete', 'line', 'COUNT'], opt: ['last'] },
  { intent: 'DELETE_ANSWER', req: ['delete', 'answer'], opt: ['whole', 'thisLast', 'all'] },
  { intent: 'DELETE_ANSWER', req: ['delete', 'whole'], opt: ['answer', 'all'] },
  { intent: 'DELETE_ANSWER', req: ['delete', 'all'], opt: ['line', 'answer'] },
  { intent: 'READ_LINE', req: ['line', 'readish'], opt: ['thisLast'] },
  { intent: 'DELETE_LINE', req: ['delete'], opt: ['line', 'thisLast'] },
  { intent: 'NEW_POINT', req: ['new', 'line'], opt: [] },
  { intent: 'READ_ALL', req: ['all', 'answer'], opt: ['read'] },
  { intent: 'READ_ALL', req: ['all', 'read'], opt: ['answer'] },
  { intent: 'READ_ANSWER', req: ['answer', 'read'], opt: ['my'] },
  { intent: 'PENDING', req: ['left', 'question'], opt: [] },
  { intent: 'NEXT_Q', req: ['next', 'question'], opt: [] },
  { intent: 'PREV_Q', req: ['prev', 'question'], opt: [] },
  { intent: 'NEXT_Q', req: ['next'], opt: [] },
  { intent: 'PREV_Q', req: ['prev'], opt: [] },
  { intent: 'REPEAT', req: ['question', 'read'], opt: [] },
  { intent: 'REPEAT', req: ['repeat'], opt: ['question', 'read'] },
  { intent: 'SLOWER', req: ['slow'], opt: ['read'] },
  { intent: 'FASTER', req: ['fast'], opt: ['read'] },
  { intent: 'UNDO', req: ['undo'], opt: [] },
  { intent: 'TIME_LEFT', req: ['time'], opt: ['left'] },
  { intent: 'WHERE_AM_I', req: ['where'], opt: [] },
  { intent: 'STOP', req: ['stop'], opt: [] },
  { intent: 'SPELL', req: ['spell'], opt: [] },
  { intent: 'SPELL_END', req: ['done'], opt: [] },
  { intent: 'WORD_COUNT', req: ['words'], opt: [] },
  { intent: 'HELP', req: ['help'], opt: [] },
  { intent: 'SUBMIT', req: ['submit'], opt: [] },
];

// [number, Tamil-script stems, exact Latin words, Latin stems]. Stems also catch ordinals:
// "moonaavadhu", "moondravadhu", "rendavadhu", "naalavadhu", "anjaavadhu" are all one stem each.
const NUMBERS = [
  [1, ['முதல', 'ஒன்', 'ஒண்'], ['one', 'first', 'won'], ['mudhal', 'muthal', 'modhal', 'mudal', 'onn']],
  [2, ['இரண்', 'ரெண்', 'இரெண்'], ['two', 'second'], ['rend', 'irand', 'rand']],
  [3, ['மூன்', 'மூண', 'மூன'], ['three', 'tree', 'third'], ['moon', 'moond', 'mundr']],
  [4, ['நான்க', 'நால', 'நாலா'], ['four', 'fourth'], ['naal', 'nang']],
  [5, ['ஐந்', 'அஞ்ச'], ['five', 'fifth'], ['anj', 'aindh', 'ainth']],
];

/** Find a question number in tokens (digits, Tamil, romanised Tamil, English). */
export function parseNumber(toks) {
  for (const t of toks) {
    if (/^\d+[a-z]?$/.test(t)) return parseInt(t, 10); // "34" or "34b"
    const d = t.match(/^(?:q|question)(\d+)$/);
    if (d) return parseInt(d[1], 10);
    for (const [n, ta, exact, stems] of NUMBERS) {
      if (ta.some((x) => t.startsWith(x)) || exact.includes(t) || stems.some((x) => t.startsWith(x))) return n;
    }
  }
  return null;
}

// Letter names for parts and options: English letter names, and Tamil-script ones from the ta-IN recogniser.
const LETTER_WORDS = { ay: 'a', ae: 'a', ey: 'a', bee: 'b', be: 'b', bi: 'b', see: 'c', sea: 'c', si: 'c', cee: 'c', dee: 'd', di: 'd',
  'ஏ': 'a', 'எ': 'a', 'பி': 'b', 'பீ': 'b', 'சி': 'c', 'சீ': 'c', 'டி': 'd', 'டீ': 'd' };
export const letterOf = (t) => (/^[a-z]$/.test(t) ? t : LETTER_WORDS[t] || null);

/**
 * The part or option letter in a command: "34b", "34 b", "part b", "option c", "ஆப்ஷன் சி".
 * Only a letter right after a number or after an option/part word counts, so the "i" of "I'm answering" is never a letter.
 */
export function parseLetter(toks) {
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const glued = t.match(/^\d+([a-z])$/);
    if (glued) return glued[1];
    const after = /^\d+$/.test(t) || [...K.option, ...K.part, 'answer'].some((kw) => tokMatch(t, kw));
    if (after && i + 1 < toks.length) {
      const l = letterOf(toks[i + 1]);
      if (l) return l;
    }
  }
  return null;
}

const INSTEAD = ['பதிலா', 'பதிலாக', 'badhila', 'bathila', 'pathila', 'padhila', 'badhilaa', 'pathilaa'];
const DATIVE = ['க்கு', 'கு', 'kku', 'ku', 'ukku', 'uku'];
const PUT = /^(போடு|போட்டு|வை|எழுது|podu|pottu|vai|ezhudh|ezhuth|put|write|pannu|பண்ணு)/;

// Chrome often hears "replace" as replaced / replays / "re place"; accept those when the sentence is clearly "X with Y".
const REPLACE_VERBS = new Set(['replace', 'replaced', 'replaces', 'replacing', 'replays', 'replase', 'replice', 'replac', 'place', 'replay', 'reply', 'replies']);
const WEAK_VERBS = new Set(['place', 'replay', 'reply', 'replies']); // real words too: only a replace when the sentence has "with / by"
const SEP_WITH = '(?:with|wit|wid|weth|by)';
const SEP_TO = '(?:to|into|for)';
const cleanSpan = (t) => t.replace(/^(?:the )?words? /, '').replace(/ (?:in|on) (?:the |this |that )?(?:last |current )?(?:line|sentence|answer|point)$/, '').trim();

function parseReplace(toks) {
  let t = toks.slice();
  // Chrome often writes the verb as two words: "re place", "where place", "were place", "rip place" ("where" would otherwise read as WHERE_AM_I).
  if (t.length > 3 && /^(re|ree|ri|rip|ripe|rey|rp|where|were|wear|we|are)$/.test(t[0]) && /^(place|plays|lace)$/.test(t[1]) && t.some((w, i) => i > 1 && /^(with|wit|wid|weth|by|to|into|for)$/.test(w))) t = ['replace', ...t.slice(2)];
  else if (t[0] === 're' && t[1] === 'place') t = ['replace', ...t.slice(2)];
  else if (REPLACE_VERBS.has(t[0]) && (!WEAK_VERBS.has(t[0]) || t.some((w, i) => i > 1 && /^(with|wit|wid|weth|by)$/.test(w)))) t[0] = 'replace';
  const s = t.join(' ');
  let m = s.match(new RegExp(`^replace (.+?) ${SEP_WITH} (.+)$`)) || s.match(new RegExp(`^(?:replace|change|correct|edit) (.+?) ${SEP_TO} (.+)$`)) || s.match(new RegExp(`^(?:change|correct|edit) (.+?) ${SEP_WITH} (.+)$`));
  if (m) {
    const x = cleanSpan(m[1]);
    const y = cleanSpan(m[2]);
    if (x && y) return { x, y };
  }
  m = s.match(/^instead of (.+?) (?:put|write|say) (.+)$/);
  if (m) return { x: m[1], y: m[2] };
  m = s.match(/^(?:put |write )?(.+?) instead of (.+)$/);
  if (m) return { x: m[2], y: m[1] };
  const i = toks.findIndex((t) => INSTEAD.includes(t));
  if (i > 0) {
    let xs = toks.slice(0, i);
    if (xs.length > 1 && REPLACE_VERBS.has(xs[0]) && xs[0] !== 'place') xs = xs.slice(1);
    let ys = toks.slice(i + 1);
    if (xs.length > 1 && DATIVE.includes(xs[xs.length - 1])) xs = xs.slice(0, -1);
    xs[xs.length - 1] = xs[xs.length - 1].replace(/க்கு$/, '');
    while (ys.length > 1 && PUT.test(ys[ys.length - 1])) ys = ys.slice(0, -1);
    if (xs.join('') && ys.length) return { x: xs.join(' '), y: ys.join(' ') };
  }
  return null;
}

// How many lines "delete last N lines" means (2–9): digits, Tamil, romanised Tamil, English.
const COUNTS = [
  [2, ['இரண்', 'ரெண்'], ['two'], ['rend', 'irand']],
  [3, ['மூன்', 'மூணு', 'மூன'], ['three'], ['moon']],
  [4, ['நான்க', 'நாலு'], ['four'], ['naal']],
  [5, ['ஐந்', 'அஞ்ச'], ['five'], ['anj']],
  [6, ['ஆறு'], ['six'], ['aaru', 'aaru']],
  [7, ['ஏழு'], ['seven'], ['ezhu']],
  [8, ['எட்டு'], ['eight'], ['ettu']],
  [9, ['ஒன்பது', 'ஒம்பது'], ['nine'], ['ombodhu', 'onbadhu', 'onbathu']],
];
export function parseCount(toks) {
  for (const t of toks) {
    if (/^[2-9]$/.test(t)) return parseInt(t, 10);
    for (const [n, ta, exact, stems] of COUNTS) {
      if (ta.some((x) => t.startsWith(x)) || exact.includes(t) || stems.some((x) => t.startsWith(x))) return n;
    }
  }
  return null;
}

/** Drop filler words and map known mis-hearings to the word that was meant. */
function prepare(raw) {
  const toks = raw.filter((t) => !CMD_FILLER.has(t)).map((t) => wordRev.get(t) || t);
  // "question to" -> "question 2": a number mis-heard as a small word, only right after the word "question"
  const qi = toks.findIndex((t) => K.question.some((kw) => tokMatch(t, kw)));
  if (qi >= 0 && qi + 1 < toks.length && !hasAny(toks, K.next) && !hasAny(toks, K.prev)) {
    const n = numRev.get(toks[qi + 1]);
    if (n) toks[qi + 1] = n;
  }
  return toks;
}

function helpTopic(toks) {
  if (hasAny(toks, K.review) || hasAny(toks, K.marks) || hasAny(toks, K.words)) return 'review';
  if (hasAny(toks, K.formula) || hasAny(toks, K.rough) || hasAny(toks, K.paragraph)) return 'write';
  if (hasAny(toks, K.option) || hasAny(toks, K.part)) return 'paper';
  if (hasAny(toks, K.spell)) return 'spell';
  if (hasAny(toks, K.delete) || hasAny(toks, K.edit)) return 'edit';
  if (hasAny(toks, K.time) || hasAny(toks, K.next) || hasAny(toks, K.prev) || hasAny(toks, K.left)) return 'nav';
  if (hasAny(toks, K.question) || hasAny(toks, K.undo) || hasAny(toks, K.submit) || hasAny(toks, K.read)) return 'basic';
  return null;
}

function matchIntent(toks, fuzzy, rawLetter = null) {
  const has = (g) => hasAny(toks, K[g], fuzzy);
  if (has('help')) {
    const topic = helpTopic(toks.filter((t) => !K.help.some((kw) => tokMatch(t, kw))));
    return topic ? { intent: 'HELP', topic } : { intent: 'HELP' };
  }
  const num = parseNumber(toks);
  const count = parseCount(toks);
  const letter = rawLetter ?? parseLetter(toks); // found before filler words ("a") are dropped
  let best = null;
  for (const def of INTENTS) {
    const ok = def.req.every((g) => (g === 'NUMBER' ? num !== null : g === 'COUNT' ? count !== null : g === 'LETTER' ? letter !== null : has(g)));
    if (!ok) continue;
    const score = def.req.length * 2 + def.opt.filter(has).length;
    if (!best || score > best.score) best = { def, score };
  }
  if (!best) return { intent: 'UNKNOWN' };
  const out = { intent: best.def.intent };
  if (out.intent === 'READ_QUESTION') { out.n = num; if (letter) out.part = letter; }
  if (out.intent === 'CHOOSE_PART') { out.part = letter; if (num !== null) out.n = num; }
  if (out.intent === 'OPTION') out.option = letter;
  if (out.intent === 'MARKS' && num !== null) { out.n = num; if (letter) out.part = letter; }
  if (out.intent === 'DELETE_LINES') out.n = count;
  if ((out.intent === 'READ_LINE' || out.intent === 'DELETE_LINE') && has('last')) out.last = true;
  return out;
}

/** A whole command said as one word or phrase that Chrome tends to mishear ("and" for "undo"). */
function aliasCommand(toks, { waiting = false } = {}) {
  const phrase = toks.join(' ');
  const single = toks.length === 1;
  const usable = cmdAlias.filter((a) => !(waiting && a.notWaiting));
  const exact = usable.find((a) => a.phrase === phrase);
  if (exact) return { intent: exact.intent };
  const sound = usable.find((a) => a.phrase.replace(/ /g, '') === phrase.replace(/ /g, '') || (single && !a.phrase.includes(' ') && a.phrase.length >= 4 && phon(a.phrase) === phon(phrase)));
  if (sound) return { intent: sound.intent };
  if (single && phrase.length >= 4) {
    const near = usable.find((a) => !a.phrase.includes(' ') && a.phrase.length >= 4 && !isTamil(a.phrase) && phonSim(a.phrase, phrase) >= FUZZY);
    if (near) return { intent: near.intent };
  }
  return null;
}

/**
 * Parse the text after the wake word into { intent, ...params }.
 * opts.waiting: Kalam is waiting for yes/no (a few aliases, like "adhu vendam" = undo, are then off).
 * opts.strict: exact keywords and aliases only, no sound-alike matching.
 */
export function parseCommand(rest, opts = {}) {
  // "ரிப்ளேஸ் X வித் Y" (English said in Tamil medium) -> "replace X with Y"; other words stay as said
  const raw = tokens(rest).map((t) => (['replace', 'with'].includes(wordRev.get(t)) ? wordRev.get(t) : t));
  if (!raw.length) return { intent: 'UNKNOWN' };
  // replace is parsed on the words as said (only leading/trailing filler is trimmed)
  let a = 0;
  let b = raw.length;
  while (a < b && CMD_FILLER.has(raw[a])) a++;
  while (b > a && ['please', 'pannunga', 'பண்ணுங்க'].includes(raw[b - 1])) b--;
  const rep = parseReplace(raw.slice(a, b));
  if (rep) return { intent: 'REPLACE', ...rep };
  // "replace" said without a complete "X with Y": do not guess another command from the rest of the words.
  if (/^(replace|replaced|replaces)$/.test(raw[a])) return { intent: 'UNKNOWN' };
  if (/^(re|ree|ri|rip|ripe|rey|rp|where|were|wear|we|are)$/.test(raw[a]) && /^(place|plays|lace)$/.test(raw[a + 1] || '')) return { intent: 'UNKNOWN' }; // "where place" = replace, not WHERE_AM_I
  const toks = prepare(raw);
  if (!toks.length) return { intent: 'UNKNOWN' };
  // the part/option letter comes from the words as heard: "a" is also a filler word and would be lost
  const rawLetter = parseLetter(raw.map((t) => wordRev.get(t) || t));
  const al = aliasCommand(toks, opts);
  if (al) return al;
  const exact = matchIntent(toks, false, rawLetter);
  if (exact.intent !== 'UNKNOWN' || opts.strict) return exact;
  return matchIntent(toks, true, rawLetter);
}

/** 'yes' | 'no' | null. "No" wins if both appear ("not correct"). Used only while Kalam is waiting for an answer. */
export function parseYesNo(text) {
  const w = stripWake(text);
  const toks = tokens(w.rest);
  if (!toks.length || toks.length > 5) return null;
  const m = (list, extra) => toks.some((t) => [...list, ...extra].some((kw) => {
    const k = normalize(kw);
    if (isTamil(k)) return t.startsWith(k.replace(/்$/, ''));
    return t === k || (t.length >= 3 && k.length >= 3 && !isTamil(t) && phon(t) === phon(k));
  }));
  if (m(NO_WORDS, ALIAS.no)) return 'no';
  if (m(YES_WORDS, ALIAS.yes)) return 'yes';
  return null;
}

// ---------- finding a command in what was heard ----------
const STRONG_WAKE = new Set(['kalam', 'kalaam', 'கலாம்', 'காலம்']);
// "Dr. A.P.J. Abdul Kalam" in an essay is a name, not a command.
const NAME_BEFORE = new Set(['abdul', 'apj', 'j', 'p', 'a', 'dr', 'mr', 'sir', 'late', 'president', 'அப்துல்', 'டாக்டர்']);

/** Split a sentence at the wake word: { pre, rest, atStart } or null. A mid-sentence wake word must be a strong one. */
export function splitAtWake(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const n = normalize(words[i]);
    if (!n) continue;
    if (i === 0 ? WAKE_WORDS.includes(n) : STRONG_WAKE.has(n) && !NAME_BEFORE.has(normalize(words[i - 1]))) {
      return { pre: words.slice(0, i).join(' '), rest: words.slice(i + 1).join(' '), atStart: i === 0 };
    }
  }
  return null;
}

/** Does any of these transcripts contain the wake word (at the start, or a strong one mid-sentence)? */
export function hasWakeWord(text, alternatives = []) {
  return [text, ...alternatives.map((a) => a && a.transcript)].some((c) => c && splitAtWake(c));
}

/** Is the utterance ONLY the wake word ("Kalam" said alone, then a pause)? */
export function isWakeOnly(text) {
  const t = tokens(text);
  return t.length === 1 && WAKE_WORDS.includes(t[0]);
}

/** Commands that may be accepted without "Kalam" inside the short follow-up window (nothing destructive). */
const WINDOW_OK = new Set(['READ_QUESTION', 'REPEAT', 'READ_LINE', 'READ_ANSWER', 'READ_ALL', 'NEXT_Q', 'PREV_Q', 'TIME_LEFT', 'PENDING', 'WHERE_AM_I',
  'SLOWER', 'FASTER', 'UNDO', 'STOP', 'HELP', 'SPELL']);

/**
 * Decide what an utterance is. `alternatives` = [{ transcript }] from the recogniser, best first; only a
 * sentence that contains the wake word is ever treated as a command, and every alternative is tried.
 * Returns one of
 *   { kind: 'command', cmd, pre, via }   pre = dictation said before the wake word, via = which alternative matched
 *   { kind: 'unmatched', atStart, pre }  the wake word was heard but nothing matched
 *   { kind: 'dictation' }
 * opts: waiting (yes/no pending) · forced (Space held: the whole utterance is a command) · windowed (follow-up window).
 */
export function interpretUtterance(text, alternatives = [], opts = {}) {
  const seen = new Set();
  const cands = [text, ...alternatives.map((a) => a && a.transcript)].filter((c) => {
    const n = normalize(c);
    if (!n || seen.has(n)) return false;
    seen.add(n);
    return true;
  });
  const split = (c) => splitAtWake(c) || (opts.forced ? { pre: '', rest: c, atStart: true } : null);
  const primary = cands.length ? split(cands[0]) : null;
  if (!primary) {
    if (opts.windowed) {
      for (let i = 0; i < cands.length; i++) {
        if (tokens(cands[i]).length > 4) continue;
        const cmd = parseCommand(cands[i], { strict: true });
        if (WINDOW_OK.has(cmd.intent)) return { kind: 'command', cmd, pre: '', via: i, windowed: true };
      }
    }
    return { kind: 'dictation' };
  }
  for (let i = 0; i < cands.length; i++) {
    const s = split(cands[i]);
    if (!s) continue;
    if (!s.atStart && tokens(s.rest).length > 10) continue; // a long tail after a mid-sentence "Kalam" is dictation
    const cmd = parseCommand(s.rest, opts);
    if (cmd.intent !== 'UNKNOWN') return { kind: 'command', cmd, pre: primary.pre, via: i };
  }
  return { kind: 'unmatched', atStart: primary.atStart, pre: primary.pre };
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

// ---------- Review Room answers ----------
const REVIEW_WORDS = {
  stop: ['stop', 'நிறுத்த', 'நில்', 'nillu', 'niruthu', 'exit', 'leave', 'quit'],
  next: ['next', 'skip', 'அடுத்த', 'adutha', 'aduththa', 'later'],
  spell: ['spell', 'ஸ்பெல்', 'spelling'],
  delete: ['delete', 'remove', 'erase', 'நீக்க', 'டெலி', 'டெலீ', 'டிலீ', 'அழி', 'neekku', 'azhi'],
  keep: ['keep', 'keeping', 'kept', 'வெச்சு', 'வைச்சு', 'வச்சு', 'vechu', 'vechuko', 'vachuko', 'irukkattum', 'இருக்கட்டும்', 'fine', 'correct'],
};
/**
 * What the student chose in the Review Room: 'keep' | 'spell' | 'delete' | 'next' | 'stop' | null.
 * yes also means keep. Works with or without Kalam in front.
 */
export function parseReviewChoice(text) {
  const toks = tokens(stripWake(text).rest);
  if (!toks.length || toks.length > 6) return null;
  for (const k of ['stop', 'next', 'spell', 'delete', 'keep']) {
    if (REVIEW_WORDS[k].some((kw) => toks.some((t) => tokMatch(t, kw)))) return k;
  }
  return parseYesNo(text) === 'yes' ? 'keep' : null;
}
