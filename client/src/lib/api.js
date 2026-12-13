import { supabase } from './supabase';
import { signalSessionEnded, isSessionEnded, reportApiStatus } from './session';

const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001';

// How long a request may take before we give up on it.
const DEFAULT_TIMEOUT_MS = 30_000;
const AI_TIMEOUT_MS = 60_000;      // AI answers (chat, tips, plans, food photo)
const LONG_TIMEOUT_MS = 120_000;   // report upload + analysis (OCR + AI)
const SESSION_LOOKUP_TIMEOUT_MS = 12_000;

function timeoutFor(path) {
  if (/^\/api\/(upload|analyze)\b/.test(path)) return LONG_TIMEOUT_MS;
  if (/^\/api\/(ai|chat|wellness|food-score|exercise-video)\b/.test(path)) return AI_TIMEOUT_MS;
  return DEFAULT_TIMEOUT_MS;
}

const MESSAGES = {
  offline: "You're offline. Reconnect to the internet and try again.",
  network: "We couldn't reach CycleSync. Check your connection and try again.",
  timeout: 'This is taking longer than it should. Check your connection and try again.',
  bad_response: 'CycleSync sent back something we couldn’t read. Try again in a moment.',
  server: 'Something went wrong on our side. Try again in a moment.',
  rate_limited: "You've made a lot of requests in a short time. Wait a minute and try again.",
  session_ended: 'Your session ended. Log in again.',
  forbidden: "You don't have access to this.",
  not_found: "We couldn't find that.",
};

// err.status: HTTP status (0 when the request never got an answer)
// err.code:   offline | network | timeout | bad_response | server | rate_limited |
//             session_ended | forbidden | not_found | http | aborted
// err.data:   parsed error body from the API, when there is one
export class ApiError extends Error {
  constructor(code, { status = 0, message, data } = {}) {
    super(message || MESSAGES[code] || MESSAGES.server);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.data = data;
  }
  get isNetwork() { return ['offline', 'network', 'timeout'].includes(this.code); }
}

function withTimeout(promise, ms) {
  let t;
  return Promise.race([
    promise,
    new Promise((_, reject) => { t = setTimeout(() => reject(new ApiError('timeout')), ms); }),
  ]).finally(() => clearTimeout(t));
}

const isRetryableAuthError = (e) => e?.name === 'AuthRetryableFetchError' || e?.status === 0;

// Current access token, or null when signed out. Throws a network ApiError when
// Supabase can't be reached to refresh an expired token.
async function getAccessToken() {
  let result;
  try {
    result = await withTimeout(supabase.auth.getSession(), SESSION_LOOKUP_TIMEOUT_MS);
  } catch (e) {
    throw e instanceof ApiError ? e : new ApiError('network');
  }
  const { data, error } = result;
  if (data?.session?.access_token) return data.session.access_token;
  if (error && isRetryableAuthError(error)) throw new ApiError('network');
  return null;
}

// One refresh at a time, shared by every request that got a 401 together.
let refreshInFlight = null;
async function refreshedToken(rejectedToken) {
  const current = await getAccessToken();
  if (current && current !== rejectedToken) return current; // another request already refreshed
  if (!current) return null;
  if (!refreshInFlight) {
    refreshInFlight = withTimeout(supabase.auth.refreshSession(), SESSION_LOOKUP_TIMEOUT_MS)
      .finally(() => { refreshInFlight = null; });
  }
  let result;
  try {
    result = await refreshInFlight;
  } catch {
    throw new ApiError('network');
  }
  const { data, error } = result;
  if (data?.session?.access_token) return data.session.access_token;
  if (error && isRetryableAuthError(error)) throw new ApiError('network');
  return null;
}

