// Small input-validation helpers shared by the routes.
// Each `check*` helper returns { ok: true, value } or { ok: false, error } so routes can
// answer 400 with a clear message instead of letting bad input reach the database or the AI.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);

// Real calendar date in YYYY-MM-DD form (rejects 2025-02-31, 2025-13-01, ...)
export function isDateString(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export const today = () => new Date().toISOString().split('T')[0];

// The user's local calendar day. The client sends it as YYYY-MM-DD because the
// server's UTC "today" is wrong for users ahead of UTC (e.g. IST between 00:00 and 05:30).
// Accepted only within one day of the server's UTC date; otherwise falls back to UTC today.
export function userDay(v) {
  if (!isDateString(v)) return today();
  const diff = Math.abs(new Date(`${v}T00:00:00Z`) - new Date(`${today()}T00:00:00Z`));
  return diff <= 86400000 ? v : today();
}

// Optional string: undefined/null/'' -> null; must be a string of at most `max` chars.
export function checkOptionalText(v, field, max) {
  if (v === undefined || v === null) return { ok: true, value: null };
  if (typeof v !== 'string') return { ok: false, error: `${field} must be a string` };
  const s = v.trim();
  if (s.length > max) return { ok: false, error: `${field} must be at most ${max} characters` };
  return { ok: true, value: s || null };
}

// Required non-empty string of at most `max` chars.
export function checkRequiredText(v, field, max) {
  if (typeof v !== 'string' || !v.trim()) return { ok: false, error: `${field} is required` };
  const s = v.trim();
  if (s.length > max) return { ok: false, error: `${field} must be at most ${max} characters` };
  return { ok: true, value: s };
}

export function checkInt(v, field, min, max) {
  if (!Number.isInteger(v) || v < min || v > max) {
    return { ok: false, error: `${field} must be a whole number from ${min} to ${max}` };
  }
  return { ok: true, value: v };
}

export function checkEnum(v, field, allowed) {
  if (!allowed.includes(v)) return { ok: false, error: `${field} must be one of: ${allowed.join(', ')}` };
  return { ok: true, value: v };
}

// Array of short strings (e.g. symptoms, tags)
export function checkStringArray(v, field, { maxItems, maxLen, allowed } = {}) {
  if (!Array.isArray(v)) return { ok: false, error: `${field} must be an array of strings` };
  if (v.length > maxItems) return { ok: false, error: `${field} can have at most ${maxItems} items` };
  if (!v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= maxLen)) {
    return { ok: false, error: `${field} must be an array of strings` };
  }
  if (allowed && !v.every((x) => allowed.includes(x))) {
    return { ok: false, error: `${field} may only contain: ${allowed.join(', ')}` };
  }
  return { ok: true, value: [...new Set(v)] };
}

// Runs checks in order; returns the first error message, or null.
export function firstError(...checks) {
  const bad = checks.find((c) => !c.ok);
  return bad ? bad.error : null;
}

// For text that is only used as AI prompt context: never reject, just make it a bounded string.
export const clip = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

// Finite number or null (AI prompt context such as hormone values)
export const numOrNull = (v) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

export const RISK_LEVELS = ['none', 'at_risk', 'pcos_positive'];
// Risk level from the client, used only as prompt context: unknown values become 'unknown'
export const riskLevelOrUnknown = (v) => (RISK_LEVELS.includes(v) ? v : 'unknown');

// Magic-byte sniffing so a renamed .exe can't be stored as a "PDF"
export function sniffFileType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return null;
  if (buf.subarray(0, 1024).includes(Buffer.from('%PDF-'))) return 'application/pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
