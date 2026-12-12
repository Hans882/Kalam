// main.js — boot, screen switching, command execution and wiring.
import { createExam, answer, currentLine, findLine, pushUndo, undo, deleteCurrentLine, deleteAnswerLines, deleteLastLines, addHistory, pointNumbers, pruneFlags, addLine, qLabel, wordStats, roughOf, lineEvent, stampStatuses, reviewQueue, checkReason } from './state.js';
import { alignScribeLine, applyChoices, buildEquivalents } from './scribecheck.js';
import { parseFormula } from './formula.js';
import { runChecks, summarizeChecks, heardSpeech, echoShare, ECHO_LIMIT, dictationMatch, ICON } from './soundcheck.js';
import { normalizePaper, loadPaper, paperStats, questionGroups, findSlot, groupOf, unansweredGroups, doubleAnswered, matchOption } from './paper.js';
import { setAliases, hasWakeWord, parseYesNo, stripWake, tokens } from './commands.js';
import { createHelp } from './help.js';
import { createGuide } from './guide.js';
import { stepRate, loadRate, saveRate } from './rate.js';
import { createRecognizer, recognitionSupported, checkOnDevice, installOnDevice } from './recognizer.js';
import { createSpeaker } from './speaker.js';
import { createDictation } from './dictation.js';
import { buildIndex, findSpan, findWord, mergeGlossaries } from './glossary.js';
import { createTimer, formatTime } from './timer.js';
import { saveExam, loadExam, clearExam } from './storage.js';
import { exportPdf, downloadHistory, pdfFileName, historyFileName } from './exporter.js';
import * as sounds from './sounds.js';
import { P, spellCode } from './prompts.js';
import { buildResult, fingerprint } from './fingerprint.js';
import { summarize, summaryText } from './report.js';

const params = new URLSearchParams(location.search);
const DEV = params.get('dev') === '1';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let paper = null; // the paper in use (normalised: sections + flat answer slots, see paper.js)
let samplePaper = null;
let pendingPaper = null; // checked in the Load paper panel, not yet in use
const PAPER_KEY = 'kalam.paper.v1';
let glossaryIndex = [];
let scribeEquiv = null; // glossary variants that count as the same word in Scribe Check
let reviewing = false; // the Review Room is running
let lastScribe = null; // last scribe comparison, shown highlighted to the scribe
let exam = null;
let finishedExam = null;
let phase = 'setup'; // setup | exam | finishing | done
let paused = false;
let pauseReason = '';
let recognizer = null;
let recLocal = false;
let approvedOnline = null;
let timer = null;
let interim = '';
let events = [];
let lastRead = null; // { q, i } of the line being read back, for "Kalam, stop"
let lastSpeechAt = Date.now();
let askedStillWriting = false;
let intervals = [];
let examStartedAt = 0;
let micReady = false;
let ignoreFocusUntil = 0;
let heardLog = []; // every final transcript with the recogniser's alternatives and what Kalam decided (shown in ?dev=1)
let windowUntil = 0; // follow-up window: for a few seconds after a command, short commands work without "Kalam"
let windowTimer = null;
let commandArmedUntil = 0; // Space pressed: the next thing said is a command
let spaceHeld = false;
let guideRec = null; // the recogniser used during the spoken start and practice
const store = (() => { try { return localStorage; } catch { return null; } })();
const WINDOW_MS = 6000;

const speaker = createSpeaker({
  onSpoken: (text) => { $('live').textContent = text; $('caption').textContent = text; const gc = $('guide-caption'); if (gc) gc.textContent = text; log(`Kalam: ${text}`); },
  onStateChange: (speaking) => { if (!speaking) lastSpeechAt = Date.now(); renderStatus(); },
  onVoiceFallback: (from, to) => log(`Voice ${from} did not work (no internet?): now using ${to}`),
});
const say = (prompt) => speaker.speak(prompt[speaker.mode] ?? prompt.en);
const help = createHelp({ say });

/** One step faster (+1) or slower (-1), remembered for next time. false = already at the limit. */
function applyRate(dir) {
  const now = speaker.rate;
  const next = stepRate(now, dir);
  if (next === now) return false;
  speaker.setRate(next);
  saveRate(store, next);
  return true;
}
const changeRate = (dir) => say(applyRate(dir) ? (dir > 0 ? P.rateFast() : P.rateSlow()) : (dir > 0 ? P.rateFastest() : P.rateSlowest()));

// The spoken start: language by voice, how to use Kalam, practice, then the exam (see guide.js).
const guide = createGuide({
  say,
  stopSpeaking: () => speaker.stop(),
  setMedium: guideSetMedium,
  onRate: applyRate,
  sound: { beep: sounds.beep, saved: sounds.saved, success: sounds.success },
  log: (m) => log(m),
});

const dict = createDictation({
  exam: () => exam,
  get glossaryIndex() { return glossaryIndex; },
  get recognizer() { return recognizer || { setLang() {} }; },
  say,
  log,
  changed,
  render: renderExam,
  runCommand,
  medium: () => exam.medium,
  isPaused: () => paused,
  heard: recordHeard,
  commandWindowOpen: () => Date.now() < windowUntil,
  closeCommandWindow: () => closeWindow(),
  // Scribe Check: the student's sentences are kept to compare with what the scribe types
  isScribeMode: () => !!(exam && exam.mode === 'scribe'),
  onStudentSentence: (s) => onStudentSentence(s),
  // Formula mode: the next utterance is a formula (true = handled)
  formulaInput: (text, alts) => {
    if (!exam || !exam.formulaMode) return false;
    handleFormula(text, alts);
    return true;
  },
  // On a multiple-choice question, what she says is matched to an option. true = handled (nothing is written as free text).
  answerMcq: (text, alts) => {
    const s = paper && exam && slotOf();
    if (!s || s.type !== 'mcq' || exam.inRough) return false;
    const m = matchOption(s, [text, ...alts.map((a) => a && a.transcript)].filter(Boolean));
    if (m) { log(`Option heard: ${m.key} (by ${m.by}) from "${text}"`); chooseOption(m.key); } else {
      log(`Not an option: "${text}"`);
      say(P.sayAnOption(s.options.map((o) => o.key)));
    }
    return true;
  },
  // "Kalam" said on its own: the next thing said is the command
  armCommand: () => {
    sounds.beep();
    commandArmedUntil = Date.now() + 8000;
    log('Heard "Kalam" — say the command');
    renderStatus();
    setTimeout(renderStatus, 8100);
  },
});

const medium = () => document.querySelector('input[name=medium]:checked').value;
const langFor = (m) => (m === 'ta' ? 'ta-IN' : 'en-IN');
const langsNeeded = (m) => (m === 'ta' ? ['ta-IN', 'en-IN'] : ['en-IN']); // en-IN is used for spelling
const show = (id) => ['screen-setup', 'screen-exam', 'screen-done'].forEach((s) => { $(s).hidden = s !== id; });

function log(msg) {
  events.unshift({ t: new Date().toLocaleTimeString(), msg });
  events = events.slice(0, 10);
  if (DEV) console.debug('[kalam]', msg);
  const ul = $('events');
  if (ul) ul.innerHTML = events.map((e) => `<li><time>${e.t}</time> ${esc(e.msg)}</li>`).join('');
}

function banner(text) { const b = $('alert-banner'); b.textContent = text; b.hidden = !text; }

// ---------------- setup screen ----------------
async function boot() {
  const [p, g0, common, aliases, book] = await Promise.all(['paper', 'glossary', 'common-words', 'aliases', 'book-glossary'].map((n) => fetch(`data/${n}.json`).then((r) => r.json())));
  const g = mergeGlossaries(g0, book); // hand-made glossary + the textbook's own glossary (with its Tamil terms)
  scribeEquiv = buildEquivalents(g);
  setAliases(aliases);
  speaker.setRate(loadRate(store));
  samplePaper = normalizePaper(p);
  paper = savedPaper() || samplePaper;
  glossaryIndex = buildIndex(g, common);
  const urlMin = parseInt(params.get('minutes'), 10);
  $('in-minutes').value = urlMin > 0 ? urlMin : paper.minutes;
  showPaperInfo();
  setupPaperPanel();
  browserCheck();
  await speaker.ready();
  setupVoicePicker();
  voiceCheck();
  recModeCheck();
  $('in-recmode').addEventListener('change', recModeCheck);
  document.querySelectorAll('input[name=medium]').forEach((r) => r.addEventListener('change', () => { voiceCheck(); recModeCheck(); }));
  if (window.speechSynthesis) speechSynthesis.addEventListener('voiceschanged', voiceCheck);
  resumeCheck();
  $('btn-start').onclick = () => startExam();
  $('btn-guided').onclick = guidedStart;
  $('btn-mictest').onclick = micTestToggle;
  $('btn-pause').onclick = () => { pause('invigilator'); say(P.paused()); };
  $('btn-resume').onclick = resume;
  $('btn-end').onclick = () => {
    ignoreFocusUntil = Date.now() + 1500;
    const ok = window.confirm('End the exam now and save the answer script?');
    ignoreFocusUntil = Date.now() + 1500;
    if (ok) finishExam('invigilator');
  };
  $('btn-pdf').onclick = () => finishedExam && exportPdf(finishedExam, paper);
  $('btn-json').onclick = () => finishedExam && downloadHistory(finishedExam);
  $('btn-new').onclick = () => location.reload();
  // Scribe Check: the scribe types a sentence and presses Enter (Shift+Enter = new line in the box)
  const si = $('scribe-input');
  const sendScribe = () => { const t = si.value; si.value = ''; submitScribeLine(t); };
  si.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendScribe(); } });
  $('scribe-submit').onclick = sendScribe;
  // Review Room by keyboard: the buttons answer the question Kalam is asking
  document.querySelectorAll('[data-review]').forEach((b) => b.addEventListener('click', () => { if (dict.askKind === 'review') dict.answerWith(b.dataset.review); }));
  setupPassport();
  if (DEV) setupDev();
}

// Paste the YouTube demo link here (leave empty to hide it from the browser notice).
const DEMO_VIDEO = 'https://www.youtube.com/watch?v=_G050ObF0zA';

// ---------------- exam paper: load, check, preview (invigilator) ----------------
function savedPaper() {
  try {
    const raw = store && store.getItem(PAPER_KEY);
    return raw ? normalizePaper(JSON.parse(raw)) : null;
  } catch { return null; }
}
const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function showPaperInfo() {
  const s = paperStats(paper);
  $('paper-info').textContent = `${paper.title} · ${pl(s.questions, 'question')}, ${pl(s.marks, 'mark')}`;
  $('paper-name').textContent = paper === samplePaper ? 'sample paper' : paper.title;
}

