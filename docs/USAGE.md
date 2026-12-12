# Kalam usage guide and command reference

The short overview is in the [README](../README.md). This guide holds the full details: spoken start, practice mode, every command, read-back rules, help, output files, restricted mode and known limits.

**The problem.** In Tamil Nadu, visually impaired Class 10 and 12 students write board exams by dictating to a human scribe. The scribe may mishear Tamil-accented or code-mixed speech ("Photosynthesis-ல chlorophyll light-ஐ absorb பண்ணும்"), may unconsciously "improve" the answer, and the student has no independent way to check what was written.

**The solution.** With Kalam the student hears each question, dictates the answer, fixes mistakes and reviews everything **by voice alone**. Kalam *reads uncertain sentences back* and waits for a spoken yes or no, so a student who cannot see the screen still knows what was written. Kalam **never generates, completes, corrects, rephrases or fixes the grammar of an answer**. It writes exactly what she says. If a science term sounds slightly off, Kalam asks before changing anything, and the student can spell the word letter by letter. Every confirmation, spelling, deletion and replacement goes into a verification history next to the PDF answer script.

**Where it fits.** Kalam removes the student's dependence on a scribe's understanding: the student dictates, hears, confirms and corrects their own answer, and the invigilator gets a verification report. Official board-exam use needs approval from the examination authority; until then a human scribe remains the fallback.

| | Scribe only | With Kalam |
|---|---|---|
| Flow | Student speaks, scribe writes, student relies on the scribe | Student speaks, Kalam writes, **student hears it back, confirms or corrects**, exports |
| Check | Depends on the scribe reading back | Every uncertain sentence and technical word is confirmed by the student's own voice |
| Record | Handwritten script | PDF script plus a verification report (what was confirmed, spelled, replaced, left unconfirmed) |

## Run

```bash
docker compose up
```

Then open **http://localhost:8080** in **desktop Google Chrome** and allow the microphone. Headphones are recommended so Kalam does not hear its own voice.

- **No API keys are needed.** Speech recognition and speech output use Chrome's built-in Web Speech API (`SpeechRecognition`, `speechSynthesis`). The app makes no other network calls.
- **Testing tool (not the product):** http://localhost:8080/?dev=1 opens a developer panel that shows what Chrome heard and lets you type test sentences through the same pipeline.
- **Short demo:** http://localhost:8080/?minutes=5 (you can combine them: `?dev=1&minutes=5`).
- Without Docker, any static server works, for example `npx serve app` or `python -m http.server -d app 8080`.
- Open it on `localhost` (or HTTPS). Browsers only allow the microphone on a secure origin, so `http://<some-ip>:8080` will not get microphone access.
- **No microphone, or not Chrome?** Use `/?dev=1` as a testing fallback only; it is a test harness, not a feature for students.

## How it works

