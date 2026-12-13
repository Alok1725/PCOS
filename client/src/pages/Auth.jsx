import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Wordmark } from '../components/layout/Navbar';
import { authErrorMessage, validateEmail, validatePassword, EMAIL_MAX, PASSWORD_MIN } from '../lib/authErrors';
import { safeNext } from '../lib/session';

// Why someone landed on the login page without asking to (set by AuthContext).
const REASON_MESSAGES = {
  session_expired: 'Your session ended. Log in again.',
  signed_out: 'You logged out in another tab. Log in again to continue.',
};

function GoogleIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"/>
    </svg>
  );
}

// Shared frame for the sign-in pages: wordmark, then a bordered card with the heading.
export function AuthLayout({ title, description, children, footer }) {
  return (
    <div className="flex min-h-screen flex-col bg-background px-5 py-10 text-foreground sm:py-16">
      <main className="mx-auto w-full max-w-[26rem]">
        <Wordmark className="mb-8" />
        <div className="rounded-xl border border-border bg-card p-6 text-card-foreground sm:p-8">
          <h1 className="font-display text-2xl font-medium leading-tight sm:text-[1.75rem]">{title}</h1>
          {description && (
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
          )}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mt-6 text-sm">{footer}</div>}
      </main>
    </div>
  );
}

// Quiet full-page status used while a sign-in step is in progress.
export function AuthStatus({ message }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-5 text-foreground">
      <Wordmark />
      <p className="text-sm text-muted-foreground" role="status">{message}</p>
    </div>
  );
}

export default function Auth({ isSignUp }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(null);
  const [error, setError] = useState(null);
  const [fieldError, setFieldError] = useState(null); // 'email' | 'password' | null
  const { signIn, signUp, signInWithGoogle, signInWithGitHub } = useAuth();
  const [searchParams] = useSearchParams();
  const next = safeNext(searchParams.get('next'));
  const reasonMessage = REASON_MESSAGES[searchParams.get('reason')] || null;
  const submittingRef = useRef(false); // blocks a second submit before React re-renders

  const [emailSent, setEmailSent] = useState(false);
  const cleanEmail = email.trim();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current || oauthLoading) return;

    const emailProblem = validateEmail(cleanEmail);
    const passwordProblem = validatePassword(password, { isNew: isSignUp });
    if (emailProblem || passwordProblem) {
      setError(emailProblem || passwordProblem);
      setFieldError(emailProblem ? 'email' : 'password');
      return;
    }

    submittingRef.current = true;
    setLoading(true);
    setError(null);
    setFieldError(null);

    try {
      if (isSignUp) {
        const data = await signUp(cleanEmail, password);
        // With a session, the signed-in user is sent on by PublicOnlyRoute (to onboarding).
        if (!data?.session) {
          setEmailSent(true);
          submittingRef.current = false;
          setLoading(false);
        }
      } else {
        // On success PublicOnlyRoute takes over: back to `next`, onboarding, or the dashboard.
        await signIn(cleanEmail, password);
      }
    } catch (err) {
      setError(authErrorMessage(err, isSignUp ? 'signup' : 'signin'));
      // Only a failure re-enables the button; after success it stays disabled until we navigate away.
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const handleOAuth = async (provider) => {
    if (submittingRef.current || oauthLoading) return;
    setOauthLoading(provider);
    setError(null);
    setFieldError(null);
    try {
      if (provider === 'google') await signInWithGoogle(next);
      else await signInWithGitHub(next);
    } catch (err) {
      setError(authErrorMessage(err, 'oauth'));
      setOauthLoading(null);
    }
  };

  const otherPage = `${isSignUp ? '/login' : '/signup'}${next ? `?next=${encodeURIComponent(next)}` : ''}`;

  if (emailSent) {
    return (
      <AuthLayout
        title="Check your email"
        description={<>We sent a confirmation link to <span className="break-all font-medium text-foreground">{cleanEmail}</span>. Open it to activate your account, then come back to log in.</>}
      >
        <p className="text-sm text-muted-foreground">If you can't find it, check your spam folder.</p>
        <Button asChild variant="outline" className="mt-6 w-full">
          <Link to="/login">Go to log in</Link>
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={isSignUp ? 'Create your account' : 'Log in to CycleSync'}
      description={isSignUp
        ? 'Sign up with your email, or use Google or GitHub.'
        : 'Welcome back. Enter your email and password.'}
      footer={
        <p className="text-muted-foreground">
          {isSignUp ? 'Already have an account? ' : 'New to CycleSync? '}
          <Link
            to={otherPage}
            className="rounded-sm font-medium text-primary underline underline-offset-4"
          >
            {isSignUp ? 'Log in' : 'Create an account'}
          </Link>
        </p>
      }
    >
      {reasonMessage && (
        <p role="status" className="mb-5 rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground">
          {reasonMessage}
        </p>
      )}
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            maxLength={EMAIL_MAX}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={fieldError === 'email' || undefined}
            aria-describedby={error ? 'auth-error' : undefined}
            required
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-4">
            <Label htmlFor="password">Password</Label>
            {!isSignUp && (
              <Link
                to="/forgot-password"
                className="rounded-sm text-sm text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
              >
                Forgot password?
              </Link>
            )}
          </div>
          <Input
            id="password"
            type="password"
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
            aria-describedby={[isSignUp && 'password-hint', error && 'auth-error'].filter(Boolean).join(' ') || undefined}
            aria-invalid={fieldError === 'password' || undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {isSignUp && (
            <p id="password-hint" className="text-xs text-muted-foreground">At least {PASSWORD_MIN} characters.</p>
          )}
        </div>

        {error && (
          <p id="auth-error" role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        <Button type="submit" className="w-full" disabled={loading || !!oauthLoading} aria-busy={loading || undefined}>
          {loading
            ? (isSignUp ? 'Creating account…' : 'Logging in…')
            : (isSignUp ? 'Create account' : 'Log in')}
        </Button>
      </form>

      <div className="my-6 flex items-center gap-3 text-sm text-muted-foreground">
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
        Or continue with
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Button
          type="button"
          variant="outline"
          className="w-full gap-2"
          onClick={() => handleOAuth('google')}
          disabled={!!oauthLoading || loading}
        >
          <GoogleIcon />
          {oauthLoading === 'google' ? 'Redirecting…' : 'Google'}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="w-full gap-2"
          onClick={() => handleOAuth('github')}
          disabled={!!oauthLoading || loading}
        >
          <GitHubIcon />
          {oauthLoading === 'github' ? 'Redirecting…' : 'GitHub'}
        </Button>
      </div>
    </AuthLayout>
  );
}