/** The preview of a paper: count, then each section with its questions, marks, options and parts. */
function paperPreviewHtml(p, warnings = []) {
  const s = paperStats(p);
  const t = (x) => esc(x.en || x.ta);
  const body = p.sections.map((sec) => `${sec.id || sec.title ? `<div class="pv-sec">${esc([sec.id && `Section ${sec.id}`, sec.title].filter(Boolean).join(' · '))}${sec.marks_each != null ? `<span class="pv-marks">${pl(sec.marks_each, 'mark')} each</span>` : ''}</div>` : ''}<ol>${
    sec.questions.map((q) => `<li><b>${esc(q.id)}.</b> ${q.parts ? 'Either / or' : t(q)}<span class="pv-marks">${q.marks == null ? 'no marks given' : pl(q.marks, 'mark')}</span>${
      q.options ? `<div class="pv-sub">${q.options.map((o) => `(${esc(o.key)}) ${t(o)}`).join(' &nbsp; ')}</div>` : ''}${
      q.parts ? q.parts.map((pt) => `<div class="pv-sub">(${esc(pt.key)}) ${t(pt)}</div>`).join('<div class="pv-sub">OR</div>') : ''}</li>`).join('')}</ol>`).join('');
  return `<div class="pv-count">${esc(p.title)}: ${pl(s.questions, 'question')}, ${pl(s.marks, 'mark')}</div>${body}${warnings.map((w) => `<div class="pv-warn">${esc(w)}</div>`).join('')}`;
}

function setupPaperPanel() {
  const errBox = $('paper-errors');
  const preview = $('paper-preview');
  const useBtn = $('paper-use');
  preview.innerHTML = paperPreviewHtml(paper);
  const check = () => {
    const { paper: p, errors, warnings } = loadPaper($('paper-text').value);
    errBox.hidden = !errors.length;
    errBox.innerHTML = errors.length ? `Could not read ${pl(errors.length, 'line')}:<ul>${errors.map((e) => `<li>${e.line ? `Line ${e.line}: ` : ''}${esc(e.text ? `"${e.text}" — ` : '')}${esc(e.reason)}</li>`).join('')}</ul>` : '';
    pendingPaper = p;
    useBtn.hidden = !p;
    preview.innerHTML = p ? paperPreviewHtml(p, warnings) : '';
  };
  $('paper-check').onclick = check;
  $('paper-file').onchange = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    $('paper-text').value = await f.text();
    e.target.value = '';
    check();
  };
  useBtn.onclick = () => {
    if (!pendingPaper) return;
    paper = pendingPaper;
    pendingPaper = null;
    try { store && store.setItem(PAPER_KEY, JSON.stringify(paper)); } catch { /* storage full: still used for this session */ }
    useBtn.hidden = true;
    if (paper.minutes && !(parseInt(params.get('minutes'), 10) > 0)) $('in-minutes').value = paper.minutes;
    showPaperInfo();
    preview.innerHTML = paperPreviewHtml(paper);
    log(`Paper loaded: ${paper.title}`);
  };
  $('paper-sample').onclick = () => {
    paper = samplePaper;
    pendingPaper = null;
    try { store && store.removeItem(PAPER_KEY); } catch { /* ignore */ }
    errBox.hidden = true;
    useBtn.hidden = true;
    showPaperInfo();
    preview.innerHTML = paperPreviewHtml(paper);
  };
  let reading = false;
  $('paper-readthrough').onclick = async () => {
    const btn = $('paper-readthrough');
    if (reading) { reading = false; speaker.stop(); btn.textContent = 'Read through once'; return; }
    sounds.unlockAudio();
    reading = true;
    btn.textContent = 'Stop reading';
    speaker.configure(medium());
    const p = pendingPaper || paper;
    for (const g of questionGroups(p)) {
      if (!reading) break;
      const r = await sayQuestionGroup(p, g, null);
      if (!r || r.cancelled) break;
    }
    reading = false;
    btn.textContent = 'Read through once';
  };
}

function browserCheck() {
  const ua = navigator.userAgent;
  const chrome = !!window.chrome && /Chrome\//.test(ua) && !/Edg\/|OPR\/|SamsungBrowser|YaBrowser/.test(ua) && !/Mobile|Android/.test(ua) && !navigator.brave;
  const edge = /Edg\//.test(ua) && !/Mobile|Android/.test(ua);
  const supported = recognitionSupported() && !!window.speechSynthesis;
  if (chrome && supported) return;
  const w = $('browser-warning');
  w.hidden = false;
  const demo = DEMO_VIDEO ? `<a href="${DEMO_VIDEO}" target="_blank" rel="noopener">Watch the demo video</a> or ` : '';
  const typed = `<a href="?dev=1&minutes=5">${DEMO_VIDEO ? 'try' : 'Try'} typed mode</a> (type what the student would say; it runs the same dictation and commands)`;
  if (!supported || !edge) {
    // Safari, Firefox, Brave, phones: voice is missing or unreliable. Say so first, then offer what does work.
    w.innerHTML = '<strong>Kalam is a voice product and needs desktop Google Chrome (or Edge).</strong> '
      + `In this browser voice may not work. ${demo}${typed}.`;
    if (!supported && !DEV) $('btn-start').disabled = true;
  } else {
    w.textContent = 'Kalam is built and tested on desktop Google Chrome. Edge uses the same speech engine and usually works, but Chrome is what we test.';
  }
}

const VOICE_KEY = 'kalam.voice.v1';
function voiceCheck() {
  const v = speaker.voiceInfo();
  const indian = v.enIN ? 'Indian English voice installed' : v.hindi ? `Indian accent: using ${v.hindi.name}` : v.en ? 'No Indian voice: using US/UK English' : 'No English voice';
  $('voice-check').innerHTML = `
    <li class="${v.tamil ? 'ok' : 'bad'}" title="${esc(v.tamil ? v.tamil.name : '')}">Tamil voice: ${v.tamil ? 'installed' : 'not installed'}</li>
    <li class="${v.enIN || v.hindi ? 'ok' : 'bad'}" title="${esc((v.english || {}).name || '')}">${esc(indian)}</li>`;
  $('voice-warning').hidden = !(medium() === 'ta' && !v.tamil);
  // Kalam's voice: automatic (Indian English, then Hindi, then any English), or the invigilator's pick (remembered)
  const sel = $('in-voice');
  const saved = (store && store.getItem(VOICE_KEY)) || '';
  const list = speaker.listVoices();
  sel.innerHTML = `<option value="">Automatic${v.english ? ` (${esc(v.english.name)})` : ''}</option>`
    + list.map((x) => `<option value="${esc(x.uri)}">${esc(x.name)} · ${esc(x.kind)}</option>`).join('');
  sel.value = list.some((x) => x.uri === saved) ? saved : '';
  speaker.setPreferredVoice(sel.value);
  // Google's Chrome voices need the internet; an installed Indian voice keeps the accent if the Wi-Fi drops
  $('voice-install-tip').hidden = speaker.listVoices().some((x) => x.local && (x.kind === 'Indian English' || x.kind.startsWith('Hindi')));
}
function setupVoicePicker() {
  $('in-voice').addEventListener('change', (e) => {
    try { store && store.setItem(VOICE_KEY, e.target.value); } catch { /* ignore */ }
    speaker.setPreferredVoice(e.target.value);
  });
  $('btn-voice-try').onclick = () => {
    sounds.unlockAudio();
    speaker.stop();
    speaker.configure(medium());
    say({ ta: 'வணக்கம். நான் Kalam. கேள்வி ஒன்று. மின்தடையின் அலகு.', roman: 'Vanakkam. Naan Kalam. Kelvi onnu. Minthadaiyin alagu.', en: 'Hello. I am Kalam. Question 14, 2 marks. What is photosynthesis?' });
  };
}

async function recModeCheck() {
  const m = medium();
  const el = $('rec-mode');
  if (!recognitionSupported()) { el.textContent = 'Speech recognition: not supported in this browser.'; return; }
  if ($('in-recmode').value === 'online') { el.textContent = 'Recognition: Chrome\'s online speech service (you approve this at Start).'; return; }
  const st = await checkOnDevice(langsNeeded(m));
  el.textContent = {
    available: 'Recognition: on this computer (audio stays here).',
    downloadable: 'Recognition: Chrome\'s online service, or download the on-device model at Start.',
  }[st] || 'Recognition: Chrome\'s online speech service (you approve this at Start).';
}

/** Decide on-device vs online recognition before any audio is captured. Never switches mid-exam. */
async function ensureRecMode(m) {
  if (!recognitionSupported()) return true;
  const langs = langsNeeded(m);
  const wantOnline = $('in-recmode').value === 'online'; // on-device models are often less accurate, so the invigilator can choose online
  const st = await checkOnDevice(langs);
  if (st === 'available' && !wantOnline) { recLocal = true; return true; }
  if (approvedOnline === m) { recLocal = false; return true; }
  const res = await approvalModal(m, st, langs);
  if (res === 'local') { recLocal = true; return true; }
  if (res === 'online') { recLocal = false; approvedOnline = m; return true; }
  return false;
}

function approvalModal(m, st, langs) {
  return new Promise((resolve) => {
    const d = $('modal-online');
    const name = m === 'ta' ? 'Tamil (ta-IN), and English (en-IN) for spelling,' : 'English (en-IN)';
    $('modal-text').textContent = st === 'available'
      ? `You chose online recognition for ${name}. Audio will be sent to the browser's online speech service. Approve to continue?`
      : `On-device recognition for ${name} is not available. Audio will be sent to the browser's online speech service. Approve to continue?`;
    const inst = $('btn-install');
    inst.hidden = st !== 'downloadable'; // (hidden also when on-device is already installed and online was chosen)
    inst.disabled = false;
    inst.textContent = 'Download on-device model';
    const done = (r) => { d.oncancel = null; if (d.open) d.close(); resolve(r); };
    $('btn-approve').onclick = () => done('online');
    $('btn-cancel').onclick = () => done('cancel');
    d.oncancel = (e) => { e.preventDefault(); done('cancel'); };
    inst.onclick = async () => {
      inst.disabled = true;
      inst.textContent = 'Downloading…';
      await installOnDevice(langs);
      if ((await checkOnDevice(langs)) === 'available') done('local');
      else inst.textContent = 'Download not finished — approve online or try later';
    };
    d.showModal();
  });
}

let micTest = null;
let micTestBusy = false;
// ---------------- 4b. Soundcheck Passport ----------------
const PASSPORT_KEY = 'kalam.passport.v1';
/** The last passport run on this computer, if it is from the last 12 hours. */
function savedPassport() {
  try {
    const p = JSON.parse((store && store.getItem(PASSPORT_KEY)) || 'null');
    return p && Date.now() - new Date(p.time).getTime() < 12 * 3600 * 1000 ? p : null;
  } catch { return null; }
}