1. **Spoken start (no screen needed).** The invigilator may type the student's name and allow the microphone once. The student then presses **Enter** (the big button is selected when the page opens). Kalam speaks and listens: **"Say Tamil, or say English"** (or press **T** / **E**), then **"Would you like a short practice first?"** (say yes or no, or press **P** / **S**). Kalam goes fullscreen, greets the student and **reads the first question straight away**, so no command is needed to begin. An invigilator who prefers the screen can use the **Start exam now** button, which skips the spoken start. If a previous exam was interrupted, pressing Enter **resumes** it instead of starting a new one.
2. **Practice mode.** If the student says yes, Kalam first explains, in a few short sentences, how to use it: *speak your answer and it is written exactly; to give a command say "Kalam" and then the command; or hold the Space bar and say only the command; when Kalam asks a question say yes or no; say "Kalam, help" any time.* Then seven short steps, each waiting for the student to do the thing: say a sentence, "Kalam, read my answer", the same with the Space bar, a yes/no question, "Kalam, delete this line" then "Kalam, undo", "Kalam, faster / slower", and "Kalam, where am I". It is **not timed and nothing is saved**. If a step is not answered it is repeated once and then skipped; **Enter** skips a step (or the spoken explanation), **Escape** leaves the practice, "Kalam, skip" also works, and "Kalam, help" repeats the step. At the end Kalam asks *"Are you ready to start the exam?"*: yes starts, no practises again. It never starts the exam clock without an answer.
3. **Anything with "Kalam" in it is a command. Everything else is dictation.** After a pause (2, 3 or 4 seconds, chosen at setup; default 2), the dictated words become a new line. A short two-note rising tick means the line was saved (a different sound from the single high command beep). Saying **"Kalam, new point"** before a line makes it a numbered point in the PDF; other lines are plain paragraphs.
4. **Voice read-back of uncertain speech.** If the speech recogniser's confidence for a sentence is below 0.75, Kalam reads it back: *"{sentence}. Correct?"* (Tamil medium: *"{sentence}. Sari-aa?"*). **The first yes/no question of an exam also says how to answer** (*"…Correct? Say yes or no."*); after that it is just *"Correct?"*. **Yes** keeps it. **No** offers the recogniser's second-best guess (*"{second guess}?"*); if that is also wrong, the sentence is removed and the student says it again. If nobody answers, the words are kept and listed for the invigilator. The line is also shaded yellow for sighted invigilators. **Confirmations** at setup: **Fewer** (read back below 0.5), **Normal** (below 0.75, the default) or **Careful** (every sentence). If the browser reports no confidence value at all (0), Kalam cannot tell which sentences are uncertain and does not read back, so use Careful there.
5. Words that are *near* matches to the Class 10 Science glossary (about 140 terms across Biology, Chemistry and Physics, in English and Tamil script) are highlighted yellow. Kalam asks just *"chlorophyll?"*. **Yes** confirms the term, **no** starts spelling mode, and silence keeps the word as she said it. The first time in an exam Kalam also says that "no" leads to spelling; after that it does not repeat it. Ordinary English words (a 27,000-word list in `data/common-words.json`) are never mistaken for science terms.
6. Sounds: a high beep means the command was understood. A double low beep means it was not. Replies are short on purpose: a command gets the beep and one or two words ("Deleted.", "Undone.").
7. At the end Kalam says how many items the student confirmed and how many still need the invigilator.

## Exam paper

Kalam ships with a sample paper in the Tamil Nadu SSLC format (`app/data/paper.json`): sections with marks, three multiple-choice questions, two short questions and one either/or question (34 (a) OR 34 (b)).

**Load a real paper.** On the setup screen open **Exam paper**, paste the paper or upload a `.txt` / `.json` file, and press **Check paper**. Kalam shows a preview (sections, numbers, marks, options, parts) and the count (*"6 questions, 12 marks"*), and lists any line it could not read with its line number. **Use this paper** saves it on this computer; **Use sample paper** goes back. **Read through once** reads every question aloud so the invigilator can check it before handing over. A resumed exam always keeps the paper it was started with.

**Text format.** One item per line:

```
Section I [1 mark each]
1. The unit of resistance is
a) volt  b) ampere  c) ohm  d) watt
Section II [2 marks each]
14. What is photosynthesis?
15. Define current. (2 marks)
Section III [5 marks each]
34. (a) Explain Ohm's law with its formula.
OR
(b) Name the parts of the human heart.
```

- `Section …` / `Part …` / `பகுதி …` starts a section; `[N marks each]` gives its marks.
- `14.` or `14)` starts a question. A question can carry its own marks: `(2 marks)` or `[2]`. A question with no marks is accepted with a warning.
- Options `a)`–`d)` can be on one line or one per line. `(a) … OR (b) …` (or `அல்லது`) is an either/or question.
- A line without a number continues the line above (wrapped text). Pasted text in one language is used for every medium.

**JSON format** (also accepted; the old flat `{ "questions": [...] }` format still loads):

```json
{ "board": "Tamil Nadu SSLC", "subject": "Science", "minutes": 30,
  "sections": [
    { "id": "I", "title": "Choose the correct answer", "marks_each": 1, "questions": [
      { "id": "1", "type": "mcq", "marks": 1, "en": "The unit of resistance is", "ta": "மின்தடையின் அலகு",
        "options": [ { "key": "a", "en": "volt", "ta": "வோல்ட்" }, { "key": "c", "en": "ohm", "ta": "ஓம்" } ] } ] },
    { "id": "III", "title": "Answer in detail", "marks_each": 5, "questions": [
      { "id": "34", "type": "choice", "marks": 5, "parts": [
        { "key": "a", "en": "Explain Ohm's law with its formula.", "ta": "ஓம் விதியை அதன் சூத்திரத்துடன் விளக்குக." },
        { "key": "b", "en": "Name the parts of the human heart.", "ta": "மனித இதயத்தின் பாகங்களைக் குறிப்பிடுக." } ] } ] } ] }
```

