import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { levenshtein, similarity, buildIndex, findFlags, findSpan, findWord, mergeGlossaries } from '../app/js/glossary.js';

const glossary = JSON.parse(readFileSync(new URL('../app/data/glossary.json', import.meta.url), 'utf8'));
const common = JSON.parse(readFileSync(new URL('../app/data/common-words.json', import.meta.url), 'utf8'));
const index = buildIndex(glossary, common);
const words = (text) => findFlags(text, index).map((f) => `${f.word}->${f.suggestion}`);

export const tests = [
  ['glossary has at least 130 terms', () => assert.ok(glossary.length >= 130)],
  ['every glossary entry has an English term and no duplicates', () => {
    const seen = new Set();
    for (const e of glossary) {
      assert.ok(e.en && typeof e.en === 'string', 'missing en');
      assert.ok(!seen.has(e.en.toLowerCase()), `duplicate ${e.en}`);
      seen.add(e.en.toLowerCase());
    }
  }],
  ['ordinary words are not mistaken for science terms', () => {
    assert.deepEqual(words('preparation of the application and the reaction in my sister generation'), []);
    assert.deepEqual(words('the election was a collection of transition and translation'), []);
  }],
  ['natural exam sentences produce no flags', () => {
    for (const s of [
      'Photosynthesis is the process by which green plants prepare their food using sunlight',
      'The heart has four chambers, two atria and two ventricles, and blood flows through the aorta',
      'Ohm\'s law states that the current through a conductor is directly proportional to the potential difference',
      'Acids react with bases to give salt and water in a neutralisation reaction',
      'The neuron carries impulses and the hormone insulin controls the blood sugar',
    ]) assert.deepEqual(words(s), [], s);
  }],
  ['new Biology / Chemistry / Physics terms catch real mishearings', () => {
    assert.deepEqual(words('the newron carries a signal'), ['newron->neuron']);
    assert.deepEqual(words('the hormon is released'), ['hormon->hormone']);
    assert.deepEqual(words('the refracsion of light'), ['refracsion->refraction']);
    assert.deepEqual(words('zylem carries water'), ['zylem->xylem']);
    assert.deepEqual(words('this is a covalant bond'), ['covalant bond->covalent bond']);
  }],
  ['legitimate science words are never flagged', () => {
    assert.deepEqual(words('an isotope has a neutron and arteries carry blood to the electrode'), []);
  }],
  ['levenshtein', () => {
    assert.equal(levenshtein('kitten', 'sitting'), 3);
    assert.equal(levenshtein('', 'abc'), 3);
    assert.equal(levenshtein('same', 'same'), 0);
  }],
  ['similarity', () => {
    assert.equal(similarity('abc', 'abc'), 1);
    assert.ok(similarity('chlorophil', 'chlorophyll') >= 0.72);
    assert.ok(similarity('cat', 'dog') < 0.5);
  }],
  ['exact terms are not flagged', () => assert.deepEqual(words('Chlorophyll absorbs sunlight to make glucose.'), [])],
  ['near match is flagged with suggestion', () => assert.deepEqual(words('The leaf has chlorofill in it'), ['chlorofill->chlorophyll'])],
  ['known mishearing is flagged', () => assert.deepEqual(words('ventrical pumps blood'), ['ventrical->ventricle'])],
  ['two-word term mishearing', () => assert.deepEqual(words('it releases carbon die oxide'), ['carbon die oxide->carbon dioxide'])],
  ['two-word exact term is fine', () => assert.deepEqual(words('it takes in carbon dioxide'), [])],
  ['Tamil exact term with case ending is not flagged', () => assert.deepEqual(words('குளோரோபில்லை இலை கொண்டுள்ளது'), [])],
  ['Tamil near match is flagged', () => assert.deepEqual(words('குலோரோபில் ஒளியை உறிஞ்சும்'), ['குலோரோபில்->குளோரோபில்'])],
  ['plurals are fine', () => assert.deepEqual(words('two ventricles and two atriums'), [])],
  ['common words are not flagged', () => assert.deepEqual(words('the value of the current'), [])],
  ['short words skipped', () => assert.deepEqual(words('V is I R'), [])],
  ['findSpan fuzzy', () => assert.equal(findSpan('Chlorophyll absorbs light energy.', 'absorb').matched, 'absorbs')],
  ['findSpan multi-word, drops trailing punctuation', () => assert.equal(findSpan('It makes glucose and oxygen.', 'and oxygen').matched, 'and oxygen')],
  ['findSpan none', () => assert.equal(findSpan('It makes glucose', 'heart'), null)],
  ['findWord is whole-word', () => {
    assert.equal(findWord('voltage and volt', 'volt'), 12);
    assert.equal(findWord('volts', 'volt'), -1);
  }],
  // ---- textbook glossary (TN Class 10 Science 2024, pages 350-351) ----
  ['textbook glossary: over 100 terms, each with the Tamil term from the book', () => {
    const book = JSON.parse(readFileSync(new URL('../app/data/book-glossary.json', import.meta.url), 'utf8'));
    assert.ok(book.terms.length >= 100);
    for (const t of book.terms) assert.ok(t.en && t.ta && t.ta.length && /[஀-௿]/.test(t.ta[0]), t.en);
  }],
  ['merging adds new book terms, adds Tamil forms to existing ones, and skips ordinary words', () => {
    const m = mergeGlossaries([{ en: 'stomata', ta: ['ஸ்டோமேட்டா'] }], { terms: [{ en: 'Stomata', ta: ['இலைத்துளை'] }, { en: 'Myopia', ta: ['கிட்டப்பார்வை'] }, { en: 'Crop', ta: ['தீனிப்பை'], common: true }] });
    assert.deepEqual(m.map((e) => e.en), ['stomata', 'myopia']);
    assert.deepEqual(m[0].ta, ['ஸ்டோமேட்டா', 'இலைத்துளை']);
  }],
  ['with the textbook terms: mishearings are caught, ordinary sentences are not flagged', () => {
    const book = JSON.parse(readFileSync(new URL('../app/data/book-glossary.json', import.meta.url), 'utf8'));
    const idx = buildIndex(mergeGlossaries(glossary, book), common);
    const w = (s) => findFlags(s, idx).map((f) => `${f.word}->${f.suggestion}`);
    assert.deepEqual(w('myopea is near sightedness'), ['myopea->myopia']);
    assert.deepEqual(w('the medula oblongata controls breathing'), ['medula oblongata->medulla oblongata']);
    assert.deepEqual(w('Light bends when it passes from one medium to another, this is called refraction'), []);
    assert.deepEqual(w('the plant shows dormancy in winter and the stomata close'), []);
    assert.deepEqual(w('ஒளி விலகல் என்பது முக்கியம்'), []);
  }],
];
