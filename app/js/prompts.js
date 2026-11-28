// prompts.js — every line Kalam speaks, in Tamil script (ta), romanised Tamil (roman) and English (en).
// Each prompt is a function returning { ta, roman, en }.

const TA_U = ['பூஜ்ஜியம்', 'ஒன்று', 'இரண்டு', 'மூன்று', 'நான்கு', 'ஐந்து', 'ஆறு', 'ஏழு', 'எட்டு', 'ஒன்பது'];
const TA_TEEN = ['பத்து', 'பதினொன்று', 'பன்னிரண்டு', 'பதிமூன்று', 'பதினான்கு', 'பதினைந்து', 'பதினாறு', 'பதினேழு', 'பதினெட்டு', 'பத்தொன்பது'];
const TA_TENS = { 2: ['இருபது', 'இருபத்தி'], 3: ['முப்பது', 'முப்பத்தி'], 4: ['நாற்பது', 'நாற்பத்தி'], 5: ['ஐம்பது', 'ஐம்பத்தி'],
  6: ['அறுபது', 'அறுபத்தி'], 7: ['எழுபது', 'எழுபத்தி'], 8: ['எண்பது', 'எண்பத்தி'], 9: ['தொண்ணூறு', 'தொண்ணூற்றி'] };
const RO_U = ['poojyam', 'onnu', 'rendu', 'moonu', 'naalu', 'anju', 'aaru', 'ezhu', 'ettu', 'ombodhu'];
const RO_TEEN = ['pathu', 'pathinonnu', 'pannendu', 'pathimoonu', 'pathinaalu', 'pathinanju', 'pathinaaru', 'pathinezhu', 'pathinettu', 'patthombodhu'];
const RO_TENS = { 2: ['irubadhu', 'irubathi'], 3: ['muppadhu', 'muppathi'], 4: ['naarpadhu', 'naarpathi'], 5: ['aimbadhu', 'aimbathi'],
  6: ['arubadhu', 'arubathi'], 7: ['ezhubadhu', 'ezhubathi'], 8: ['enbadhu', 'enbathi'], 9: ['thonnooru', 'thonnootri'] };

function words(n, U, TEEN, TENS, hundred, hundredPrefix) {
  n = Math.max(0, Math.round(n));
  if (n < 10) return U[n];
  if (n < 20) return TEEN[n - 10];
  if (n < 100) {
    const t = Math.floor(n / 10);
    const u = n % 10;
    return u ? `${TENS[t][1]} ${U[u]}` : TENS[t][0];
  }
  if (n === 100) return hundred;
  if (n < 200) return `${hundredPrefix} ${words(n - 100, U, TEEN, TENS, hundred, hundredPrefix)}`;
  return String(n);
}
/** Number to Tamil words (0–199). */
export const numTa = (n) => words(n, TA_U, TA_TEEN, TA_TENS, 'நூறு', 'நூற்றி');
/** Number to romanised Tamil words (0–199). */
export const numRoman = (n) => words(n, RO_U, RO_TEEN, RO_TENS, 'nooru', 'nootri');

const list = (nums, f) => nums.map(f).join(', ');

