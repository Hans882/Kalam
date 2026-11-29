# Kalam: pitch deck text (8 slides)

The judges read the words in the PDF, not the pictures. Put every line below on the slide as real text.
Anything in [square brackets] is for you to fill in or confirm. Do not invent numbers or partners.

## Slide 1: Kalam
**Kalam (கலாம்): Your voice. Your answers. Your control.**
A voice-first exam-writing assistant for visually impaired students. Theme: Inclusive education. State: Tamil Nadu.
Team: [add your names before exporting]

## Slide 2: The problem
- Visually impaired students in India usually write exams by dictating to a human scribe.
- The student cannot see what was written. They depend on the scribe to hear Tamil-accented or code-mixed speech correctly ("Photosynthesis-ல chlorophyll light-ஐ absorb பண்ணும்"), and to write exactly what was said.
- A misheard technical word (chlorophyll, ventricle, voltage) costs marks, and the student has no independent way to catch it.
- Practice is hard too: students need a scribe every time they want to rehearse an answer.
- The scribe system is under strain in Tamil Nadu right now. In the 2025-26 SSLC exam, 12,292 differently-abled students were given scribes and other assistance (DT Next, March 2026; this covers all disabilities, not only visual). After complaints of scribe misuse, the School Education Department changed who may act as a scribe for the 2026 board exams (DT Next, The News Minute, 2026). After the Class 12 results in May 2026, Dinamalar reported that many scribe-assisted differently-abled students had failed, and that some headmasters were reluctant to admit them. These are news reports, not official findings: say "reported".

## Slide 3: The solution
- The student hears the question, speaks the answer, and **hears it read back**. Everything happens by voice; the screen is never needed.
- When the speech recogniser is unsure, Kalam reads the sentence back and waits for "yes" or "no". A wrong sentence is removed or replaced by the second-best guess.
- Science terms that sound slightly off are checked against a 140-term glossary. The student confirms, or spells the word letter by letter.
- Kalam **never generates, improves or rewrites** the answer. It records what the student said and what the student confirmed.
- Output: a PDF answer script and a verification report.

## Slide 4: How it works (one flow, end to end)
1. The invigilator allows the microphone once (and may type a name). The student presses Enter. Kalam asks "Tamil or English?" by voice and offers a short spoken practice that teaches how to use it: speak the answer, say "Kalam" plus a command or hold the Space bar, answer yes or no, delete and undo.
2. Kalam greets the student and reads question 1.
3. Student dictates in Tamil, English or a mix. Commands start with "Kalam" (read, repeat, delete, replace, undo, spell, next question, time left, submit).
4. Uncertain sentences and flagged technical words are read back and confirmed by voice.
5. Student asks Kalam to read the answer, then submits. A PDF and a verification report download.

## Slide 5: Who it is for
- Primary users: visually impaired students in Class 10 and 12 who use a scribe, starting in Tamil Nadu. Second group: special-school teachers and exam invigilators, who get a verification report for every answer script.
- Tamil Nadu scale (all disabilities, so an upper bound for us, not our market): 12,292 differently-abled SSLC candidates were provided scribes and assistance in 2025-26, out of 9.09 lakh SSLC candidates (DT Next, Careers360, March 2026). UDISE+ 2025-26 records about 1.29 lakh children with special needs enrolled in Tamil Nadu schools (Education for All in India, summarising UDISE+ 2025-26).
- India scale: Census 2011 counted about 50.3 lakh people with visual impairment (PIB, January 2026). This is the whole population, not students; we do not claim it as our market.
- [Fill in once you have a source: how many of the 12,292 are visually impaired. If you cannot find it, write: "We will measure this with our pilot partners."]
- Why start with a pilot: the first goal is to prove that students can write independently, not to count users.

## Slide 6: What Kalam depends on
- Speech recognition: the browser's Web Speech API (Chrome). Speech output: browser speech synthesis. Storage: the browser's local storage. PDF: html2pdf.js, bundled in the repo, with self-hosted Noto Sans Tamil fonts.
- **Cost: no paid AI API and no secret keys.** Docker or any static host runs it.
- Privacy: Kalam stores no audio. If on-device recognition is not available for a language, audio goes to the browser vendor's speech service, and only after the invigilator approves it.
- If recognition is unavailable, costly or stops working: the app cannot guarantee speech input; an approved human scribe remains the fallback. The recogniser sits behind one small module (`recognizer.js`), so it can be swapped for another speech service without rewriting the rest.
- Tamil-English accuracy depends on the browser's recogniser. Kalam's read-back, glossary and spelling mode are the safety net, and the verification report shows what was left unconfirmed.

## Slide 7: Why this is different from a scribe or a plain dictation app
- A scribe writes; Kalam writes **and lets the student verify** it independently.
- A generic dictation app is visual: it relies on the user seeing highlights. Kalam's confirmation is spoken.
- No AI-generated answers, so exam integrity is intact. The student's own words are the answer.
- Exam-integrity mode: if the student leaves the exam screen (fullscreen exit, another window or tab), Kalam pauses, alerts the invigilator and logs the time. It detects and records; a web page cannot block other apps, so do not write "blocks external apps".
- A verification trail (PDF appendix and JSON) shows every confirmation, spelling, replacement and deletion.
- Positioning: Kalam removes the student's dependence on a scribe's understanding. Use in official board exams needs approval from the examination authority; until then, a scribe remains the fallback.

## Slide 8: Launch plan
- Phase 1, Chennai pilot (first 3 months): [one or two partner schools or NGOs for visually impaired students]. Test with a small group of students and teachers. Measure: transcription errors caught by read-back, corrections per answer, time to finish an answer, whether the student needed help.
- Phase 2, Tamil Nadu: improve Tamil-English accuracy, add Mathematics and Social Science vocabulary, work with more special schools.
- Phase 3, India: add Hindi, Telugu, Malayalam and other languages; talk to state education departments and examination authorities about supervised use.
- First users come from: [special-school teachers, NGOs, your own contacts]. Cost to a school: none beyond a laptop with Chrome and a headset.
- Finale plan: [real user testing with at least one visually impaired student, with consent].

---
Notes for you (do not put these on the slide):
- Do not use the "13.63 lakh UDID" figure from the other review unless you open the DEPwD / UDID source yourself and confirm it. I could not verify it. The Census 2011 figure above is verifiable.
- Export as a PDF under 10 MB. Keep all key points as selectable text.
