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

const EN_DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** A fingerprint code read one character at a time: "4F2A-91C7" -> "four, F, two, A, dash, nine, one, C, seven". */
export const spellCode = (code) => {
  const one = (c, digit, dash) => (/\d/.test(c) ? digit(Number(c)) : c === '-' ? dash : c.toUpperCase());
  const s = (digit, dash) => [...String(code)].map((c) => one(c, digit, dash)).join(', ');
  return { ta: s(numTa, 'கோடு'), roman: s(numRoman, 'kodu'), en: s((d) => EN_DIGITS[d], 'dash') };
};

/**
 * A question label in words: 14 -> "பதினான்கு" / "pathinaalu" / "14"; "34 (b)" -> "முப்பத்தி நான்கு B".
 * Plain numbers still work, so older callers that pass exam.q + 1 are unchanged.
 */
export const lab = (l, f) => {
  const m = String(l).match(/^(\d+)\s*(?:\(?([a-z])\)?)?$/i);
  if (!m) return String(l);
  const n = f ? f(Number(m[1])) : m[1];
  return m[2] ? `${n} ${m[2].toUpperCase()}` : n;
};
const labTa = (l) => lab(l, numTa);
const labRo = (l) => lab(l, numRoman);
const labEn = (l) => lab(l);
const list = (nums, f) => nums.map(f).join(', ');
const marksEn = (m) => (m == null ? '' : `${m} ${m === 1 ? 'mark' : 'marks'}`);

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
    ta: ['கலாம், அடுத்த கேள்வி.', 'கலாம், முந்தைய கேள்வி.', 'கலாம், எவ்வளவு நேரம்?', 'கலாம், நான் எங்க இருக்கேன்?'],
    roman: ['Kalam, aduththa kelvi.', 'Kalam, munthaya kelvi.', 'Kalam, evvalavu neram?', 'Kalam, naan enga irukken?'],
    en: ['Kalam, next question.', 'Kalam, previous question.', 'Kalam, how much time is left?', 'Kalam, where am I?'],
  },
  { // 3 spelling and points
    ta: ['கலாம், spell.', 'அப்புறம் எழுத்துக்கள் சொல்லுங்க.', 'கலாம், முடிஞ்சுது.', 'கலாம், புது point.'],
    roman: ['Kalam, spell.', 'Appuram ezhuththukkal sollunga.', 'Kalam, mudinjudhu.', 'Kalam, pudhu point.'],
    en: ['Kalam, spell.', 'Then say the letters.', 'Kalam, done.', 'Kalam, new point.'],
  },
  { // 4 the exam paper: question numbers, either/or parts, multiple choice
    ta: ['கலாம், 34-வது கேள்வி.', 'கலாம், 34 b எழுதுறேன்.', 'கலாம், ஆப்ஷன் c.', 'கலாம், எந்த கேள்வி பாக்கி?'],
    roman: ['Kalam, 34-vadhu kelvi.', 'Kalam, 34 b ezhudhuren.', 'Kalam, option c.', 'Kalam, endha kelvi baaki?'],
    en: ['Kalam, question 34.', "Kalam, I'm answering 34 b.", 'Kalam, option c.', 'Kalam, which questions are left?'],
  },
  { // 5 checking: review room, marks, words
    ta: ['கலாம், சரிபார்.', 'கலாம், எத்தனை மார்க்?', 'கலாம், எத்தனை வார்த்தை?', 'கலாம், மொத்த மார்க்?'],
    roman: ['Kalam, saripaar.', 'Kalam, ethanai mark?', 'Kalam, ethanai vaarthai?', 'Kalam, mottha mark?'],
    en: ['Kalam, review.', 'Kalam, how many marks?', 'Kalam, how many words?', 'Kalam, total marks?'],
  },
  { // 6 writing tools: formula, rough work, paragraphs
    ta: ['கலாம், சூத்திரம்.', 'கலாம், rough வேலை.', 'கலாம், பதிலுக்கு போ.', 'கலாம், புது paragraph.'],
    roman: ['Kalam, soothiram.', 'Kalam, rough velai.', 'Kalam, badhilukku po.', 'Kalam, pudhu paragraph.'],
    en: ['Kalam, formula.', 'Kalam, rough work.', 'Kalam, back to answer.', 'Kalam, new paragraph.'],
  },
];
export const HELP_TOPICS = { basic: 0, edit: 1, nav: 2, spell: 3, paper: 4, review: 5, write: 6 };
export const HELP_GAP_MS = 600;
export const HELP_GROUP_COUNT = HELP_GROUPS.length;

