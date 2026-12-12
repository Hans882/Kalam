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

export function createSpeaker({ onSpoken = () => {}, onStateChange = () => {}, onVoiceFallback = () => {} } = {}) {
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

  const L = (v) => langOf(v).toLowerCase();
  /**
   * Voices that can speak English (and romanised Tamil), best first: Indian English, then Hindi voices
   * (they read English text with an Indian accent), then any other English voice.
   */
  function englishVoices() {
    const vs = voices();
    return [...vs.filter((v) => L(v) === 'en-in'), ...vs.filter((v) => L(v) === 'hi-in'), ...vs.filter((v) => L(v).startsWith('en') && L(v) !== 'en-in')];
  }
  let preferredURI = null; // the invigilator's choice on the setup screen ('' or null = automatic)
  const preferred = () => (preferredURI ? voices().find((v) => v.voiceURI === preferredURI) || null : null);

  function voiceInfo() {
    const vs = voices();
    return {
      tamil: vs.find((v) => L(v).startsWith('ta')) || null,
      enIN: vs.find((v) => L(v) === 'en-in') || null,
      hindi: vs.find((v) => L(v) === 'hi-in') || null,
      en: vs.find((v) => L(v).startsWith('en')) || null,
      english: englishVoices()[0] || null, // what English and romanised Tamil will use automatically
      english_all: englishVoices(),
    };
  }

  /** Pick a voice for the exam medium. Returns the speaking mode. */
  function configure(medium) {
    const v = voiceInfo();
    const pick = preferred();
    if (medium === 'ta' && v.tamil && !(pick && !L(pick).startsWith('ta'))) { voice = pick && L(pick).startsWith('ta') ? pick : v.tamil; mode = 'ta'; } else {
      voice = (pick && !L(pick).startsWith('ta') ? pick : null) || v.english || null;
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
    // An online voice (Google's Chrome voices) fails without internet: it ends or errors without ever starting.
    // Then switch to a voice installed on this computer and say the same thing again, so Kalam is never silent.
    let started = false;
    u.onstart = () => { started = true; };
    const offlineFail = () => !started && voice && voice.localService === false && !item.retried;
    u.onend = () => (offlineFail() ? retryLocal(item) : finish(item, false));
    u.onerror = (e) => {
      if (e.error === 'interrupted' || e.error === 'canceled') return finish(item, true);
      return offlineFail() ? retryLocal(item) : finish(item, false);
    };
    // Chrome occasionally never fires onend; don't let the flow hang.
    item.watchdog = setTimeout(() => finish(item, false), 4000 + (item.spoken.length * 110) / rate);
    synth.speak(u);
  }

  /** The current voice is online and failed: use the best installed voice from now on, and repeat this item. */
  function retryLocal(item) {
    if (current !== item) return;
    clearTimeout(item.watchdog);
    item.retried = true;
    const vs = voices();
    const local = (mode === 'ta' ? vs.find((v) => v.localService && L(v).startsWith('ta')) : null)
      || englishVoices().find((v) => v.localService) || vs.find((v) => v.localService) || null;
    const from = voice ? voice.name : 'default';
    voice = local;
    onVoiceFallback(from, local ? local.name : 'browser default');
    current = null;
    queue.unshift(item);
    next();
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
    /** Voices for the setup-screen choice: Indian English, Hindi and Tamil first, then other English. */
    listVoices: () => {
      const vs = voices();
      const tag = (v) => (L(v) === 'en-in' ? 'Indian English' : L(v) === 'hi-in' ? 'Hindi (reads English with an Indian accent)' : L(v).startsWith('ta') ? 'Tamil' : 'English');
      return [...vs.filter((v) => L(v) === 'en-in'), ...vs.filter((v) => L(v) === 'hi-in'), ...vs.filter((v) => L(v).startsWith('ta')),
        ...vs.filter((v) => L(v).startsWith('en') && L(v) !== 'en-in')].map((v) => ({ uri: v.voiceURI, name: v.name, lang: langOf(v), kind: tag(v), local: v.localService !== false }));
    },
    setPreferredVoice: (uri) => { preferredURI = uri || null; },
    get mode() { return mode; },
    get voiceName() { return voice ? `${voice.name} (${langOf(voice)})` : 'browser default'; },
    isSpeaking: () => !!current,
    recentlySpoke: () => !!current || Date.now() - last.endAt < 900,
    setRate: (r) => { rate = r; },
    get rate() { return rate; },
  };
}
