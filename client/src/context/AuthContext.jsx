import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
  SESSION_ENDED_EVENT,
  SIGNED_OUT_MARKER,
  clearUserData,
  isPublicPath,
  loginUrl,
  rememberNext,
  resetSessionEnded,
} from '../lib/session';

const AuthContext = createContext({});

// How long to wait for Supabase on start-up before showing the app anyway.
const STARTUP_TIMEOUT_MS = 6000;

// The session Supabase saved last time, read straight from storage. Used only
// when Supabase can't be reached at start-up, so a signed-in person isn't
// thrown out to the login page just because the network is down.
function readStoredUser() {
  try {
    const key = supabase.auth.storageKey;
    const raw = key && localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.user?.id ? parsed.user : null;
  } catch {
    return null;
  }
}

function withTimeout(promise, ms) {
  let t;
  return Promise.race([
    promise,
    new Promise((resolve) => { t = setTimeout(() => resolve({ timedOut: true }), ms); }),
  ]).finally(() => clearTimeout(t));
}

function recentlySignedOutElsewhere() {
  try {
    const at = Number(localStorage.getItem(SIGNED_OUT_MARKER));
    return at && Date.now() - at < 15000;
  } catch {
    return false;
  }
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const userRef = useRef(null);
  const leavingRef = useRef(false); // a sign-out (on purpose or not) is already being handled

  const applyUser = useCallback((u) => {
    userRef.current = u;
    setUser(u);
  }, []);

  // The session is gone but the person didn't press "Log out" here: it expired,
  // was revoked, or they logged out in another tab.
  const handleSessionLost = useCallback(async (reason) => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    const wasSignedIn = !!userRef.current;
    applyUser(null);

    if (reason === 'session_expired') {
      // Revoke this device's session if Supabase still knows it; never wait long.
      await withTimeout(supabase.auth.signOut({ scope: 'local' }).catch(() => {}), 2500);
    }
    clearUserData();

    const { pathname, search, hash } = window.location;
    if (wasSignedIn && !isPublicPath(pathname)) {
      // A full page load also wipes anything the previous session kept in memory.
      window.location.replace(loginUrl({ reason, next: pathname + search + hash }));
    } else {
      leavingRef.current = false;
    }
  }, [applyUser]);

  useEffect(() => {
    let active = true;

    const timeout = setTimeout(() => {
      if (!active) return;
      applyUser(readStoredUser());
      setLoading(false);
    }, STARTUP_TIMEOUT_MS);

    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!active) return;
        clearTimeout(timeout);
        if (data?.session) applyUser(data.session.user);
        // Couldn't refresh an expired token because Supabase is unreachable:
        // keep the stored user; Supabase retries and the API calls show a notice.
        else if (error && (error.name === 'AuthRetryableFetchError' || error.status === 0)) applyUser(readStoredUser());
        else applyUser(null);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        clearTimeout(timeout);
        applyUser(readStoredUser());
        setLoading(false);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      // INITIAL_SESSION is handled by getSession() above; on a network failure it
      // reports "no session" even though the stored one is still good.
      if (event === 'INITIAL_SESSION') return;
      if (event === 'SIGNED_OUT') {
        if (userRef.current && !leavingRef.current) {
          const reason = recentlySignedOutElsewhere() ? 'signed_out' : 'session_expired';
          // Defer: Supabase holds a lock during this callback.
          setTimeout(() => handleSessionLost(reason), 0);
        } else {
          applyUser(null);
        }
        return;
      }
      if (session?.user) {
        if (event === 'SIGNED_IN') resetSessionEnded();
        applyUser(session.user);
        setLoading(false);
      }
    });

    // The API client gave up on the session (401 that a refresh couldn't fix).
    const onApiSessionEnded = (e) => handleSessionLost(e.detail?.reason || 'session_expired');
    window.addEventListener(SESSION_ENDED_EVENT, onApiSessionEnded);

    // Another tab removed the saved session (logged out there).
    const onStorage = (e) => {
      if (e.key === supabase.auth.storageKey && e.newValue === null && userRef.current) {
        handleSessionLost(recentlySignedOutElsewhere() ? 'signed_out' : 'session_expired');
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      active = false;
      clearTimeout(timeout);
      subscription.unsubscribe();
      window.removeEventListener(SESSION_ENDED_EVENT, onApiSessionEnded);
      window.removeEventListener('storage', onStorage);
    };
  }, [applyUser, handleSessionLost]);

  const signIn = async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    resetSessionEnded();
    return data;
  };

  const signUp = async (email, password) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) throw error;
    // With email confirmation on, Supabase answers a sign-up for an existing
    // address with a user that has no identities instead of an error.
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      const err = new Error('An account with this email already exists.');
      err.code = 'user_already_exists';
      throw err;
    }
    return data;
  };

  const signInWithProvider = async (provider, next) => {
    rememberNext(next);
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) throw error;
    return data;
  };
  const signInWithGoogle = (next) => signInWithProvider('google', typeof next === 'string' ? next : null);
  const signInWithGitHub = (next) => signInWithProvider('github', typeof next === 'string' ? next : null);

  // Always ends with the person signed out on this device, even when offline.
  const signOut = async () => {
    leavingRef.current = true;
    try { localStorage.setItem(SIGNED_OUT_MARKER, String(Date.now())); } catch { /* ignore */ }
    await withTimeout(supabase.auth.signOut().catch(() => {}), 4000);
    clearUserData();
    window.location.replace('/');
  };

  return (
    <AuthContext.Provider value={{ user, signIn, signUp, signInWithGoogle, signInWithGitHub, signOut, loading }}>
      {loading ? <StartupStatus /> : children}
    </AuthContext.Provider>
  );
};

function StartupStatus() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div
        role="status"
        aria-label="Loading"
        className="h-8 w-8 animate-spin rounded-full border-2 border-primary/25 border-t-primary"
      />
    </div>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
