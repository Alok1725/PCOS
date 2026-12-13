import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { readUrlAuthError } from '../lib/authErrors';
import { resolvePostLoginPath, takeRememberedNext } from '../lib/session';
import { Button } from '../components/ui/button';
import { AuthLayout, AuthStatus } from './Auth';

const SLOW_MS = 15000;

// Messages for errors a provider or Supabase can put in the callback URL.
// The provider's own error_description is not shown: anyone can put text in a link.
function describeUrlError({ error, code }) {
  if (error === 'access_denied' && !code) {
    return 'Signing in was cancelled, or the provider didn’t give permission. You can try again.';
  }
  if (code === 'otp_expired') return 'This sign-in link has expired or was already used. Log in again, or ask for a new link.';
  if (code === 'bad_oauth_state' || code === 'bad_oauth_callback') return 'Signing in took too long or was started in another browser. Try again.';
  if (code === 'provider_email_needs_verification') return 'Verify your email with the provider first, then try again.';
  if (error === 'server_error') return 'The sign-in service had a problem. Try again in a moment.';
  return 'We couldn’t sign you in with that link. Try again.';
}

export default function AuthCallback() {
  const navigate = useNavigate();
  const [problem, setProblem] = useState(() => {
    const urlError = readUrlAuthError();
    return urlError ? describeUrlError(urlError) : null;
  });
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    // Keep tokens, codes and error text out of the address bar and history.
    if (window.location.search || window.location.hash) {
      // Supabase reads the URL during start-up, which has finished by the time we render.
      window.history.replaceState(window.history.state, '', '/auth/callback');
    }
    if (problem) return undefined;

    let active = true;
    const t = setTimeout(() => active && setSlow(true), SLOW_MS);
    supabase.auth.getSession()
      .then(async ({ data, error }) => {
        if (!active) return;
        const session = data?.session;
        if (!session) {
          setProblem(error && (error.name === 'AuthRetryableFetchError' || error.status === 0)
            ? 'We couldn’t reach the sign-in service. Check your connection and try again.'
            : 'We couldn’t finish signing you in. The link may have expired or already been used. Try again.');
          return;
        }
        const path = await resolvePostLoginPath(session.user, takeRememberedNext());
        if (active) navigate(path, { replace: true });
      })
      .catch(() => active && setProblem('We couldn’t finish signing you in. Try again.'))
      .finally(() => clearTimeout(t));

    return () => { active = false; clearTimeout(t); };
  }, [navigate, problem]);

  if (problem) {
    return (
      <AuthLayout title="We couldn't sign you in" description={problem}>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button asChild className="w-full sm:w-auto">
            <Link to="/login">
              <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" /> Back to log in
            </Link>
          </Button>
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link to="/">Go to home page</Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthStatus
      message={slow ? 'Still signing you in. This is taking longer than usual…' : 'Signing you in…'}
    />
  );
}
