// habits.js — what a trained scribe would double-check. Pure functions (no DOM).
// Homophones: "to 5 volts" may have been "2 volts". Names: an unknown capitalised word may need spelling.
// Kalam only ASKS; the student decides. At most one question per sentence.

export const HOMOPHONES = [
  ['to', 'two', 'too'], ['there', 'their', "they're"], ['write', 'right'], ['no', 'know'], ['hear', 'here'],
  ['new', 'knew'], ['weather', 'whether'], ['piece', 'peace'], ['sun', 'son'], ['sea', 'see'],
];
const GROUP = new Map(HOMOPHONES.flatMap((g) => g.map((w) => [w, g])));

const UNITS = new Set(['volt', 'volts', 'v', 'ampere', 'amperes', 'amp', 'amps', 'a', 'ohm', 'ohms', 'watt', 'watts', 'w', 'joule', 'joules', 'j',
  'newton', 'newtons', 'n', 'metre', 'metres', 'meter', 'meters', 'm', 'cm', 'mm', 'km', 'kg', 'g', 'gram', 'grams', 'second', 'seconds', 's',
  'hertz', 'hz', 'coulomb', 'coulombs', 'kelvin', 'celsius', 'degree', 'degrees', 'litre', 'litres', 'liter', 'liters', 'mole', 'moles',
  'percent', 'minutes', 'hours', 'times', 'kilogram', 'kilograms', 'centimetre', 'centimetres', 'millimetre', 'kilometre', 'kilometres']);
const NUMBER_WORDS = new Set(['one', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'hundred', 'thousand', 'half']);
const core = (w) => String(w || '').toLowerCase().replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, '');
const isNumberish = (w) => /^\d+(\.\d+)?$/.test(w) || NUMBER_WORDS.has(w);

/**
 * The one homophone worth asking about in a sentence, or null.
 * - "to" / "too" next to a number or a unit ("to 5 volts", "current of to amperes") -> { kind: 'number', word, number: '2' }
 * - in Careful mode, the first word from the list -> { kind: 'word', word, options }
 */
export function findHomophone(text, { careful = false } = {}) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const keys = words.map(core);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] !== 'to' && keys[i] !== 'too') continue;
    const near = [keys[i - 1], keys[i + 1]].filter(Boolean);
    if (near.some((w) => isNumberish(w) || UNITS.has(w))) return { kind: 'number', word: words[i].replace(/[^\p{L}']/gu, ''), number: '2', index: i };
  }
  if (!careful) return null;
  for (let i = 0; i < keys.length; i++) {
    const g = GROUP.get(keys[i]);
    if (g) return { kind: 'word', word: words[i].replace(/[^\p{L}']/gu, ''), options: g.filter((w) => w !== keys[i]), index: i };
  }
  return null;
}

/**
 * A word that looks like a name the recogniser may have spelled wrongly: capitalised, not the first word,
 * at least 3 letters, not known to the glossary (isKnown) and not offered before (offered: Set of lowercase words).
 */
export function findNameCandidate(text, { isKnown = () => false, offered = new Set() } = {}) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  for (let i = 1; i < words.length; i++) {
    const w = words[i].replace(/[^\p{L}]/gu, '');
    if (w.length < 3 || !/^\p{Lu}\p{Ll}/u.test(w)) continue;
    if (offered.has(w.toLowerCase()) || isKnown(w)) continue;
    return w;
  }
  return null;
}
