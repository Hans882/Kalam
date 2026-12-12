# Manual test checklist

The unit tests (`node tests/run.js`) and the headless smoke test cannot test a real microphone or voice.
Run this on the machine you will use for the demo, in desktop Google Chrome, on `http://localhost:8080`.

| Test | Expected |
|---|---|
| Open the setup screen | Paper info shows, Tamil and English voice checks listed |
| Mic and speaker check | You hear the test line; what you say appears with a confidence value |
| Reload the page, do not touch the mouse | The big "Press Enter to begin" button is selected |
| Press Enter, allow the mic | Kalam speaks "Say Tamil, or say English" |
| Say "Tamil" (and again with "English", and with T / E keys) | The language changes and "Would you like a short practice first?" follows |
| Stay silent for the language question | After two tries Kalam says which language it is using and carries on |
| Say "yes" to practice | A short explanation (speak / Kalam + command / hold Space / yes-no / help), then seven steps; each waits for you |
| In practice: leave a step unanswered | It is repeated once ("I did not hear you"), then skipped |
| In practice: Enter, Escape, "Kalam, skip", "Kalam, help" | Skip step, leave practice, skip step, repeat the step |
| In practice step 3: speak with Space held | "Good. With Space you never need to say Kalam." Without Space: a hint |
| After practice: stay silent | Kalam keeps waiting; the exam never starts without "yes" or S |
| Say "no" at the end | Practice runs again |
| Say "no" to the offer (or press S) | The exam starts: welcome, then question 1 |
| Close the tab mid-exam, reopen, press Enter | The exam resumes ("Welcome back"), nothing is overwritten |
| Start exam (Tamil medium) | Welcome, then question 1 is read without any command |
| Start exam (English medium) | Same, in English |
| Dictate a Tamil-English sentence | Written exactly as recognised, then a two-note rising tick when the line is saved |
| Speak in a noisy way / mumble | "…sentence. Correct?" is spoken (or set Confirmations to Careful) |
| Say "yes" to the read-back | Line kept, no longer yellow. The first read-back of the exam ends with "Say yes or no."; later ones do not |
| "Kalam, where am I?" | "Question 3 of 5. 4 lines written. 12 minutes left." |
| "Kalam, faster" twice, reload the page, start again | Kalam still speaks fast (the speed is remembered) |
| Say "no" to the read-back | Second-best guess offered, or the line is removed and you are asked to repeat |
| Say a wrong technical word | "chlorophyll?" is asked (the first time it also says "no" leads to spelling); yes confirms, no starts spelling with "Spell it." |
| Voice spelling (C H L O R O…, "Kalam, done") | Letters read back, word reconstructed |
| "Kalam, undo", "Kalam, delete this line" | The answer changes; Kalam beeps and says one or two words |
| "Kalam, delete whole answer", "yes" | Asks "Delete the whole answer to question n, k lines?"; yes empties it; one "Kalam, undo" brings every line back |
| "Kalam, delete last three lines", "yes" | Last 3 lines go; one undo restores them. With fewer lines than asked, Kalam says "Only k lines." |
| "Kalam, help", then "Kalam, help" again | At most 4 commands each time, pauses between them, then "say help again for more". Cycles 1 to 4. Under about 12 seconds each |
| "Kalam, help delete", "spelling help", "time help" | Goes straight to that group |
| Speak while help is playing | Help stops at once |
| Help while Kalam waits for yes/no; help in spelling mode | Only "Aam, illai, sollunga" / only spelling instructions |
| Say "Kalam, and" and "Kalam, read question to" | Undo; question 2 read |
| Say "Kalam, konjam andha last line-a remove pannunga" | Last line delete is asked |
| Say a sentence, then "Kalam, undo" in the same breath | The sentence is saved as a line first, then undo runs |
| Dictate "Dr. A.P.J. Abdul Kalam was a scientist" | Written as a line, no command, no "Write it?" |
| Setup: Confirmations Fewer / Normal / Careful, Pause 2 / 3 / 4 s | Read-backs and the wait before a line is saved change accordingly |
| Hold Space, say "next question" (no "Kalam") | Beep when pressed; pill shows Command; next question is read |
| Right after a command, say "undo" without "Kalam" | Works for about 6 seconds; pill shows Command window. "delete" never works without "Kalam" |
| `?dev=1`: say gibberish after "Kalam", then Download mishearing log | JSON file lists that utterance with its alternatives |
| "Kalam, read my answer" | Whole answer read aloud |
| "Kalam, submit" and "yes" | PDF and JSON download; Kalam says how many items need review |
| PDF | Tamil text renders correctly; last page has the verification report |
| Reload during the exam | Setup screen offers to resume with the time left |
| Headphones on and off | With speakers, check Kalam does not "hear" itself and write its own prompts |
| Switch to Edge or Firefox | Edge shows a warning but works; Firefox shows the unsupported message and the typed demo link |
| `docker compose up` from a clean clone, on another computer | App opens on http://localhost:8080 |

## Finale features

| Test | Expected |
|---|---|
| Exam paper panel: paste the text format, Check paper | Preview with sections, marks, options, parts and "N questions, M marks"; a bad line is listed with its line number |
| Read through once | Each question read aloud with marks, options and both parts |
| Question 1 (MCQ): say "ohm", then "yes" | "C, ohm. Correct?"; writes "(c) ohm". Saying a sentence instead: "Say A, B, C or D." |
| "Kalam, question 34", "Kalam, I'm answering 34 b" | Reads 5 marks, both parts and the hint; tab shows "Q34 (b)" |
| Answer both 34 a and 34 b, then submit | "34 A and B both answered. Count A? No counts B." |
| "Kalam, how many marks?" / "how many words?" / "total marks?" | Facts only, e.g. "62 words, 4 lines." Never "too short" or advice |
| Soundcheck Passport | Seven checks with ✅ / ⚠️ / ❌ and a fix each; the meter moves when you speak; "Ready: 7 of 7" or what to fix |
| Passport without headphones (speakers loud) | Echo check warns "use headphones" |
| "Kalam, formula", "V equals I into R", "yes" | "V equals I times R. Correct?", then the line V = I × R |
| Formula in Tamil: "V சமம் I பெருக்கல் R" | Same result |
| Dictate "the voltage is to volts" | "The number 2?"; yes changes it to "2 volts" |
| Careful mode: "their answer is here" | "Written 'their'. Keep it?"; no starts spelling |
| "Kalam, new paragraph", then a sentence | The line shows ¶; the PDF has a gap before it |
| "Kalam, rough work", dictate, "Kalam, read rough work", "Kalam, back to answer" | Pill shows Rough work; the dashed panel fills; PDF prints "Rough work (not for marking)" |
| Mumble a sentence (low confidence), do not answer the read-back, then "Kalam, review" | "1 line needs checking. Start?" then the line, the reason and "Keep, spell, or delete?"; also works with the on-screen buttons |
| Submit with an unchecked line | "1 line unchecked. Review now?" before the submit questions |
| Submit | Done screen shows a big code like 4F2A-91C7; Kalam reads it character by character |
| verify.html: drop the history JSON | ✅ Matches + the same code; edit one answer in the JSON and drop it again: ❌ Changed |
| Scribe Check: choose "Scribe writes, Kalam checks"; student says a sentence, scribe types it with one word different | "You said 'X'. Written 'Y'. Keep yours?"; the difference is highlighted in the scribe panel |
| Scribe types before the student speaks | The line waits and is compared once she says it |
| Reload during rough work / scribe check | Resume returns to the answer (not rough work); scribe lines and unmatched sentences are kept |