const wordsIn = (t) => String(t).split(/\s+/).filter(Boolean).length;
/** Rough speaking time of one help reply: ~2.8 words a second plus the 600 ms gaps. */
export const helpSeconds = (group, lang) => {
  const items = [...HELP_GROUPS[group][lang], P.helpMore()[lang]];
  return items.reduce((n, t) => n + wordsIn(t) / 2.8, 0) + (items.length * HELP_GAP_MS) / 1000;
};

/** The same prompt with "Say yes or no." added (used the first time a yes/no question is asked in an exam). */
export const withYesNo = (p) => {
  const y = P.sayYesNo();
  return { ta: `${p.ta} ${y.ta}`, roman: `${p.roman} ${y.roman}`, en: `${p.en} ${y.en}` };
};

export const P = {
  welcome: (name, subject, nq, min) => ({
    ta: `வணக்கம் ${name}. ${numTa(nq)} கேள்வி, ${numTa(min)} நிமிடம். 'கலாம், உதவி' சொல்லுங்க.`,
    roman: `Vanakkam ${name}. ${numRoman(nq)} kelvi, ${numRoman(min)} nimisham. 'Kalam, udhavi' sollunga.`,
    en: `Hello ${name}. ${nq} questions, ${min} minutes. Say 'Kalam, help' anytime.`,
  }),
  welcomeBack: (name, q, min) => ({
    ta: `மறுபடியும் வணக்கம் ${name}. கேள்வி ${labTa(q)}. ${numTa(min)} நிமிடம் இருக்கு.`,
    roman: `Marupadiyum vanakkam ${name}. Kelvi ${labRo(q)}. ${numRoman(min)} nimisham irukku.`,
    en: `Welcome back ${name}. Question ${labEn(q)}. ${min} minutes left.`,
  }),
  question: (n, t) => ({ ta: `கேள்வி ${labTa(n)}. ${t.ta}`, roman: `Kelvi ${labRo(n)}. ${t.roman}`, en: `Question ${labEn(n)}. ${t.en}` }),
  /** "Question 14, 2 marks. What is photosynthesis?" (marks left out when the paper gives none) */
  questionMarks: (l, m, t) => ({
    ta: `கேள்வி ${labTa(l)}${m == null ? '' : `, ${numTa(m)} மார்க்`}. ${t.ta}`,
    roman: `Kelvi ${labRo(l)}${m == null ? '' : `, ${numRoman(m)} mark`}. ${t.roman}`,
    en: `Question ${labEn(l)}${m == null ? '' : `, ${marksEn(m)}`}. ${t.en}`,
  }),
  /** Either/or: "Question 34, 5 marks. Choose A or B." */
  choiceIntro: (id, m) => ({
    ta: `கேள்வி ${labTa(id)}${m == null ? '' : `, ${numTa(m)} மார்க்`}. A அல்லது B, ஒன்றை எழுதுங்க.`,
    roman: `Kelvi ${labRo(id)}${m == null ? '' : `, ${numRoman(m)} mark`}. A alladhu B, ondrai ezhudhunga.`,
    en: `Question ${labEn(id)}${m == null ? '' : `, ${marksEn(m)}`}. Choose A or B.`,
  }),
  /** One part or option read aloud: "A. Explain Ohm's law." */
  lettered: (key, t) => ({ ta: `${key.toUpperCase()}. ${t.ta}`, roman: `${key.toUpperCase()}. ${t.roman}`, en: `${key.toUpperCase()}. ${t.en}` }),
  choosePartHint: (id) => ({
    ta: `'கலாம், ${id} b எழுதுறேன்' சொல்லுங்க.`,
    roman: `'Kalam, ${id} b ezhudhuren' sollunga.`,
    en: `Say 'Kalam, I'm answering ${id} b'.`,
  }),
  partChosen: (l) => ({ ta: `${labTa(l)} எழுதுங்க.`, roman: `${labRo(l)} ezhudhunga.`, en: `Writing ${labEn(l)}.` }),
  noPart: (id, k) => ({ ta: `கேள்வி ${labTa(id)}-ல ${k.toUpperCase()} இல்லை.`, roman: `Kelvi ${labRo(id)}-la ${k.toUpperCase()} illai.`, en: `Question ${id} has no part ${k.toUpperCase()}.` }),
  notChoice: () => ({ ta: 'இந்த கேள்விக்கு A, B இல்லை.', roman: 'Indha kelvikku A, B illai.', en: 'This question has no parts.' }),
  notMcq: () => ({ ta: 'இது option கேள்வி இல்லை.', roman: 'Idhu option kelvi illai.', en: 'This is not a choice question.' }),
  noOption: (k) => ({ ta: `Option ${k.toUpperCase()} இல்லை.`, roman: `Option ${k.toUpperCase()} illai.`, en: `There is no option ${k.toUpperCase()}.` }),
  /** The MCQ answer read back for a yes/no: "(C) ohm. Correct?" */
  optionConfirm: (k, t) => ({ ta: `${k.toUpperCase()}, ${t.ta}. சரியா?`, roman: `${k.toUpperCase()}, ${t.roman}. Sari-aa?`, en: `${k.toUpperCase()}, ${t.en}. Correct?` }),
  /** On a multiple-choice question, something that is not an option: "Say A, B, C or D." */
  sayAnOption: (keys) => {
    const k = keys.map((x) => x.toUpperCase());
    const or = (w) => (k.length > 1 ? `${k.slice(0, -1).join(', ')} ${w} ${k[k.length - 1]}` : k[0]);
    return { ta: `${or('அல்லது')} சொல்லுங்க.`, roman: `${or('alladhu')} sollunga.`, en: `Say ${or('or')}.` };
  },
  optionSaved: () => ({ ta: 'பதில் போட்டாச்சு.', roman: 'Badhil pottaachu.', en: 'Answer saved.' }),
  /** At submit: both parts of an either/or have answers. Yes = (a) counts, no = (b). */
  bothAnswered: (id) => ({
    ta: `${labTa(id)} A, B ரெண்டும் எழுதியிருக்கீங்க. A-வை எடுக்கலாமா? இல்லைனா B.`,
    roman: `${labRo(id)} A, B rendum ezhudhirukkeenga. A-vai edukkalaamaa? Illainaa B.`,
    en: `${id} A and B both answered. Count A? No counts B.`,
  }),
  partCounts: (l) => ({ ta: `${labTa(l)} எடுத்துக்கிறேன்.`, roman: `${labRo(l)} eduththukkiren.`, en: `${labEn(l)} will count.` }),
  /** "Question 15, 2 marks, is empty." for each unanswered question (list of { id, marks }). */
  emptyWithMarks: (qs) => ({
    ta: `${qs.map((q) => `கேள்வி ${labTa(q.id)}${q.marks == null ? '' : `, ${numTa(q.marks)} மார்க்`}`).join('; ')}, காலி.`,
    roman: `${qs.map((q) => `Kelvi ${labRo(q.id)}${q.marks == null ? '' : `, ${numRoman(q.marks)} mark`}`).join('; ')}, kaali.`,
    en: `${qs.map((q) => `Question ${q.id}${q.marks == null ? '' : `, ${marksEn(q.marks)}`}`).join('; ')}, ${qs.length > 1 ? 'are' : 'is'} empty.`,
  }),
  // ---- 2. marks and word count: facts only, never a judgement about length or content ----
  marksOf: (l, m) => (m == null
    ? { ta: `கேள்வி ${labTa(l)}-க்கு மார்க் கொடுக்கல.`, roman: `Kelvi ${labRo(l)}-kku mark kodukkala.`, en: `Question ${labEn(l)} has no marks given.` }
    : { ta: `கேள்வி ${labTa(l)}, ${numTa(m)} மார்க்.`, roman: `Kelvi ${labRo(l)}, ${numRoman(m)} mark.`, en: `Question ${labEn(l)} is ${marksEn(m)}.` }),
  wordCount: (w, l) => ({
    ta: `${numTa(w)} வார்த்தை, ${numTa(l)} வரி.`,
    roman: `${numRoman(w)} vaarthai, ${numRoman(l)} vari.`,
    en: `${w} ${w === 1 ? 'word' : 'words'}, ${l} ${l === 1 ? 'line' : 'lines'}.`,
  }),
  totalMarks: (q, m, a) => ({
    ta: `${numTa(q)} கேள்வி, ${numTa(m)} மார்க். ${numTa(a)} எழுதியாச்சு.`,
    roman: `${numRoman(q)} kelvi, ${numRoman(m)} mark. ${numRoman(a)} ezhudhiyaachu.`,
    en: `${q} questions, ${m} marks. ${a} answered.`,
  }),
  // ---- 3. fingerprint code, read character by character ----
  codeIs: (chars) => ({ ta: `உங்க code: ${chars.ta}.`, roman: `Ungal code: ${chars.roman}.`, en: `Your code: ${chars.en}.` }),
  // ---- 4. scribe check ----
  scribeKeepYours: (said, written) => ({
    ta: `நீங்க சொன்னது '${said}'. எழுதியது '${written}'. உங்களுடையதா?`,
    roman: `Neenga sonnadhu '${said}'. Ezhudhiyadhu '${written}'. Ungaludaiyadhaa?`,
    en: `You said '${said}'. Written '${written}'. Keep yours?`,
  }),
  scribeMissing: (said) => ({ ta: `'${said}' எழுதல. சேர்க்கலாமா?`, roman: `'${said}' ezhudhala. Serkkalaamaa?`, en: `You said '${said}'. Not written. Add it?` }),
  scribeExtra: (written) => ({ ta: `'${written}' நீங்க சொல்லல. நீக்கலாமா?`, roman: `'${written}' neenga sollala. Neekkalaamaa?`, en: `'${written}' written, not said. Remove it?` }),
  scribeChanged: () => ({ ta: 'மாத்திட்டேன்.', roman: 'Maaththitten.', en: 'Changed.' }),
  scribeNoStudent: () => ({ ta: 'மாணவர் இன்னும் பேசல.', roman: 'Maanavar innum pesala.', en: 'Student has not spoken yet.' }),
  // ---- 4a. review room ----
  reviewCount: (n) => ({
    ta: `${numTa(n)} வரி சரிபார்க்கணும். ஆரம்பிக்கலாமா?`,
    roman: `${numRoman(n)} vari saripaarkkanum. Aarambikkalaamaa?`,
    en: `${n} ${n === 1 ? 'line needs' : 'lines need'} checking. Start?`,
  }),
  reviewNone: () => ({ ta: 'சரிபார்க்க எதுவும் இல்லை.', roman: 'Saripaarkka edhuvum illai.', en: 'Nothing needs checking.' }),
  reviewItem: (l, text, why) => ({ ta: `கேள்வி ${labTa(l)}. ${text}. ${why.ta}.`, roman: `Kelvi ${labRo(l)}. ${text}. ${why.roman}.`, en: `Question ${labEn(l)}. ${text}. ${why.en}.` }),
  whyWord: (w) => ({ ta: `${w} சந்தேகம்`, roman: `${w} sandhegam`, en: `${w} unsure` }),
  whyUnclear: () => ({ ta: 'தெளிவில்லை', roman: 'Thelivillai', en: 'Unclear' }),
  whyHomophone: (w) => ({ ta: `${w}, சரிபாருங்க`, roman: `${w}, saripaarunga`, en: `${w}, check the word` }),
  whyScribe: () => ({ ta: 'Scribe வேற மாதிரி எழுதினார்', roman: 'Scribe vera maadhiri ezhudhinaar', en: 'Scribe wrote it differently' }),
  reviewAsk: () => ({ ta: 'வெச்சுக்கவா, spell, இல்ல delete?', roman: 'Vechukkavaa, spell, illa delete?', en: 'Keep, spell, or delete?' }),
  reviewNoWord: () => ({ ta: 'Spell பண்ண வார்த்தை இல்லை.', roman: 'Spell panna vaarthai illai.', en: 'No word to spell here.' }),
  reviewDone: () => ({ ta: 'சரிபார்ப்பு முடிஞ்சுது.', roman: 'Saripaarppu mudinjudhu.', en: 'Review finished.' }),
  reviewStopped: () => ({ ta: 'சரிபார்ப்பு நிறுத்தியாச்சு.', roman: 'Saripaarppu niruththiyaachu.', en: 'Review stopped.' }),
  submitUnchecked: (n) => ({
    ta: `${numTa(n)} வரி சரிபார்க்கல. இப்போ பாக்கலாமா?`,
    roman: `${numRoman(n)} vari saripaarkkala. Ippo paakkalaamaa?`,
    en: `${n} ${n === 1 ? 'line' : 'lines'} unchecked. Review now?`,
  }),
  // ---- 4b. soundcheck ----
  passportSpeaker: () => ({ ta: 'Kalam ஒலி சோதனை.', roman: 'Kalam oli sodhanai.', en: 'Kalam sound check.' }),
  passportSay: () => ({
    ta: 'சொல்லுங்க: தாவரங்கள் சூரிய ஒளியில் உணவு தயாரிக்கின்றன.',
    roman: 'Sollunga: Thaavarangal sooriya oliyil unavu thayaarikkindrana.',
    en: 'Please say: Plants make food using sunlight.',
  }),
  passportHeard: (t) => ({ ta: `கேட்டது: ${t}. சரியா?`, roman: `Kettadhu: ${t}. Sari-aa?`, en: `I heard: ${t}. Is that right?` }),
  // ---- 5. formula ----
  formulaStart: () => ({ ta: 'சூத்திரம் சொல்லுங்க.', roman: 'Soothiram sollunga.', en: 'Say the formula.' }),
  formulaConfirm: (words) => ({ ta: `${words}. சரியா?`, roman: `${words}. Sari-aa?`, en: `${words}. Correct?` }),
  formulaRetry: () => ({ ta: 'திரும்ப சொல்லுங்க.', roman: 'Thirumba sollunga.', en: 'Say it again.' }),
  formulaNotRead: () => ({ ta: 'சூத்திரம் புரியல. திரும்ப சொல்லுங்க.', roman: 'Soothiram puriyala. Thirumba sollunga.', en: 'No formula heard. Say it again.' }),
  formulaSaved: () => ({ ta: 'சூத்திரம் எழுதியாச்சு.', roman: 'Soothiram ezhudhiyaachu.', en: 'Formula written.' }),
  // ---- 6. trained-scribe habits ----
  homophoneNumber: (n) => ({ ta: `எண் ${n}-ஆ?`, roman: `Enn ${n}-aa?`, en: `The number ${n}?` }),
  homophoneKeep: (w) => ({ ta: `'${w}' எழுதியிருக்கு. சரியா?`, roman: `'${w}' ezhudhirukku. Sari-aa?`, en: `Written '${w}'. Keep it?` }),
  nameSpell: (w) => ({ ta: `'${w}', பெயரா? Spell பண்ணலாமா?`, roman: `'${w}', peyaraa? Spell pannalaamaa?`, en: `'${w}', a name. Spell it?` }),
  newParagraph: () => ({ ta: 'புது paragraph.', roman: 'Pudhu paragraph.', en: 'New paragraph.' }),
  // ---- 7. rough work ----
  roughOn: () => ({ ta: 'Rough work. மார்க் இல்லை.', roman: 'Rough work. Mark illai.', en: 'Rough work. Not for marking.' }),
  roughOff: () => ({ ta: 'பதிலுக்கு வந்தாச்சு.', roman: 'Badhilukku vandhaachu.', en: 'Back to the answer.' }),
  roughEmpty: () => ({ ta: 'Rough work இல்லை.', roman: 'Rough work illai.', en: 'No rough work yet.' }),
  noSuchQNum: (n) => ({ ta: `கேள்வி ${labTa(n)} இல்லை.`, roman: `Kelvi ${labRo(n)} illai.`, en: `There is no question ${n}.` }),
  questionHeader: (n) => ({ ta: `கேள்வி ${labTa(n)}.`, roman: `Kelvi ${labRo(n)}.`, en: `Question ${labEn(n)}.` }),
  lineItem: (n, text) => ({ ta: `${numTa(n)}. ${text}`, roman: `${numRoman(n)}. ${text}`, en: `${n}. ${text}` }),
  raw: (text) => ({ ta: text, roman: text, en: text }),
  answerEmpty: (n) => ({ ta: `கேள்வி ${labTa(n)}, பதில் இல்லை.`, roman: `Kelvi ${labRo(n)}, badhil illai.`, en: `Question ${labEn(n)}: no answer.` }),
  noSuchQ: () => ({ ta: 'அந்த கேள்வி இல்லை.', roman: 'Andha kelvi illai.', en: 'No such question.' }),
  firstQ: () => ({ ta: 'இதுதான் முதல் கேள்வி.', roman: 'Idhu thaan mudhal kelvi.', en: 'This is the first question.' }),
  lastQ: () => ({ ta: 'இதுதான் கடைசி கேள்வி.', roman: 'Idhu thaan kadaisi kelvi.', en: 'This is the last question.' }),
  whereAmI: (q, nq, lines, min) => ({
    ta: `கேள்வி ${labTa(q)}, மொத்தம் ${numTa(nq)}. ${lines ? `${numTa(lines)} வரி எழுதியிருக்கீங்க.` : 'இன்னும் எழுதல.'} ${numTa(min)} நிமிடம் இருக்கு.`,
    roman: `Kelvi ${labRo(q)}, mothaam ${numRoman(nq)}. ${lines ? `${numRoman(lines)} vari ezhudhirukkeenga.` : 'Innum ezhudhala.'} ${numRoman(min)} nimisham irukku.`,
    en: `Question ${labEn(q)} of ${nq}. ${lines ? `${lines} ${lines === 1 ? 'line' : 'lines'} written.` : 'Nothing written yet.'} ${min} ${min === 1 ? 'minute' : 'minutes'} left.`,
  }),
  rateFastest: () => ({ ta: 'இதுதான் அதிக வேகம்.', roman: 'Idhuthaan adhiga vegam.', en: 'That is the fastest.' }),
  rateSlowest: () => ({ ta: 'இதுதான் மெதுவான வேகம்.', roman: 'Idhuthaan medhuvaana vegam.', en: 'That is the slowest.' }),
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
    ta: `கேள்வி ${labTa(q)} பதில் முழுசும், ${numTa(k)} வரி. Delete பண்ணலாமா?`,
    roman: `Kelvi ${labRo(q)} badhil muzhusum, ${numRoman(k)} vari. Delete pannalaamaa?`,
    en: `Delete the whole answer to question ${labEn(q)}, ${k} ${k === 1 ? 'line' : 'lines'}?`,
  }),
  deleteLinesConfirm: (q, n) => ({
    ta: `கேள்வி ${labTa(q)}, கடைசி ${numTa(n)} வரி. Delete பண்ணலாமா?`,
    roman: `Kelvi ${labRo(q)}, kadaisi ${numRoman(n)} vari. Delete pannalaamaa?`,
    en: `Delete the last ${n} lines of question ${labEn(q)}?`,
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
    ta: `கேள்வி ${list(nums, labTa)}-க்கு பதில் இல்லை.`,
    roman: `Kelvi ${list(nums, labRo)}-kku badhil illai.`,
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
    ta: `${numTa(total)}-ல ${numTa(k)} கேள்விக்கு பதில். ${empty.length ? `கேள்வி ${list(empty, labTa)} காலி. ` : ''}Submit பண்ணலாமா?`,
    roman: `${numRoman(total)}-la ${numRoman(k)} kelvikku badhil. ${empty.length ? `Kelvi ${list(empty, labRo)} kaali. ` : ''}Submit pannalaamaa?`,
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

// ---------------------------------------------------------------------------------------------
// Spoken start and practice (guide.js). Everything the student hears before the exam begins.
// ---------------------------------------------------------------------------------------------
const same = (t) => ({ ta: t, roman: t, en: t });

export const G = {
  // Spoken with an Indian English voice, before the medium is known.
  welcome: () => same('Vanakkam. Welcome to Kalam. Say Tamil, or say English. Or press T for Tamil, E for English.'),
  welcomeAgain: () => same('Say Tamil, or say English. Or press T for Tamil, E for English.'),
  langDefault: (m) => same(m === 'ta' ? 'I did not hear a choice. Using Tamil.' : 'I did not hear a choice. Using English.'),
  offer: () => ({
    ta: 'முதல்ல ஒரு சின்ன practice பண்ணலாமா? ஆம் அல்லது இல்லை சொல்லுங்க. Practice-க்கு P, நேரா exam-க்கு S அழுத்துங்க.',
    roman: 'Mudhalla oru chinna practice pannalaamaa? Aam illa illai sollunga. Practice-kku P, neraa exam-kku S azhuththunga.',
    en: 'Would you like a short practice first? Say yes or no. Or press P for practice, S to start the exam.',
  }),
  noHear: () => ({ ta: 'கேக்கலை. மறுபடியும் சொல்றேன்.', roman: 'Kekkalai. Marupadiyum solren.', en: 'I did not hear you. Let me say it again.' }),
  skipStep: () => ({ ta: 'அடுத்ததுக்கு போகலாம்.', roman: 'Aduththadhukku pogalaam.', en: 'Let us move on.' }),
  startingPractice: () => ({ ta: 'சரி, practice ஆரம்பிக்கலாம்.', roman: 'Sari, practice aarambikkalaam.', en: 'Okay, let us practice.' }),
  starting: () => ({ ta: 'Exam ஆரம்பிக்குது.', roman: 'Exam aarambikkudhu.', en: 'Starting the exam.' }),
  sayKalam: () => ({ ta: "முதல்ல 'கலாம்'னு சொல்லுங்க.", roman: "Mudhalla 'Kalam'-nu sollunga.", en: 'Start with the word Kalam.' }),

  /** The how-to-use explanation: spoken one sentence at a time with short gaps. */
  intro: () => [
    { ta: 'Kalam எப்படி வேலை செய்யும்னு சொல்றேன்.', roman: 'Kalam eppadi velai seiyum-nu sollren.', en: 'Here is how Kalam works.' },
    { ta: 'நீங்க பதில் சொல்லுங்க. நீங்க சொன்னதை அப்படியே எழுதும்.', roman: 'Neenga badhil sollunga. Neenga sonnadhai appadiye ezhudhum.', en: 'Speak your answer. Kalam writes exactly what you say.' },
    {
      ta: "Command கொடுக்க, 'கலாம்'னு சொல்லிட்டு command சொல்லுங்க. உதாரணம்: கலாம், என் பதில் படிங்க.",
      roman: "Command kudukka, 'Kalam'-nu sollittu command sollunga. Udhaaranam: Kalam, en badhil padinga.",
      en: 'To give a command, say Kalam, then the command. For example: Kalam, read my answer.',
    },
    {
      ta: "இல்லைனா Space bar-ஐ பிடிச்சுக்கிட்டு command மட்டும் சொல்லுங்க. அப்போ 'கலாம்'னு சொல்ல வேண்டாம்.",
      roman: "Illainaa Space bar-ai pidichukkittu command mattum sollunga. Appo 'Kalam'-nu solla vendaam.",
      en: 'Or hold the Space bar and say just the command. Then you do not need to say Kalam.',
    },
    { ta: 'Kalam கேள்வி கேட்டா, ஆம் இல்லை சொல்லுங்க.', roman: 'Kalam kelvi kettaa, aam illai sollunga.', en: 'When Kalam asks a question, say yes or no.' },
    { ta: "எப்போ வேணும்னாலும் 'கலாம், உதவி' சொல்லுங்க.", roman: "Eppo venumnaalum 'Kalam, udhavi' sollunga.", en: "Say 'Kalam, help' any time to hear the commands." },
    { ta: 'இப்போ practice பண்ணலாம். இதுல நேரம் இல்லை, எதுவும் save ஆகாது.', roman: 'Ippo practice pannalaam. Idhula neram illai, edhuvum save aagaadhu.', en: 'Let us practice. Nothing here is timed or saved.' },
  ],

  s1: () => ({
    ta: 'முதல் step. ஒரு வாக்கியம் சொல்லுங்க. உதாரணம்: Plants make food using sunlight.',
    roman: 'Step onnu. Oru vaakkiyam sollunga. Udhaaranam: Plants make food using sunlight.',
    en: 'Step one. Say a sentence, for example: Plants make food using sunlight.',
  }),
  s1ok: (t) => ({ ta: `எழுதிட்டேன்: ${t}.`, roman: `Ezhudhitten: ${t}.`, en: `Written: ${t}.` }),
  s2: () => ({
    ta: 'இரண்டாவது step. சொல்லுங்க: கலாம், என் பதில் படிங்க.',
    roman: 'Step rendu. Sollunga: Kalam, en badhil padinga.',
    en: 'Step two. Say: Kalam, read my answer.',
  }),
  s2ok: () => ({ ta: 'நல்லது. இது ஒரு command.', roman: 'Nalladhu. Idhu oru command.', en: 'Good. That is a command.' }),
  s3: () => ({
    ta: "மூன்றாவது step. Space bar-ஐ பிடிச்சுக்கிட்டு சொல்லுங்க: என் பதில் படிங்க. 'கலாம்'னு சொல்ல வேண்டாம்.",
    roman: "Step moonu. Space bar-ai pidichukkittu sollunga: en badhil padinga. 'Kalam'-nu solla vendaam.",
    en: 'Step three. Hold the Space bar and say: read my answer. Do not say Kalam.',
  }),
  s3hint: () => ({
    ta: 'இது வேலை செய்தது, ஆனா Space bar-ஐ பிடிச்சுக்கிட்டு பேசுங்க.',
    roman: 'Idhu velai seydhadhu, aanaa Space bar-ai pidichukkittu pesunga.',
    en: 'That worked, but hold the Space bar while you speak.',
  }),
  s3ok: () => ({ ta: "நல்லது. Space இருந்தா 'கலாம்'னு சொல்ல வேண்டாம்.", roman: "Nalladhu. Space irundhaa 'Kalam'-nu solla vendaam.", en: 'Good. With Space you never need to say Kalam.' }),
  s4: () => ({
    ta: 'நான்காவது step. சில நேரம் நான் கேள்வி கேட்பேன். ஆம் இல்லை சொல்லுங்க. சென்னை தமிழ்நாட்டுல இருக்கா?',
    roman: 'Step naalu. Sila neram naan kelvi ketpen. Aam illai sollunga. Chennai Tamil Nadu-la irukkaa?',
    en: 'Step four. Sometimes I ask a question. Say yes or no. Is Chennai in Tamil Nadu?',
  }),
  s4ok: () => ({ ta: 'நல்லது.', roman: 'Nalladhu.', en: 'Good.' }),
  s5: () => ({
    ta: 'ஐந்தாவது step. சொல்லுங்க: கலாம், இந்த வரி delete பண்ணுங்க.',
    roman: 'Step anju. Sollunga: Kalam, indha vari delete pannunga.',
    en: 'Step five. Say: Kalam, delete this line.',
  }),
  s5undo: () => ({
    ta: 'இப்போ undo பண்ணுங்க. சொல்லுங்க: கலாம், undo.',
    roman: 'Ippo undo pannunga. Sollunga: Kalam, undo.',
    en: 'Now take it back. Say: Kalam, undo.',
  }),
  s5back: () => ({ ta: 'உங்க வரி திரும்பி வந்துடுச்சு.', roman: 'Ungal vari thirumbi vandhuduchu.', en: 'Your line is back.' }),
  s6: () => ({
    ta: 'ஆறாவது step. என் பேச்சு வேகத்தை மாத்த சொல்லுங்க: கலாம், வேகமா. இல்லைனா: கலாம், மெல்ல. உங்க தேர்வை நினைவுல வச்சுக்குவேன்.',
    roman: 'Step aaru. En pechu vegathai maatha sollunga: Kalam, vegama. Illainaa: Kalam, mella. Ungal thervai ninaivula vachukkuven.',
    en: 'Step six. To change how fast I speak, say: Kalam, faster. Or: Kalam, slower. I will remember your choice.',
  }),
  s7: () => ({
    ta: 'ஏழாவது step. சொல்லுங்க: கலாம், நான் எங்க இருக்கேன்?',
    roman: 'Step ezhu. Sollunga: Kalam, naan enga irukken?',
    en: 'Step seven. Say: Kalam, where am I?',
  }),
  ready: () => ({
    ta: 'Practice முடிஞ்சுது. இதுல எதுவும் உங்க exam-ல சேராது. Exam ஆரம்பிக்கலாமா? ஆம்னா ஆரம்பிக்கும், இல்லைனா மறுபடியும் practice. இல்லை S அழுத்துங்க.',
    roman: 'Practice mudinjudhu. Idhula edhuvum ungal exam-la seraadhu. Exam aarambikkalaamaa? Aam-naa aarambikkum, illainaa marupadiyum practice. Illa S azhuththunga.',
    en: 'Practice is finished. Nothing from it goes into your exam. Are you ready to start the exam? Say yes to start, or no to practice again. Or press S to start.',
  }),
};
