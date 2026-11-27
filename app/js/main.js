// main.js — boot, screen switching, command execution and wiring.
import { createExam, answer, currentLine, findLine, pushUndo, undo, deleteCurrentLine, addHistory, unanswered, pointNumbers, pruneFlags } from './state.js';
import { createRecognizer, recognitionSupported, checkOnDevice, installOnDevice } from './recognizer.js';
import { createSpeaker } from './speaker.js';
import { createDictation } from './dictation.js';
import { buildIndex, findSpan, findWord } from './glossary.js';
import { createTimer, formatTime } from './timer.js';
import { saveExam, loadExam, clearExam } from './storage.js';
import { exportPdf, downloadHistory, pdfFileName, historyFileName } from './exporter.js';
import * as sounds from './sounds.js';
import { P } from './prompts.js';

const params = new URLSearchParams(location.search);
const DEV = params.get('dev') === '1';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let paper = null;
let glossaryIndex = [];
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

const speaker = createSpeaker({
  onSpoken: (text) => { $('live').textContent = text; log(`Kalam: ${text}`); },
  onStateChange: (speaking) => { if (!speaking) lastSpeechAt = Date.now(); renderStatus(); },
});
const say = (prompt) => speaker.speak(prompt[speaker.mode] ?? prompt.en);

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
  const [p, g] = await Promise.all([fetch('data/paper.json').then((r) => r.json()), fetch('data/glossary.json').then((r) => r.json())]);
  paper = p;
  glossaryIndex = buildIndex(g);
  const urlMin = parseInt(params.get('minutes'), 10);
  $('in-minutes').value = urlMin > 0 ? urlMin : paper.minutes;
  $('paper-info').textContent = `${paper.subject} · ${paper.questions.length} questions`;
  browserCheck();
  await speaker.ready();
  voiceCheck();
  recModeCheck();
  document.querySelectorAll('input[name=medium]').forEach((r) => r.addEventListener('change', () => { voiceCheck(); recModeCheck(); }));
  if (window.speechSynthesis) speechSynthesis.addEventListener('voiceschanged', voiceCheck);
  resumeCheck();
  $('btn-start').onclick = () => startExam();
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
  if (DEV) setupDev();
}

function browserCheck() {
  const ua = navigator.userAgent;
  const chrome = !!window.chrome && /Chrome\//.test(ua) && !/Edg\/|OPR\/|SamsungBrowser|YaBrowser/.test(ua) && !/Mobile|Android/.test(ua) && !navigator.brave;
  if (chrome && recognitionSupported() && window.speechSynthesis) return;
  const w = $('browser-warning');
  w.hidden = false;
  w.textContent = 'Kalam needs the latest desktop Google Chrome (it uses Chrome\'s built-in Web Speech API). This browser is not supported.'
    + (DEV ? ' Dev mode: you can still drive the flow with typed utterances.' : '');
  if (!DEV) $('btn-start').disabled = true;
}

function voiceCheck() {
  const v = speaker.voiceInfo();
  $('voice-check').innerHTML = `
    <li class="${v.tamil ? 'ok' : 'bad'}">Tamil voice (ta): ${v.tamil ? esc(v.tamil.name) : 'not installed'}</li>
    <li class="${v.enIN ? 'ok' : 'bad'}">Indian English voice (en-IN): ${v.enIN ? esc(v.enIN.name) : `not found${v.en ? ` — will use ${esc(v.en.name)}` : ''}`}</li>`;
  $('voice-warning').hidden = !(medium() === 'ta' && !v.tamil);
}

async function recModeCheck() {
  const m = medium();
  const el = $('rec-mode');
  if (!recognitionSupported()) { el.textContent = 'Speech recognition: not supported in this browser.'; return; }
  const st = await checkOnDevice(langsNeeded(m));
  el.textContent = {
    available: 'Recognition: on-device — audio stays on this computer.',
    downloadable: 'Recognition: on-device model can be downloaded at Start; otherwise the browser\'s online speech service is used (needs approval).',
  }[st] || 'Recognition: on-device not available — audio will go to the browser\'s online speech service (approval needed at Start).';
}

/** Decide on-device vs online recognition before any audio is captured. Never switches mid-exam. */
async function ensureRecMode(m) {
  if (!recognitionSupported()) return true;
  const langs = langsNeeded(m);
  const st = await checkOnDevice(langs);
  if (st === 'available') { recLocal = true; return true; }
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
    $('modal-text').textContent = `On-device recognition for ${name} is not available. Audio will be sent to the browser's online speech service. Approve to continue?`;
    const inst = $('btn-install');
    inst.hidden = st !== 'downloadable';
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
  $('btn-mictest').textContent = 'Mic & speaker check';
}

function resumeCheck() {
  const saved = loadExam();
  if (!saved) return;
  $('resume-box').hidden = false;
  $('resume-text').textContent = `Resume previous exam for ${saved.name}? (${formatTime(saved.remainingSec)} left, last saved ${new Date(saved.savedAt).toLocaleTimeString()})`;
  $('btn-resume-yes').onclick = () => startExam(saved);
  $('btn-resume-no').onclick = () => { clearExam(); $('resume-box').hidden = true; };
}

