// recognizer.js — SpeechRecognition wrapper: auto-restart, error handling, on-device mode.
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

export const recognitionSupported = () => !!SR;

/**
 * Check on-device recognition for every language in `langs`.
 * Returns 'available' | 'downloadable' | 'unavailable' | 'unsupported'.
 */
export async function checkOnDevice(langs) {
  if (!SR || typeof SR.available !== 'function' || !('processLocally' in SR.prototype)) return 'unsupported';
  try {
    return await SR.available({ langs, processLocally: true });
  } catch {
    return 'unsupported';
  }
}

export async function installOnDevice(langs) {
  if (!SR || typeof SR.install !== 'function') return false;
  try { return await SR.install({ langs, processLocally: true }); } catch { return false; }
}

const BENIGN = ['no-speech', 'aborted'];

export function createRecognizer({ lang, local = false, onResult, onFailure = () => {}, onError = () => {} }) {
  let rec = null;
  let running = false;
  let paused = false;
  let failures = 0;
  let currentLang = lang;
  let restartTimer = null;

  function build() {
    rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5; // Kalam tries every alternative when looking for a command
    rec.lang = currentLang;
    if (local) rec.processLocally = true;
    rec.onresult = (e) => {
      failures = 0;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const alternatives = Array.from(r).map((a) => ({ transcript: a.transcript, confidence: a.confidence }));
        onResult({ transcript: (alternatives[0]?.transcript || '').trim(), confidence: alternatives[0]?.confidence || 0, isFinal: r.isFinal, alternatives });
      }
    };
    rec.onerror = (e) => {
      if (BENIGN.includes(e.error)) return;
      failures++;
      onError(e.error, failures);
      if (failures === 2) onFailure(e.error);
    };
    rec.onend = () => {
      if (!running || paused) return;
      clearTimeout(restartTimer);
      restartTimer = setTimeout(startNow, failures ? 1000 : 150);
    };
  }

  function startNow() {
    if (!running || paused) return;
    rec.lang = currentLang;
    try { rec.start(); } catch { /* already started */ }
  }

  return {
    start() { if (!SR) return; if (!rec) build(); running = true; paused = false; startNow(); },
    stop() { running = false; clearTimeout(restartTimer); try { rec && rec.abort(); } catch { /* ignore */ } },
    pause() { paused = true; clearTimeout(restartTimer); try { rec && rec.abort(); } catch { /* ignore */ } },
    resume() { if (!running) return; paused = false; startNow(); },
    /** Switch language (spelling mode). Restarts via onend. */
    setLang(l) {
      if (l === currentLang) return;
      currentLang = l;
      if (rec && running && !paused) { try { rec.abort(); } catch { /* ignore */ } }
    },
    get lang() { return currentLang; },
  };
}
