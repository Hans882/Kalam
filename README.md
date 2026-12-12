# Kalam (கலாம்)

**A voice-only exam-writing assistant for visually impaired students in Tamil Nadu.**
The student hears each question, speaks the answer, and hears it read back, without needing to see the screen. Kalam writes exactly what she says. It never generates, completes or corrects an answer.

Built by Hansa Leo and Yokesh Balaji B (team DualCoreX).

| | |
|---|---|
| Live app | https://hans882.github.io/Kalam/ (open in desktop Chrome) |
| Demo video | https://www.youtube.com/watch?v=_G050ObF0zA |
| Repository | https://github.com/hans882/Kalam |
| Verify a submitted script | https://hans882.github.io/Kalam/verify.html |

## The problem

Visually impaired Class 10 and 12 students in Tamil Nadu normally write board exams by dictating to a human scribe. The scribe can mishear Tamil-accented or Tamil-English mixed speech, may unconsciously "improve" the answer, and the student has no independent way to check what was written. A misheard word costs marks.

## The solution

| | Scribe only | With Kalam |
|---|---|---|
| Flow | Student speaks, scribe writes | Student speaks, Kalam writes, **the student hears it back** and confirms or corrects |
| Check | Depends on the scribe | Uncertain sentences and science terms are confirmed by the student's own voice |
| Record | Handwritten script | PDF answer script plus a verification report |

Kalam removes the student's dependence on a scribe's understanding. Official board-exam use would need approval from the examination authority; until then a human scribe stays the fallback.

## Quick start

```bash
docker compose up
```

Open **http://localhost:8080** in **desktop Google Chrome** and allow the microphone. Headphones are recommended so Kalam does not hear its own voice.

- No `.env`, no API keys and no accounts are needed. `docker compose up` works on a fresh clone.
- Without Docker: `npx serve app` or `python -m http.server -d app 8080`, then open the same address. The microphone only works on `localhost` or HTTPS.

### Try it in 60 seconds

1. Press **Enter** and allow the microphone. Kalam asks the language: say *"English"* (or press **E**).
2. Say *"yes"* for a one-minute practice, or *"no"* to go straight to the exam. Kalam reads question 1.
3. Say a sentence, wait two seconds, then say *"Kalam, read my answer"*.
4. Try *"Kalam, delete last sentence"* then *"yes"*, *"Kalam, undo"*, and *"Kalam, submit"*.
5. If Kalam misses the word "Kalam", hold **Space** and say only the command.