function requestFs() {
  if (!document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
}
function exitFs() { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }

// ---------------- exam lifecycle ----------------
async function startExam(resumed = null) {
  sounds.unlockAudio(); // this click is the user gesture that unlocks audio and mic
  stopMicTest();
  requestFs();
  const m = resumed ? resumed.medium : medium();
  if (!(await ensureRecMode(m))) { exitFs(); return; }
  const minutes = Math.min(180, Math.max(1, parseInt($('in-minutes').value, 10) || paper.minutes));
  exam = resumed || createExam({ name: $('in-name').value.trim() || 'Student', medium: m, minutes, paper });
  speaker.configure(m);
  phase = 'exam';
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
    onError: (e, n) => log(`Mic error: ${e} (${n})`),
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
    ? P.welcomeBack(exam.name, exam.q + 1, Math.ceil(exam.remainingSec / 60))
    : P.welcome(exam.name, paper.short || paper.subject, paper.questions.length, exam.minutes));
}

function save() { if (exam && !exam.submitted && phase === 'exam') saveExam(exam); }
function changed() { save(); renderExam(); }

function handleResult(r) {
  if (phase !== 'exam' || paused) return;
  micReady = true;
  const text = r.transcript || '';
  if (speaker.recentlySpoke()) {
    if (speaker.isEcho(text)) { if (r.isFinal && text) log(`Ignored echo: "${text}"`); return; }
    if (speaker.isSpeaking() && (r.isFinal || text.split(/\s+/).length >= 2)) { speaker.stop(); log('Barge-in: stopped speaking'); }
  }
  if (!r.isFinal) { interim = text; dict.onInterim(); $('interim').textContent = interim; return; }
  interim = '';
  $('interim').textContent = '';
  if ($('alert-banner').dataset.kind === 'mic') { banner(''); $('alert-banner').dataset.kind = ''; }
  lastSpeechAt = Date.now();
  askedStillWriting = false;
  dict.onFinal(text, r.confidence || 0);
}

function micFailure(err) {
  exam.incidents.push({ time: new Date().toISOString(), type: `microphone failure: ${err}` });
  log(`Mic failure: ${err}`);
  banner(`Microphone / recognition failure (${err}). Check the mic and network. Text is autosaved.`);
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
  saveExam(exam);
  renderStatus();
  log(`Exam ended (${reason})`);
  if (reason === 'time') await say(P.timeUp());
  await exportPdf(exam, paper);
  downloadHistory(exam);
  exam.submitted = true;
  clearExam();
  finishedExam = exam;
  await say(P.submitted());
  phase = 'done';
  exitFs();
  banner('');
  $('done-text').textContent = `Answer script for ${exam.name}: ${pdfFileName(exam)}. Verification history: ${historyFileName(exam)}.`;
  show('screen-done');
}

// ---------------- commands ----------------
const qText = (q) => ({ ta: q.ta, roman: q.roman || q.en, en: q.en });
const readQuestion = () => say(P.question(exam.q + 1, qText(paper.questions[exam.q])));