// The API still says 401 with a token Supabase just issued. Ask Supabase directly
// whether the session is alive, so a server-side hiccup doesn't log people out.
let verifyInFlight = null;
async function sessionStillValid() {
  if (!verifyInFlight) {
    verifyInFlight = withTimeout(supabase.auth.getUser(), SESSION_LOOKUP_TIMEOUT_MS)
      .then(({ data, error }) => {
        if (data?.user) return true;
        if (error && isRetryableAuthError(error)) return 'unknown';
        return false;
      })
      .catch(() => 'unknown')
      .finally(() => { verifyInFlight = null; });
  }
  return verifyInFlight;
}

function endSession() {
  signalSessionEnded('session_expired');
  return new ApiError('session_ended', { status: 401 });
}

async function send(method, path, { body, isForm, timeout, signal }, token) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeout ?? timeoutFor(path));
  const onCallerAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const headers = {};
  if (!isForm) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : (isForm ? body : JSON.stringify(body)),
      signal: controller.signal,
    });
    // Read the body inside the timeout too; a stalled body would otherwise hang.
    const text = await res.text();
    return { res, text };
  } catch (e) {
    if (timedOut) throw new ApiError('timeout');
    if (signal?.aborted) {
      const err = new ApiError('aborted', { message: 'Request cancelled.' });
      err.name = 'AbortError';
      throw err;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ApiError('offline');
    throw new ApiError('network', { data: { cause: e?.message } });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onCallerAbort);
  }
}

function parse({ res, text }) {
  let data = null;
  let parsed = true;
  if (text) {
    try { data = JSON.parse(text); } catch { parsed = false; }
  }
  if (!res.ok) {
    const serverMsg = data && typeof data.error === 'string' && data.error.trim() ? data.error.trim() : null;
    const status = res.status;
    let code = 'http';
    if (status === 429) code = 'rate_limited';
    else if (status >= 500) code = 'server';
    else if (status === 403) code = 'forbidden';
    else if (status === 404) code = 'not_found';
    throw new ApiError(code, {
      status,
      // Keep the API's own wording for 4xx (it explains what to fix); 5xx gets a generic line.
      message: code === 'server' || code === 'rate_limited' ? (MESSAGES[code]) : (serverMsg || MESSAGES[code] || `Request failed (${status}).`),
      data,
    });
  }
  if (!parsed) throw new ApiError('bad_response', { status: res.status });
  return text ? data : {};
}

async function request(method, path, opts = {}) {
  if (isSessionEnded()) throw new ApiError('session_ended', { status: 401 });
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    reportApiStatus({ ok: false, code: 'offline', method });
    throw new ApiError('offline');
  }

  try {
    const token = await getAccessToken();
    if (!token) throw endSession();

    let out = await send(method, path, opts, token);

    if (out.res.status === 401) {
      // The access token was rejected: refresh it once and try again.
      const fresh = await refreshedToken(token);
      if (!fresh) throw endSession();
      out = await send(method, path, opts, fresh);
      if (out.res.status === 401) {
        const valid = await sessionStillValid();
        if (valid === false) throw endSession();
        throw new ApiError('http', {
          status: 401,
          message: "We couldn't confirm your sign-in just now. Try again in a moment.",
        });
      }
    }

    const data = parse(out);
    reportApiStatus({ ok: true, method });
    return data;
  } catch (err) {
    if (err instanceof ApiError && ['offline', 'network', 'timeout', 'server', 'bad_response'].includes(err.code)) {
      reportApiStatus({ ok: false, code: err.code, method, path });
    }
    throw err;
  }
}

// Every method takes an optional last argument: { timeout, signal }.
export const api = {
  get: (path, opts) => request('GET', path, { ...opts }),
  post: (path, body, opts) => request('POST', path, { ...opts, body }),
  patch: (path, body, opts) => request('PATCH', path, { ...opts, body }),
  put: (path, body, opts) => request('PUT', path, { ...opts, body }),
  delete: (path, opts) => request('DELETE', path, { ...opts }),
  // multipart/form-data: no Content-Type header, the browser adds it with the boundary
  upload: (path, formData, opts) => request('POST', path, { ...opts, body: formData, isForm: true }),
};
