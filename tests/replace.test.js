// Replace: the ways people (and Chrome) actually say it.
import assert from 'node:assert/strict';
import { parseCommand, interpretUtterance } from '../app/js/commands.js';
import { findSpan } from '../app/js/glossary.js';

const R = (x, y) => ({ intent: 'REPLACE', x, y });

export const tests = [
  ['replace — Chrome hears the verb as replaced / replays / re place / place', () => {
    for (const v of ['replaced', 'replays', 're place', 'place', 'replase']) assert.deepEqual(parseCommand(`${v} starch with glucose`), R('starch', 'glucose'), v);
  }],
  ['replace — "wid" / "wit" for with, and "by"', () => {
    for (const w of ['wid', 'wit', 'with', 'by']) assert.deepEqual(parseCommand(`replace starch ${w} glucose`), R('starch', 'glucose'), w);
  }],
  ['replace — "to" / "into": replace, change and correct', () => {
    assert.deepEqual(parseCommand('replace starch to glucose'), R('starch', 'glucose'));
    assert.deepEqual(parseCommand('change starch into glucose'), R('starch', 'glucose'));
    assert.deepEqual(parseCommand('correct starch to glucose'), R('starch', 'glucose'));
  }],
  ['replace — "the word" and a trailing "in this line" are dropped', () => {
    assert.deepEqual(parseCommand('replace the word starch with glucose'), R('starch', 'glucose'));
    assert.deepEqual(parseCommand('replace starch with glucose in this line'), R('starch', 'glucose'));
  }],
  ['replace — with the wake word in front, as the app calls it', () => {
    const u = interpretUtterance('Kalam replaced night time with day time');
    assert.equal(u.cmd.intent, 'REPLACE');
    assert.equal(u.cmd.x, 'night time');
  }],
  ['replace — "place" alone and "change to question 2" are not a replace', () => {
    assert.notEqual(parseCommand('place').intent, 'REPLACE');
    assert.notEqual(parseCommand('change to question 2').intent, 'REPLACE');
  }],
  ['replace — finds a word with a small spelling difference in the line', () => {
    const t = 'The light energy which is been stored in the chlorophyll is used in the night time';
    assert.ok(findSpan(t, 'chlorophyl'));
    assert.ok(findSpan(t, 'night time'));
    assert.equal(findSpan(t, 'starch'), null);
  }],
  ['replace — Chrome writes "where place" / "were place" / "rip place": that is replace, never "where am I"', () => {
    for (const v of ['where place', 'were place', 'rip place', 'rp place', 'wear place']) {
      assert.deepEqual(parseCommand(`${v} starch with glucose`), R('starch', 'glucose'), v);
      assert.equal(parseCommand(v).intent, 'UNKNOWN', `${v} alone`);
      assert.notEqual(parseCommand(`${v} starch`).intent, 'WHERE_AM_I', `${v} starch`);
    }
  }],
  ['replace — said without a full "X with Y" it is not guessed as another command', () => {
    for (const v of ['replace', 'replace starch', 'replace starch with', 'replace with glucose']) assert.equal(parseCommand(v).intent, 'UNKNOWN', v);
  }],
  ['replace — real words keep their meaning: "replay" and "reply" without "with" still repeat', () => {
    assert.equal(parseCommand('replay').intent, 'REPEAT');
    assert.deepEqual(parseCommand('replay starch with glucose'), R('starch', 'glucose'));
  }],
  ['replace — Tamil structure with the English verb in front', () => {
    assert.deepEqual(parseCommand('replace ஸ்டார்ச் க்கு பதிலா குளுக்கோஸ்'), R('ஸ்டார்ச்', 'குளுக்கோஸ்'));
  }],
];
