# Kalam (கலாம்): voice-only exam writing

**The problem.** In Tamil Nadu, visually impaired Class 10 and 12 students write board exams by dictating to a human scribe. The scribe may mishear Tamil-accented or code-mixed speech ("Photosynthesis-ல chlorophyll light-ஐ absorb பண்ணும்"), may unconsciously "improve" the answer, and the student has no independent way to check what was written.

**The solution.** With Kalam the student hears each question, dictates the answer, fixes mistakes and reviews everything **by voice alone**. Kalam *reads uncertain sentences back* and waits for a spoken yes or no, so a student who cannot see the screen still knows what was written. Kalam **never generates, completes, corrects, rephrases or fixes the grammar of an answer**. It writes exactly what she says. If a science term sounds slightly off, Kalam asks before changing anything, and the student can spell the word letter by letter. Every confirmation, spelling, deletion and replacement goes into a verification history next to the PDF answer script.

**Where it fits.** Kalam removes the student's dependence on a scribe's understanding. Use in official board exams needs approval from the examination authority; until then, a scribe remains the fallback. Kalam lets the student dictate, hear, confirm and correct their own answer, and gives the invigilator a verification report.

| | Scribe only | With Kalam |
|---|---|---|
| Flow | Student speaks, scribe writes, student relies on the scribe | Student speaks, Kalam writes, **student hears it back, confirms or corrects**, exports |
| Check | Depends on the scribe reading back | Every uncertain sentence and technical word is confirmed by the student's own voice |
| Record | Handwritten script | PDF script plus a verification report (what was confirmed, spelled, replaced, left unconfirmed) |

## For judges: test it in 60 seconds

1. `docker compose up`, then open **http://localhost:8080** in desktop Chrome (no keys, no setup). The main screen appears at once.
2. **With a microphone:** press **Enter** (the big button is already selected) and allow the mic. Kalam speaks: say *"English"* (or press **E**), then *"yes"* for a one-minute **practice**, or *"no"* (or press **S**) to go straight to the exam. Kalam reads question 1. Say a sentence, wait two seconds, then say *"Kalam, read my answer"*. Hold **Space** and say a command if "Kalam" is not picked up.
3. **Reviewer fallback only (no microphone, or not Chrome).** Kalam is a voice product and this is not how it is meant to be used. If you cannot speak to it, open **http://localhost:8080/?dev=1&minutes=5**, press Start, and type what the student would say into the box at the bottom right (Enter to send). Try `Plants make food using sunlight`, then `Kalam, read my answer`, then `Kalam, delete whole answer`, `yes`, `Kalam, undo`, and `Kalam, submit`.
4. Live link: see the repository description.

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
- **No microphone, or not Chrome?** Use `/?dev=1` as a reviewer fallback only; it is a test harness, not a feature for students.

## How it works

1. **Spoken start (no screen needed).** The invigilator may type the student's name and allow the microphone once. The student then presses **Enter** (the big button is selected when the page opens). Kalam speaks and listens: **"Say Tamil, or say English"** (or press **T** / **E**), then **"Would you like a short practice first?"** (say yes or no, or press **P** / **S**). Kalam goes fullscreen, greets the student and **reads the first question straight away**, so no command is needed to begin. An invigilator who prefers the screen can use the **Start exam now** button, which skips the spoken start. If a previous exam was interrupted, pressing Enter **resumes** it instead of starting a new one.
2. **Practice mode.** If the student says yes, Kalam first explains, in a few short sentences, how to use it: *speak your answer and it is written exactly; to give a command say "Kalam" and then the command; or hold the Space bar and say only the command; when Kalam asks a question say yes or no; say "Kalam, help" any time.* Then seven short steps, each waiting for the student to do the thing: say a sentence, "Kalam, read my answer", the same with the Space bar, a yes/no question, "Kalam, delete this line" then "Kalam, undo", "Kalam, faster / slower", and "Kalam, where am I". It is **not timed and nothing is saved**. If a step is not answered it is repeated once and then skipped; **Enter** skips a step (or the spoken explanation), **Escape** leaves the practice, "Kalam, skip" also works, and "Kalam, help" repeats the step. At the end Kalam asks *"Are you ready to start the exam?"*: yes starts, no practises again. It never starts the exam clock without an answer.
3. **Anything with "Kalam" in it is a command. Everything else is dictation.** After a pause (2, 3 or 4 seconds, chosen at setup; default 2), the dictated words become a new line. A short two-note rising tick means the line was saved (a different sound from the single high command beep). Saying **"Kalam, new point"** before a line makes it a numbered point in the PDF; other lines are plain paragraphs.
4. **Voice read-back of uncertain speech.** If the speech recogniser's confidence for a sentence is below 0.75, Kalam reads it back: *"{sentence}. Correct?"* (Tamil medium: *"{sentence}. Sari-aa?"*). **The first yes/no question of an exam also says how to answer** (*"…Correct? Say yes or no."*); after that it is just *"Correct?"*. **Yes** keeps it. **No** offers the recogniser's second-best guess (*"{second guess}?"*); if that is also wrong, the sentence is removed and the student says it again. If nobody answers, the words are kept and listed for the invigilator. The line is also shaded yellow for sighted invigilators. **Confirmations** at setup: **Fewer** (read back below 0.5), **Normal** (below 0.75, the default) or **Careful** (every sentence). If the browser reports no confidence value at all (0), Kalam cannot tell which sentences are uncertain and does not read back, so use Careful there.
5. Words that are *near* matches to the Class 10 Science glossary (about 140 terms across Biology, Chemistry and Physics, in English and Tamil script) are highlighted yellow. Kalam asks just *"chlorophyll?"*. **Yes** confirms the term, **no** starts spelling mode, and silence keeps the word as she said it. The first time in an exam Kalam also says that "no" leads to spelling; after that it does not repeat it. Ordinary English words (a 27,000-word list in `data/common-words.json`) are never mistaken for science terms.
6. Sounds: a high beep means the command was understood. A double low beep means it was not. Replies are short on purpose: a command gets the beep and one or two words ("Deleted.", "Undone.").
7. At the end Kalam says how many items the student confirmed and how many still need the invigilator.

