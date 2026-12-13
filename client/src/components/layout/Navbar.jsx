import { Link } from 'react-router-dom';
import { Button } from '../ui/button';
import { useAuth } from '../../context/AuthContext';
import { HeartPulse, LogOut } from 'lucide-react';

// The CycleSync wordmark, shared by the navbar and the sign-in pages.
export function Wordmark({ className = '' }) {
  return (
    <Link
      to="/"
      className={`inline-flex items-center gap-2 rounded-md text-primary ${className}`}
    >
      <HeartPulse className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className="font-display text-xl font-semibold leading-none">CycleSync</span>
    </Link>
  );
}

export default function Navbar() {
  const { user, signOut } = useAuth();

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background">
      <nav
        aria-label="Main"
        className="mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between gap-4 px-5 sm:px-8"
      >
        <Wordmark />
        <div className="flex items-center gap-2">
          {user ? (
            <>
              <span className="hidden max-w-[16rem] truncate text-sm text-muted-foreground sm:inline-block">
                {user.email}
              </span>
              <Button variant="ghost" size="sm" onClick={signOut}>
                <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
                Log out
              </Button>
            </>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link to="/login">Log in</Link>
              </Button>
              <Button asChild size="sm">
                <Link to="/signup">Create account</Link>
              </Button>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