/** Ask the invigilator on screen (Yes / No buttons, keyboard friendly). Resolves true / false. */
function passportAsk(text) {
  return new Promise((resolve) => {
    const box = $('passport-ask');
    $('passport-ask-text').textContent = text;
    box.hidden = false;
    const done = (v) => { box.hidden = true; $('passport-yes').onclick = null; $('passport-no').onclick = null; resolve(v); };
    $('passport-yes').onclick = () => done(true);
    $('passport-no').onclick = () => done(false);
    $('passport-yes').focus();
  });
}

/** Listen with a temporary recogniser for up to ms; resolves with the final transcripts heard. */
function listenFor(ms, lang, { untilFinal = false } = {}) {
  return new Promise((resolve) => {
    const heard = [];
    const rec = createRecognizer({ lang, local: recLocal, onResult: (r) => { if (r.isFinal && r.transcript) { heard.push(r.transcript); if (untilFinal) finish(); } } });
    let t = null;
    const finish = () => { clearTimeout(t); rec.stop(); resolve(heard); };
    t = setTimeout(finish, ms);
    rec.start();
  });
}

function passportChecks() {
  const m = medium();
  const lang = langFor(m);
  return [
    { id: 'browser', title: 'Browser', fix: 'Open Kalam in desktop Google Chrome.', run: async () => {
      const ua = navigator.userAgent;
      if (!recognitionSupported() || !window.speechSynthesis) return { status: 'fail', detail: 'No Web Speech API in this browser' };
      if (/Edg\//.test(ua)) return { status: 'warn', detail: 'Edge: usually works, Chrome is what we test', fix: 'Prefer desktop Chrome.' };
      return { status: 'pass', detail: 'Chrome with speech recognition' };
    } },
    { id: 'mic', title: 'Microphone', fix: 'Allow the microphone (icon in the address bar) and check the input device in Windows sound settings.', run: async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return { status: 'fail', detail: 'No microphone access in this browser' };
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return { status: 'fail', detail: `Permission: ${e.name || e.message}` }; }
      sounds.unlockAudio();
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      const levels = [];
      $('passport-meter').hidden = false;
      $('passport-summary').textContent = 'Say a few words now…';
      await new Promise((resolve) => {
        const start = Date.now();
        const tick = () => {
          an.getFloatTimeDomainData(buf);
          const rms = Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length);
          levels.push(rms);
          $('passport-meter-bar').style.width = `${Math.min(100, rms * 600)}%`;
          if (heardSpeech([rms]) && Date.now() - start > 600) return resolve();
          if (Date.now() - start > 5000) return resolve();
          requestAnimationFrame(tick);
        };
        tick();
      });
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
      $('passport-meter').hidden = true;
      $('passport-summary').textContent = '';
      return heardSpeech(levels) ? { status: 'pass', detail: 'Voice detected' } : { status: 'fail', detail: 'Silent for 5 seconds' };
    } },
    { id: 'speaker', title: 'Speaker', fix: 'Turn the volume up, or plug in the headphones.', run: async () => {
      speaker.configure(m);
      await say(P.passportSpeaker());
      return (await passportAsk('Did you hear Kalam say "Kalam sound check"?')) ? { status: 'pass', detail: speaker.voiceName } : { status: 'fail', detail: 'Not heard' };
    } },
    { id: 'voice', title: 'Voice', fix: 'Install a Tamil or English (India) voice: Windows Settings, Time & language, Speech.', run: async () => {
      const v = speaker.voiceInfo();
      if (m === 'ta') return v.tamil ? { status: 'pass', detail: `Tamil voice: ${v.tamil.name}` } : { status: 'warn', detail: 'No Tamil voice: romanised Tamil with an English voice' };
      return v.enIN || v.hindi ? { status: 'pass', detail: `Indian accent: ${(v.enIN || v.hindi).name}` } : { status: 'warn', detail: 'No Indian voice: US/UK English accent' };
    } },
    { id: 'recognition', title: 'Recognition mode', fix: 'Approve online recognition at Start, or download the on-device model.', run: async () => {
      const st = await checkOnDevice(langsNeeded(m));
      if (st === 'available') return { status: 'pass', detail: 'On this computer: audio stays here' };
      if (!(await ensureRecMode(m))) return { status: 'warn', detail: 'Online recognition not approved yet' };
      return { status: recLocal ? 'pass' : 'warn', detail: recLocal ? 'On this computer' : "Online: audio goes to Chrome's speech service (approved)" };
    } },
    { id: 'echo', title: 'Echo', fix: 'Use headphones so Kalam does not hear itself.', run: async () => {
      if (!recognitionSupported()) return { status: 'warn', detail: 'Skipped: no recognition' };
      const line = m === 'ta' ? 'Kalam ஒலி சோதனை. தாவரங்கள் உணவு தயாரிக்கின்றன.' : 'Kalam echo check. Plants make food using sunlight.';
      const listening = listenFor(6000, lang);
      await new Promise((r) => setTimeout(r, 400));
      await say(P.raw(line));
      const heard = await listening;
      const share = echoShare(line, heard);
      return share >= ECHO_LIMIT ? { status: 'warn', detail: `Kalam heard itself (${Math.round(share * 100)}%)` } : { status: 'pass', detail: 'No echo' };
    } },
    { id: 'dictation', title: 'Test dictation', fix: 'Speak closer to the microphone, in a quieter room.', run: async () => {
      if (!recognitionSupported()) return { status: 'warn', detail: 'Skipped: no recognition' };
      const target = P.passportSay();
      await say(target);
      $('passport-summary').textContent = 'Student: say the sentence now…';
      const heard = (await listenFor(10000, lang, { untilFinal: true })).join(' ');
      $('passport-summary').textContent = '';
      if (!heard) return { status: 'fail', detail: 'Nothing was heard' };
      await say(P.passportHeard(heard));
      const ok = await passportAsk(`Kalam heard: "${heard}". Is that right?`);
      const expected = m === 'ta' ? 'தாவரங்கள் சூரிய ஒளியில் உணவு தயாரிக்கின்றன' : 'Plants make food using sunlight';
      return ok ? { status: 'pass', detail: `Heard: "${heard}"` } : { status: dictationMatch(expected, heard) > 0.5 ? 'warn' : 'fail', detail: `Heard: "${heard}"` };
    } },
  ];
}

function setupPassport() {
  const prev = savedPassport();
  if (prev) $('passport-summary').textContent = `Last check: ${prev.summary}`;
  let running = false;
  $('btn-passport').onclick = async () => {
    if (running) return;
    running = true;
    sounds.unlockAudio();
    stopMicTest();
    const box = $('passport');
    box.hidden = false;
    const list = $('passport-list');
    const checks = passportChecks();
    const row = (r) => `<span aria-hidden="true">${ICON[r.status] || '○'}</span><div><div class="pc-title">${esc(r.title)}${r.status === 'running' ? ' …' : ''}</div>`
      + `${r.detail ? `<div class="pc-detail">${esc(r.detail)}</div>` : ''}${r.fix ? `<div class="pc-fix">Fix: ${esc(r.fix)}</div>` : ''}</div>`;
    list.innerHTML = checks.map((c) => `<li id="pc-${c.id}">${row({ title: c.title, status: 'waiting' })}</li>`).join('');
    $('passport-summary').className = 'passport-summary';
    const results = await runChecks(checks, (r) => {
      const li = $(`pc-${r.id}`);
      if (li) { li.className = r.status; li.innerHTML = row(r); }
    });
    const sum = summarizeChecks(results);
    const record = { time: new Date().toISOString(), medium: medium(), results, summary: sum.text, ready: sum.ready, passed: sum.passed, total: sum.total };
    try { store && store.setItem(PASSPORT_KEY, JSON.stringify(record)); } catch { /* ignore */ }
    const out = $('passport-summary');
    out.textContent = `${sum.text}.${sum.ready ? '' : ' You can still start the exam; this is recorded in the report.'}`;
    out.className = `passport-summary ${sum.failed ? 'bad' : sum.warned ? 'warn' : 'ok'}`;
    $('btn-passport').textContent = 'Run the Soundcheck Passport again';
    running = false;
  };
}

async function micTestToggle() {
  if (micTest) return stopMicTest();
  if (micTestBusy) return;
  micTestBusy = true;
  sounds.unlockAudio();
  const m = medium();
  const out = $('mictest-out');
  speaker.configure(m);
  out.textContent = `Speaking test line with ${speaker.voiceName}…`;
  await say(P.micTest());
  micTestBusy = false;
  if (!recognitionSupported()) { out.textContent = 'Speech recognition is not supported in this browser.'; return; }
  if (!(await ensureRecMode(m))) { out.textContent = 'Mic check cancelled.'; return; }
  micTest = createRecognizer({
    lang: langFor(m),
    local: recLocal,
    onResult: (r) => { out.textContent = `Heard${r.isFinal ? '' : ' (interim)'}: ${r.transcript}${r.isFinal && r.confidence ? ` — confidence ${r.confidence.toFixed(2)}` : ''}`; },
    onError: (e) => { out.textContent = `Mic error: ${e}`; },
  });
  micTest.start();
  out.textContent = 'Listening… say something.';
  $('btn-mictest').textContent = 'Stop check';
  micTest.timeout = setTimeout(stopMicTest, 20000);
}
function stopMicTest() {
  if (!micTest) return;
  clearTimeout(micTest.timeout);
  micTest.stop();
  micTest = null;
  $('btn-mictest').textContent = 'Test microphone & speaker';
}

function resumeCheck() {
  const saved = loadExam();
  if (!saved) return;
  // An exam saved before papers were stored with it can only resume on a paper with the same number of answers.
  if (!saved.paper && saved.answers.length !== paper.questions.length) { clearExam(); return; }
  $('resume-box').hidden = false;
  $('resume-text').textContent = `Resume previous exam for ${saved.name}? (${formatTime(saved.remainingSec)} left, last saved ${new Date(saved.savedAt).toLocaleTimeString()})`;
  $('btn-resume-yes').onclick = () => startExam(saved);
  $('btn-resume-no').onclick = () => { clearExam(); $('resume-box').hidden = true; };
}

