// exporter.js — PDF answer script (html2pdf, Noto Sans Tamil) and verification-history JSON.
import { pointNumbers } from './state.js';
import { summarize, summaryText } from './report.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const safeName = (s) => String(s || 'student').trim().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '') || 'student';
const dateStamp = (d = new Date()) => d.toISOString().slice(0, 10);

export const pdfFileName = (exam) => `Kalam_${safeName(exam.name)}_${dateStamp(new Date(exam.startedAt))}.pdf`;
export const historyFileName = (exam) => `Kalam_${safeName(exam.name)}_history.json`;

function durationUsed(exam) {
  const used = Math.max(0, exam.minutes * 60 - exam.remainingSec);
  return `${Math.floor(used / 60)} min ${Math.round(used % 60)} s of ${exam.minutes} min`;
}

/** Build the answer script as a styled HTML element. */
export function buildScript(exam, paper) {
  const el = document.createElement('div');
  el.className = 'script';
  const medium = exam.medium === 'ta' ? 'Tamil' : 'English';
  const mt = (x) => (exam.medium === 'ta' ? x.ta : x.en);
  const counted = exam.counted || {};
  const qs = paper.questions.map((q, i) => {
    const lines = exam.answers[i].lines;
    const rough = (exam.answers[i].rough && exam.answers[i].rough.lines) || [];
    // the unanswered part of an either/or is left out when the other part has an answer
    if (q.type === 'choice' && !lines.length && paper.questions.some((o, j) => o.id === q.id && j !== i && exam.answers[j].lines.length)) return '';
    const pts = pointNumbers(lines);
    const inPoint = (j) => pts.slice(0, j).some(Boolean); // continuation of an earlier point
    const body = lines.length
      ? lines.map((l, j) => `<p class="${pts[j] ? 'pt' : inPoint(j) ? 'cont' : ''}${l.paragraph ? ' para' : ''}${l.formula ? ' formula' : ''}">${pts[j] ? `<b>${pts[j]}.</b> ` : ''}${esc(l.text)}</p>`).join('')
      : '<p class="empty">(No answer)</p>';
    const marks = q.marks != null ? ` <span class="marks">[${q.marks} mark${q.marks === 1 ? '' : 's'}]</span>` : '';
    const note = q.type === 'choice' && counted[q.id] ? ` <span class="marks">${counted[q.id] === q.part ? '(counts)' : '(not counted)'}</span>` : '';
    const opts = q.type === 'mcq' ? `<p class="opts">${q.options.map((o) => `(${esc(o.key)}) ${esc(mt(o))}`).join('&nbsp;&nbsp; ')}</p>` : '';
    const roughHtml = rough.length ? `<div class="rough"><h4>Rough work (not for marking)</h4>${rough.map((l) => `<p>${esc(l.text)}</p>`).join('')}</div>` : '';
    return `<section class="sq"><h3>Q${esc(q.label || i + 1)}. ${esc(mt(q))}${marks}${note}</h3>${opts}${body}${roughHtml}</section>`;
  }).join('');
  const rows = exam.history.map((h) => `<tr><td>${esc(new Date(h.time).toLocaleTimeString())}</td><td>Q${h.question}</td><td>${h.line ?? ''}</td>
    <td>${esc(h.heard)}</td><td>${esc(h.spelled || h.suggestion)}</td><td>${esc(h.outcome)}</td></tr>`).join('');
  const sum = summarize(exam);
  const incidents = exam.incidents.map((i) => `<li>${esc(new Date(i.time).toLocaleTimeString())} — ${esc(i.type)}</li>`).join('');
  el.innerHTML = `
    <header><h1>Kalam — Answer Script</h1>
      <table class="meta"><tr><td>Student</td><td>${esc(exam.name)}</td><td>Subject</td><td>${esc(exam.subject)}</td></tr>
      <tr><td>Paper</td><td colspan="3">${esc(paper.title || '')}</td></tr>
      <tr><td>Medium</td><td>${medium}</td><td>Date / time</td><td>${esc(new Date(exam.startedAt).toLocaleString())}</td></tr>
      <tr><td>Duration used</td><td colspan="3">${durationUsed(exam)}</td></tr></table></header>
    ${qs}
    <p class="note">Written by Kalam from the student's dictation. No content was generated or corrected.</p>
    ${exam.fingerprint ? `<p class="fp">Fingerprint <b>${esc(exam.fingerprint.short)}</b> · SHA-256 ${esc(exam.fingerprint.sha256)}</p>` : ''}
    <section class="pdf-appendix"><h2>Appendix — Verification report</h2>
      <p><b>Summary:</b> ${esc(summaryText(sum))}</p>
      ${sum.review.length ? `<h3>For the invigilator to review</h3><ul>${sum.review.map((r) => `<li>Q${r.q}, line ${r.line}: ${esc(r.reason)} — “${esc(r.text)}”</li>`).join('')}</ul>` : ''}
      <h3>Verification history</h3>
      <p>Commands used: ${exam.commandsUsed}. No audio was stored.</p>
      ${rows ? `<table class="hist"><thead><tr><th>Time</th><th>Q</th><th>Line</th><th>Heard</th><th>Suggested / spelled</th><th>Outcome</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>No flagged words or edits.</p>'}
      ${incidents ? `<h3>Exam-screen incidents</h3><ul>${incidents}</ul>` : ''}
      ${scribeSection(exam)}
      ${passportSection(exam)}
      ${exam.fingerprint ? `<h3>Fingerprint</h3><p>Short code <b>${esc(exam.fingerprint.short)}</b>. SHA-256: ${esc(exam.fingerprint.sha256)}. Check the history JSON on the Kalam verify page.</p>` : ''}
    </section>`;
  return el;
}

/** Scribe Check: every compared line, every difference and what the student chose. */
export function scribeSection(exam) {
  const log = exam.scribeLog || [];
  if (exam.mode !== 'scribe' && !log.length) return '';
  const diffs = log.reduce((n, e) => n + e.diffs.length, 0);
  const resolved = log.reduce((n, e) => n + e.diffs.filter((d) => d.choice === 'student' || d.choice === 'scribe').length, 0);
  const what = (d) => (d.choice === 'student' ? 'student version kept' : d.choice === 'scribe' ? 'scribe version kept' : 'not resolved');
  const cell = (e) => (e.unsure ? 'recognition unsure, not compared'
    : e.diffs.length ? e.diffs.map((d) => `"${esc(d.said || '—')}" / "${esc(d.written || '—')}": ${what(d)}`).join('<br>') : 'same');
  const rows = log.map((e) => `<tr><td>Q${esc(e.q)}</td><td>${esc(e.student)}</td><td>${esc(e.scribe)}</td><td>${cell(e)}</td></tr>`).join('');
  return `<h3>Scribe check</h3><p>${log.length} lines checked, ${diffs} ${diffs === 1 ? 'difference' : 'differences'}, ${resolved} resolved by the student.</p>
    ${rows ? `<table class="hist"><thead><tr><th>Q</th><th>Student said</th><th>Scribe wrote</th><th>Differences</th></tr></thead><tbody>${rows}</tbody></table>` : ''}`;
}

/** Soundcheck Passport results, if the check was run before the exam. */
function passportSection(exam) {
  const p = exam.passport;
  if (!p) return '';
  return `<h3>Soundcheck Passport</h3><p>${esc(p.summary)} (${esc(new Date(p.time).toLocaleString())})${p.startedAnyway ? '. Exam started with warnings.' : ''}</p>
    <ul>${p.results.map((r) => `<li>${esc(r.title)}: ${esc(r.status)}${r.detail ? ` — ${esc(r.detail)}` : ''}</li>`).join('')}</ul>`;
}

/** Export the PDF. Falls back to window.print() with print CSS if html2pdf fails. */
export async function exportPdf(exam, paper) {
  const el = buildScript(exam, paper);
  try {
    await Promise.all([document.fonts.load('400 16px "Noto Sans Tamil"', 'அ'), document.fonts.load('700 16px "Noto Sans Tamil"', 'அ')]);
    if (!window.html2pdf) throw new Error('html2pdf not loaded');
    await window.html2pdf().set({
      margin: [12, 12, 14, 12],
      filename: pdfFileName(exam),
      image: { type: 'jpeg', quality: 0.95 },
      html2canvas: { scale: 2, backgroundColor: '#ffffff' },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], before: '.pdf-appendix', avoid: ['h3', 'tr'] },
    }).from(el).save();
    return true;
  } catch (e) {
    console.warn('PDF export failed, using print fallback', e);
    const area = document.getElementById('print-area');
    area.replaceChildren(el);
    window.print();
    return false;
  }
}

/** Verification history JSON. No audio is ever stored. */
export function historyJson(exam) {
  const sum = summarize(exam);
  return {
    app: 'Kalam',
    student: exam.name,
    subject: exam.subject,
    medium: exam.medium,
    startedAt: new Date(exam.startedAt).toISOString(),
    exportedAt: new Date().toISOString(),
    commandsUsed: exam.commandsUsed,
    carefulMode: !!exam.verifyAll,
    audioStored: false,
    summary: { text: summaryText(sum), counts: sum.counts, linesWritten: sum.lines, questionsAnswered: sum.answered, needsReview: sum.review },
    history: exam.history,
    incidents: exam.incidents,
    mode: exam.mode || 'kalam',
    scribeCheck: exam.scribeLog || [],
    passport: exam.passport || null,
    // tamper-evident fingerprint: SHA-256 of the canonical JSON of `result` (check it on verify.html)
    fingerprint: exam.fingerprint || null,
    result: exam.result || null,
  };
}

export function downloadHistory(exam) {
  const blob = new Blob([JSON.stringify(historyJson(exam), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = historyFileName(exam);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