## Kalam's voice

Kalam speaks English and romanised Tamil with an **Indian-accent voice** when one exists: an Indian English voice first, then a Hindi voice (it reads English with an Indian accent), then any English voice. The setup screen shows which voice is used and has a **Kalam's voice** choice with a **Hear it** button; the choice is remembered on this computer. In Tamil medium a Tamil voice is used if installed.

Google's Chrome voices (for example *Google हिन्दी*) need the internet. If one fails, Kalam switches to a voice installed on the computer and repeats the sentence, so it is never silent. For an Indian accent that also works offline, install one in Windows: Settings → Time & language → Speech → Add voices → **English (India)** or **Hindi**, then restart Chrome.

## Command cheat sheet

Each command is matched by keywords in Tamil script, romanised Tamil or English. Say **Kalam / கலாம்** first. The parser ignores filler (*please, konjam, pannunga, the, can you…*), accepts any word order, and tries every alternative the recogniser offers. "Kalam" is also found in the **middle** of a sentence: what came before is saved as a line, what follows is the command. If nothing matches, the whole sentence stays dictation (a name like "Dr. A.P.J. Abdul Kalam" is never a command).

| What | Tamil | English |
|---|---|---|
| Read a question | கலாம், முதல் / இரண்டாவது / மூன்றாவது கேள்வி படிங்க · கலாம், 34-வது கேள்வி · *Kalam, 34-vadhu kelvi* | Kalam, read question one · Kalam, question 34. Uses the paper's own numbers and says the marks: *"Question 14, 2 marks. What is photosynthesis?"*; a multiple-choice question reads its options, an either/or reads both parts |
| **Choose a part** (either/or) | கலாம், 34 b எழுதுறேன் · கலாம், பார்ட் பி · *Kalam, 34 b ezhudhuren* | Kalam, I'm answering 34 (b) · Kalam, part b. Dictation then goes to that part; the tab shows "Q34 (b)" |
| **Multiple choice** | கலாம், ஆப்ஷன் c · கலாம், ஆப்ஷன் சி · *Kalam, opshan c* | Kalam, option c · Kalam, answer c. Writes "(c) ohm" (letter plus the option text in the exam medium) after *"C, ohm. Correct?"* and a yes |
| Repeat question | கலாம், திரும்ப படிங்க · மறுபடியும் | Kalam, repeat · again · once more |
| Slower / faster | கலாம், மெல்ல படிங்க / வேகமா படிங்க | Kalam, slower / faster (eight steps from slow to very fast; **remembered** for the next exam on this computer) |
| **Where am I** | கலாம், நான் எங்க இருக்கேன்? | Kalam, where am I? → *"Question 3 of 5. 4 lines written. 12 minutes left."* |
| Read current line | கலாம், இந்த வரி படிங்க | Kalam, read this line |
| Read the **last** line | கலாம், கடைசி line திரும்ப படிங்க | Kalam, read the last line |
| Delete a line | கலாம், இந்த வரியை delete பண்ணுங்க · கடைசி வரியை நீக்குங்க | Kalam, delete / remove this line · the last line |
| **Delete the whole answer** | கலாம், இந்த பதில் முழுசா delete பண்ணுங்க · எல்லா வரியும் delete · பதிலை clear பண்ணுங்க | Kalam, delete whole answer · delete everything · clear answer |
| **Delete the last N lines** (2–9) | கலாம், கடைசி மூன்று வரி delete பண்ணுங்க | Kalam, delete last three lines |
| Replace a word | கலாம், X க்கு பதிலா Y போடுங்க | Kalam, replace X with Y (also *change X to Y*). Looks in the current line first, then the other lines of this answer, and asks before changing |
| New numbered point | கலாம், புது point | Kalam, new point |
| Undo the last change | கலாம், undo | Kalam, undo (a deleted answer or N lines comes back in **one** undo) |
| Spell a word | கலாம், spell … letters … கலாம், முடிஞ்சுது | Kalam, spell … "C H L O R O" … Kalam, done |
| Next / previous question | கலாம், அடுத்த கேள்வி / முந்தைய கேள்வி | Kalam, next / previous question (an either/or is one question) |
| Time left | கலாம், இன்னும் எவ்வளவு நேரம்? | Kalam, how much time is left? |
| Unanswered questions | கலாம், எந்த கேள்வி பாக்கி? | Kalam, which questions are left? → *"Question 15, 2 marks, is empty."* |
| **Marks** (facts only) | கலாம், எத்தனை மார்க்? · *Kalam, ethanai mark* | Kalam, how many marks? → *"Question 34 is 5 marks."* · Kalam, marks for question 14 |
| **Word count** (facts only) | கலாம், எத்தனை வார்த்தை? · *Kalam, ethanai vaarthai* | Kalam, how many words? → *"62 words, 4 lines."* |
| **Total marks** | கலாம், மொத்த மார்க்? · *Kalam, mottha mark* | Kalam, total marks? → *"6 questions, 12 marks. 4 answered."* |
| **Review Room** | கலாம், சரிபார் · *Kalam, saripaar* | Kalam, review · Kalam, check my answers · Kalam, stop review |
| **Formula** | கலாம், சூத்திரம் · *Kalam, soothiram* | Kalam, formula, then say it: *"V equals I into R"* |
| **New paragraph** | கலாம், புது paragraph · புது பத்தி | Kalam, new paragraph |
| **Rough work** | கலாம், rough வேலை · கலாம், பதிலுக்கு போ | Kalam, rough work · Kalam, back to answer · Kalam, read rough work |
| Read my answer / all answers | கலாம், என் பதில் படிங்க / எல்லா பதிலையும் படிங்க | Kalam, read my answer / read all answers |
| Stop reading (makes that line current) | கலாம், நில்லுங்க | Kalam, stop |
| Help | கலாம், உதவி | Kalam, help (see below) |
| Submit | கலாம், submit பண்ணுங்க | Kalam, submit. Kalam first offers to **read the whole answer script aloud**, then asks for confirmation. A command said while it reads (delete, replace…) stops the reading and cancels the submit. |