function requestFs() {
  if (!document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
}
function exitFs() { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }


// ---------------- spoken start (guide) ----------------
function setMediumRadio(m) {
  const r = document.querySelector(`input[name=medium][value=${m}]`);
  if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change')); }
}

function startGuideRec(lang, local) {
  if (guideRec) guideRec.stop();
  guideRec = createRecognizer({ lang, local, onResult: handleResult, onFailure: guideMicFailure, onError: micError });
  guideRec.start();
}

function guideMicFailure(err) {
  log(`Mic failure: ${err}`);
  banner(`${MIC_HELP[err] || `Microphone / recognition failure (${err}). Check the mic and network.`}`);
  $('alert-banner').dataset.kind = 'mic';
  say(P.micFail());
}

/** The guide picked a language: switch the voice and the listening language (Tamil may need the invigilator's approval). */
async function guideSetMedium(m) {
  setMediumRadio(m);
  speaker.configure(m);
  if (m === 'en') return 'en'; // already listening in en-IN
  if (!(await ensureRecMode(m))) { // the invigilator refused online recognition for Tamil: carry on in English
    setMediumRadio('en');
    speaker.configure('en');
    return 'en';
  }
  startGuideRec(langFor(m), recLocal);
  return m;
}

function abortGuide() {
  phase = 'setup';
  if (guideRec) { guideRec.stop(); guideRec = null; }
  exitFs();
  $('btn-guided').disabled = false;
  $('guide-box').classList.remove('running');
}

/** "Press Enter to begin": the student can get from here to the first question without seeing or touching anything else. */
async function guidedStart() {
  if (phase !== 'setup') return;
  sounds.unlockAudio(); // this key press or click is the gesture that allows sound, the microphone and fullscreen
  stopMicTest();
  const saved = loadExam();
  if (saved) return startExam(saved); // an interrupted exam is resumed, never overwritten
  requestFs();
  phase = 'guide';
  windowUntil = 0;
  commandArmedUntil = 0;
  $('btn-guided').disabled = true;
  $('guide-box').classList.add('running');
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if (DEV) $('dev-panel').hidden = false;
  speaker.configure('en'); // the first question ("Tamil or English?") is asked in an Indian English voice
  if (!(await ensureRecMode('en'))) return abortGuide();
  startGuideRec('en-IN', recLocal);
  const res = await guide.run({ medium: medium(), questions: paperStats(paper).questions, minutes: parseInt($('in-minutes').value, 10) || paper.minutes });
  if (guideRec) { guideRec.stop(); guideRec = null; }
  if (!res.start) return abortGuide();
  setMediumRadio(res.medium);
  return startExam();
}

/** What the microphone hears during the spoken start. Same rules as the exam: Kalam's own voice and background talk are ignored. */
function handleGuideResult(r) {
  const text = r.transcript || '';
  const alts = r.alternatives || [];
  if (!r.isFinal || !text.trim()) return;
  const forced = Date.now() < commandArmedUntil;
  if (speaker.isSpeaking()) {
    // Talking over Kalam works only with "Kalam …" or while Space is held; otherwise it is Kalam's own voice coming back.
    if (!(forced || hasWakeWord(text, alts))) { log(`Ignored while Kalam was speaking: "${text}"`); return; }
    speaker.stop();
  } else if (speaker.recentlySpoke() && speaker.isEcho(text)) {
    log(`Ignored echo: "${text}"`);
    return;
  }
  if (forced) { commandArmedUntil = 0; renderStatus(); }
  recordHeard({ text, alts: alts.map((a) => a.transcript), confidence: r.confidence, decision: 'guide' });
  guide.feed({ text, alternatives: alts, forced });
}

// One key for each choice the guide offers: T / E language, P practice, S start, Enter skip, Escape leave the practice.
document.addEventListener('keydown', (e) => {
  if (phase !== 'guide' || typing(e.target) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (!['t', 'e', 'p', 's', 'Enter', 'Escape'].includes(k)) return;
  e.preventDefault();
  guide.key(k);
});

// ---------------- exam lifecycle ----------------
async function startExam(resumed = null) {
  sounds.unlockAudio(); // this click is the user gesture that unlocks audio and mic
  stopMicTest();
  requestFs();
  const m = resumed ? resumed.medium : medium();
  if (!(await ensureRecMode(m))) { exitFs(); return; }
  if (resumed && resumed.paper) paper = resumed.paper; // a resumed exam keeps the paper it was started with
  const minutes = Math.min(180, Math.max(1, parseInt($('in-minutes').value, 10) || paper.minutes));
  exam = resumed || createExam({
    name: $('in-name').value.trim() || 'Student', medium: m, minutes, paper,
    confirmLevel: $('in-confirm').value, pauseMs: parseInt($('in-pause').value, 10) || 2000,
  });
  if (!resumed) exam.mode = (document.querySelector('input[name=mode]:checked') || {}).value || 'kalam';
  if (resumed) { exam.inRough = false; exam.formulaMode = false; } // a reload never leaves her inside rough work or formula mode
  if (!exam.scribe) exam.scribe = { pending: [], waiting: [] };
  if (!exam.scribeLog) exam.scribeLog = [];
  if (!resumed && savedPassport()) {
    exam.passport = savedPassport();
    exam.passport.startedAnyway = !exam.passport.ready; // started although a check failed: recorded in the report
    if (exam.passport.startedAnyway) log('Exam started although the Soundcheck Passport found problems');
  }
  if (guideRec) { guideRec.stop(); guideRec = null; }
  help.reset();
  heardLog = [];
  windowUntil = 0;
  commandArmedUntil = 0;
  speaker.configure(m);
  phase = 'exam';
  if (DEV) $('dev-panel').hidden = false;
  paused = false;
  micReady = false;
  examStartedAt = Date.now();
  lastSpeechAt = Date.now();
  document.documentElement.lang = m === 'ta' ? 'ta' : 'en';
  show('screen-exam');
  log(`Exam ${resumed ? 'resumed' : 'started'} · medium ${m} · voice ${speaker.voiceName} (${speaker.mode}) · recognition ${recLocal ? 'on-device' : 'online'}`);
  recognizer = createRecognizer({
    lang: langFor(m),
    local: recLocal,
    onResult: handleResult,
    onFailure: micFailure,
    onError: micError,
  });
  timer = createTimer({
    seconds: exam.remainingSec,
    onTick: (rem) => { exam.remainingSec = rem; const t = $('t-timer'); t.textContent = formatTime(rem); t.classList.toggle('low', rem <= 120); },
    onWarn: (n) => { log(`Warning: ${n} minutes left`); say(P.warn(n)); },
    onEnd: () => finishExam('time'),
  });
  timer.start();
  recognizer.start();
  intervals = [setInterval(save, 10000), setInterval(idleCheck, 5000)];
  renderExam();
  save();
  await say(resumed
    ? P.welcomeBack(exam.name, qLabel(exam), Math.ceil(exam.remainingSec / 60))
    : P.welcome(exam.name, paper.short || paper.subject, paperStats(paper).questions, exam.minutes));
  // The student should not need a first command: read the current question straight away.
  if (phase === 'exam' && !paused) await readQuestion();
}

function save() { if (exam && !exam.submitted && phase === 'exam') saveExam(exam); }
function changed() { if (exam) stampStatuses(exam); save(); renderExam(); }

function handleResult(r) {
  if (phase === 'guide') return handleGuideResult(r);
  if (phase !== 'exam' || paused) return;
  micReady = true;
  const text = r.transcript || '';
  const alts = r.alternatives || [];
  if (speaker.isSpeaking()) {
    // Without headphones the mic hears Kalam's own voice. While Kalam is talking, only "Kalam …" or a yes/no
    // (when Kalam is asking) may interrupt; anything else is dropped so Kalam never writes or obeys its own speech.
    const wake = hasWakeWord(text, alts) || Date.now() < commandArmedUntil;
    const answering = dict.isAsking && [text, ...alts.map((a) => a && a.transcript)].some((c) => c && parseYesNo(c));
    if (!wake && !answering) {
      if (r.isFinal && text) { log(`Ignored while Kalam was speaking: "${text}"`); showHeard(text, 'ignored (Kalam was speaking; say "Kalam" first to interrupt)'); }
      return;
    }
    help.cancel();
    speaker.stop();
    log('Barge-in: stopped speaking');
  } else if (speaker.recentlySpoke() && speaker.isEcho(text)) {
    if (r.isFinal && text) { log(`Ignored echo: "${text}"`); showHeard(text, 'ignored (sounded like Kalam\'s own voice)'); }
    return;
  }
  if (text.trim()) help.cancel(); // any student speech ends a help that is still being read out
  if (!r.isFinal) { interim = text; dict.onInterim(); $('interim').textContent = interim; return; }
  interim = '';
  $('interim').textContent = '';
  if ($('alert-banner').dataset.kind === 'mic') { banner(''); $('alert-banner').dataset.kind = ''; }
  lastSpeechAt = Date.now();
  askedStillWriting = false;
  const forced = Date.now() < commandArmedUntil;
  if (forced) { commandArmedUntil = 0; renderStatus(); }
  dict.onFinal(text, r.confidence || 0, r.alternatives || [], { forceCommand: forced });
}

// ---------------- what was heard (dev panel + mishearing log) ----------------
function recordHeard(e) {
  heardLog.unshift({ time: new Date().toISOString(), transcript: e.text, alternatives: e.alts || [], confidence: e.confidence ?? null, decision: e.decision });
  heardLog = heardLog.slice(0, 200);
  showHeard(e.text, friendlyDecision(e.decision));
  if (DEV) renderHeard();
}
function friendlyDecision(d = '') {
  if (d.startsWith('command:')) return `command: ${d.slice(8).split(' ')[0].toLowerCase().replace(/_/g, ' ')}`;
  if (d === 'no-match') return 'heard "Kalam" but no command matched';
  if (d === 'noise') return 'too unclear, not written';
  if (d === 'mcq answer') return 'checked against the options (multiple choice)';
  if (d.startsWith('wake word only')) return 'listening for your command…';
  if (d.startsWith('dictation')) return 'written as answer';
  return d;
}
/** Always-visible line under the answer: what Chrome heard and what Kalam did with it. */
function showHeard(text, what) {
  const el = $('heard');
  if (!el) return;
  el.hidden = false;
  el.innerHTML = `<span class="heard-label">Heard</span> “${esc(text)}” <span class="heard-what">→ ${esc(what)}</span>`;
}
function renderHeard() {
  const body = $('dev-heard');
  if (!body) return;
  body.innerHTML = heardLog.slice(0, 12).map((h) => `<tr class="${h.decision === 'no-match' ? 'nomatch' : ''}"><td>${esc(h.transcript)}</td>`
    + `<td>${esc((h.alternatives || []).slice(1).join(' | '))}</td><td>${esc(h.decision)}</td></tr>`).join('');
}
/** Wake-word utterances that matched no command: send these to improve data/aliases.json. */
function downloadMishearings() {
  const items = heardLog.filter((h) => h.decision === 'no-match').reverse();
  const blob = new Blob([JSON.stringify({ about: 'Utterances that began with the wake word but matched no command.', items }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'kalam-mishearing-log.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------------- Space = "the next thing I say is a command" ----------------
const typing = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || (phase !== 'exam' && phase !== 'guide') || typing(e.target)) return;
  e.preventDefault();
  if (e.repeat || spaceHeld) return;
  spaceHeld = true;
  sounds.beep();
  help.cancel();
  if (speaker.isSpeaking()) speaker.stop();
  commandArmedUntil = Date.now() + 8000;
  log('Space held: speak a command');
  renderStatus();
});
document.addEventListener('keyup', (e) => {
  if (e.code !== 'Space' || !spaceHeld) return;
  e.preventDefault();
  spaceHeld = false;
  commandArmedUntil = Math.min(commandArmedUntil, Date.now() + 4000); // the recogniser finishes a moment after the student stops
  setTimeout(renderStatus, 4100);
});

// ---------------- follow-up window ----------------
function openWindow() {
  windowUntil = Date.now() + WINDOW_MS;
  clearTimeout(windowTimer);
  windowTimer = setTimeout(renderStatus, WINDOW_MS + 50);
  renderStatus();
}
function closeWindow() {
  if (!windowUntil) return;
  windowUntil = 0;
  renderStatus();
}

const MIC_HELP = {
  'not-allowed': 'The microphone is blocked. Click the microphone icon in Chrome\'s address bar, choose "Allow", then reload the page.',
  'service-not-allowed': 'Chrome\'s speech service is blocked. Check chrome://settings/content/microphone and allow this site.',
  'audio-capture': 'No microphone was found. Plug in a microphone or headset and check Windows sound settings.',
  network: 'Chrome cannot reach its online speech service. Check the internet connection.',
  'language-not-supported': 'Chrome does not support speech recognition for this language here. Try English medium.',
};
/** Show the first mic/recognition error at once, in plain words (the 2-failure rule below still speaks to the student). */
function micError(err, n) {
  log(`Mic error: ${err} (${n})`);
  if (n === 1 && MIC_HELP[err]) {
    banner(MIC_HELP[err]);
    $('alert-banner').dataset.kind = 'mic';
  }
}

function micFailure(err) {
  exam.incidents.push({ time: new Date().toISOString(), type: `microphone failure: ${err}` });
  log(`Mic failure: ${err}`);
  banner(`${MIC_HELP[err] || `Microphone / recognition failure (${err}). Check the mic and network.`} Text is autosaved.`);
  $('alert-banner').dataset.kind = 'mic';
  say(P.micFail());
  save();
}

function idleCheck() {
  if (phase !== 'exam' || paused || askedStillWriting || dict.isAsking || dict.isSpelling || speaker.isSpeaking()) return;
  if (Date.now() - lastSpeechAt > 60000) { askedStillWriting = true; log('Long pause'); say(P.stillWriting()); }
}

function pause(reason) {
  if (paused || phase !== 'exam') return;
  paused = true;
  pauseReason = reason;
  dict.flush();
  recognizer.pause();
  timer.pause();
  $('btn-pause').disabled = true;
  $('btn-resume').disabled = false;
  log(`Paused (${reason})`);
  save();
  renderStatus();
}

function resume() {
  if (!paused) return;
  paused = false;
  banner('');
  requestFs();
  recognizer.resume();
  timer.resume();
  lastSpeechAt = Date.now();
  $('btn-pause').disabled = false;
  $('btn-resume').disabled = true;
  log('Resumed by invigilator');
  renderStatus();
  say(P.resumed());
}

// Restricted exam mode: detect and log leaving the exam screen (a web page cannot block other apps).
function onLeave(type) {
  if (phase !== 'exam' || Date.now() < ignoreFocusUntil) return;
  if (!micReady && Date.now() - examStartedAt < 15000) return; // mic permission prompt at start
  if (paused && pauseReason === 'left') return;
  const time = new Date();
  exam.incidents.push({ time: time.toISOString(), type });
  log(`Left exam screen: ${type}`);
  banner(`Exam screen left (${type}) at ${time.toLocaleTimeString()}. Invigilator: check on the student, then press Resume.`);
  $('alert-banner').dataset.kind = 'left';
  save();
  if (DEV) return; // dev mode: log only, so the dev panel and devtools stay usable
  pause('left');
  say(P.leftScreen());
}
window.addEventListener('blur', () => onLeave('window lost focus'));
document.addEventListener('visibilitychange', () => { if (document.hidden) onLeave('tab hidden'); });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) onLeave('left fullscreen'); });

