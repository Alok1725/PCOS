import { useRef, useState } from 'react';
import { authErrorMessage, validateEmail, EMAIL_MAX } from '../lib/authErrors';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { ArrowLeft } from 'lucide-react';
import { AuthLayout } from './Auth';

function BackToLogin() {
  return (
    <Link
      to="/login"
      className="inline-flex items-center gap-1.5 rounded-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to log in
    </Link>
  );
}

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);
  const submittingRef = useRef(false);
  const cleanEmail = email.trim();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    const problem = validateEmail(cleanEmail);
    if (problem) { setError(problem); return; }

    submittingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (err) setError(authErrorMessage(err, 'reset-request'));
      else setSent(true);
    } catch (err) {
      setError(authErrorMessage(err, 'reset-request'));
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <AuthLayout
        title="Check your email"
        // Supabase doesn't say whether the address has an account, and neither do we.
        description={<>If there's an account for <span className="break-all font-medium text-foreground">{cleanEmail}</span>, we've sent it a link to set a new password.</>}
        footer={<BackToLogin />}
      >
        <p className="text-sm text-muted-foreground">If you can't find it, check your spam folder.</p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Reset your password"
      description="Enter the email you signed up with and we'll send you a link to set a new password."
      footer={<BackToLogin />}
    >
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
            aria-invalid={!!error || undefined}
            aria-describedby={error ? 'forgot-error' : undefined}
            required
          />
        </div>
        {error && (
          <p id="forgot-error" role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={loading} aria-busy={loading || undefined}>
          {loading ? 'Sending…' : 'Send reset link'}
        </Button>
      </form>
    </AuthLayout>
  );
}