**On a multiple-choice question only an option is accepted.** Whatever she says (without "Kalam") is matched to an option: a letter (*"c"*, *"see"*, *"சி"*, *"option c"*) or the option text (*"ohm"*, *"ஓம்"*, *"the answer is ohm"*), using every guess the recogniser offers. Kalam reads it back (*"C, ohm. Correct?"*) and writes `(c) ohm` on a yes. Anything that is not an option writes nothing: *"Say A, B, C or D."* An ambiguous word ("atrium" when the options are right and left atrium) is not taken as an answer.

**At submit**, if both parts of an either/or have answers, Kalam asks *"34 A and B both answered. Count A? No counts B."* and records her choice (`choice_counted` in the history; the PDF marks the parts "counts" / "not counted"). Then it names every empty question with its marks before asking to submit.

**Deleting asks first.** *"Delete the whole answer to question 2, 4 lines?"* (or *"Delete the last 3 lines of question 2?"*). Yes deletes; the deletion is a single undo step and is recorded in the verification history as `deleted_answer` / `deleted_lines`.

### Layered help

"Kalam, help" never reads a long list. It says **at most four commands** with a short pause between them, then *"Say 'Kalam, help' again for more."* (Tamil medium: *"Innum commands venumna, 'Kalam, help' marubadiyum sollunga."*). Each help is under about 12 seconds, and any student speech stops it.

| Say help again | Commands in the group |
|---|---|
| 1 | read question two, read my answer, undo, submit |
| 2 (editing) | read this line, delete this line, delete whole answer, replace |
| 3 (moving around) | next question, previous question, time left, where am I |
| 4 (spelling and points) | spell, then the letters, done, new point |

Ask for one topic directly: **"Kalam, help delete"** (or "delete help"), **"spelling help"**, **"time help"**. Help is context-aware: while Kalam waits for yes/no it only says *"Aam, illai, sollunga"*; in spelling mode it only explains spelling.

### Faster ways to give a command

- **Hold Space** (the invigilator, or a student who can press it): a beep, then say the command **without "Kalam"**. The pill shows *Command*.
- **Follow-up window:** for 6 seconds after a command, a short (up to four words) read, move or undo command works without "Kalam" (pill: *Command window*). Delete and submit always need "Kalam". "Kalam" stays the default.

### If recognition is poor

