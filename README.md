# Kalam (கலாம்): voice-only exam writing

**The problem.** In Tamil Nadu, visually impaired Class 10 and 12 students write board exams by dictating to a human scribe. The scribe may mishear Tamil-accented or code-mixed speech ("Photosynthesis-ல chlorophyll light-ஐ absorb பண்ணும்"), may unconsciously "improve" the answer, and the student has no independent way to check what was written.

**The solution.** With Kalam the student hears each question, dictates the answer, fixes mistakes and reviews everything **by voice alone**. Kalam **never generates, completes, corrects, rephrases or fixes the grammar of an answer**. It writes exactly what she says. If a science term sounds slightly off, Kalam asks before changing anything, and the student can spell the word letter by letter. Every confirmation, spelling, deletion and replacement goes into a verification history next to the PDF answer script.

## Run

```bash
docker compose up
```

Then open **http://localhost:8080** in **desktop Google Chrome** and allow the microphone. Headphones are recommended so Kalam does not hear its own voice.

- **No API keys are needed.** Speech recognition and speech output use Chrome's built-in Web Speech API (`SpeechRecognition`, `speechSynthesis`). The app makes no other network calls.
- **Try it without a mic:** http://localhost:8080/?dev=1 opens a panel where typed text goes through the same pipeline as real speech (final or interim, with a confidence value).
- **Short demo:** http://localhost:8080/?minutes=5 (you can combine them: `?dev=1&minutes=5`).
- Without Docker, any static server works, for example `npx serve app` or `python -m http.server -d app 8080`.

## How it works

1. The invigilator enters the student's name, picks **Tamil** or **English** medium, runs the mic and speaker check, and presses **Start exam**. Kalam goes fullscreen.
2. **Anything that starts with "Kalam" is a command. Everything else is dictation.** After a 2-second pause, the dictated words become a new numbered line. A soft click means the line was saved.
3. Words that are *near* matches to the Class 10 Science glossary (about 50 terms, in English and Tamil script) are highlighted yellow. Kalam asks *"Chlorophyll-ஆ?"*. **Yes** confirms the term, **no** starts spelling mode, and silence keeps the word as she said it. Lines the recogniser was unsure about (confidence below 0.75) are also shaded yellow.
4. Sounds: a high beep means the command was understood. A double low beep means it was not.

## Command cheat sheet

Each command is matched by keywords in Tamil script, romanised Tamil or English. Every command starts with **Kalam / கலாம்**.

| What | Tamil | English |
|---|---|---|
| Read a question | கலாம், முதல் / இரண்டாவது / மூன்றாவது கேள்வி படிங்க | Kalam, read question one / two / three |
| Repeat question | கலாம், திரும்ப படிங்க | Kalam, repeat |
| Slower / faster | கலாம், மெல்ல படிங்க / வேகமா படிங்க | Kalam, slower / faster |
| Read current line | கலாம், இந்த வரி படிங்க · கலாம், கடைசி line திரும்ப படிங்க | Kalam, read this line |
| Delete current line | கலாம், இந்த வரியை delete பண்ணுங்க · கலாம், அந்த point-ஐ delete பண்ணுங்க | Kalam, delete this line |
| Replace a word | கலாம், X க்கு பதிலா Y போடுங்க | Kalam, replace X with Y |
| New numbered point | கலாம், புது point | Kalam, new point |
| Undo the last change | கலாம், undo | Kalam, undo |
| Spell a word | கலாம், spell … then letters … கலாம், முடிஞ்சுது | Kalam, spell … "C H L O R O" … Kalam, done |
| Next / previous question | கலாம், அடுத்த கேள்வி / முந்தைய கேள்வி | Kalam, next / previous question |
| Time left | கலாம், இன்னும் எவ்வளவு நேரம்? | Kalam, how much time is left? |
| Unanswered questions | கலாம், எந்த கேள்வி பாக்கி? | Kalam, which questions are left? |
| Read my answer | கலாம், என் பதில் படிங்க | Kalam, read my answer |
| Read all answers | கலாம், எல்லா பதிலையும் படிங்க | Kalam, read all answers |
| Stop reading (makes that line current) | கலாம், நில்லுங்க | Kalam, stop |
| Help | கலாம், உதவி | Kalam, help |
| Submit | கலாம், submit பண்ணுங்க | Kalam, submit |

