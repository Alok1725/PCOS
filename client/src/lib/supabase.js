import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  // Without these the app can't sign anyone in; say so instead of crashing on load.
  console.error('[CycleSync] VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is missing.');
}

// A request to Supabase that never answers (blocked network, captive portal) would
// leave sign-in spinning forever. Give up after this long; supabase-js treats it as
// a network error and retries where that makes sense.
const SUPABASE_TIMEOUT_MS = 15000;

function fetchWithTimeout(input, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS);
  const outer = init.signal;
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener('abort', () => controller.abort(), { once: true });
  }
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}

export const supabase = createClient(
  supabaseUrl || 'http://localhost.invalid',
  supabaseAnonKey || 'missing-anon-key',
  { global: { fetch: fetchWithTimeout } },
);
