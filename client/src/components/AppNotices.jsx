import { useEffect, useRef, useState } from 'react';
import { WifiOff, Wifi, AlertCircle } from 'lucide-react';
import { API_STATUS_EVENT } from '../lib/session';

const online = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);

// Quiet, app-wide notices: offline / back online, and "couldn't load" when API calls fail.
export default function AppNotices({ showApiProblems = true }) {
  const [isOnline, setIsOnline] = useState(online);
  const [backOnline, setBackOnline] = useState(false);
  const [apiProblem, setApiProblem] = useState(false);
  const backTimer = useRef(null);

  useEffect(() => {
    const goOffline = () => { setIsOnline(false); setBackOnline(false); };
    const goOnline = () => {
      setIsOnline(true);
      setBackOnline(true);
      clearTimeout(backTimer.current);
      backTimer.current = setTimeout(() => setBackOnline(false), 4000);
    };
    const onApi = (e) => {
      const d = e.detail || {};
      if (d.ok) setApiProblem(false);
      // A failed save gets its own message on the page; flag failed loads and lost connections.
      else if (d.code !== 'offline' && (d.method === 'GET' || ['network', 'timeout'].includes(d.code))) setApiProblem(true);
    };
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    window.addEventListener(API_STATUS_EVENT, onApi);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
      window.removeEventListener(API_STATUS_EVENT, onApi);
      clearTimeout(backTimer.current);
    };
  }, []);

  let notice = null;
  if (!isOnline) {
    notice = (
      <div role="status" className="flex items-start gap-3">
        <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p>You're offline. Some things won't load or save until you reconnect.</p>
      </div>
    );
  } else if (showApiProblems && apiProblem) {
    notice = (
      <div role="status" className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        <div className="min-w-0">
          <p>Some of your information couldn't load. Check your connection, then try again.</p>
          <div className="mt-2 flex gap-4">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => setApiProblem(false)}
              className="rounded-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    );
  } else if (backOnline) {
    notice = (
      <div role="status" className="flex items-start gap-3">
        <Wifi className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <p>You're back online.</p>
      </div>
    );
  }

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex justify-start sm:left-4 sm:right-auto">
      {notice && (
        <div className="pointer-events-auto w-full max-w-sm rounded-lg border border-border bg-card px-4 py-3 text-sm text-card-foreground shadow-md">
          {notice}
        </div>
      )}
    </div>
  );
}
