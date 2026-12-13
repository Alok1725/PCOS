import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Quote } from 'lucide-react';
import { api } from '../lib/api';
import { todayStr } from '../utils/date';

const DEFAULT_QUOTE = {
  quote: "Every step you take towards understanding your body is a step towards healing.",
  author: "CycleSync AI",
};

const CACHE_KEY = 'cyclesync-daily-quote';

// Today's cached quote for this risk level, or null. One AI quote per local
// calendar day (a UTC date rolled over at 05:30 in India).
function readCachedQuote(riskLevel) {
  try {
    const { data, date, risk } = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') || {};
    if (date === todayStr() && (risk ?? 'none') === (riskLevel || 'none') && data?.quote) return data;
  } catch {
    // Corrupt cache: ignore it and fetch a fresh quote
  }
  return null;
}

export default function QuoteBanner({ riskLevel }) {
  const { user } = useAuth();
  const [quote, setQuote] = useState(() => readCachedQuote(riskLevel) || DEFAULT_QUOTE);

  useEffect(() => {
    if (!user || readCachedQuote(riskLevel)) return;
    let active = true;

    // Fetch new quote with authentication
    api.post('/api/ai/quote', { riskLevel: riskLevel || 'none', userName: '' })
      .then(data => {
        if (!active || !data?.quote) return;
        setQuote(data);
        localStorage.setItem(CACHE_KEY, JSON.stringify({
          data,
          date: todayStr(),
          risk: riskLevel || 'none',
        }));
      })
      .catch(() => { if (active) setQuote(DEFAULT_QUOTE); });
    return () => { active = false; };
  }, [user, riskLevel]);

  if (!quote) return null;

  return (
    <figure className="rounded-xl bg-card border border-border p-4">
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-md bg-secondary flex items-center justify-center flex-shrink-0">
          <Quote className="h-4 w-4 text-primary" aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0">
          <blockquote className="text-sm font-medium italic leading-relaxed">"{quote.quote}"</blockquote>
          <figcaption className="text-xs text-muted-foreground mt-1.5">{quote.author || 'CycleSync AI'}</figcaption>
        </div>
      </div>
    </figure>
  );
}