/** Help is spoken in short layers: at most 4 commands at a time (see help.js). */
const HELP_GROUPS = [
  { // 0 basic
    ta: ['கலாம், இரண்டாவது கேள்வி படிங்க.', 'கலாம், என் பதில் படிங்க.', 'கலாம், undo.', 'கலாம், submit பண்ணுங்க.'],
    roman: ['Kalam, rendaavadhu kelvi padinga.', 'Kalam, en badhil padinga.', 'Kalam, undo.', 'Kalam, submit pannunga.'],
    en: ['Kalam, read question two.', 'Kalam, read my answer.', 'Kalam, undo.', 'Kalam, submit.'],
  },
  { // 1 editing
    ta: ['கலாம், இந்த வரி படிங்க.', 'கலாம், இந்த வரி delete பண்ணுங்க.', 'கலாம், பதில் முழுசா delete பண்ணுங்க.', 'கலாம், இதுக்கு பதிலா அது போடுங்க.'],
    roman: ['Kalam, indha vari padinga.', 'Kalam, indha vari delete pannunga.', 'Kalam, badhil muzhusa delete pannunga.', 'Kalam, adhukku badhilaa idhu podunga.'],
    en: ['Kalam, read this line.', 'Kalam, delete this line.', 'Kalam, delete whole answer.', 'Kalam, replace this with that.'],
  },
  { // 2 moving around
    ta: ['கலாம், அடுத்த கேள்வி.', 'கலாம், முந்தைய கேள்வி.', 'கலாம், எவ்வளவு நேரம்?', 'கலாம், எந்த கேள்வி பாக்கி?'],
    roman: ['Kalam, aduththa kelvi.', 'Kalam, munthaya kelvi.', 'Kalam, evvalavu neram?', 'Kalam, endha kelvi baaki?'],
    en: ['Kalam, next question.', 'Kalam, previous question.', 'Kalam, how much time is left?', 'Kalam, which questions are left?'],
  },
  { // 3 spelling and points
    ta: ['கலாம், spell.', 'அப்புறம் எழுத்துக்கள் சொல்லுங்க.', 'கலாம், முடிஞ்சுது.', 'கலாம், புது point.'],
    roman: ['Kalam, spell.', 'Appuram ezhuththukkal sollunga.', 'Kalam, mudinjudhu.', 'Kalam, pudhu point.'],
    en: ['Kalam, spell.', 'Then say the letters.', 'Kalam, done.', 'Kalam, new point.'],
  },
];
export const HELP_TOPICS = { basic: 0, edit: 1, nav: 2, spell: 3 };
export const HELP_GAP_MS = 600;
export const HELP_GROUP_COUNT = HELP_GROUPS.length;

const wordsIn = (t) => String(t).split(/\s+/).filter(Boolean).length;
/** Rough speaking time of one help reply: ~2.8 words a second plus the 600 ms gaps. */
export const helpSeconds = (group, lang) => {
  const items = [...HELP_GROUPS[group][lang], P.helpMore()[lang]];
  return items.reduce((n, t) => n + wordsIn(t) / 2.8, 0) + (items.length * HELP_GAP_MS) / 1000;
};