**A real board paper.** The sample paper follows the Tamil Nadu SSLC layout: multiple choice (Q1-3), short answers (Q14-15) and an either/or (Q34 a OR b). Say *"Kalam, option c"* on question 1, *"Kalam, question 34"*, then *"Kalam, I'm answering 34 b"*. To use your own paper, open **Exam paper** on the setup screen and paste it (format in [docs/USAGE.md](docs/USAGE.md#exam-paper)).

**Scribe Check.** On the setup screen choose **Scribe writes, Kalam checks**. The student speaks; a scribe types each sentence into the purple box and presses Enter. Kalam compares the two word by word and asks the student about every difference: *"You said 'mitochondria'. Written 'mitochondrion'. Keep yours?"*

**After submit**, the Done screen shows a fingerprint code (e.g. `4F2A-91C7`). Drop the downloaded history JSON on [verify.html](https://hans882.github.io/Kalam/verify.html) to prove the answers were not changed.

No microphone, or not Chrome? Open `http://localhost:8080/?dev=1&minutes=5` and type what the student would say into the box at the bottom right. This is a testing tool, not a student feature.

## Features

- **Real board paper.** Sections, marks, multiple-choice options and either/or questions in the Tamil Nadu SSLC format. The invigilator pastes or uploads a paper (text or JSON), sees a preview and can have Kalam read it through once. Commands: *"Kalam, question 34"* (reads it with its marks), *"Kalam, I'm answering 34 b"*, *"Kalam, option c"*; at submit Kalam asks which part counts if both were answered and names empty questions with their marks.
- **Scribe Check mode.** For exams where a human scribe still writes: Kalam listens to the student, aligns each typed line with what she said (skipping background noise), diffs them word by word (number words = digits, English and Tamil glossary terms equal, punctuation ignored) and asks her about each difference. Every compared line is in a "Scribe check" section of the report.
- **Tamper-evident fingerprint.** At submit Kalam hashes the canonical JSON of every answer line, option, chosen part and rough work with SHA-256 (Web Crypto). The short code is read aloud and shown large for the invigilator to write on the attendance sheet; `verify.html` recomputes it from the history file.
- **Review Room.** Every line has a status (confirmed, needs check, spelled, corrected, plain). *"Kalam, review"* goes through only the lines that need checking: *"Keep, spell, or delete?"*. Offered automatically at submit. Works by keyboard too.
- **Soundcheck Passport.** A one-minute readiness check before the exam: browser, microphone level, speaker, voice, recognition mode, echo and a test dictation, each with a one-line fix. Saved in the report; never blocks the exam.
- **Formulas by voice.** *"Kalam, formula"*, then *"V equals I into R"* becomes `V = I × R` after she confirms the read-back. Squares, roots, powers, brackets, Greek letters and Tamil words (சமம், பெருக்கல் …).
- **Trained-scribe habits.** *"to 5 volts"* asks *"The number 2?"*; in Careful mode homophones (their/there …) and unknown names are offered for spelling. *"Kalam, new paragraph"*.
- **Rough work.** *"Kalam, rough work"* writes to a scratchpad for the current question; *"Kalam, back to answer"* returns. Printed after the answer as "Rough work (not for marking)".
- **Marks and words, facts only.** *"Kalam, how many marks?"*, *"how many words?"*, *"total marks?"*. Never a judgement about length or content.
- **Textbook glossary.** The 102 glossary terms of the TN Class 10 Science textbook (2024), with the book's own Tamil terms, are added to Kalam's science-term check.
- **Spoken start.** Language, practice and exam start are all chosen by voice. Kalam reads the first question straight away.
- **Wake-word commands.** Anything that starts with "Kalam" is a command; everything else is dictation. Commands work in Tamil script, romanised Tamil and English.
- **Voice read-back.** Sentences the recogniser is unsure of are read back and the student says yes or no. A "no" offers the recogniser's second guess.
- **Science-term check.** Near-matches to about 230 Class 10 Science terms (including the textbook glossary) are confirmed, and the student can spell a word letter by letter.
- **Full editing by voice.** Read, delete (one line, last N lines, whole answer), replace, undo, new numbered point, next and previous question, time left, "where am I".
- **Layered help.** "Kalam, help" says at most four commands at a time, never a long list.
- **Verification record.** The PDF answer script has an appendix, and a JSON history lists every confirmation, spelling, deletion and replacement. No audio is stored.
- **Exam safety.** Autosave and resume after a crash. Fullscreen exits and tab switches are logged and pause dictation until the invigilator resumes.

### Commands at a glance

Every command starts with **Kalam / கலாம்** and works in Tamil script, romanised Tamil and English.

| What | English | Tamil |
|---|---|---|
| Read a question | Kalam, question 34 · read question one | கலாம், 34-வது கேள்வி |
| Either/or part | Kalam, I'm answering 34 b · part b | கலாம், 34 b எழுதுறேன் |
| Multiple choice | Kalam, option c (or just say "c" / "ohm") | கலாம், ஆப்ஷன் c |
| Marks, words, total | Kalam, how many marks? · how many words? · total marks? | கலாம், எத்தனை மார்க்? · எத்தனை வார்த்தை? · மொத்த மார்க்? |
| Review Room | Kalam, review · stop review | கலாம், சரிபார் |
| Formula | Kalam, formula | கலாம், சூத்திரம் |
| Rough work | Kalam, rough work · back to answer · read rough work | கலாம், rough வேலை · பதிலுக்கு போ |
| New paragraph / point | Kalam, new paragraph · new point | கலாம், புது paragraph · புது point |
| Read | Kalam, read my answer · read this line · read all answers | கலாம், என் பதில் படிங்க |
| Edit | Kalam, delete this line · replace X with Y · undo · spell | கலாம், இந்த வரி delete பண்ணுங்க · undo |
| Move | Kalam, next question · previous question · where am I? · which questions are left? | கலாம், அடுத்த கேள்வி |
| Time, help, submit | Kalam, how much time is left? · help · submit | கலாம், எவ்வளவு நேரம்? · உதவி · submit பண்ணுங்க |

All commands and behaviours are listed in [docs/USAGE.md](docs/USAGE.md).

## Tech stack and dependencies

| Part | What | Cost / availability |
|---|---|---|
| App | Vanilla JavaScript (ES modules), static HTML and CSS, no build step, no framework | Free |
| Speech to text | Chrome's built-in Web Speech API (`SpeechRecognition`) | Free, Chrome only. Online mode sends audio to the browser vendor's service, only after the invigilator approves it |
| Text to speech | Browser `speechSynthesis` | Free. A Tamil voice may need installing on the device |
| PDF | html2pdf.js (MIT), committed in `app/vendor/` | Free, nothing loads from a CDN |
| Tamil font | Noto Sans Tamil (SIL OFL), self-hosted | Free |
| Serving | nginx in Docker, or GitHub Pages | Free |

No paid API and no server-side code, so the cost per student is zero.

## Environment variables and API keys

None are required. Kalam has no server code, so there is nothing to configure.

| Name | Needed? | Notes |
|---|---|---|
| Environment variables | No | `.env.example` is included for reference and lists none. `docker compose up` works without a `.env` file |
| API keys | No | Speech recognition and speech output use the browser's built-in Web Speech API. The app makes no other network calls |
| Secrets in the repo | None | Nothing to rotate or hide |

Docker Compose: one service (`kalam`, nginx serving the static app) on port 8080.

## Known limits

- Built and tested on desktop Chrome. Brave and Firefox have no usable speech recognition.
- Accuracy on mixed Tamil-English speech is the browser's. Kalam does not run its own model; it catches errors with read-back, the glossary and spelling mode. A pilot with real students is needed to measure it.
- The microphone permission pop-up must be allowed by the invigilator before handing over.
- A web page cannot block other apps, so restricted mode is detection and logging, not prevention.

More in [docs/USAGE.md](docs/USAGE.md#known-limits).

## Tests

```bash
node tests/run.js
```

339 plain-Node tests with no dependencies: wake-word detection, every command in Tamil script, romanised Tamil and English, aliases, glossary matching (including the textbook glossary), undo, help, the verification report, the dictation pipeline, the paper parser, SHA-256 fingerprints, the scribe-check diff, the review queue, the soundcheck logic, formula conversion, homophones and rough work. Real microphones and speech output are covered by [docs/MANUAL_TEST_CHECKLIST.md](docs/MANUAL_TEST_CHECKLIST.md).

## Project layout

```
app/        static site: index.html, verify.html, styles.css, js/ (main, state, commands, dictation, help,
            paper, fingerprint, scribecheck, soundcheck, formula, habits, recognizer, speaker, glossary,
            report, exporter ...), data/ (paper, glossary, book-glossary, aliases), fonts/, vendor/
tests/      node tests/run.js
docs/       USAGE.md, DEMO_SCRIPT.md, MANUAL_TEST_CHECKLIST.md
Dockerfile, docker-compose.yml, .env.example
.github/workflows/pages.yml   runs the tests and deploys app/ to GitHub Pages
```

## License

MIT. Noto Sans Tamil is under the SIL Open Font License. html2pdf.js is MIT.