**Yes / no** (when Kalam asks): ஆம், ஆமா, சரி, aam, seri, ok, yes / இல்லை, இல்ல, வேண்டாம், illai, vendam, no.

**Spelling mode:** "C H L O R O", "C for cat", "capital C", "double L". Say "Kalam, undo" to remove the last letter and "Kalam, done" to finish. Kalam reads the letters back, then the whole word, and asks if it is correct.

**A misheard command** (wake word, unknown intent) gets a double beep and the question *"Should I write it?"*. That way a student can still write about Dr. A.P.J. Abdul Kalam.

## Output

When the student submits, or when time runs out, two files download:

- `Kalam_<name>_<date>.pdf`: the answer script. It has a header, each question with its answer lines (numbered points kept), the footer *"Written by Kalam from the student's dictation. No content was generated or corrected."*, and an appendix with the verification history. Tamil is drawn with the self-hosted Noto Sans Tamil font through html2pdf.js, so ligatures render correctly. If PDF generation fails, Kalam falls back to the browser's print dialog.
- `Kalam_<name>_history.json`: `{ time, question, line, heard, suggestion, outcome }` for every confirmed, spelled, kept-unconfirmed, deleted or replaced item, plus the number of commands used and any exam-screen incidents. **No audio is ever stored.**

The exam autosaves to `localStorage` every 10 seconds and after every change. After a reload or crash, the setup screen offers to resume.

## Restricted exam mode

Kalam asks for fullscreen at Start. If the page leaves fullscreen, the window loses focus or the tab is hidden, Kalam logs it with a timestamp, shows a red banner, says *"Exam screen-ல இருந்து வெளியே போயிடுச்சு. Invigilator-ஐ கூப்பிடுங்க."* and pauses dictation until the invigilator presses Resume. **A web page cannot block other apps, so this is detection and logging, not prevention.** With `?dev=1`, incidents are only logged so that the dev panel and devtools stay usable.

## Known limits

- **Chrome only.** Kalam needs desktop Google Chrome. Other browsers get a message.
- **The Tamil voice may need installing.** If the computer has no Tamil text-to-speech voice, Kalam speaks romanised Tamil with an Indian English voice. Tamil-script answer lines are transliterated for speaking only; the written answer is never changed. On Windows, add the Tamil language pack with its speech component.
- **Online recognition.** If on-device recognition (`processLocally`) is not available for the language, audio goes to the browser's online speech service. Kalam asks the invigilator to approve this before the exam starts and never switches modes during the exam.
- The recogniser decides how Tamil and English words come out in a code-mixed sentence. Kalam keeps them exactly as recognised.
- The words after "replace X with Y" are written as recognised, but in lowercase.

## Tests

```bash
node tests/run.js
```

This runs plain Node tests (no framework, no dependencies) for wake-word detection, every intent in Tamil script, romanised Tamil and English, replace parsing, yes/no, spelling, Tamil number words, and glossary fuzzy matching.

## Project layout

```
app/                 static site (served by nginx, and deployed to GitHub Pages)
  index.html, styles.css
  js/main.js         boot, screens, command execution, restricted mode
  js/state.js        exam state, lines model, undo stack
  js/recognizer.js   SpeechRecognition wrapper (auto-restart, errors, on-device check)
  js/speaker.js      speechSynthesis wrapper (voices, queue, rate, romanised fallback, echo guard)
  js/commands.js     wake word + intent parsing (pure, unit-tested)
  js/dictation.js    sentence buffering, flagging, yes/no confirmation, spelling mode
  js/glossary.js     fuzzy matching (pure, unit-tested)
  js/timer.js, storage.js, exporter.js, sounds.js, prompts.js
  data/paper.json, data/glossary.json
  fonts/             Noto Sans Tamil (OFL)
  vendor/            html2pdf.js bundle (MIT), committed so nothing loads from a CDN
tests/               node tests/run.js
```

## Deploy as a static site

`.github/workflows/pages.yml` runs the tests and then deploys `app/` to GitHub Pages on every push to `main`. In the repository settings, set Pages → Source to "GitHub Actions".

## License

MIT. Noto Sans Tamil is licensed under the SIL Open Font License. html2pdf.js is MIT.