async function finishExam(reason) {
  if (phase !== 'exam') return;
  dict.flush();
  phase = 'finishing';
  recognizer.stop();
  timer.stop();
  intervals.forEach(clearInterval);
  dict.reset();
  speaker.stop();
  exam.remainingSec = timer.remaining;
  exam.inRough = false; // close rough work / formula mode cleanly
  exam.formulaMode = false;
  exam.endedAt = Date.now();
  // Tamper-evident fingerprint of the final answers (SHA-256 of canonical JSON, see fingerprint.js)
  exam.result = buildResult(exam, paper);
  try { exam.fingerprint = await fingerprint(exam.result); } catch (e) { log(`Fingerprint unavailable: ${e.message}`); exam.fingerprint = null; }
  saveExam(exam);
  renderStatus();
  log(`Exam ended (${reason})${exam.fingerprint ? ` · code ${exam.fingerprint.short}` : ''}`);
  if (reason === 'time') await say(P.timeUp());
  await exportPdf(exam, paper);
  downloadHistory(exam);
  exam.submitted = true;
  clearExam();
  finishedExam = exam;
  const sum = summarize(exam);
  await say(P.submitted());
  if (exam.fingerprint) {
    $('done-code').textContent = exam.fingerprint.short;
    $('done-code-box').hidden = false;
    await say(P.codeIs(spellCode(exam.fingerprint.short)));
  }
  await say(P.verifySummary(sum.confirmedByStudent, sum.review.length));
  phase = 'done';
  exitFs();
  banner('');
  $('done-text').textContent = `Answer script for ${exam.name}: ${pdfFileName(exam)}. Verification history: ${historyFileName(exam)}.`;
  $('done-summary').textContent = summaryText(sum);
  $('done-stats').innerHTML = [
    [sum.confirmedByStudent, 'confirmed by voice', 'good'],
    [sum.lines, `answer line${sum.lines === 1 ? '' : 's'} written`, ''],
    [sum.review.length, 'need review', sum.review.length ? 'warn' : 'good'],
  ].map(([n, label, cls]) => `<div class="stat ${cls}"><b>${n}</b><span>${label}</span></div>`).join('');
  $('done-review-box').hidden = !sum.review.length;
  $('done-review').innerHTML = sum.review.map((r) => `<li>Q${r.q}, line ${r.line}: ${esc(r.reason)}</li>`).join('');
  show('screen-done');
}

// ---------------- commands ----------------
const qText = (q) => ({ ta: q.ta, roman: q.roman || q.en, en: q.en });
const slotOf = (i = exam.q) => paper.questions[i];
const chosen = () => { if (!exam.chosen) exam.chosen = {}; return exam.chosen; };

/**
 * Speak one paper question: its number and marks, then the options (MCQ) or both parts (either/or).
 * `part`: an either/or part already chosen, so only that part is read. Resolves with the last say() result.
 */
async function sayQuestionGroup(p, g, part) {
  const first = p.questions[g.slots[0]];
  if (first.type === 'choice') {
    if (part) {
      const s = p.questions[g.slots.find((i) => p.questions[i].part === part)];
      return say(P.questionMarks(s.label, s.marks, qText(s)));
    }
    let r = await say(P.choiceIntro(first.id, first.marks));
    for (const i of g.slots) {
      if (r.cancelled) return r;
      r = await say(P.lettered(p.questions[i].part, qText(p.questions[i])));
    }
    return r;
  }
  let r = await say(P.questionMarks(first.label, first.marks, qText(first)));
  for (const o of first.options || []) {
    if (r.cancelled) return r;
    r = await say(P.lettered(o.key, qText(o)));
  }
  return r;
}

/** Read the current question. For an either/or with no part chosen yet, say how to choose. */
async function readQuestion() {
  const s = slotOf();
  const g = questionGroups(paper)[groupOf(paper, exam.q)];
  const part = s.type === 'choice' ? chosen()[s.id] || null : null;
  const r = await sayQuestionGroup(paper, g, part);
  if (s.type === 'choice' && !part && !r.cancelled) return say(P.choosePartHint(s.id));
  return r;
}

/** "Kalam, question 34" / "question 34 b": go to that paper number (and part). */
function goToQuestion(n, part = null) {
  closeModes();
  const id = String(n);
  if (n == null || findSlot(paper, id) < 0) return say(P.noSuchQNum(n));
  let i = findSlot(paper, id, null, chosen()[id]);
  if (part && slotOf(i).type === 'choice') {
    const j = findSlot(paper, id, part);
    if (j < 0) return say(P.noPart(id, part));
    chosen()[id] = part;
    i = j;
  }
  exam.q = i;
  changed();
  return readQuestion();
}

/** Next / previous paper question (an either/or is one question, whichever part is chosen). */
function moveQuestion(dir) {
  closeModes();
  const groups = questionGroups(paper);
  const g = groupOf(paper, exam.q) + dir;
  if (g < 0) return say(P.firstQ());
  if (g >= groups.length) return say(P.lastQ());
  const id = groups[g].id;
  exam.q = findSlot(paper, id, null, chosen()[id]);
  changed();
  return readQuestion();
}

/** "Kalam, I'm answering 34 b" / "part b": dictation now goes to that part. */
function choosePart(n, part) {
  closeModes();
  const id = n == null ? slotOf().id : String(n);
  if (findSlot(paper, id) < 0) return say(P.noSuchQNum(id));
  if (slotOf(findSlot(paper, id)).type !== 'choice') return say(P.notChoice());
  const i = findSlot(paper, id, part);
  if (i < 0) return say(P.noPart(id, part));
  chosen()[id] = part;
  exam.q = i;
  log(`Answering ${slotOf(i).label}`);
  changed();
  return say(P.partChosen(slotOf(i).label));
}

/** "Kalam, option c": write "(c) ohm" (option text in the exam medium) after the student confirms it. */
async function chooseOption(key) {
  closeModes();
  const s = slotOf();
  if (s.type !== 'mcq') return say(P.notMcq());
  const opt = s.options.find((o) => o.key === key);
  if (!opt) return say(P.noOption(key));
  const q = exam.q;
  const text = `(${opt.key}) ${exam.medium === 'ta' ? opt.ta : opt.en}`;
  const r = await dict.ask(P.optionConfirm(opt.key, qText(opt)), 'destructive');
  if (r.answer !== 'yes') return r.answer === 'cancel' ? null : say(P.cancelled());
  pushUndo(exam, 'choose option');
  exam.q = q;
  const a = answer(exam);
  a.lines = [];
  a.cursor = -1;
  a.option = opt.key;
  addLine(exam, text, { option: opt.key, verified: true });
  addHistory(exam, { line: 1, heard: `option ${opt.key}`, suggestion: text, outcome: 'option_chosen' });
  changed();
  return say(P.optionSaved());
}

