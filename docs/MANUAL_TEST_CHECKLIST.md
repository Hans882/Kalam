# Manual test checklist

The unit tests (`node tests/run.js`) and the headless smoke test cannot test a real microphone or voice.
Run this on the machine you will use for the demo, in desktop Google Chrome, on `http://localhost:8080`.

| Test | Expected |
|---|---|
| Open the setup screen | Paper info shows, Tamil and English voice checks listed |
| Mic and speaker check | You hear the test line; what you say appears with a confidence value |
| Start exam (Tamil medium) | Welcome, then question 1 is read without any command |
| Start exam (English medium) | Same, in English |
| Dictate a Tamil-English sentence | Written exactly as recognised, line saved with a click |
| Speak in a noisy way / mumble | "…sentence. Correct?" is spoken (or set Confirmations to Careful) |
| Say "yes" to the read-back | Line kept, no longer yellow |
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

Before you submit: repository is public, README start instructions work from a fresh clone, YouTube video is public or unlisted, the pitch deck is a PDF under 10 MB, every link opens in a private window.
