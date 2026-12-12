# Kalam (கலாம்)

**A voice-only exam-writing assistant for visually impaired students in Tamil Nadu.**
The student hears each question, speaks the answer, and hears it read back, without needing to see the screen. Kalam writes exactly what she says. It never generates, completes or corrects an answer.

Built by Hansa Leo and Yokesh Balaji B (team DualCoreX).

| | |
|---|---|
| Live app | https://hans882.github.io/Kalam/ (open in desktop Chrome) |
| Demo video | https://www.youtube.com/watch?v=_G050ObF0zA |
| Repository | https://github.com/hans882/Kalam |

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

No microphone, or not Chrome? Open `http://localhost:8080/?dev=1&minutes=5` and type what the student would say into the box at the bottom right. This is a testing tool, not a student feature.

## Features

- **Real board paper.** Sections, marks, multiple-choice options and either/or questions in the Tamil Nadu SSLC format. The invigilator pastes or uploads a paper (text or JSON), sees a preview and can have Kalam read it through once. Commands: *"Kalam, question 34"* (reads it with its marks), *"Kalam, I'm answering 34 b"*, *"Kalam, option c"*; at submit Kalam asks which part counts if both were answered and names empty questions with their marks.
- **Spoken start.** Language, practice and exam start are all chosen by voice. Kalam reads the first question straight away.
- **Wake-word commands.** Anything that starts with "Kalam" is a command; everything else is dictation. Commands work in Tamil script, romanised Tamil and English.
- **Voice read-back.** Sentences the recogniser is unsure of are read back and the student says yes or no. A "no" offers the recogniser's second guess.
- **Science-term check.** Near-matches to about 140 Class 10 Science terms are confirmed, and the student can spell a word letter by letter.
- **Full editing by voice.** Read, delete (one line, last N lines, whole answer), replace, undo, new numbered point, next and previous question, time left, "where am I".
- **Layered help.** "Kalam, help" says at most four commands at a time, never a long list.
- **Verification record.** The PDF answer script has an appendix, and a JSON history lists every confirmation, spelling, deletion and replacement. No audio is stored.
- **Exam safety.** Autosave and resume after a crash. Fullscreen exits and tab switches are logged and pause dictation until the invigilator resumes.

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

291 plain-Node tests with no dependencies: wake-word detection, every command in Tamil script, romanised Tamil and English, aliases, glossary matching, undo, help, the verification report, the dictation pipeline and the paper parser. Real microphones and speech output are covered by [docs/MANUAL_TEST_CHECKLIST.md](docs/MANUAL_TEST_CHECKLIST.md).

## Project layout

```
app/        static site: index.html, styles.css, js/ (main, state, commands, dictation, help,
            recognizer, speaker, glossary, report, exporter ...), data/, fonts/, vendor/
tests/      node tests/run.js
docs/       USAGE.md, DEMO_SCRIPT.md, MANUAL_TEST_CHECKLIST.md
Dockerfile, docker-compose.yml, .env.example
.github/workflows/pages.yml   runs the tests and deploys app/ to GitHub Pages
```

## License

MIT. Noto Sans Tamil is under the SIL Open Font License. html2pdf.js is MIT.