/** Read lines one by one; remembers which line is being read so "stop" can make it current. */
async function readLines(q, idxs, numbered) {
  for (const i of idxs) {
    const line = exam.answers[q].lines[i];
    if (!line) continue;
    lastRead = { q, i };
    const r = await say(numbered ? P.lineItem(i + 1, line.text) : P.raw(line.text));
    if (r.cancelled) return false;
  }
  lastRead = null;
  return true;
}
const allIdx = (q) => exam.answers[q].lines.map((_, i) => i);

/** Read every answer aloud. Resolves true if it reached the end, false if the student interrupted. */
async function readAll() {
  closeModes();
  for (const g of questionGroups(paper)) {
    // an either/or: read the parts that have answers; if none does, say the question is empty once
    const answered = g.slots.filter((q) => exam.answers[q].lines.length);
    if (!answered.length) {
      if ((await say(P.answerEmpty(g.id))).cancelled) return false;
      continue;
    }
    for (const q of answered) {
      if ((await say(P.questionHeader(slotOf(q).label))).cancelled) return false;
      if (!(await readLines(q, allIdx(q), true))) return false;
    }
  }
  return true;
}

function stopReading() {
  speaker.stop();
  if (!lastRead) return;
  exam.q = lastRead.q;
  answer(exam).cursor = lastRead.i;
  log(`Current line: Q${lastRead.q + 1} line ${lastRead.i + 1}`);
  lastRead = null;
  changed();
}

async function deleteLine() {
  const l = currentLine(exam);
  if (!l) return say(P.noLine());
  const r = await dict.ask(P.deleteConfirm(l.text), 'destructive');
  if (r.answer !== 'yes') return r.answer === 'cancel' ? null : say(P.cancelled());
  const f = findLine(exam, l.id);
  if (!f) return;
  pushUndo(exam, 'delete line');
  exam.q = f.q;
  answer(exam).cursor = f.i;
  deleteCurrentLine(exam);
  addHistory(exam, { line: f.i + 1, heard: f.line.text, suggestion: '', outcome: 'deleted' });
  changed();
  return say(P.deleted());
}

async function replace(x, y) {
  const l = currentLine(exam);
  if (!l) return say(P.noLine());
  // The current line first; if the word is not there, the nearest other line of this answer that has it
  // (the student may have moved the cursor, or be fixing an earlier line).
  let target = l;
  let span = findSpan(l.text, x);
  if (!span) {
    const a = answer(exam);
    const order = [];
    for (let k = 1; k < a.lines.length; k++) { if (a.cursor - k >= 0) order.push(a.cursor - k); if (a.cursor + k < a.lines.length) order.push(a.cursor + k); }
    for (const i of order) {
      const sp = findSpan(a.lines[i].text, x);
      if (sp) { target = a.lines[i]; span = sp; break; }
    }
  }
  if (!span) return say(P.replaceNotFound(x));
  const r = await dict.ask(P.replaceConfirm(span.matched, y), 'destructive');
  if (r.answer !== 'yes') return r.answer === 'cancel' ? null : say(P.cancelled());
  const f = findLine(exam, target.id);
  const s2 = f && findSpan(f.line.text, x);
  if (!s2) return say(P.replaceNotFound(x));
  pushUndo(exam, 'replace');
  f.line.text = f.line.text.slice(0, s2.start) + y + f.line.text.slice(s2.end);
  exam.q = f.q;
  answer(exam).cursor = f.i;
  pruneFlags(f.line);
  addHistory(exam, { line: f.i + 1, heard: s2.matched, suggestion: y, outcome: 'replaced' });
  changed();
  return say(P.raw(f.line.text));
}

/** Delete every line of the current answer after a yes: ONE undo step. */
async function deleteAnswer() {
  const q = exam.q;
  const k = exam.answers[q].lines.length;
  if (!k) return say(P.noLine());
  const r = await dict.ask(P.deleteAnswerConfirm(qLabel(exam, q), k), 'destructive');
  if (r.answer !== 'yes') return r.answer === 'cancel' ? null : say(P.cancelled());
  exam.q = q;
  const removed = deleteAnswerLines(exam, q);
  if (!removed.length) return say(P.noLine());
  addHistory(exam, { question: qLabel(exam, q), line: 0, heard: removed.map((l) => l.text).join(' / '), suggestion: '', outcome: 'deleted_answer', count: removed.length });
  changed();
  return say(P.deletedAnswer());
}

/** "Delete last N lines" after a yes: ONE undo step. */
async function deleteLines(n) {
  const q = exam.q;
  const k = exam.answers[q].lines.length;
  if (!k) return say(P.noLine());
  if (n > k) return say(P.notEnoughLines(k));
  const r = await dict.ask(P.deleteLinesConfirm(qLabel(exam, q), n), 'destructive');
  if (r.answer !== 'yes') return r.answer === 'cancel' ? null : say(P.cancelled());
  exam.q = q;
  const removed = deleteLastLines(exam, n, q);
  if (!removed) return say(P.notEnoughLines(exam.answers[q].lines.length));
  addHistory(exam, { question: qLabel(exam, q), line: k - n + 1, heard: removed.map((l) => l.text).join(' / '), suggestion: '', outcome: 'deleted_lines', count: removed.length });
  changed();
  return say(P.deletedLines(n));
}

async function submit() {
  closeModes();
  // lines still marked as needing a check: offer the Review Room first
  const unchecked = reviewQueue(exam).length;
  if (unchecked) {
    const rq = await dict.ask(P.submitUnchecked(unchecked), 'destructive');
    if (rq.answer === 'cancel') return;
    if (rq.answer === 'yes') { const res = await reviewRoom({ fromSubmit: true }); if (res === 'cancel') return; }
  }
  const empty = unansweredGroups(paper, exam.answers);
  const total = questionGroups(paper).length;
  // Offer to read the whole script first, so the student can review and fix it before it is final.
  if (empty.length < total) {
    const rv = await dict.ask(P.submitReview(), 'destructive');
    if (rv.answer === 'cancel') return; // a command (e.g. delete, replace) interrupted: nothing is submitted
    if (rv.answer === 'yes' && !(await readAll())) return; // interrupted while reading: student can fix, then submit again
  }
  // Either/or questions where she wrote both parts: she decides which one counts (yes = A, no = B).
  if (!exam.counted) exam.counted = {};
  for (const d of doubleAnswered(paper, exam.answers)) {
    if (exam.counted[d.id] && d.parts.includes(exam.counted[d.id])) continue;
    const c = await dict.ask(P.bothAnswered(d.id), 'destructive');
    if (c.answer === 'cancel') return;
    if (c.answer !== 'yes' && c.answer !== 'no') { log(`No choice made for ${d.id}: both parts kept`); continue; }
    const part = c.answer === 'yes' ? d.parts[0] : d.parts[1];
    const label = `${d.id} (${part})`;
    exam.counted[d.id] = part;
    addHistory(exam, { question: d.id, line: 0, heard: `${d.id}: parts ${d.parts.join(' and ')} answered`, suggestion: label, outcome: 'choice_counted' });
    save();
    await say(P.partCounts(label));
  }
  if (empty.length) await say(P.emptyWithMarks(empty)); // "Question 15, 2 marks, is empty."
  const r = await dict.ask(P.submitSummary(total - empty.length, total, []), 'destructive');
  if (r.answer === 'yes') return finishExam('submit');
  if (r.answer !== 'cancel') return say(P.continueExam());
}

async function unknown(raw) {
  sounds.errorBeep();
  await say(P.notUnderstood());
  // 'Kalam, umm' / 'Kalam' with one word: just the short help line, nothing to write
  if (tokens(stripWake(raw).rest).length <= 1) return;
  const r = await dict.ask(P.shouldWrite(), 'destructive');
  if (r.answer === 'yes') dict.writeVerbatim(raw, 0); // e.g. writing about Dr. A.P.J. Abdul Kalam
}

function spellCommand() {
  const l = currentLine(exam);
  const flag = l && l.flags.find((f) => f.status === 'pending' || f.status === 'kept');
  return dict.startSpelling(flag ? { lineId: l.id, word: flag.word, suggestion: flag.suggestion } : {});
}

async function runCommand(cmd, raw) {
  try {
    await execute(cmd, raw);
  } finally {
    if (phase === 'exam' && cmd.intent !== 'UNKNOWN' && !dict.isAsking && !dict.isSpelling) openWindow();
  }
}