export const P = {
  welcome: (name, subject, nq, min) => ({
    ta: `வணக்கம் ${name}. ${numTa(nq)} கேள்வி, ${numTa(min)} நிமிடம். 'கலாம், உதவி' சொல்லுங்க.`,
    roman: `Vanakkam ${name}. ${numRoman(nq)} kelvi, ${numRoman(min)} nimisham. 'Kalam, udhavi' sollunga.`,
    en: `Hello ${name}. ${nq} questions, ${min} minutes. Say 'Kalam, help' anytime.`,
  }),
  welcomeBack: (name, q, min) => ({
    ta: `மறுபடியும் வணக்கம் ${name}. கேள்வி ${numTa(q)}. ${numTa(min)} நிமிடம் இருக்கு.`,
    roman: `Marupadiyum vanakkam ${name}. Kelvi ${numRoman(q)}. ${numRoman(min)} nimisham irukku.`,
    en: `Welcome back ${name}. Question ${q}. ${min} minutes left.`,
  }),
  question: (n, t) => ({ ta: `கேள்வி ${numTa(n)}. ${t.ta}`, roman: `Kelvi ${numRoman(n)}. ${t.roman}`, en: `Question ${n}. ${t.en}` }),
  questionHeader: (n) => ({ ta: `கேள்வி ${numTa(n)}.`, roman: `Kelvi ${numRoman(n)}.`, en: `Question ${n}.` }),
  lineItem: (n, text) => ({ ta: `${numTa(n)}. ${text}`, roman: `${numRoman(n)}. ${text}`, en: `${n}. ${text}` }),
  raw: (text) => ({ ta: text, roman: text, en: text }),
  answerEmpty: (n) => ({ ta: `கேள்வி ${numTa(n)}, பதில் இல்லை.`, roman: `Kelvi ${numRoman(n)}, badhil illai.`, en: `Question ${n}: no answer.` }),
  noSuchQ: () => ({ ta: 'அந்த கேள்வி இல்லை.', roman: 'Andha kelvi illai.', en: 'No such question.' }),
  firstQ: () => ({ ta: 'இதுதான் முதல் கேள்வி.', roman: 'Idhu thaan mudhal kelvi.', en: 'This is the first question.' }),
  lastQ: () => ({ ta: 'இதுதான் கடைசி கேள்வி.', roman: 'Idhu thaan kadaisi kelvi.', en: 'This is the last question.' }),
  rateSlow: () => ({ ta: 'மெதுவா படிக்கிறேன்.', roman: 'Medhuva padikkiren.', en: 'Reading slower.' }),
  rateFast: () => ({ ta: 'வேகமா படிக்கிறேன்.', roman: 'Vegama padikkiren.', en: 'Reading faster.' }),
  // Read-back of an uncertain sentence: just the sentence and a short question.
  verifyLine: (t) => ({ ta: `${t}. சரியா?`, roman: `${t}. Sari-aa?`, en: `${t}. Correct?` }),
  verifyAlt: (t) => ({ ta: `${t}-ஆ?`, roman: `${t}-aa?`, en: `${t}?` }),
  verifyRetry: () => ({ ta: 'திரும்ப சொல்லுங்க.', roman: 'Thirumba sollunga.', en: 'Please say it again.' }),
  verifySummary: (ok, review) => ({
    ta: `நீங்க உறுதி பண்ணது ${numTa(ok)}. ${review ? `Invigilator பாக்க வேண்டியது ${numTa(review)}.` : 'எல்லாம் சரிபார்த்தாச்சு.'}`,
    roman: `Neenga urudhi pannadhu ${numRoman(ok)}. ${review ? `Invigilator paakka vendiyadhu ${numRoman(review)}.` : 'Ellam saripaarthaachu.'}`,
    en: `You confirmed ${ok} ${ok === 1 ? 'item' : 'items'}. ${review ? `${review} ${review === 1 ? 'item needs' : 'items need'} the invigilator to review.` : 'Nothing is left to review.'}`,
  }),
  // Technical-word check: just the word. The first time, the spelling option is explained once.
  confirmWord: (w) => ({ ta: `${w}-ஆ?`, roman: `${w}-aa?`, en: `${w}?` }),
  confirmWordFirst: (w) => ({
    ta: `${w}-ஆ? ஆம் சொல்லுங்க. இல்லைனா 'இல்லை' சொல்லி spell பண்ணுங்க.`,
    roman: `${w}-aa? Aam sollunga. Illainaa 'illai' solli spell pannunga.`,
    en: `${w}? Say yes. Or say no, then spell it.`,
  }),
  confirmedWord: (w) => ({ ta: `${w}.`, roman: `${w}.`, en: `${w}.` }),
  keptWord: () => ({ ta: 'வெச்சிருக்கேன்.', roman: 'Vechirukken.', en: 'Kept.' }),
  sayYesNo: () => ({ ta: 'ஆம், இல்லை, சொல்லுங்க.', roman: 'Aam, illai, sollunga.', en: 'Say yes or no.' }),
  // First spelling of the exam explains how; after that just "Spell pannunga."
  spellStart: () => ({
    ta: "Spell பண்ணுங்க. ஒவ்வொரு எழுத்தா. முடிஞ்சதும் 'கலாம், முடிஞ்சுது'.",
    roman: "Spell pannunga. Ovvoru ezhuththaa. Mudinjadhum 'Kalam, mudinjudhu'.",
    en: "Spell it letter by letter. Then say 'Kalam, done'.",
  }),
  spellPrompt: () => ({ ta: 'Spell பண்ணுங்க.', roman: 'Spell pannunga.', en: 'Spell it.' }),
  spellHelp: () => ({
    ta: "எழுத்துக்கள் சொல்லுங்க. முடிஞ்சதும் 'கலாம், முடிஞ்சுது'. தப்புனா 'கலாம், undo'.",
    roman: "Ezhuththukkal sollunga. Mudinjadhum 'Kalam, mudinjudhu'. Thappunaa 'Kalam, undo'.",
    en: "Say letters. Say 'Kalam, done' to finish. 'Kalam, undo' removes a letter.",
  }),
  spellReadback: (letters, word) => ({ ta: `${letters}. ${word}. சரியா?`, roman: `${letters}. ${word}. Sari-aa?`, en: `${letters}. ${word}. Correct?` }),
  spellEmpty: () => ({ ta: 'எழுத்து கேக்கல. திரும்ப.', roman: 'Ezhuththu kekkala. Thirumba.', en: 'No letters heard.' }),
  spellSaved: (w) => ({ ta: `${w} எழுதிட்டேன்.`, roman: `${w} ezhudhitten.`, en: `Written: ${w}.` }),
  letterRemoved: (l) => ({ ta: `நீக்கிட்டேன். இப்போ: ${l}`, roman: `Neekkitten. Ippo: ${l}`, en: `Removed. Now: ${l}` }),
  spellingOnly: () => ({ ta: "Spelling mode. எழுத்துக்கள், இல்லைனா 'கலாம், முடிஞ்சுது'.", roman: "Spelling mode. Ezhuththukkal, illainaa 'Kalam, mudinjudhu'.", en: "Spelling mode. Say letters or 'Kalam, done'." }),
  notSpelling: () => ({ ta: 'Spelling mode இல்லை.', roman: 'Spelling mode illai.', en: 'Not spelling.' }),
  noLine: () => ({ ta: 'இன்னும் எதுவும் எழுதல.', roman: 'Innum edhuvum ezhudhala.', en: 'Nothing written yet.' }),
  deleteConfirm: (line) => ({ ta: `${line}. Delete பண்ணலாமா?`, roman: `${line}. Delete pannalaamaa?`, en: `${line}. Delete?` }),
  deleteAnswerConfirm: (q, k) => ({
    ta: `கேள்வி ${numTa(q)} பதில் முழுசும், ${numTa(k)} வரி. Delete பண்ணலாமா?`,
    roman: `Kelvi ${numRoman(q)} badhil muzhusum, ${numRoman(k)} vari. Delete pannalaamaa?`,
    en: `Delete the whole answer to question ${q}, ${k} ${k === 1 ? 'line' : 'lines'}?`,
  }),
  deleteLinesConfirm: (q, n) => ({
    ta: `கேள்வி ${numTa(q)}, கடைசி ${numTa(n)} வரி. Delete பண்ணலாமா?`,
    roman: `Kelvi ${numRoman(q)}, kadaisi ${numRoman(n)} vari. Delete pannalaamaa?`,
    en: `Delete the last ${n} lines of question ${q}?`,
  }),
  deleted: () => ({ ta: 'Delete ஆச்சு.', roman: 'Delete aachu.', en: 'Deleted.' }),
  deletedAnswer: () => ({ ta: 'பதில் delete ஆச்சு.', roman: 'Badhil delete aachu.', en: 'Answer deleted.' }),
  deletedLines: (n) => ({ ta: `${numTa(n)} வரி delete ஆச்சு.`, roman: `${numRoman(n)} vari delete aachu.`, en: `${n} lines deleted.` }),
  notEnoughLines: (k) => ({ ta: `${numTa(k)} வரி தான் இருக்கு.`, roman: `${numRoman(k)} vari thaan irukku.`, en: `Only ${k} ${k === 1 ? 'line' : 'lines'}.` }),
  cancelled: () => ({ ta: 'மாத்தல.', roman: 'Maaththala.', en: 'No change.' }),
  replaceConfirm: (x, y) => ({ ta: `${x}-க்கு பதிலா ${y}. சரியா?`, roman: `${x}-kku badhilaa ${y}. Sari-aa?`, en: `Replace ${x} with ${y}?` }),
  replaceNotFound: (x) => ({ ta: `${x} இல்லை.`, roman: `${x} illai.`, en: `${x} not found.` }),
  newPoint: () => ({ ta: 'புது point.', roman: 'Pudhu point.', en: 'New point.' }),
  undone: () => ({ ta: 'Undo ஆச்சு.', roman: 'Undo aachu.', en: 'Undone.' }),
  nothingToUndo: () => ({ ta: 'Undo பண்ண எதுவும் இல்லை.', roman: 'Undo panna edhuvum illai.', en: 'Nothing to undo.' }),
  timeLeft: (n) => ({ ta: `${numTa(n)} நிமிடம் இருக்கு.`, roman: `${numRoman(n)} nimisham irukku.`, en: `${n} minutes left.` }),
  warn: (n) => ({ ta: `${numTa(n)} நிமிடம் தான் இருக்கு.`, roman: `${numRoman(n)} nimisham thaan irukku.`, en: `Only ${n} minutes left.` }),
  pending: (nums) => ({
    ta: `கேள்வி ${list(nums, numTa)}-க்கு பதில் இல்லை.`,
    roman: `Kelvi ${list(nums, numRoman)}-kku badhil illai.`,
    en: `Question ${nums.join(', ')} ${nums.length > 1 ? 'are' : 'is'} not answered.`,
  }),
  allAnswered: () => ({ ta: 'எல்லாத்துக்கும் பதில் இருக்கு.', roman: 'Ellaathukkum badhil irukku.', en: 'All answered.' }),
  timeUp: () => ({ ta: 'நேரம் முடிஞ்சுது.', roman: 'Neram mudinjudhu.', en: 'Time is up.' }),
  submitReview: () => ({
    ta: 'Submit-க்கு முன்னாடி முழு பதிலையும் படிக்கட்டுமா?',
    roman: 'Submit-kku munnaadi muzhu badhilaiyum padikkattumaa?',
    en: 'Read your whole script first?',
  }),
  submitSummary: (k, total, empty) => ({
    ta: `${numTa(total)}-ல ${numTa(k)} கேள்விக்கு பதில். ${empty.length ? `கேள்வி ${list(empty, numTa)} காலி. ` : ''}Submit பண்ணலாமா?`,
    roman: `${numRoman(total)}-la ${numRoman(k)} kelvikku badhil. ${empty.length ? `Kelvi ${list(empty, numRoman)} kaali. ` : ''}Submit pannalaamaa?`,
    en: `${k} of ${total} answered. ${empty.length ? `Question ${empty.join(', ')} empty. ` : ''}Submit now?`,
  }),
  submitted: () => ({ ta: 'Submit ஆச்சு. நன்றி.', roman: 'Submit aachu. Nandri.', en: 'Submitted. Thank you.' }),
  continueExam: () => ({ ta: 'சரி, தொடருங்க.', roman: 'Sari, thodarunga.', en: 'Okay, continue.' }),
  /** The commands of one help layer, one prompt per command (spoken with a short gap between them). */
  helpGroup: (i) => HELP_GROUPS[i].en.map((_, k) => ({ ta: HELP_GROUPS[i].ta[k], roman: HELP_GROUPS[i].roman[k], en: HELP_GROUPS[i].en[k] })),
  helpMore: () => ({
    ta: "இன்னும் commands வேணும்னா, 'கலாம், உதவி' மறுபடியும் சொல்லுங்க.",
    roman: "Innum commands venumna, 'Kalam, help' marubadiyum sollunga.",
    en: "Say 'Kalam, help' again for more.",
  }),
  notUnderstood: () => ({ ta: "புரியல. 'கலாம், உதவி' சொல்லுங்க.", roman: "Puriyala. 'Kalam, udhavi' sollunga.", en: "Did not understand. Say 'Kalam, help'." }),
  shouldWrite: () => ({ ta: 'எழுதணுமா?', roman: 'Ezhudhanumaa?', en: 'Write it?' }),
  noisy: () => ({ ta: 'சத்தம் அதிகம். திரும்ப சொல்லுங்க.', roman: 'Saththam adhigam. Thirumba sollunga.', en: 'Too noisy. Say it again.' }),
  stillWriting: () => ({ ta: 'இன்னும் எழுதுறீங்களா?', roman: 'Innum ezhudhureengalaa?', en: 'Still writing?' }),
  micFail: () => ({ ta: 'Mic வேலை செய்யல. Invigilator-ஐ கூப்பிடுங்க.', roman: 'Mic velai seyyala. Invigilator-ai koopidunga.', en: 'Mic problem. Call the invigilator.' }),
  leftScreen: () => ({ ta: 'Exam screen விட்டு போயிடுச்சு. Invigilator-ஐ கூப்பிடுங்க.', roman: 'Exam screen vittu poyiduchu. Invigilator-ai koopidunga.', en: 'Exam screen left. Call the invigilator.' }),
  paused: () => ({ ta: 'நிறுத்தி வெச்சிருக்கு.', roman: 'Niruththi vechirukku.', en: 'Paused.' }),
  resumed: () => ({ ta: 'தொடரலாம்.', roman: 'Thodaralaam.', en: 'Resumed.' }),
  micTest: () => ({ ta: 'வணக்கம். இது Kalam mic சோதனை. ஏதாவது பேசுங்க.', roman: 'Vanakkam. Idhu Kalam mic sodhanai. Edhaavadhu pesunga.', en: 'Hello. This is the Kalam microphone test. Please say something.' }),
};
