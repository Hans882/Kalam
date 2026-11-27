// storage.js — autosave / resume via localStorage. Only text is stored, never audio.
const KEY = 'kalam.exam.v1';

export function saveExam(exam) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...exam, savedAt: Date.now() })); } catch (e) { console.warn('Autosave failed', e); }
}

export function loadExam() {
  try {
    const raw = localStorage.getItem(KEY);
    const exam = raw ? JSON.parse(raw) : null;
    return exam && exam.version === 1 && !exam.submitted ? exam : null;
  } catch {
    return null;
  }
}

export function clearExam() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
