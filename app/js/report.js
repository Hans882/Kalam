// report.js — verification summary for the student and the invigilator. Pure functions (unit-tested).
// Counts what the student confirmed by voice and lists what still needs a human to look at.
import { findWord } from './glossary.js';

const OUTCOMES = {
  confirmed: 'confirmed', // technical word confirmed by yes
  spelled: 'spelled', // technical word spelled letter by letter
  replaced: 'replaced',
  deleted: 'deleted',
  deleted_answer: 'deletedAnswer', // whole answer cleared in one go
  deleted_lines: 'deletedLines', // last N lines removed in one go
  verified: 'verified', // whole sentence read back and confirmed
  alternative_chosen: 'alternativeChosen', // student picked the recogniser's second guess
  reheard: 'reheard', // student rejected the sentence and said it again
  kept_unconfirmed: 'keptUnconfirmed', // flagged word kept as spoken, nobody confirmed
  unverified_low_confidence: 'unverified', // uncertain sentence nobody confirmed
  option_chosen: 'optionChosen', // multiple-choice answer read back and confirmed
  choice_counted: 'choiceCounted', // both parts of an either/or answered; the student chose which counts
};

/** Count history outcomes. */
export function countOutcomes(history) {
  const c = { confirmed: 0, spelled: 0, replaced: 0, deleted: 0, deletedAnswer: 0, deletedLines: 0, verified: 0, alternativeChosen: 0, reheard: 0, keptUnconfirmed: 0, unverified: 0, optionChosen: 0, choiceCounted: 0 };
  for (const h of history || []) if (OUTCOMES[h.outcome]) c[OUTCOMES[h.outcome]]++;
  return c;
}

/**
 * Items an invigilator should look at: low-confidence sentences nobody verified, and flagged
 * glossary words that were kept exactly as spoken. Read from the final answer, not the history,
 * so a line the student later fixed does not show up.
 */
export function needsReview(exam) {
  const out = [];
  exam.answers.forEach((a, q) => a.lines.forEach((l, i) => {
    if (l.lowConf && !l.verified) out.push({ q: (exam.labels && exam.labels[q]) || q + 1, line: i + 1, reason: 'Recogniser was unsure and the sentence was not confirmed', text: l.text });
    for (const f of l.flags || []) {
      if ((f.status === 'pending' || f.status === 'kept') && findWord(l.text, f.word) !== -1) {
        out.push({ q: (exam.labels && exam.labels[q]) || q + 1, line: i + 1, reason: `Technical word "${f.word}" kept as spoken (possible: ${f.suggestion})`, text: l.text });
      }
    }
  }));
  return out;
}

/** Everything the done screen, the PDF appendix and the JSON need. */
export function summarize(exam) {
  const counts = countOutcomes(exam.history);
  const review = needsReview(exam);
  const lines = exam.answers.reduce((n, a) => n + a.lines.length, 0);
  const confirmedByStudent = counts.confirmed + counts.spelled + counts.verified + counts.alternativeChosen + counts.replaced + counts.optionChosen;
  return { counts, review, lines, answered: exam.answers.filter((a) => a.lines.length).length, confirmedByStudent };
}

const pl = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** One-sentence plain-language summary. */
export function summaryText(s) {
  const c = s.counts;
  const parts = [];
  if (c.verified + c.alternativeChosen) parts.push(`${pl(c.verified + c.alternativeChosen, 'sentence')} read back and confirmed`);
  if (c.confirmed) parts.push(`${pl(c.confirmed, 'word')} confirmed`);
  if (c.spelled) parts.push(`${pl(c.spelled, 'word')} spelled letter by letter`);
  if (c.replaced) parts.push(pl(c.replaced, 'replacement'));
  if (c.deleted) parts.push(pl(c.deleted, 'deletion'));
  if (c.deletedAnswer) parts.push(`${pl(c.deletedAnswer, 'whole answer')} cleared`);
  if (c.deletedLines) parts.push(`${pl(c.deletedLines, 'multi-line deletion')}`);
  if (c.reheard) parts.push(`${pl(c.reheard, 'sentence')} rejected and re-dictated`);
  if (c.optionChosen) parts.push(`${pl(c.optionChosen, 'multiple-choice answer')} confirmed`);
  if (c.choiceCounted) parts.push(`${pl(c.choiceCounted, 'either/or choice')} made by the student`);
  const done = parts.length ? parts.join(', ') : 'No edits or confirmations were needed';
  const n = s.review.length;
  return `${done}. ${n ? `${pl(n, 'item')} ${n === 1 ? 'needs' : 'need'} the invigilator's review.` : 'Nothing needs review.'}`;
}
