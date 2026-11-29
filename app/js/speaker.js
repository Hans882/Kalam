// speaker.js — speechSynthesis wrapper: voice choice, queue, rate, romanised fallback, echo detection.
import { normalize } from './commands.js';
import { similarity } from './glossary.js';

// Tamil script -> rough Latin, used only for *speaking* through a non-Tamil voice
// (and for echo comparison). Never applied to the written answer.
const V = { 'அ': 'a', 'ஆ': 'aa', 'இ': 'i', 'ஈ': 'ee', 'உ': 'u', 'ஊ': 'oo', 'எ': 'e', 'ஏ': 'ae', 'ஐ': 'ai', 'ஒ': 'o', 'ஓ': 'o', 'ஔ': 'au', 'ஃ': 'h' };
const C = { 'க': 'k', 'ங': 'ng', 'ச': 's', 'ஞ': 'ny', 'ட': 'd', 'ண': 'n', 'த': 'th', 'ந': 'n', 'ப': 'p', 'ம': 'm', 'ய': 'y', 'ர': 'r',
  'ல': 'l', 'வ': 'v', 'ழ': 'zh', 'ள': 'l', 'ற': 'r', 'ன': 'n', 'ஜ': 'j', 'ஷ': 'sh', 'ஸ': 's', 'ஹ': 'h' };
const S = { 'ா': 'aa', 'ி': 'i', 'ீ': 'ee', 'ு': 'u', 'ூ': 'oo', 'ெ': 'e', 'ே': 'ae', 'ை': 'ai', 'ொ': 'o', 'ோ': 'o', 'ௌ': 'au', '்': '' };

export function transliterate(text) {
  let out = '';
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (C[ch]) {
      const next = s[i + 1];
      if (next in S) { out += C[ch] + S[next]; i++; } else out += `${C[ch]}a`;
    } else if (V[ch]) out += V[ch];
    else if (!(ch in S)) out += ch;
  }
  return out;
}
const hasTamil = (s) => /[஀-௿]/.test(s);
const langOf = (v) => (v.lang || '').replace('_', '-');

export function createSpeaker({ onSpoken = () => {}, onStateChange = () => {} } = {}) {
  const synth = window.speechSynthesis;
  let voice = null;
  let mode = 'en'; // 'ta' | 'roman' | 'en'
  let rate = 0.9;
  let queue = [];
  let current = null;
  let last = { spoken: '', endAt: 0 };

  const voices = () => (synth ? synth.getVoices() : []);

  /** Resolve once voices are loaded (or after a short timeout). */
  function ready() {
    return new Promise((resolve) => {
      if (!synth) return resolve([]);
      if (voices().length) return resolve(voices());
      const done = () => resolve(voices());
      synth.addEventListener('voiceschanged', done, { once: true });
      setTimeout(done, 1500);
    });
  }

  function voiceInfo() {
    const vs = voices();
    return {
      tamil: vs.find((v) => langOf(v).toLowerCase().startsWith('ta')) || null,
      enIN: vs.find((v) => langOf(v) === 'en-IN') || null,
      en: vs.find((v) => langOf(v).startsWith('en')) || null,
    };
  }

  /** Pick a voice for the exam medium. Returns the speaking mode. */
  function configure(medium) {
    const v = voiceInfo();
    if (medium === 'ta' && v.tamil) { voice = v.tamil; mode = 'ta'; } else {
      voice = v.enIN || v.en || null;
      mode = medium === 'ta' ? 'roman' : 'en';
    }
    return mode;
  }

  const prepare = (text) => (mode !== 'ta' && hasTamil(text) ? transliterate(text) : text);

  function speak(text) {
    return new Promise((resolve) => {
      queue.push({ text: String(text), resolve });
      if (!current) next();
    });
  }

  function finish(item, cancelled) {
    if (current !== item) return;
    clearTimeout(item.watchdog);
    last = { spoken: item.spoken, endAt: Date.now() };
    current = null;
    item.resolve({ cancelled });
    next();
  }

  function next() {
    const item = queue.shift();
    if (!item) { onStateChange(false); return; }
    current = item;
    item.spoken = prepare(item.text);
    onSpoken(item.text);
    onStateChange(true);
    if (!synth) { setTimeout(() => finish(item, false), 300); return; }
    const u = new SpeechSynthesisUtterance(item.spoken);
    if (voice) { u.voice = voice; u.lang = langOf(voice); } else u.lang = mode === 'en' ? 'en-IN' : 'ta-IN';
    u.rate = rate;
    u.onend = () => finish(item, false);
    u.onerror = (e) => finish(item, e.error === 'interrupted' || e.error === 'canceled');
    // Chrome occasionally never fires onend; don't let the flow hang.
    item.watchdog = setTimeout(() => finish(item, false), 4000 + (item.spoken.length * 110) / rate);
    synth.speak(u);
  }

  /** Stop immediately and drop the queue. Pending promises resolve with { cancelled: true }. */
  function stop() {
    const items = [current, ...queue].filter(Boolean);
    queue = [];
    current = null;
    items.forEach((it) => { clearTimeout(it.watchdog); it.resolve({ cancelled: true }); });
    if (synth) synth.cancel();
    if (items.length) last = { spoken: items[0].spoken || '', endAt: Date.now() };
    onStateChange(false);
  }

  /** Is this transcript probably our own voice coming back through the mic? */
  function isEcho(transcript) {
    const recent = Date.now() - last.endAt < 900;
    const ref = current ? current.spoken : recent ? last.spoken : '';
    if (!ref) return false;
    const a = normalize(transliterate(transcript)).split(' ').filter(Boolean);
    if (!a.length) return true;
    // Short answers ("yes") right after a prompt ends are the student, not echo.
    if (!current && a.length <= 2) return false;
    const b = normalize(transliterate(ref)).split(' ');
    const hit = a.filter((w) => b.some((x) => x === w || (w.length > 3 && similarity(w, x) >= 0.75))).length;
    return hit / a.length > 0.6;
  }

  return {
    ready, voiceInfo, configure, speak, stop, isEcho,
    get mode() { return mode; },
    get voiceName() { return voice ? `${voice.name} (${langOf(voice)})` : 'browser default'; },
    isSpeaking: () => !!current,
    recentlySpoke: () => !!current || Date.now() - last.endAt < 900,
    setRate: (r) => { rate = r; },
    get rate() { return rate; },
  };
}
