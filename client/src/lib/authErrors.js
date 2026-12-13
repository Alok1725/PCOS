// Turns Supabase auth errors into plain, specific messages for the sign-in pages.
// Supabase answers "invalid_credentials" for both a wrong password and an unknown
// email on purpose (so nobody can probe which emails have accounts); we keep that.

export const EMAIL_MAX = 254;
export const PASSWORD_MIN = 6;
export const PASSWORD_MAX = 72; // Supabase (bcrypt) rejects longer passwords

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email) {
  if (!email) return 'Enter your email address.';
  if (email.length > EMAIL_MAX) return `Email addresses can be at most ${EMAIL_MAX} characters.`;
  if (!EMAIL_RE.test(email)) return 'Enter a valid email address, like name@example.com.';
  return null;
}

export function validatePassword(password, { isNew = false } = {}) {
  if (!password) return isNew ? 'Choose a password.' : 'Enter your password.';
  if (password.length > PASSWORD_MAX) return `Passwords can be at most ${PASSWORD_MAX} characters.`;
  if (isNew && password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters for your password.`;
  return null;
}

export function isNetworkAuthError(err) {
  if (!err) return false;
  return err.name === 'AuthRetryableFetchError'
    || err.status === 0
    || err.name === 'AbortError'
    || /failed to fetch|networkerror|load failed|network request failed/i.test(err.message || '');
}

function waitHint(message) {
  const m = /after (\d+) seconds?/i.exec(message || '');
  return m ? `Wait ${m[1]} seconds and try again.` : 'Wait a minute and try again.';
}

// context: 'signin' | 'signup' | 'reset-request' | 'reset-update' | 'oauth'
export function authErrorMessage(err, context = 'signin') {
  if (!err) return null;
  if (isNetworkAuthError(err)) {
    return "We couldn't reach the sign-in service. Check your connection and try again.";
  }
  const code = err.code || err.error_code || '';
  const status = err.status;
  const msg = err.message || '';

  if (status === 429 || /rate_limit|rate limit|too many/i.test(code + ' ' + msg)) {
    if (context === 'reset-request' || code === 'over_email_send_rate_limit') {
      return `We've sent too many emails to this address recently. ${waitHint(msg)}`;
    }
    return `Too many attempts. ${waitHint(msg)}`;
  }

  switch (code) {
    case 'invalid_credentials':
      return 'That email and password don’t match. Check them and try again, or reset your password.';
    case 'email_not_confirmed':
      return 'Confirm your email first. Open the link we sent when you signed up, then log in.';
    case 'user_already_exists':
    case 'email_exists':
      return 'An account with this email already exists. Log in instead, or reset your password.';
    case 'weak_password':
      return msg && !/^weak/i.test(msg) ? msg : `Choose a stronger password with at least ${PASSWORD_MIN} characters.`;
    case 'same_password':
      return 'Your new password must be different from your current one.';
    case 'email_address_invalid':
    case 'validation_failed':
      return 'Enter a valid email address, like name@example.com.';
    case 'signup_disabled':
    case 'email_provider_disabled':
      return 'New sign-ups are turned off right now. Try again later.';
    case 'session_not_found':
    case 'session_expired':
    case 'refresh_token_not_found':
    case 'bad_jwt':
      return context === 'reset-update'
        ? 'Your reset link has expired. Request a new one.'
        : 'Your session ended. Log in again.';
    case 'user_banned':
      return 'This account has been suspended. Contact support if you think this is a mistake.';
    default:
      break;
  }

  if (err.name === 'AuthSessionMissingError' || /session missing/i.test(msg)) {
    return context === 'reset-update'
      ? 'Your reset link has expired. Request a new one.'
      : 'Your session ended. Log in again.';
  }
  if (/invalid login credentials/i.test(msg)) return authErrorMessage({ code: 'invalid_credentials' }, context);
  if (/already registered/i.test(msg)) return authErrorMessage({ code: 'user_already_exists' }, context);
  if (/password should be at least/i.test(msg)) return `Use at least ${PASSWORD_MIN} characters for your password.`;
  if (status >= 500) return 'The sign-in service is having trouble. Try again in a moment.';

  return msg || 'Something went wrong. Try again.';
}

// Errors that the OAuth provider / Supabase put in a redirect URL (?error=... or #error=...).
// Captured at start-up: supabase-js clears error params from the URL while it initialises.
const INITIAL_LOCATION = typeof window === 'undefined' ? null : { search: window.location.search, hash: window.location.hash, pathname: window.location.pathname };
export function readUrlAuthError(location = window.location) {
  if (INITIAL_LOCATION && INITIAL_LOCATION.pathname === location.pathname && !location.search && !location.hash) location = INITIAL_LOCATION;
  const params = new URLSearchParams(location.search);
  const hash = new URLSearchParams((location.hash || '').replace(/^#/, ''));
  const error = params.get('error') || hash.get('error');
  const code = params.get('error_code') || hash.get('error_code');
  if (!error && !code) return null;
  return { error, code };
}
