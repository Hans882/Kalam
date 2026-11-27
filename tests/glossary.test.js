import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { levenshtein, similarity, buildIndex, findFlags, findSpan, findWord } from '../app/js/glossary.js';

const glossary = JSON.parse(readFileSync(new URL('../app/data/glossary.json', import.meta.url), 'utf8'));
const index = buildIndex(glossary);
const words = (text) => findFlags(text, index).map((f) => `${f.word}->${f.suggestion}`);

export const tests = [
  ['glossary has at least 50 terms', () => assert.ok(glossary.length >= 50)],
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
];