async function execute(cmd, raw) {
  if (phase !== 'exam') return;
  exam.commandsUsed++;
  log(`Command: ${cmd.intent}${cmd.n ? ` ${cmd.n}` : ''}${cmd.x ? ` "${cmd.x}" → "${cmd.y}"` : ''}`);
  if (cmd.intent !== 'UNKNOWN') sounds.beep();
  help.cancel();
  if (cmd.intent === 'STOP') return stopReading();
  lastRead = null;
  if (speaker.isSpeaking()) speaker.stop();
  const a = answer(exam);
  switch (cmd.intent) {
    case 'READ_QUESTION': return goToQuestion(cmd.n, cmd.part);
    case 'CHOOSE_PART': return choosePart(cmd.n ?? null, cmd.part);
    // 2. marks and word count: strictly factual
    case 'MARKS': {
      if (cmd.n == null) return say(P.marksOf(slotOf().label, slotOf().marks));
      const i = findSlot(paper, cmd.n, cmd.part || null);
      return i < 0 ? say(P.noSuchQNum(cmd.n)) : say(P.marksOf(slotOf(i).label, slotOf(i).marks));
    }
    case 'WORD_COUNT': { const st = wordStats(a.lines); return say(P.wordCount(st.words, st.lines)); }
    case 'TOTAL_MARKS': {
      const s = paperStats(paper);
      return say(P.totalMarks(s.questions, s.marks, s.questions - unansweredGroups(paper, exam.answers).length));
    }
    case 'OPTION': return chooseOption(cmd.option);
    case 'NEW_PARAGRAPH': pushUndo(exam, 'new paragraph'); a.nextParagraph = true; changed(); return say(P.newParagraph());
    case 'ROUGH': exam.formulaMode = false; exam.inRough = true; log('Rough work'); changed(); return say(P.roughOn());
    case 'BACK_TO_ANSWER': exam.inRough = false; exam.formulaMode = false; changed(); return say(P.roughOff());
    case 'READ_ROUGH': return readRough();
    case 'FORMULA': exam.formulaMode = true; log('Formula mode'); changed(); return say(P.formulaStart());
    case 'REVIEW': return reviewRoom();
    case 'STOP_REVIEW': return say(reviewing ? P.reviewStopped() : P.reviewNone());
    case 'REPEAT': return readQuestion();
    case 'SLOWER': return changeRate(-1);
    case 'FASTER': return changeRate(1);
    case 'READ_LINE':
      if (cmd.last && a.lines.length) { a.cursor = a.lines.length - 1; renderExam(); }
      return currentLine(exam) ? readLines(exam.q, [a.cursor], false) : say(P.noLine());
    case 'DELETE_LINE':
      if (cmd.last && a.lines.length) { a.cursor = a.lines.length - 1; renderExam(); }
      return deleteLine();
    case 'DELETE_ANSWER': return deleteAnswer();
    case 'DELETE_LINES': return deleteLines(cmd.n);
    case 'REPLACE': return replace(cmd.x, cmd.y);
    case 'NEW_POINT': pushUndo(exam, 'new point'); a.nextPoint = true; changed(); return say(P.newPoint());
    case 'UNDO': {
      const label = undo(exam);
      if (!label) return say(P.nothingToUndo());
      log(`Undo: ${label}`);
      changed();
      return say(P.undone());
    }
    case 'NEXT_Q': return moveQuestion(1);
    case 'PREV_Q': return moveQuestion(-1);
    case 'TIME_LEFT': return say(P.timeLeft(Math.max(1, Math.ceil(timer.remaining / 60))));
    case 'WHERE_AM_I': return say(P.whereAmI(qLabel(exam), paperStats(paper).questions, a.lines.length, Math.max(1, Math.ceil(timer.remaining / 60))));
    case 'PENDING': { const e = unansweredGroups(paper, exam.answers); return say(e.length ? P.emptyWithMarks(e) : P.allAnswered()); }
    case 'READ_ANSWER': return a.lines.length ? readLines(exam.q, allIdx(exam.q), true) : say(P.noLine());
    case 'READ_ALL': return readAll();
    case 'SPELL': return spellCommand();
    case 'SPELL_END': return say(P.notSpelling());
    case 'HELP': return help.speak(cmd.topic);
    case 'SUBMIT': return submit();
    default: return unknown(raw);
  }
}

// ---------------- modes left open: closed cleanly when navigating or submitting ----------------
function closeModes() {
  if (!exam) return;
  if (exam.inRough) { exam.inRough = false; log('Rough work closed'); }
  if (exam.formulaMode) { exam.formulaMode = false; log('Formula mode closed'); }
}

// ---------------- 4. Scribe Check ----------------
/** A sentence the student said (in Scribe Check mode): kept until the scribe's line is matched to it. */
function onStudentSentence({ text, confidence }) {
  const s = exam.scribe;
  s.pending.push({ id: exam.nextId++, text, confidence, q: exam.q, time: new Date().toISOString() });
  log(`Student said: "${text}"`);
  // the scribe typed a line before the student finished: compare it now
  if (s.waiting.length) matchWaiting(s.waiting.shift());
  changed();
}

/** The scribe pressed Enter: write the scribe's line, match it to the oldest unmatched student sentence(s), compare. */
async function submitScribeLine(text) {
  const t = String(text || '').trim();
  if (!t || phase !== 'exam') return;
  pushUndo(exam, 'scribe line');
  const line = addLine(exam, t, { event: 'scribe_written', scribe: { status: 'waiting', student: null } });
  const al = alignScribeLine(exam.scribe.pending, t, { equiv: scribeEquiv });
  if (!al) { // the scribe is ahead of the student
    exam.scribe.waiting.push(line.id);
    log('Scribe line saved; waiting for the student to say it');
    changed();
    return;
  }
  exam.scribe.pending.splice(0, al.take);
  changed();
  await resolveScribe(line.id, al);
  await reportSkipped(al.skipped);
}

/**
 * Student sentences the scribe never wrote (skipped while matching). Logged in the report; when the recogniser was
 * confident, the student is asked whether to add the sentence ("You said 'X'. Not written. Add it?").
 */
async function reportSkipped(skipped) {
  for (const s of skipped || []) {
    const entry = { q: qLabel(exam, s.q ?? exam.q), line: 0, student: s.text, scribe: '', unsure: !(s.confidence >= 0.7), skipped: true,
      diffs: [{ said: s.text, written: '', choice: null }] };
    exam.scribeLog.push(entry);
    if (entry.unsure) { log(`Not written by the scribe (recognition unsure): "${s.text}"`); continue; }
    const r = await dict.ask(P.scribeMissing(s.text), 'destructive');
    entry.diffs[0].choice = r.answer === 'yes' ? 'student' : r.answer === 'no' ? 'scribe' : null;
    addHistory(exam, { line: 0, heard: s.text, suggestion: '', outcome: r.answer === 'yes' ? 'scribe_student_version' : r.answer === 'no' ? 'scribe_scribe_version' : 'scribe_unresolved' });
    if (r.answer === 'yes') {
      pushUndo(exam, 'scribe check');
      addLine(exam, s.text, { event: 'scribe_check_added', corrected: true, scribe: { status: 'resolved', student: s.text } });
      changed();
    }
    if (r.answer === 'cancel') break;
  }
}

function matchWaiting(lineId) {
  const f = findLine(exam, lineId);
  if (!f) return;
  const al = alignScribeLine(exam.scribe.pending, f.line.text, { equiv: scribeEquiv });
  if (!al) { exam.scribe.waiting.unshift(lineId); return; }
  exam.scribe.pending.splice(0, al.take);
  resolveScribe(lineId, al).then(() => reportSkipped(al.skipped));
}

/** Compare, then ask the student about each difference ("You said X. Written Y. Keep yours?"). Logged for the report. */
async function resolveScribe(lineId, al) {
  const f = findLine(exam, lineId);
  if (!f) return;
  const line = f.line;
  const cmp = al.cmp;
  const entry = { q: qLabel(exam, f.q), line: f.i + 1, student: al.student, scribe: line.text, similarity: Math.round(cmp.similarity * 100) / 100, unsure: cmp.unsure, diffs: [] };
  exam.scribeLog.push(entry);
  line.scribe = { status: 'match', student: al.student, confidence: al.confidence };
  lastScribe = { student: al.student, scribe: line.text, chunks: cmp.flagged ? cmp.chunks : [] };
  if (cmp.unsure) {
    line.scribe.status = 'unsure';
    addHistory(exam, { line: f.i + 1, heard: al.student, suggestion: line.text, outcome: 'scribe_recognition_unsure', confidence: al.confidence });
    log('Scribe check: recognition unsure, not compared');
    return changed();
  }
  if (!cmp.flagged) {
    addHistory(exam, { line: f.i + 1, heard: al.student, suggestion: line.text, outcome: 'scribe_match' });
    return changed();
  }
  line.scribe.status = 'pending';
  entry.diffs = cmp.chunks.map((c) => ({ said: c.said, written: c.written, choice: null }));
  log(`Scribe check: ${cmp.chunks.length} ${cmp.chunks.length === 1 ? 'difference' : 'differences'}`);
  changed();
  const choices = [];
  for (let k = 0; k < cmp.chunks.length; k++) {
    const c = cmp.chunks[k];
    const prompt = c.said && c.written ? P.scribeKeepYours(c.said, c.written) : c.said ? P.scribeMissing(c.said) : P.scribeExtra(c.written);
    const r = await dict.ask(prompt, 'destructive');
    choices[k] = r.answer === 'yes' ? 'student' : r.answer === 'no' ? 'scribe' : null;
    entry.diffs[k].choice = choices[k];
    addHistory(exam, { question: entry.q, line: entry.line, heard: c.said, suggestion: c.written,
      outcome: choices[k] === 'student' ? 'scribe_student_version' : choices[k] === 'scribe' ? 'scribe_scribe_version' : 'scribe_unresolved' });
    if (r.answer === 'cancel') break;
  }
  const now = findLine(exam, lineId);
  if (!now) return;
  if (choices.some((c) => c === 'student')) {
    pushUndo(exam, 'scribe check');
    now.line.text = applyChoices(cmp.ops, cmp.chunks, choices);
    now.line.corrected = true;
    lineEvent(now.line, 'replaced', 'scribe check: student version');
    entry.final = now.line.text;
    await say(P.scribeChanged());
  }
  now.line.scribe.status = choices.length === cmp.chunks.length && choices.every(Boolean) ? 'resolved' : 'pending';
  changed();
}

// ---------------- 4a. Review Room ----------------
const whyWords = (reason) => (reason.type === 'word' ? P.whyWord(reason.word) : reason.type === 'homophone' ? P.whyHomophone(reason.word)
  : reason.type === 'scribe' ? P.whyScribe() : P.whyUnclear());

/** Go through every line marked needs_check: "Keep, spell, or delete?". Returns 'none' | 'declined' | 'stopped' | 'done' | 'cancel'. */
async function reviewRoom({ fromSubmit = false } = {}) {
  closeModes();
  const queue = reviewQueue(exam);
  if (!queue.length) { if (!fromSubmit) await say(P.reviewNone()); return 'none'; }
  if (!fromSubmit) {
    const r = await dict.ask(P.reviewCount(queue.length), 'destructive');
    if (r.answer === 'cancel') return 'cancel';
    if (r.answer !== 'yes') { await say(P.cancelled()); return 'declined'; }
  }
  reviewing = true;
  try {
    for (let k = 0; k < queue.length; k++) {
      const f = findLine(exam, queue[k].id);
      const reason = f && checkReason(f.line);
      if (!reason) continue; // fixed in the meantime
      exam.q = f.q;
      exam.answers[f.q].cursor = f.i;
      changed();
      showReview(k + 1, queue.length, f.line, reason);
      if ((await say(P.reviewItem(qLabel(exam, f.q), f.line.text, whyWords(reason)))).cancelled && !dict.isAsking) { /* barge-in: still ask */ }
      const r = await dict.ask(P.reviewAsk(), 'review');
      const line = findLine(exam, queue[k].id);
      if (r.answer === 'stop') { await say(P.reviewStopped()); return 'stopped'; }
      if (r.answer === 'cancel') return 'cancel';
      if (!line || r.answer === 'next' || r.answer === 'no' || r.answer === 'timeout') continue;
      if (r.answer === 'keep' || r.answer === 'yes') {
        line.line.reviewed = true;
        lineEvent(line.line, 'confirmed', 'review room');
        addHistory(exam, { line: line.i + 1, heard: line.line.text, suggestion: '', outcome: 'reviewed_kept' });
        changed();
        continue;
      }
      if (r.answer === 'spell') {
        const word = reason.word;
        if (!word) { await say(P.reviewNoWord()); k--; continue; }
        const flag = (line.line.flags || []).find((x) => x.word === word);
        const ok = await dict.startSpelling({ lineId: line.line.id, word, suggestion: flag ? flag.suggestion : '' });
        const after = findLine(exam, queue[k].id);
        if (ok && after && after.line.homophone) after.line.homophone.status = 'resolved';
        changed();
        continue;
      }
      if (r.answer === 'delete') { await deleteLine(); continue; }
    }
    await say(P.reviewDone());
    return 'done';
  } finally {
    reviewing = false;
    $('review-panel').hidden = true;
    changed();
  }
}

