// fingerprint.js — tamper-evident fingerprint of a submitted answer script. Pure functions (no DOM).
// The answers are written as canonical JSON (keys sorted, no extra whitespace) and hashed with SHA-256 using the
// browser's Web Crypto (crypto.subtle; works on localhost and HTTPS, and in Node 18+). Any change to any answer
// line, option or chosen part gives a different hash, so a printed short code can later prove the file is unchanged.

/** JSON with object keys sorted at every level and no whitespace. undefined values are left out, like JSON.stringify. */
export function canonicalJSON(v) {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : canonicalJSON(x))).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJSON(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

/** SHA-256 of a string (UTF-8), as lowercase hex. */
export async function sha256Hex(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** First 8 hex characters, upper case, as "4F2A-91C7". */
export const shortCode = (hex) => `${hex.slice(0, 4)}-${hex.slice(4, 8)}`.toUpperCase();

/** A typed or handwritten code, cleaned: "4f2a 91c7" -> "4F2A91C7". */
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^0-9A-F]/g, '');

/**
 * What the fingerprint covers: the paper, the student, the medium, start and end time, and for every answer slot in
 * paper order its number, part, chosen part, counted part, MCQ option, answer lines and rough work.
 */
export function buildResult(exam, paper) {
  const chosen = exam.chosen || {};
  const counted = exam.counted || {};
  return {
    paper: { title: paper.title || '', board: paper.board || '', subject: paper.subject || exam.subject || '' },
    student: exam.name,
    medium: exam.medium,
    startedAt: new Date(exam.startedAt).toISOString(),
    endedAt: new Date(exam.endedAt || Date.now()).toISOString(),
    questions: paper.questions.map((q, i) => {
      const a = exam.answers[i] || { lines: [] };
      return {
        id: String(q.id ?? i + 1),
        part: q.part || null,
        chosen: chosen[q.id] || null,
        counted: counted[q.id] || null,
        option: a.option || null,
        lines: a.lines.map((l) => l.text),
        rough: ((a.rough && a.rough.lines) || []).map((l) => l.text),
      };
    }),
  };
}

/** { sha256, short } for a result object. */
export async function fingerprint(result) {
  const sha256 = await sha256Hex(canonicalJSON(result));
  return { sha256, short: shortCode(sha256) };
}

/**
 * Check a verification-history JSON (as downloaded at submit). Recomputes the hash from the stored answers.
 * Returns { ok, reason, computed: {sha256, short}, stored: {sha256, short} }.
 */
export async function verifyRecord(record) {
  if (!record || typeof record !== 'object') return { ok: false, reason: 'Not a Kalam verification file.' };
  const stored = record.fingerprint;
  if (!record.result || !stored || !stored.sha256) return { ok: false, reason: 'This file has no fingerprint (made before fingerprints were added, or not a Kalam file).' };
  const computed = await fingerprint(record.result);
  const ok = computed.sha256 === String(stored.sha256).toLowerCase();
  return { ok, reason: ok ? 'Matches' : 'Changed: this file does not match its fingerprint', computed, stored };
}

/** Does a handwritten code match the computed one? Spaces, dashes and case are ignored. */
export const codeMatches = (typed, short) => cleanCode(typed).length === 8 && cleanCode(typed) === cleanCode(short);
