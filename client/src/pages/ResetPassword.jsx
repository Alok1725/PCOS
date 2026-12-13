import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { AuthLayout, AuthStatus } from './Auth';
import { authErrorMessage, readUrlAuthError, validatePassword, PASSWORD_MIN } from '../lib/authErrors';

const CHECK_TIMEOUT_MS = 12000;

function linkProblem(urlError) {
  if (urlError?.code === 'otp_expired') {
    return 'This reset link has expired or was already used. Reset links work once, for a limited time. Request a new one below.';
  }
  return 'This reset link isn’t valid. Open the newest link from your email, or request a new one below.';
}

export default function ResetPassword() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // checking -> ready | invalid | unreachable
  const [state, setState] = useState(() => (readUrlAuthError() ? 'invalid' : 'checking'));
  const [problem, setProblem] = useState(() => {
    const urlError = readUrlAuthError();
    return urlError ? linkProblem(urlError) : null;
  });
  const submittingRef = useRef(false);
  const navigate = useNavigate();

  useEffect(() => {
    // Keep tokens and error text out of the address bar.
    if (window.location.search || window.location.hash) {
      window.history.replaceState(window.history.state, '', '/reset-password');
    }
    if (state !== 'checking') return undefined;

    let active = true;
    // Supabase signs the person in from the reset link while the app starts up
    // (PASSWORD_RECOVERY). By the time this page renders that's finished.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (active && session && (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN')) setState('ready');
    });
    const t = setTimeout(() => {
      if (active) setState((s) => (s === 'checking' ? 'unreachable' : s));
    }, CHECK_TIMEOUT_MS);

    supabase.auth.getSession().then(({ data, error: err }) => {
      if (!active) return;
      clearTimeout(t);
      if (data?.session) setState('ready');
      else if (err && (err.name === 'AuthRetryableFetchError' || err.status === 0)) setState('unreachable');
      else {
        setProblem('This page needs the link from your password reset email. Open that link, or request a new one below.');
        setState('invalid');
      }
    }).catch(() => active && setState('unreachable'));

    return () => { active = false; clearTimeout(t); subscription.unsubscribe(); };
  }, [state]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    const pwError = validatePassword(password, { isNew: true });
    if (pwError) { setError(pwError); return; }
    if (password !== confirm) { setError('The two passwords don’t match. Type the same password in both boxes.'); return; }

    submittingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) {
        setError(authErrorMessage(err, 'reset-update'));
        return;
      }
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(authErrorMessage(err, 'reset-update'));
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  if (state === 'checking') {
    return <AuthStatus message="Checking your reset link…" />;
  }

  if (state === 'invalid' || state === 'unreachable') {
    return (
      <AuthLayout
        title={state === 'invalid' ? 'This link doesn’t work' : 'We couldn’t check your link'}
        description={state === 'invalid'
          ? problem
          : 'We couldn’t reach the sign-in service. Check your connection, then open the link from your email again.'}
      >
        <div className="flex flex-col gap-3">
          <Button asChild className="w-full">
            <Link to="/forgot-password">Request a new reset link</Link>
          </Button>
          <Button asChild variant="outline" className="w-full">
            <Link to="/login">Back to log in</Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Set a new password"
      description={`Choose a password with at least ${PASSWORD_MIN} characters.`}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="password">New password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? 'reset-error' : undefined}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm">Type it again</Label>
          <Input
            id="confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </div>
        {error && (
          <p id="reset-error" role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={loading} aria-busy={loading || undefined}>
          {loading ? 'Saving…' : 'Save new password'}
        </Button>
      </form>
    </AuthLayout>
  );
}