function showReview(n, total, line, reason) {
  $('review-panel').hidden = false;
  $('review-progress').textContent = `${n} of ${total}`;
  $('review-line').textContent = line.text;
  $('review-why').textContent = whyWords(reason).en;
}

// ---------------- 5. formulas by voice ----------------
async function handleFormula(text, alts) {
  const cands = [text, ...(alts || []).map((a) => a && a.transcript)].filter(Boolean);
  const res = cands.map(parseFormula).find((r) => r.ok);
  if (!res) { log(`Not a formula: "${text}"`); return say(P.formulaNotRead()); }
  const q = exam.q;
  const r = await dict.ask(P.formulaConfirm(res.words), 'destructive');
  if (r.answer === 'yes') {
    exam.formulaMode = false;
    exam.q = q;
    pushUndo(exam, 'formula');
    const line = addLine(exam, res.formula, { formula: true, spoken: text, verified: 'voice', event: 'formula' });
    addHistory(exam, { line: answer(exam).cursor + 1, heard: text, suggestion: line.text, outcome: 'formula' });
    log(`Formula: "${text}" -> ${line.text}`);
    changed();
    return say(P.formulaSaved());
  }
  if (r.answer === 'cancel') { exam.formulaMode = false; return renderExam(); }
  return say(P.formulaRetry()); // no, or no answer: still in formula mode, she says it again
}

// ---------------- 7. rough work ----------------
async function readRough() {
  const lines = roughOf(exam);
  if (!lines.length) return say(P.roughEmpty());
  for (const l of lines) if ((await say(P.raw(l.text))).cancelled) return;
}

/** Scribe Check panel: unmatched student sentences, and the last comparison with differences highlighted for the scribe. */
function renderScribe() {
  const on = !!(exam && exam.mode === 'scribe');
  $('scribe-panel').hidden = !on;
  if (!on) return;
  const pend = exam.scribe.pending;
  $('scribe-student').innerHTML = pend.length
    ? pend.map((p) => `<li class="${p.confidence > 0 && p.confidence < 0.5 ? 'unsure' : ''}">${esc(p.text)}</li>`).join('')
    : '<li class="empty">Nothing waiting. The student\'s sentences appear here until the scribe writes them.</li>';
  const box = $('scribe-last');
  if (!lastScribe) { box.hidden = true; return; }
  box.hidden = false;
  if (!lastScribe.chunks.length) {
    box.innerHTML = `<b>Last line matches</b>: ${esc(lastScribe.scribe)}`;
    return;
  }
  const said = lastScribe.chunks.map((c) => c.said).filter(Boolean);
  const written = lastScribe.chunks.map((c) => c.written).filter(Boolean);
  const mark = (text, words) => words.reduce((h, w) => h.replace(esc(w), `<mark class="diff">${esc(w)}</mark>`), esc(text));
  box.innerHTML = `<div class="said"><b>Student said:</b> ${mark(lastScribe.student, said)}</div><div><b>Written:</b> ${mark(lastScribe.scribe, written)}</div>
    <div class="muted small">${lastScribe.chunks.map((c) => `<del>${esc(c.written || '—')}</del> → <ins>${esc(c.said || '—')}</ins>`).join(' · ')}</div>`;
}

// ---------------- rendering ----------------
function renderStatus() {
  const el = $('t-status');
  if (!el) return;
  let s = 'Listening';
  if (phase === 'finishing') s = 'Saving…';
  else if (paused) s = 'Paused';
  else if (Date.now() < commandArmedUntil) s = 'Command';
  else if (dict.isAsking) s = 'Waiting for yes-no';
  else if (dict.isSpelling) s = 'Spelling';
  else if (speaker.isSpeaking()) s = 'Speaking';
  else if (reviewing) s = 'Review';
  else if (exam && exam.formulaMode) s = 'Formula';
  else if (exam && exam.inRough) s = 'Rough work';
  else if (Date.now() < windowUntil) s = 'Command window';
  el.textContent = s;
  el.dataset.state = s.split(' ')[0].toLowerCase();
}

function lineHtml(line) {
  const text = line.text;
  const ranges = line.flags
    .filter((f) => f.status === 'pending' || f.status === 'kept')
    .map((f) => { const i = findWord(text, f.word); return i >= 0 ? [i, i + f.word.length, f.suggestion] : null; })
    .filter(Boolean)
    .sort((x, y) => x[0] - y[0]);
  let out = '';
  let pos = 0;
  for (const [s, e, sug] of ranges) {
    if (s < pos) continue;
    out += esc(text.slice(pos, s)) + `<mark title="Suggestion: ${esc(sug)}">${esc(text.slice(s, e))}</mark>`;
    pos = e;
  }
  return out + esc(text.slice(pos));
}

function renderExam() {
  if (!exam || !paper) return;
  const a = exam.answers[exam.q]; // the answer itself (rough work has its own panel)
  const q = paper.questions[exam.q];
  $('t-name').textContent = exam.name;
  const groups = questionGroups(paper);
  const ch = chosen();
  const mt = (x) => (exam.medium === 'ta' ? x.ta : x.en);
  $('t-q').textContent = `Question ${q.label}${q.marks != null ? ` · ${pl(q.marks, 'mark')}` : ''} · ${groups.length} questions`;
  // One tab per paper question; an either/or shows the part being answered ("34 (b)").
  $('tabs').innerHTML = groups.map((g) => {
    const done = g.slots.some((i) => exam.answers[i].lines.length > 0);
    const active = g.slots.includes(exam.q);
    const name = g.type === 'choice' && (active || ch[g.id]) ? slotOf(active ? exam.q : findSlot(paper, g.id, ch[g.id])).label : g.id;
    return `<span class="tab${active ? ' active' : ''}${done ? ' done' : ''}">${done ? '✓ ' : ''}Q${esc(name)}</span>`;
  }).join('');
  $('q-label').innerHTML = `Question ${esc(q.label)}${q.marks != null ? `<span class="q-meta">${pl(q.marks, 'mark')}</span>` : ''}${q.sectionTitle ? `<span class="q-meta">· ${esc(q.sectionTitle)}</span>` : ''}`;
  $('q-text').textContent = mt(q);
  const opts = $('q-options');
  if (q.type === 'mcq') {
    opts.innerHTML = q.options.map((o) => `<li class="${a.option === o.key ? 'chosen' : ''}"><b>(${esc(o.key)})</b>${esc(mt(o))}</li>`).join('');
  } else if (q.type === 'choice') {
    // both parts, with the one being answered highlighted
    opts.innerHTML = groups[groupOf(paper, exam.q)].slots.map((i) => {
      const s = slotOf(i);
      return `<li class="${i === exam.q && ch[s.id] ? 'chosen' : ch[s.id] ? 'dim' : ''}"><b>(${esc(s.part)})</b>${esc(mt(s))}</li>`;
    }).join('');
    $('q-text').textContent = ch[q.id] ? `Answering (${q.part})` : 'Answer either (a) or (b)';
  } else opts.innerHTML = '';
  opts.hidden = !opts.innerHTML;
  const pts = pointNumbers(a.lines);
  const lineLi = (l, i, cur, pp = pts) => `<li class="${i === cur ? 'current' : ''}${l.lowConf && !l.verified && !l.reviewed ? ' lowconf' : ''} status-${l.status || 'plain'}${l.formula ? ' formula' : ''}" title="${esc(l.status || '')}">`
    + `${l.paragraph ? '<span class="para-mark" title="New paragraph">¶</span>' : ''}${pp[i] ? `<span class="ptno">Point ${pp[i]}</span> ` : ''}${lineHtml(l)}</li>`;
  $('lines').innerHTML = a.lines.map((l, i) => lineLi(l, exam.inRough ? -1 : i, a.cursor)).join('')
    || '<li class="empty">Waiting for the student to speak. The answer will appear here.</li>';
  $('buffer').textContent = dict.bufferText ? `${dict.bufferText} …` : exam.formulaMode ? '(formula mode: say the formula)' : (a.nextPoint ? '(next line starts a new point)' : a.nextParagraph ? '(next line starts a new paragraph)' : '');
  // rough work: shown while it is on, or when this question has some
  const rough = a.rough || { lines: [], cursor: -1 };
  $('rough-panel').hidden = !exam.inRough && !rough.lines.length;
  $('rough-lines').innerHTML = rough.lines.map((l, i) => lineLi(l, exam.inRough ? i : -1, rough.cursor, [])).join('') || '<li class="empty">Rough work is on. What she says now is written here.</li>';
  renderScribe();
  const sp = $('spelling');
  sp.hidden = !dict.isSpelling;
  sp.textContent = dict.isSpelling ? `Spelling: ${dict.spellingLetters.toUpperCase().split('').join(' ') || '…'}` : '';
  renderStatus();
}

// ---------------- dev panel ----------------
function setupDev() {
  $('dev-panel').hidden = true; // shown once the exam starts, so it never covers the setup screen
  const conf = $('dev-conf');
  const showConf = () => { $('dev-conf-out').value = Number(conf.value) ? Number(conf.value).toFixed(2) : '0 (unknown)'; };
  conf.oninput = showConf;
  showConf();
  $('dev-text').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const isFinal = document.querySelector('input[name=dev-final]:checked').value === 'final';
    // "best guess | second guess | third guess" simulates the recogniser's alternatives
    let raw = $('dev-text').value.trim();
    if (raw.startsWith('!')) { raw = raw.slice(1); commandArmedUntil = Date.now() + 8000; } // "!read my answer" = Space held
    const guesses = raw.split('|').map((x) => x.trim()).filter(Boolean);
    handleResult({ transcript: guesses[0] || '', confidence: Number(conf.value), isFinal, alternatives: guesses.map((transcript) => ({ transcript, confidence: Number(conf.value) })) });
    if (isFinal) $('dev-text').value = '';
  });
  $('dev-download').onclick = downloadMishearings;
  // typed demo mode has no microphone, so there is nothing to wait for
  window.kalamDev = { get exam() { return exam; }, get heardLog() { return heardLog; }, get phase() { return phase; } };
}

boot().catch((e) => { console.error(e); banner(`Kalam failed to start: ${e.message}`); });
