import { Component } from 'react';
import { Button } from './ui/button';

// Catches render errors so one broken card doesn't blank the whole app.
// `fallback="none"` hides the broken part silently (used for floating helpers).
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Message and component stack only; never the data that caused it.
    console.error('[CycleSync] Render error:', error?.message, info?.componentStack?.split('\n').slice(0, 4).join('\n'));
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (this.props.fallback === 'none') return null;
    return <PageErrorFallback />;
  }
}

export function PageErrorFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5 py-10 text-foreground">
      <div role="alert" className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground sm:p-8">
        <h1 className="font-display text-2xl font-medium leading-tight">Something went wrong on this page</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          This page ran into a problem while loading. Your saved data is safe. Reload the page to try again, or go back to your dashboard.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Button type="button" onClick={() => window.location.reload()}>Reload page</Button>
          <Button type="button" variant="outline" onClick={() => window.location.assign('/dashboard')}>
            Back to dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}