Kalam uses Chrome's own speech recognition, so accuracy is Chrome's. In order of effect: (1) at setup choose **Speech recognition: Online**, because the on-device model is usually less accurate, especially for Tamil and code-mixed speech; (2) use a headset microphone in a quiet room, since a laptop mic hears fans, keys and echo; (3) **hold Space** and speak the command, so Chrome does not need to catch "Kalam" at all; (4) check `?dev=1` to see what Chrome actually heard, and add those spellings to `app/data/aliases.json`.

### When Chrome mishears

Chrome often hears "undo" as "and" or "question two" as "question to". `app/data/aliases.json` lists these (edit it freely; it is applied **only** to the command after the wake word, never to what the student dictates, and yes/no aliases only while Kalam is waiting for yes/no). Matching also ignores small sound differences (*dh/d/th/t*, *v/w*, *aa/a*, *ee/i*, *oo/u*, doubled letters) with a 0.75 similarity floor; an exact keyword or alias always beats a sound-alike.

In `?dev=1` the dev panel lists every transcript, the recogniser's alternatives and what Kalam decided. **Download mishearing log** saves a JSON file of every wake-word sentence that matched nothing: send it to improve `aliases.json`. In the dev text box, type alternatives as `best guess | second | third`, and start with `!` to act as if Space were held (`!read my answer`).

**Yes / no** (when Kalam asks): ஆம், ஆமா, சரி, aam, seri, ok, yes / இல்லை, இல்ல, வேண்டாம், illai, vendam, no.

**Spelling mode:** "C H L O R O", "C for cat", "capital C", "double L". Say "Kalam, undo" to remove the last letter and "Kalam, done" to finish. Kalam reads the letters back, then the whole word, and asks if it is correct.

**A misheard command** (a sentence that *starts* with the wake word but matches nothing, in any alternative) gets a double beep, *"Did not understand. Say 'Kalam, help'."* and *"Write it?"*. That way a student can still write about Dr. A.P.J. Abdul Kalam.

## Scribe Check mode

For exams where a human scribe still writes. On the setup screen choose **Scribe writes, Kalam checks**.

