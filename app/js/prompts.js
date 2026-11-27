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

export const P = {
  welcome: (name, subject, nq, min) => ({
    ta: `வணக்கம் ${name}. ${subject} paper, ${numTa(nq)} கேள்விகள், ${numTa(min)} நிமிடம். கேள்வி படிக்க 'கலாம், முதல் கேள்வி படிங்க'னு சொல்லுங்க.`,
    roman: `Vanakkam ${name}. ${subject} paper, ${numRoman(nq)} kelvigal, ${numRoman(min)} nimisham. Kelvi padikka 'Kalam, mudhal kelvi padinga'nu sollunga.`,
    en: `Hello ${name}. ${subject} paper, ${nq} questions, ${min} minutes. Say 'Kalam, read question one' to begin.`,
  }),
  welcomeBack: (name, q, min) => ({
    ta: `மறுபடியும் வணக்கம் ${name}. கேள்வி ${numTa(q)}-ல இருக்கோம். இன்னும் ${numTa(min)} நிமிடம் இருக்கு.`,
    roman: `Marupadiyum vanakkam ${name}. Kelvi ${numRoman(q)}-la irukkom. Innum ${numRoman(min)} nimisham irukku.`,
    en: `Welcome back ${name}. We are on question ${q}. ${min} minutes left.`,
  }),
  question: (n, t) => ({ ta: `கேள்வி ${numTa(n)}. ${t.ta}`, roman: `Kelvi ${numRoman(n)}. ${t.roman}`, en: `Question ${n}. ${t.en}` }),
  questionHeader: (n) => ({ ta: `கேள்வி ${numTa(n)}.`, roman: `Kelvi ${numRoman(n)}.`, en: `Question ${n}.` }),
  lineItem: (n, text) => ({ ta: `${numTa(n)}. ${text}`, roman: `${numRoman(n)}. ${text}`, en: `${n}. ${text}` }),
  raw: (text) => ({ ta: text, roman: text, en: text }),
  answerEmpty: (n) => ({ ta: `கேள்வி ${numTa(n)}-க்கு பதில் இல்லை.`, roman: `Kelvi ${numRoman(n)}-kku badhil illai.`, en: `Question ${n} has no answer.` }),
  noSuchQ: () => ({ ta: 'அந்த கேள்வி இல்லை.', roman: 'Andha kelvi illai.', en: 'There is no such question.' }),
  firstQ: () => ({ ta: 'இதுதான் முதல் கேள்வி.', roman: 'Idhu thaan mudhal kelvi.', en: 'This is the first question.' }),
  lastQ: () => ({ ta: 'இதுதான் கடைசி கேள்வி.', roman: 'Idhu thaan kadaisi kelvi.', en: 'This is the last question.' }),
  rateSlow: () => ({ ta: 'சரி, மெதுவா படிக்கிறேன்.', roman: 'Sari, medhuva padikkiren.', en: 'Okay, I will read slower.' }),
  rateFast: () => ({ ta: 'சரி, வேகமா படிக்கிறேன்.', roman: 'Sari, vegama padikkiren.', en: 'Okay, I will read faster.' }),
  confirmWord: (w) => ({ ta: `${w}-ஆ? ஆம்-னு சொல்லுங்க, இல்லைனா spell பண்ணுங்க.`, roman: `${w}-aa? Aam-nu sollunga, illainaa spell pannunga.`, en: `Did you say ${w}? Say yes, or spell it.` }),
  confirmedWord: (w) => ({ ta: `சரி, ${w}.`, roman: `Sari, ${w}.`, en: `Okay, ${w}.` }),
  keptWord: () => ({ ta: 'சொன்னபடியே வெச்சிருக்கேன்.', roman: 'Sonnapadiye vechirukken.', en: 'Kept as you said it.' }),
  sayYesNo: () => ({ ta: 'ஆம் அல்லது இல்லை சொல்லுங்க.', roman: 'Aam alladhu illai sollunga.', en: 'Please say yes or no.' }),
  spellStart: () => ({
    ta: "Spell பண்ணுங்க. ஒவ்வொரு எழுத்தா சொல்லுங்க. முடிஞ்சதும் 'கலாம், முடிஞ்சுது' சொல்லுங்க.",
    roman: "Spell pannunga. Ovvoru ezhuththaa sollunga. Mudinjadhum 'Kalam, mudinjudhu' sollunga.",
    en: "Spell the word letter by letter. Say 'Kalam, done' when finished.",
  }),
  spellReadback: (letters, word) => ({ ta: `${letters}. ${word}. சரியா?`, roman: `${letters}. ${word}. Sariyaa?`, en: `${letters}. ${word}. Correct?` }),
  spellEmpty: () => ({ ta: 'எந்த எழுத்தும் கேக்கல. திரும்ப spell பண்ணுங்க.', roman: 'Endha ezhuththum kekkala. Thirumba spell pannunga.', en: 'I did not hear any letters. Please spell again.' }),
  spellSaved: (w) => ({ ta: `${w} எழுதிட்டேன்.`, roman: `${w} ezhudhitten.`, en: `Written: ${w}.` }),
  letterRemoved: (l) => ({ ta: `கடைசி எழுத்து நீக்கிட்டேன். இப்போ: ${l}`, roman: `Kadaisi ezhuththu neekkitten. Ippo: ${l}`, en: `Removed the last letter. Now: ${l}` }),
  spellingOnly: () => ({ ta: "Spelling mode-ல இருக்கோம். எழுத்துக்கள் சொல்லுங்க, இல்லைனா 'கலாம், முடிஞ்சுது'.", roman: "Spelling mode-la irukkom. Ezhuththukkal sollunga, illainaa 'Kalam, mudinjudhu'.", en: "We are in spelling mode. Say letters, or 'Kalam, done'." }),
  notSpelling: () => ({ ta: 'இப்போ spelling mode இல்லை.', roman: 'Ippo spelling mode illai.', en: 'We are not in spelling mode.' }),
  noLine: () => ({ ta: 'இந்த கேள்விக்கு இன்னும் எதுவும் எழுதல.', roman: 'Indha kelvikku innum edhuvum ezhudhala.', en: 'Nothing is written for this question yet.' }),
  deleteConfirm: (line) => ({ ta: `${line}. Delete பண்ணலாமா?`, roman: `${line}. Delete pannalaamaa?`, en: `${line}. Delete this line?` }),
  deleted: () => ({ ta: 'Delete பண்ணிட்டேன்.', roman: 'Delete pannitten.', en: 'Deleted.' }),
  cancelled: () => ({ ta: 'சரி, மாத்தல.', roman: 'Sari, maaththala.', en: 'Okay, no change.' }),
  replaceConfirm: (x, y) => ({ ta: `${x}-க்கு பதிலா ${y}. சரியா?`, roman: `${x}-kku badhilaa ${y}. Sariyaa?`, en: `Replace ${x} with ${y}. Correct?` }),
  replaceNotFound: (x) => ({ ta: `இந்த வரியில ${x} இல்லை.`, roman: `Indha variyila ${x} illai.`, en: `${x} is not in this line.` }),
  newPoint: () => ({ ta: 'சரி, அடுத்தது புது point.', roman: 'Sari, aduththadhu pudhu point.', en: 'Okay, the next line starts a new point.' }),
  undone: () => ({ ta: 'Undo பண்ணிட்டேன்.', roman: 'Undo pannitten.', en: 'Undone.' }),
  nothingToUndo: () => ({ ta: 'Undo பண்ண எதுவும் இல்லை.', roman: 'Undo panna edhuvum illai.', en: 'Nothing to undo.' }),
  timeLeft: (n) => ({ ta: `இன்னும் ${numTa(n)} நிமிடம் இருக்கு.`, roman: `Innum ${numRoman(n)} nimisham irukku.`, en: `${n} minutes left.` }),
  warn: (n) => ({ ta: `இன்னும் ${numTa(n)} நிமிடம் தான் இருக்கு.`, roman: `Innum ${numRoman(n)} nimisham thaan irukku.`, en: `Only ${n} minutes left.` }),
  pending: (nums) => ({
    ta: `கேள்வி ${list(nums, numTa)}-க்கு இன்னும் பதில் இல்லை.`,
    roman: `Kelvi ${list(nums, numRoman)}-kku innum badhil illai.`,
    en: `Question ${nums.join(', ')} ${nums.length > 1 ? 'are' : 'is'} not answered yet.`,
  }),
  allAnswered: () => ({ ta: 'எல்லா கேள்விக்கும் பதில் இருக்கு.', roman: 'Ella kelvikkum badhil irukku.', en: 'All questions have answers.' }),
  timeUp: () => ({ ta: 'நேரம் முடிஞ்சுது.', roman: 'Neram mudinjudhu.', en: 'Time is up.' }),
  submitSummary: (k, total, empty) => ({
    ta: `${numTa(total)} கேள்வியில ${numTa(k)} கேள்விக்கு பதில் இருக்கு. ${empty.length ? `கேள்வி ${list(empty, numTa)} காலி. ` : ''}Submit பண்ணலாமா?`,
    roman: `${numRoman(total)} kelviyila ${numRoman(k)} kelvikku badhil irukku. ${empty.length ? `Kelvi ${list(empty, numRoman)} kaali. ` : ''}Submit pannalaamaa?`,
    en: `${k} of ${total} questions have answers. ${empty.length ? `Question ${empty.join(', ')} ${empty.length > 1 ? 'are' : 'is'} empty. ` : ''}Submit now?`,
  }),
  submitted: () => ({ ta: 'Submit ஆயிடுச்சு. நன்றி.', roman: 'Submit aayiduchu. Nandri.', en: 'Submitted. Thank you.' }),
  continueExam: () => ({ ta: 'சரி, தொடருங்க.', roman: 'Sari, thodarunga.', en: 'Okay, please continue.' }),
  help: () => ({
    ta: "முக்கிய commands. கலாம், முதல் கேள்வி படிங்க. கலாம், இந்த வரி படிங்க. கலாம், இந்த வரியை delete பண்ணுங்க. கலாம், இதுக்கு பதிலா அது போடுங்க. கலாம், undo. கலாம், புது point. கலாம், spell. கலாம், அடுத்த கேள்வி. கலாம், என் பதில் படிங்க. கலாம், நில்லுங்க. கலாம், எவ்வளவு நேரம். கலாம், submit பண்ணுங்க.",
    roman: 'Mukkiya commands. Kalam, mudhal kelvi padinga. Kalam, indha vari padinga. Kalam, indha variyai delete pannunga. Kalam, idhukku badhilaa adhu podunga. Kalam, undo. Kalam, pudhu point. Kalam, spell. Kalam, aduththa kelvi. Kalam, en badhil padinga. Kalam, nillunga. Kalam, evvalavu neram. Kalam, submit pannunga.',
    en: 'Main commands. Kalam, read question one. Kalam, read this line. Kalam, delete this line. Kalam, replace this with that. Kalam, undo. Kalam, new point. Kalam, spell. Kalam, next question. Kalam, read my answer. Kalam, stop. Kalam, how much time is left. Kalam, submit.',
  }),
  notUnderstood: () => ({ ta: "புரியல. 'கலாம், உதவி' சொன்னா எல்லா commands-உம் சொல்றேன்.", roman: "Puriyala. 'Kalam, udhavi' sonnaa ella commands-um solren.", en: "Sorry, I did not understand. Say 'Kalam, help' to hear all commands." }),
  shouldWrite: () => ({ ta: 'எழுதணுமா?', roman: 'Ezhudhanumaa?', en: 'Should I write it?' }),
  noisy: () => ({ ta: 'சத்தம் அதிகமா இருக்கு, திரும்ப சொல்லுங்க.', roman: 'Saththam adhigamaa irukku, thirumba sollunga.', en: "It's noisy, please say that again." }),
  stillWriting: () => ({ ta: 'இன்னும் எழுதுறீங்களா?', roman: 'Innum ezhudhureengalaa?', en: 'Are you still writing?' }),
  micFail: () => ({ ta: 'Mic வேலை செய்யல. Invigilator-ஐ கூப்பிடுங்க.', roman: 'Mic velai seyyala. Invigilator-ai koopidunga.', en: 'The microphone is not working. Please call the invigilator.' }),
  leftScreen: () => ({ ta: 'Exam screen-ல இருந்து வெளியே போயிடுச்சு. Invigilator-ஐ கூப்பிடுங்க.', roman: 'Exam screen-la irundhu veliye poyiduchu. Invigilator-ai koopidunga.', en: 'The exam screen was left. Please call the invigilator.' }),
  paused: () => ({ ta: 'Exam நிறுத்தி வெச்சிருக்கு.', roman: 'Exam niruththi vechirukku.', en: 'The exam is paused.' }),
  resumed: () => ({ ta: 'தொடரலாம். நீங்க பேசலாம்.', roman: 'Thodaralaam. Neenga pesalaam.', en: 'Resumed. You can speak now.' }),
  micTest: () => ({ ta: 'வணக்கம். இது Kalam mic சோதனை. ஏதாவது பேசுங்க.', roman: 'Vanakkam. Idhu Kalam mic sodhanai. Edhaavadhu pesunga.', en: 'Hello. This is the Kalam microphone test. Please say something.' }),
};
