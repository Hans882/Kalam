import assert from 'node:assert/strict';
import { normalize, stripWake, parseCommand, parseYesNo, parseSpelling, isSpellingLike, parseNumber } from '../app/js/commands.js';
import { numTa, numRoman } from '../app/js/prompts.js';

const cmd = (s) => {
  const w = stripWake(s);
  assert.ok(w.isCommand, `expected wake word in "${s}"`);
  return parseCommand(w.rest);
};
const intent = (s, expected) => [`intent: "${s}" -> ${expected}`, () => assert.equal(cmd(s).intent, expected)];

export const tests = [
  ['normalize strips punctuation and hyphens', () => {
    assert.equal(normalize('  Kalam, point-ஐ  Delete!  '), 'kalam point ஐ delete');
  }],
  ['wake word variants', () => {
    for (const s of ['Kalam, undo', 'kalaam undo', 'கலாம், undo', 'காலம் undo', 'Calm undo', 'Column undo']) {
      assert.ok(stripWake(s).isCommand, s);
    }
    assert.ok(!stripWake('Photosynthesis-ல chlorophyll light-ஐ absorb பண்ணும்.').isCommand);
    assert.ok(!stripWake('Dr. Abdul Kalam was a scientist').isCommand);
  }],
  // Tamil script, romanised Tamil and English for every intent
  intent('கலாம், மூன்றாவது கேள்வி படிங்க', 'READ_QUESTION'),
  ['Tamil question number', () => assert.equal(cmd('கலாம், மூன்றாவது கேள்வி படிங்க').n, 3)],
  ['first question', () => assert.equal(cmd('கலாம், முதல் கேள்வி படிங்க').n, 1)],
  ['English question number', () => assert.equal(cmd('Kalam, read question two').n, 2)],
  ['romanised question number', () => assert.equal(cmd('kalam rendu kelvi padinga').n, 2)],
  ['digit question number', () => assert.equal(cmd('kalam read question 3').n, 3)],
  intent('கலாம், திரும்ப படிங்க', 'REPEAT'),
  intent('Kalam, thirumba padinga', 'REPEAT'),
  intent('Kalam, repeat', 'REPEAT'),
  intent('Kalam, read the question', 'REPEAT'),
  intent('கலாம், மெல்ல படிங்க', 'SLOWER'),
  intent('Kalam, mella padinga', 'SLOWER'),
  intent('Kalam, slower', 'SLOWER'),
  intent('கலாம், வேகமா படிங்க', 'FASTER'),
  intent('Kalam faster', 'FASTER'),
  intent('கலாம், இந்த வரி படிங்க', 'READ_LINE'),
  intent('Kalam, indha vari padinga', 'READ_LINE'),
  intent('Kalam, read this line', 'READ_LINE'),
  intent('கலாம், கடைசி line திரும்ப படிங்க', 'READ_LINE'),
  intent('Kalam, kadaisi line thirumba padinga', 'READ_LINE'),
  intent('கலாம், இந்த வரியை delete பண்ணுங்க', 'DELETE_LINE'),
  intent('கலாம், அந்த point-ஐ delete பண்ணுங்க', 'DELETE_LINE'),
  intent('Kalam, andha point-a delete pannunga', 'DELETE_LINE'),
  intent('Kalam, delete this line', 'DELETE_LINE'),
  intent('கலாம், புது point', 'NEW_POINT'),
  intent('Kalam, pudhu point', 'NEW_POINT'),
  intent('Kalam, new point', 'NEW_POINT'),
  intent('கலாம், undo', 'UNDO'),
  intent('Kalam undo', 'UNDO'),
  intent('கலாம், அடுத்த கேள்வி', 'NEXT_Q'),
  intent('Kalam, adutha kelvi', 'NEXT_Q'),
  intent('Kalam, next question', 'NEXT_Q'),
  intent('கலாம், முந்தைய கேள்வி', 'PREV_Q'),
  intent('Kalam, previous question', 'PREV_Q'),
  intent('கலாம், இன்னும் எவ்வளவு நேரம்?', 'TIME_LEFT'),
  intent('Kalam, innum evvalavu neram', 'TIME_LEFT'),
  intent('Kalam, how much time is left?', 'TIME_LEFT'),
  intent('கலாம், எந்த கேள்வி பாக்கி?', 'PENDING'),
  intent('Kalam, endha kelvi baaki', 'PENDING'),
  intent('Kalam, which questions are left?', 'PENDING'),
  intent('கலாம், என் பதில் படிங்க', 'READ_ANSWER'),
  intent('Kalam, en badhil padinga', 'READ_ANSWER'),
  intent('Kalam, read my answer', 'READ_ANSWER'),
  intent('கலாம், எல்லா பதிலையும் படிங்க', 'READ_ALL'),
  intent('Kalam, ella badhilaiyum padinga', 'READ_ALL'),
  intent('Kalam, read all answers', 'READ_ALL'),
  intent('கலாம், நில்லுங்க', 'STOP'),
  intent('Kalam, nillunga', 'STOP'),
  intent('Kalam, stop', 'STOP'),
  intent('Kalam, spell', 'SPELL'),
  intent('கலாம், முடிஞ்சுது', 'SPELL_END'),
  intent('Kalam, mudinjudhu', 'SPELL_END'),
  intent('Kalam, done', 'SPELL_END'),
  intent('Calm done', 'SPELL_END'),
  intent('கலாம், உதவி', 'HELP'),
  intent('Kalam, udhavi', 'HELP'),
  intent('Kalam, help', 'HELP'),
  intent('கலாம், submit பண்ணுங்க', 'SUBMIT'),
  intent('Kalam, submit', 'SUBMIT'),
  intent('Kalam, banana', 'UNKNOWN'),
  intent('Kalam', 'UNKNOWN'),
  ['replace — Tamil', () => {
    const c = cmd('கலாம், chlorophyll க்கு பதிலா glucose போடுங்க');
    assert.deepEqual([c.intent, c.x, c.y], ['REPLACE', 'chlorophyll', 'glucose']);
  }],
  ['replace — Tamil attached suffix', () => {
    const c = cmd('கலாம், இலைக்கு பதிலா தண்டு போடுங்க');
    assert.deepEqual([c.x, c.y], ['இலை', 'தண்டு']);
  }],
  ['replace — hyphen form', () => {
    const c = cmd('கலாம், oxygen-க்கு பதிலா carbon dioxide போடுங்க');
    assert.deepEqual([c.x, c.y], ['oxygen', 'carbon dioxide']);
  }],
  ['replace — romanised', () => {
    const c = cmd('Kalam, oxygen ku badhila glucose podunga');
    assert.deepEqual([c.intent, c.x, c.y], ['REPLACE', 'oxygen', 'glucose']);
  }],
  ['replace — English', () => {
    const c = cmd('Kalam, replace starch with glucose');
    assert.deepEqual([c.intent, c.x, c.y], ['REPLACE', 'starch', 'glucose']);
  }],
  ['replace — instead of', () => {
    const c = cmd('Kalam, write glucose instead of starch');
    assert.deepEqual([c.x, c.y], ['starch', 'glucose']);
  }],
  ['"read my answer" in Tamil is not a replace', () => assert.equal(cmd('கலாம், என் பதில் படிங்க').intent, 'READ_ANSWER')],
  ['yes words', () => {
    for (const s of ['aam', 'aama', 'seri', 'sari', 'ok', 'okay', 'yes', 'yeah', 'ஆம்', 'ஆமா', 'சரி', 'சரிங்க', 'Yes.']) assert.equal(parseYesNo(s), 'yes', s);
  }],
  ['no words', () => {
    for (const s of ['illai', 'illa', 'vendam', 'no', 'nope', 'இல்லை', 'இல்ல', 'வேண்டாம்', 'not correct']) assert.equal(parseYesNo(s), 'no', s);
  }],
  ['yes/no with wake word', () => assert.equal(parseYesNo('Kalam, yes'), 'yes')],
  ['dictation is not yes/no', () => assert.equal(parseYesNo('chlorophyll absorbs light'), null)],
  ['spelling: separate letters', () => assert.equal(parseSpelling('C H L O R O').join(''), 'chloro')],
  ['spelling: C for cat', () => assert.equal(parseSpelling('C for cat H for hat').join(''), 'ch')],
  ['spelling: capital', () => assert.equal(parseSpelling('capital O H M').join(''), 'Ohm')],
  ['spelling: double L', () => assert.equal(parseSpelling('p h y double L').join(''), 'phyll')],
  ['spelling: letter names', () => assert.equal(parseSpelling('see aitch el oh').join(''), 'chlo')],
  ['spelling: double you', () => assert.equal(parseSpelling('double you a t').join(''), 'wat')],
  ['spelling-like detection', () => {
    assert.ok(isSpellingLike('C H L O'));
    assert.ok(!isSpellingLike('chlorophyll is green'));
  }],
  ['parseNumber', () => {
    assert.equal(parseNumber(['இரண்டாவது']), 2);
    assert.equal(parseNumber(['third']), 3);
    assert.equal(parseNumber(['hello']), null);
  }],
  ['Tamil number words', () => {
    assert.equal(numTa(0), 'பூஜ்ஜியம்');
    assert.equal(numTa(3), 'மூன்று');
    assert.equal(numTa(10), 'பத்து');
    assert.equal(numTa(12), 'பன்னிரண்டு');
    assert.equal(numTa(30), 'முப்பது');
    assert.equal(numTa(45), 'நாற்பத்தி ஐந்து');
    assert.equal(numTa(100), 'நூறு');
    assert.equal(numTa(119), 'நூற்றி பத்தொன்பது');
    assert.equal(numTa(180), 'நூற்றி எண்பது');
  }],
  ['romanised number words', () => {
    assert.equal(numRoman(2), 'rendu');
    assert.equal(numRoman(30), 'muppadhu');
    assert.equal(numRoman(25), 'irubathi anju');
  }],
  // ---- phrases from the product description ----
  ['"Moonaavadhu kelvi padinga" reads question 3', () => {
    for (const p of ['moonaavadhu kelvi padinga', 'moonavadhu kelvi padinga', 'mundravathu kelvi padinga', 'moonu kelvi padinga', 'மூன்றாவது கேள்வி படிங்க', 'மூணாவது கேள்வி படிங்க']) {
      assert.deepEqual(parseCommand(p), { intent: 'READ_QUESTION', n: 3 }, p);
    }
  }],
  ['other romanised ordinals map to the right question', () => {
    assert.equal(parseCommand('mudhal kelvi padinga').n, 1);
    assert.equal(parseCommand('rendavadhu kelvi padinga').n, 2);
    assert.equal(parseCommand('naalavadhu kelvi padinga').n, 4);
    assert.equal(parseCommand('anjavadhu kelvi padinga').n, 5);
  }],
  ['"munthaya kelvi" (previous) is not mistaken for question 3', () => {
    assert.equal(parseCommand('munthaya kelvi').intent, 'PREV_Q');
  }],
  ['"Kadaisi line thirumba padinga" reads the LAST line', () => {
    assert.deepEqual(parseCommand('kadaisi line thirumba padinga'), { intent: 'READ_LINE', last: true });
    assert.deepEqual(parseCommand('கடைசி வரி திரும்ப படிங்க'), { intent: 'READ_LINE', last: true });
  }],
  ['"Andha point-a delete pannunga" deletes that point', () => {
    assert.deepEqual(parseCommand(stripWake('Kalam, Andha point-a delete pannunga').rest), { intent: 'DELETE_LINE' });
  }],
  ['"delete the last line" carries the last flag', () => {
    assert.deepEqual(parseCommand('delete the last line'), { intent: 'DELETE_LINE', last: true });
  }],
  ['"ellam padinga" and "read everything" read all answers', () => {
    assert.equal(parseCommand('ellam padinga').intent, 'READ_ALL');
    assert.equal(parseCommand('read everything').intent, 'READ_ALL');
  }],
];
