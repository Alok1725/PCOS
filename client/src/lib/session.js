// Session helpers shared by the API client, AuthContext and the sign-in pages.
import { supabase } from './supabase';

export const SESSION_ENDED_EVENT = 'cyclesync:session-ended';
export const API_STATUS_EVENT = 'cyclesync:api-status';
// Written by the tab that logs out on purpose, so other tabs can say why they were signed out.
export const SIGNED_OUT_MARKER = 'cyclesync-signed-out-at';
const NEXT_KEY = 'cyclesync-auth-next';

// Pages a signed-out visitor may see. Everything else needs a session.
export const PUBLIC_PATHS = ['/', '/login', '/signup', '/forgot-password', '/reset-password', '/auth/callback'];
const AUTH_PATHS = ['/login', '/signup', '/forgot-password', '/reset-password', '/auth/callback'];

export const isPublicPath = (pathname) => PUBLIC_PATHS.includes(pathname);

// Only same-site, in-app paths are allowed as a post-login destination.
export function safeNext(raw) {
  if (typeof raw !== 'string' || raw.length > 512) return null;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return null;
  const pathname = raw.split(/[?#]/)[0];
  if (AUTH_PATHS.includes(pathname) || pathname === '/') return null;
  return raw;
}

export function loginUrl({ reason, next } = {}) {
  const params = new URLSearchParams();
  if (reason) params.set('reason', reason);
  const safe = safeNext(next);
  if (safe) params.set('next', safe);
  const qs = params.toString();
  return qs ? `/login?${qs}` : '/login';
}

// Remember where to go after an OAuth round trip (the provider drops our query string).
export function rememberNext(next) {
  try {
    const safe = safeNext(next);
    if (safe) sessionStorage.setItem(NEXT_KEY, safe);
    else sessionStorage.removeItem(NEXT_KEY);
  } catch { /* storage may be blocked */ }
}
export function takeRememberedNext() {
  try {
    const v = sessionStorage.getItem(NEXT_KEY);
    sessionStorage.removeItem(NEXT_KEY);
    return safeNext(v);
  } catch { return null; }
}

// Local cache keys that hold one person's data. The theme and the per-user
// "tour finished" flag stay, since they're preferences, not health data.
const USER_KEY_PATTERNS = [
  /^cyclesync_reminders_read_/,
  /^cyclesync-daily-quote$/,
  /^pcos-/,
  /^cyclesync-chat/,
  /^cyclesync-notif/,
];

export function clearLocalAuth() {
  const key = supabase.auth?.storageKey;
  try {
    if (key) {
      localStorage.removeItem(key);
      localStorage.removeItem(`${key}-code-verifier`);
      localStorage.removeItem(`${key}-user`);
    }
    for (const k of Object.keys(localStorage)) {
      if (/^sb-.*-auth-token(-code-verifier|-user)?$/.test(k)) localStorage.removeItem(k);
    }
  } catch { /* storage may be blocked */ }
}

export function clearUserData() {
  clearLocalAuth();
  try {
    for (const k of Object.keys(localStorage)) {
      if (USER_KEY_PATTERNS.some((re) => re.test(k))) localStorage.removeItem(k);
    }
  } catch { /* ignore */ }
  try { sessionStorage.clear(); } catch { /* ignore */ }
}

// Called by the API client when the server rejects the session and a refresh can't fix it.
let ended = false;
export function signalSessionEnded(reason = 'session_expired') {
  if (ended) return;
  ended = true;
  window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: { reason } }));
}
export const isSessionEnded = () => ended;
export function resetSessionEnded() { ended = false; }

export function reportApiStatus(detail) {
  window.dispatchEvent(new CustomEvent(API_STATUS_EVENT, { detail }));
}

function withTimeout(promise, ms) {
  let t;
  return Promise.race([
    promise,
    new Promise((_, reject) => { t = setTimeout(() => reject(new Error('timeout')), ms); }),
  ]).finally(() => clearTimeout(t));
}

// Where a user should land after signing in. A profile row is created for every
// new account by a database trigger, so "has finished onboarding" means the
// onboarding answers are filled in, not just that the row exists.
export async function resolvePostLoginPath(user, next) {
  const dest = safeNext(next) || '/dashboard';
  if (!user) return dest;
  try {
    const { data, error } = await withTimeout(
      supabase.from('profiles').select('id, full_name, age, cycle_regularity').eq('id', user.id).maybeSingle(),
      6000,
    );
    if (error) return dest; // can't tell; don't trap the user in onboarding
    // Lenient on purpose: anyone with any onboarding answer goes straight in.
    const done = data && (data.age != null || data.cycle_regularity || data.full_name);
    return done ? dest : '/onboarding';
  } catch {
    return dest;
  }
}