1. The student speaks as usual. Her recognised sentences appear under **Student said** (they are not written as the answer).
2. The scribe types each sentence in the purple box and presses **Enter** (Shift+Enter for a new line in the box). The scribe's text is the answer line.
3. Kalam matches the scribe's line to the oldest unmatched sentence(s): one line may cover one or two sentences. A sentence at the front that matches nothing (background talk) is skipped and reported as "not written"; if the recogniser was confident about it, Kalam asks *"You said '…'. Not written. Add it?"*. A line typed before the student finished waits and is matched when she does.
4. Both are normalised (lowercase, no punctuation, number words as digits, English and Tamil glossary terms and known mishearings equal) and compared word by word. Every difference is one question: *"You said 'mitochondria'. Written 'mitochondrion'. Keep yours?"* (yes = her words, no = the scribe's), *"You said 'not'. Not written. Add it?"*, *"'their' written, not said. Remove it?"*. The difference is highlighted for the scribe.
5. If the recogniser's confidence for her sentence was below 0.5, nothing is flagged: the report says "recognition unsure".
6. The report has a **Scribe check** section: every compared line, every difference and what she chose ("42 lines checked, 3 differences, 3 resolved by the student").

## Review Room

Every answer line has a status, saved with the answer: **confirmed** (she said yes, spelled it, chose it), **needs check** (recogniser unsure, glossary word not confirmed, homophone not answered, scribe difference not decided), **spelled**, **corrected** (changed by her command) or **plain**. Each line also keeps its events (dictated, flagged, spelled, confirmed, replaced).

*"Kalam, review"* counts the lines that need checking (*"Three lines need checking. Start?"*), then for each one, in paper order: the question number, the line, why it was flagged in a few words (*"chlorophyll unsure"*), and *"Keep, spell, or delete?"*. Keep marks it confirmed; spell starts spelling mode for the flagged word; delete asks first. *"Kalam, next"* skips, *"Kalam, stop review"* leaves. The **Keep / Spell / Delete / Next / Stop review** buttons on screen do the same from the keyboard. At submit, if lines still need checking, Kalam offers the Review Room first (*"Two lines unchecked. Review now?"*); anything left is listed in the report.

## Soundcheck Passport

On the setup screen, **Soundcheck Passport** runs seven checks in about a minute, each with pass, warning or fail and a one-line fix: browser, microphone (level meter; fails if silent for 5 seconds), speaker (Kalam speaks, the invigilator presses Yes / No), voice (Tamil or Indian voice installed), recognition mode (on-device or online, with the approval step), echo (Kalam speaks while listening; if its own words come back: "use headphones"), and a test dictation (the student says a sentence, Kalam reads back what it heard). The summary (*"Ready: 7 of 7 checks passed"*) is saved with its time and printed in the report. It never blocks the exam: starting with a failed check is allowed and recorded.

## Formulas by voice

*"Kalam, formula"* (*"கலாம், சூத்திரம்"*): the next thing she says is read as a formula; normal dictation is never converted. Words: equals / is equal to / சமம் → `=`; plus / கூட்டல் → `+`; minus / கழித்தல் → `−`; into / times / multiplied by / பெருக்கல் → `×`; by / divided by / over / வகுத்தல் → `/`; squared → `²`; cubed → `³`; to the power n → `ⁿ`; square root of → `√`; open / close bracket; rho, theta, lambda … → Greek letters; *capital V* → `V`. Kalam reads it back in words (*"V equals I times R. Correct?"*); yes writes `V = I × R` as its own line, no lets her say it again. Examples: *"x squared plus 2 x plus 1"* → `x² + 2x + 1`; *"square root of b squared minus 4 a c"* → `√(b² − 4ac)`. The spoken words and the result are in the history.

## Trained-scribe habits

- **"to" near a number or unit** (*"to 5 volts"*, *"too amperes"*): *"The number 2?"* Yes writes 2.
- **Careful mode**: any of to/two/too, there/their/they're, write/right, no/know, hear/here, new/knew, weather/whether, piece/peace, sun/son, sea/see: *"Written 'their'. Keep it?"*; no starts spelling. Unknown capitalised words (names) are offered for spelling once.
- Never more than one such question per sentence. *"Kalam, new paragraph"* starts a new paragraph (shown with ¶ and spaced in the PDF).

## Rough work

*"Kalam, rough work"* sends dictation to a scratchpad for the current question (status pill: **Rough work**); *"Kalam, back to answer"* returns; *"Kalam, read rough work"* reads it. Undo and delete work inside it. Moving to another question or submitting closes it. The PDF prints it after the answer under **Rough work (not for marking)**, and the fingerprint covers it.

## Fingerprint and verify page

At submit Kalam writes the result as canonical JSON (paper, student, medium, start and end time, and for each question in paper order: number, chosen part, MCQ option, answer lines, rough work; keys sorted, no extra whitespace) and hashes it with SHA-256 (`crypto.subtle`). The full hash is in the history JSON and the PDF; the short code (first 8 characters, e.g. `4F2A-91C7`) is read aloud character by character and shown large on the Done screen: *"Invigilator: write this code on the attendance sheet."* On **verify.html**, drop the history JSON: ✅ *"Matches: 4F2A-91C7"* or ❌ *"Changed: this file does not match its fingerprint"*, and type the handwritten code to compare.

## Textbook glossary

`app/data/book-glossary.json` holds the 102 glossary terms of the Tamil Nadu Class 10 Science textbook (2024, pages 350–351) with the book's own Tamil terms. They are merged into the science-term check at load time; ordinary words in the book's list (crop, response …) are kept for reference but never flagged.

## Output

When the student submits, or when time runs out, two files download:

- `Kalam_<name>_<date>.pdf`: the answer script. It has a header, each question with its answer lines (numbered points kept), the footer *"Written by Kalam from the student's dictation. No content was generated or corrected."*, and an appendix: a plain-language **verification report** (what the student confirmed, which items need the invigilator's review) followed by the full history. Tamil is drawn with the self-hosted Noto Sans Tamil font through html2pdf.js, so ligatures render correctly. If PDF generation fails, Kalam falls back to the browser's print dialog.
- `Kalam_<name>_history.json`: `{ time, question, line, heard, suggestion, outcome }` for every confirmed, spelled, verified, rejected, kept-unconfirmed, deleted or replaced item, a `summary` block (counts and `needsReview`), the number of commands used and any exam-screen incidents. **No audio is ever stored.**

The exam autosaves to `localStorage` every 10 seconds and after every change. After a reload or crash, the setup screen offers to resume.

## Restricted exam mode

Kalam asks for fullscreen at Start. If the page leaves fullscreen, the window loses focus or the tab is hidden, Kalam logs it with a timestamp, shows a red banner, says *"Exam screen-ல இருந்து வெளியே போயிடுச்சு. Invigilator-ஐ கூப்பிடுங்க."* and pauses dictation until the invigilator presses Resume. **A web page cannot block other apps, so this is detection and logging, not prevention.** With `?dev=1`, incidents are only logged so that the dev panel and devtools stay usable.

## Known limits

- **Built and tested on desktop Chrome.** Other Chromium browsers (Edge) show a warning but can be tried; Brave and Firefox have no usable speech recognition. Without the Web Speech API both start buttons are disabled and the typed `?dev=1` mode is offered instead.
- **Tamil-English code-mixed speech** depends on the browser's recogniser. Kalam does not run its own model; it catches errors with read-back, the glossary and spelling mode.
- **The Tamil voice may need installing.** If the computer has no Tamil text-to-speech voice, Kalam speaks romanised Tamil with an Indian English voice. Tamil-script answer lines are transliterated for speaking only; the written answer is never changed. On Windows, add the Tamil language pack with its speech component.
- **The microphone permission is asked once, by Chrome, with a pop-up.** A blind student cannot click it, so the invigilator allows it before handing over (Chrome remembers the choice for `localhost`). The spoken start cannot do this part for her.
- **Screen readers.** The spoken start is made for a student with no screen reader running: Kalam does the speaking, and a screen reader reading the same words at the same time would talk over it. The page is labelled for screen readers (the first control is the Enter button), but the exam flow itself is voice, not screen-reader, driven.
- **Online recognition.** If on-device recognition (`processLocally`) is not available for the language, audio goes to the browser's online speech service. Kalam asks the invigilator to approve this before the exam starts and never switches modes during the exam.
- The recogniser decides how Tamil and English words come out in a code-mixed sentence. Kalam keeps them exactly as recognised.
- The words after "replace X with Y" are written as recognised, but in lowercase.
- The audio is not saved by Kalam, but online recognition sends it to the browser vendor's speech service once the invigilator approves it.

## Tests

```bash
node tests/run.js
```

This runs plain Node tests (no framework, no dependencies) for wake-word detection (including mid-sentence and the Abdul Kalam guard), every intent in Tamil script, romanised Tamil and English with at least five natural phrasings each, aliases and sound-alike matching (and that dictation is never changed by them), recogniser alternatives, replace parsing, yes/no, spelling, Tamil number words, glossary fuzzy matching, delete-whole-answer and delete-last-N as single undo steps, layered help (group size, 600 ms gaps, length, topics, barge-in), short prompts, confirmation levels, the pause setting, the Space and follow-up-window paths, the verification report, and the full dictation pipeline.

The tests do not cover real microphones, speech synthesis or the browser UI. `docs/MANUAL_TEST_CHECKLIST.md` lists what to check by hand.

## Project layout

```
app/                 static site (served by nginx, and deployed to GitHub Pages)
  index.html, styles.css
  js/main.js         boot, screens, command execution, restricted mode
  js/state.js        exam state, lines model, undo stack
  js/recognizer.js   SpeechRecognition wrapper (auto-restart, errors, on-device check)
  js/speaker.js      speechSynthesis wrapper (voices, queue, rate, romanised fallback, echo guard)
  js/commands.js     wake word, intent parsing, aliases, sound-alike matching (pure, unit-tested)
  js/help.js         layered help (4 commands at a time, 600 ms gaps, cancellable)
  js/dictation.js    sentence buffering, flagging, yes/no confirmation, spelling mode
  js/glossary.js     fuzzy matching (pure, unit-tested)
  js/report.js       verification summary and "needs review" list (pure, unit-tested)
  js/timer.js, storage.js, exporter.js, sounds.js, prompts.js
  data/paper.json, data/glossary.json, data/common-words.json, data/aliases.json
  fonts/             Noto Sans Tamil (OFL)
  vendor/            html2pdf.js bundle (MIT), committed so nothing loads from a CDN
tests/               node tests/run.js
docs/                usage guide, demo script, manual test checklist
```

## Deploy as a static site

`.github/workflows/pages.yml` runs the tests and then deploys `app/` to GitHub Pages on every push to `main`. In the repository settings, set Pages → Source to "GitHub Actions".

## License

MIT. Noto Sans Tamil is licensed under the SIL Open Font License. html2pdf.js is MIT.