## Command cheat sheet

Each command is matched by keywords in Tamil script, romanised Tamil or English. Say **Kalam / கலாம்** first. The parser ignores filler (*please, konjam, pannunga, the, can you…*), accepts any word order, and tries every alternative the recogniser offers. "Kalam" is also found in the **middle** of a sentence: what came before is saved as a line, what follows is the command. If nothing matches, the whole sentence stays dictation (a name like "Dr. A.P.J. Abdul Kalam" is never a command).

| What | Tamil | English |
|---|---|---|
| Read a question | கலாம், முதல் / இரண்டாவது / மூன்றாவது கேள்வி படிங்க · *Kalam, moonaavadhu kelvi padinga* | Kalam, read question one / two / three |
| Repeat question | கலாம், திரும்ப படிங்க · மறுபடியும் | Kalam, repeat · again · once more |
| Slower / faster | கலாம், மெல்ல படிங்க / வேகமா படிங்க | Kalam, slower / faster (eight steps from slow to very fast; **remembered** for the next exam on this computer) |
| **Where am I** | கலாம், நான் எங்க இருக்கேன்? | Kalam, where am I? → *"Question 3 of 5. 4 lines written. 12 minutes left."* |
| Read current line | கலாம், இந்த வரி படிங்க | Kalam, read this line |
| Read the **last** line | கலாம், கடைசி line திரும்ப படிங்க | Kalam, read the last line |
| Delete a line | கலாம், இந்த வரியை delete பண்ணுங்க · கடைசி வரியை நீக்குங்க | Kalam, delete / remove this line · the last line |
| **Delete the whole answer** | கலாம், இந்த பதில் முழுசா delete பண்ணுங்க · எல்லா வரியும் delete · பதிலை clear பண்ணுங்க | Kalam, delete whole answer · delete everything · clear answer |
| **Delete the last N lines** (2–9) | கலாம், கடைசி மூன்று வரி delete பண்ணுங்க | Kalam, delete last three lines |
| Replace a word | கலாம், X க்கு பதிலா Y போடுங்க | Kalam, replace X with Y |
| New numbered point | கலாம், புது point | Kalam, new point |
| Undo the last change | கலாம், undo | Kalam, undo (a deleted answer or N lines comes back in **one** undo) |
| Spell a word | கலாம், spell … letters … கலாம், முடிஞ்சுது | Kalam, spell … "C H L O R O" … Kalam, done |
| Next / previous question | கலாம், அடுத்த கேள்வி / முந்தைய கேள்வி | Kalam, next / previous question |
| Time left | கலாம், இன்னும் எவ்வளவு நேரம்? | Kalam, how much time is left? |
| Unanswered questions | கலாம், எந்த கேள்வி பாக்கி? | Kalam, which questions are left? |
| Read my answer / all answers | கலாம், என் பதில் படிங்க / எல்லா பதிலையும் படிங்க | Kalam, read my answer / read all answers |
| Stop reading (makes that line current) | கலாம், நில்லுங்க | Kalam, stop |
| Help | கலாம், உதவி | Kalam, help (see below) |
| Submit | கலாம், submit பண்ணுங்க | Kalam, submit. Kalam first offers to **read the whole answer script aloud**, then asks for confirmation. A command said while it reads (delete, replace…) stops the reading and cancels the submit. |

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
docs/                pitch-deck text, demo script, manual test checklist
```

## Deploy as a static site

`.github/workflows/pages.yml` runs the tests and then deploys `app/` to GitHub Pages on every push to `main`. In the repository settings, set Pages → Source to "GitHub Actions".

## License

MIT. Noto Sans Tamil is licensed under the SIL Open Font License. html2pdf.js is MIT.