function goQuestion(i) {
  if (i < 0 || i >= paper.questions.length || Number.isNaN(i)) return say(P.noSuchQ());
  exam.q = i;
  changed();
  return readQuestion();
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

async function readAll() {
  for (let q = 0; q < paper.questions.length; q++) {
    const r = await say(P.questionHeader(q + 1));
    if (r.cancelled) return;
    if (!exam.answers[q].lines.length) { if ((await say(P.answerEmpty(q + 1))).cancelled) return; continue; }
    if (!(await readLines(q, allIdx(q), true))) return;
  }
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
  const span = findSpan(l.text, x);
  if (!span) return say(P.replaceNotFound(x));
  const r = await dict.ask(P.replaceConfirm(span.matched, y), 'destructive');
  if (r.answer !== 'yes') return r.answer === 'cancel' ? null : say(P.cancelled());
  const f = findLine(exam, l.id);
  const s2 = f && findSpan(f.line.text, x);
  if (!s2) return say(P.replaceNotFound(x));
  pushUndo(exam, 'replace');
  f.line.text = f.line.text.slice(0, s2.start) + y + f.line.text.slice(s2.end);
  pruneFlags(f.line);
  addHistory(exam, { line: f.i + 1, heard: s2.matched, suggestion: y, outcome: 'replaced' });
  changed();
  return say(P.raw(f.line.text));
}

async function submit() {
  const empty = unanswered(exam);
  const total = paper.questions.length;
  const r = await dict.ask(P.submitSummary(total - empty.length, total, empty), 'destructive');
  if (r.answer === 'yes') return finishExam('submit');
  if (r.answer !== 'cancel') return say(P.continueExam());
}

async function unknown(raw) {
  sounds.errorBeep();
  await say(P.notUnderstood());
  const r = await dict.ask(P.shouldWrite(), 'destructive');
  if (r.answer === 'yes') dict.writeVerbatim(raw, 0); // e.g. writing about Dr. A.P.J. Abdul Kalam
}

function spellCommand() {
  const l = currentLine(exam);
  const flag = l && l.flags.find((f) => f.status === 'pending' || f.status === 'kept');
  return dict.startSpelling(flag ? { lineId: l.id, word: flag.word, suggestion: flag.suggestion } : {});
}

async function runCommand(cmd, raw) {
  if (phase !== 'exam') return;
  exam.commandsUsed++;
  log(`Command: ${cmd.intent}${cmd.n ? ` ${cmd.n}` : ''}${cmd.x ? ` "${cmd.x}" → "${cmd.y}"` : ''}`);
  if (cmd.intent !== 'UNKNOWN') sounds.beep();
  if (cmd.intent === 'STOP') return stopReading();
  lastRead = null;
  if (speaker.isSpeaking()) speaker.stop();
  const a = answer(exam);
  switch (cmd.intent) {
    case 'READ_QUESTION': return goQuestion(cmd.n - 1);
    case 'REPEAT': return readQuestion();
    case 'SLOWER': speaker.setRate(0.7); return say(P.rateSlow());
    case 'FASTER': speaker.setRate(1.0); return say(P.rateFast());
    case 'READ_LINE': return currentLine(exam) ? readLines(exam.q, [a.cursor], false) : say(P.noLine());
    case 'DELETE_LINE': return deleteLine();
    case 'REPLACE': return replace(cmd.x, cmd.y);
    case 'NEW_POINT': pushUndo(exam, 'new point'); a.nextPoint = true; changed(); return say(P.newPoint());
    case 'UNDO': {
      const label = undo(exam);
      if (!label) return say(P.nothingToUndo());
      log(`Undo: ${label}`);
      changed();
      return say(P.undone());
    }
    case 'NEXT_Q': return exam.q >= paper.questions.length - 1 ? say(P.lastQ()) : goQuestion(exam.q + 1);
    case 'PREV_Q': return exam.q <= 0 ? say(P.firstQ()) : goQuestion(exam.q - 1);
    case 'TIME_LEFT': return say(P.timeLeft(Math.max(1, Math.ceil(timer.remaining / 60))));
    case 'PENDING': { const e = unanswered(exam); return say(e.length ? P.pending(e) : P.allAnswered()); }
    case 'READ_ANSWER': return a.lines.length ? readLines(exam.q, allIdx(exam.q), true) : say(P.noLine());
    case 'READ_ALL': return readAll();
    case 'SPELL': return spellCommand();
    case 'SPELL_END': return say(P.notSpelling());
    case 'HELP': return say(P.help());
    case 'SUBMIT': return submit();
    default: return unknown(raw);
  }
}

// ---------------- rendering ----------------
function renderStatus() {
  const el = $('t-status');
  if (!el) return;
  let s = 'Listening';
  if (phase === 'finishing') s = 'Saving…';
  else if (paused) s = 'Paused';
  else if (dict.isAsking) s = 'Waiting for yes-no';
  else if (dict.isSpelling) s = 'Spelling';
  else if (speaker.isSpeaking()) s = 'Speaking';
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
  const a = answer(exam);
  const q = paper.questions[exam.q];
  $('t-name').textContent = exam.name;
  $('t-q').textContent = `Q${exam.q + 1} / ${paper.questions.length}`;
  $('tabs').innerHTML = paper.questions.map((_, i) => {
    const done = exam.answers[i].lines.length > 0;
    return `<span class="tab${i === exam.q ? ' active' : ''}${done ? ' done' : ''}">${done ? '✓' : '○'} Q${i + 1}</span>`;
  }).join('');
  $('q-label').textContent = `Question ${exam.q + 1}`;
  $('q-text').textContent = exam.medium === 'ta' ? q.ta : q.en;
  const pts = pointNumbers(a.lines);
  $('lines').innerHTML = a.lines.map((l, i) => `<li class="${i === a.cursor ? 'current' : ''}${l.lowConf ? ' lowconf' : ''}">`
    + `${pts[i] ? `<span class="ptno">Point ${pts[i]}</span> ` : ''}${lineHtml(l)}</li>`).join('')
    || '<li class="empty">No answer yet.</li>';
  $('buffer').textContent = dict.bufferText ? `${dict.bufferText} …` : (a.nextPoint ? '(next line starts a new point)' : '');
  const sp = $('spelling');
  sp.hidden = !dict.isSpelling;
  sp.textContent = dict.isSpelling ? `Spelling: ${dict.spellingLetters.toUpperCase().split('').join(' ') || '…'}` : '';
  renderStatus();
}

// ---------------- dev panel ----------------
function setupDev() {
  $('dev-panel').hidden = false;
  const conf = $('dev-conf');
  const showConf = () => { $('dev-conf-out').value = Number(conf.value) ? Number(conf.value).toFixed(2) : '0 (unknown)'; };
  conf.oninput = showConf;
  showConf();
  $('dev-text').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const isFinal = document.querySelector('input[name=dev-final]:checked').value === 'final';
    handleResult({ transcript: $('dev-text').value.trim(), confidence: Number(conf.value), isFinal });
    if (isFinal) $('dev-text').value = '';
  });
}

boot().catch((e) => { console.error(e); banner(`Kalam failed to start: ${e.message}`); });
