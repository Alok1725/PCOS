import { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { colors, riskColor as riskHex, useChartColors } from '../lib/theme';
import Sidebar from '../components/layout/Sidebar';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import {
  ShieldAlert, AlertTriangle, ShieldCheck, Download, Bookmark, BookmarkCheck,
  MapPin, ExternalLink, ChevronDown, ChevronUp, Stethoscope, FlaskConical, X, Loader2, TrendingUp,
  Brain, RefreshCw, Sparkles, ArrowRight, ArrowUp, ArrowDown, Play, ClipboardList, ChevronRight, Copy, Check, CheckCircle2
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import jsPDF from 'jspdf';
import { toLocalDateStr } from '../utils/date';

// Display labels for assessment risk levels (none | at_risk | pcos_positive)
const RISK_LABELS = {
  none: 'No PCOS indicators found',
  at_risk: 'At risk',
  pcos_positive: 'PCOS indicators found',
};
const riskLabel = (level) => RISK_LABELS[level] || (level || '').replace('_', ' ');

// '#2056C5' -> [32, 86, 197] for jsPDF
const hexToRgb = (hex) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const AI_BADGE_CLASS = 'text-[10px] font-medium bg-secondary text-secondary-foreground px-2 py-0.5 rounded-full';

// Google Maps Embed API key (restrict it by HTTP referrer in Google Cloud).
const MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_KEY || 'AIzaSyBFw0Qbyq9zTFTd-tUY6dZWTgaQzuU17R8';

// ── Lab value flags ──────────────────────────────────────────────────
// A value is "present" when it's a finite number, including 0.
const toNum = (v) => (v === null || v === undefined || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));

// Usual ranges, matching the analysis prompt. A missing bound means the code
// only checks the other side. labFlags, the range bars and the range text all
// read from here, so they can't disagree.
const LAB_RANGES = {
  lh_fsh_ratio: { high: 2 },
  lh: { high: 12.6 }, // follicular phase; only used when there is no ratio
  fsh: { low: 3.5, high: 12.5 }, // follicular phase
  amh: { high: 4.7 },
  testosterone: { high: 0.6 },
  fasting_insulin: { high: 15 },
};

const outOfRange = (v, { low, high }) => (low !== undefined && v < low) || (high !== undefined && v > high);

// The LH/FSH ratio from the report, or worked out from LH and FSH.
function lhFshRatio(pv = {}) {
  const lh = toNum(pv.lh);
  const fsh = toNum(pv.fsh);
  return toNum(pv.lh_fsh_ratio) ?? (lh !== null && fsh ? lh / fsh : null);
}

// Returns { lh, fsh, amh, testosterone, fasting_insulin } -> true (flagged) /
// false (in range) / null (no value).
function labFlags(pv = {}) {
  const ratio = lhFshRatio(pv);
  const flag = (key) => {
    const v = toNum(pv[key]);
    return v === null ? null : outOfRange(v, LAB_RANGES[key]);
  };
  const lh = flag('lh');
  return {
    // With a ratio, LH is judged by the ratio; without one, by its own range.
    lh: lh !== null && ratio !== null ? outOfRange(ratio, LAB_RANGES.lh_fsh_ratio) : lh,
    fsh: flag('fsh'),
    amh: flag('amh'),
    testosterone: flag('testosterone'),
    fasting_insulin: flag('fasting_insulin'),
  };
}

// ── Lab results section ──────────────────────────────────────────────
const LAB_TESTS = [
  { key: 'lh', name: 'LH (luteinizing hormone)', unit: 'mIU/mL', about: 'The hormone that triggers ovulation.' },
  { key: 'fsh', name: 'FSH (follicle-stimulating hormone)', unit: 'mIU/mL', about: 'Helps the follicles in your ovaries grow each cycle.' },
  { key: 'lh_fsh_ratio', name: 'LH to FSH ratio', unit: '', about: 'LH compared with FSH. A ratio above 2 is often seen with PCOS.' },
  { key: 'amh', name: 'AMH (anti-Mullerian hormone)', unit: 'ng/mL', about: 'Reflects the number of small follicles; higher levels are often seen with PCOS.' },
  { key: 'testosterone', name: 'Testosterone', unit: 'ng/mL', about: 'Higher levels can go with acne, extra hair growth or hair thinning.' },
  { key: 'fasting_insulin', name: 'Fasting insulin', unit: 'µIU/mL', about: 'Higher levels can point to insulin resistance, which is common with PCOS.' },
];

const rangeText = ({ low, high }, unit) => {
  const u = unit ? ` ${unit}` : '';
  return low !== undefined ? `${low} to ${high}${u}` : `${high}${u} or lower`;
};

// Two decimals, unless rounding would hide which side of the limit the ratio is on.
const formatRatio = (r) => {
  const short = Number(r.toFixed(2));
  return String((short > LAB_RANGES.lh_fsh_ratio.high) === (r > LAB_RANGES.lh_fsh_ratio.high) ? short : r);
};

// Decorative: the value, range and status are all written out beside it.
function RangeBar({ value, range, flagged }) {
  const low = range.low ?? 0;
  const max = range.high * 2;
  const pct = (v) => Math.min(100, Math.max(0, (v / max) * 100));
  return (
    <div className="relative h-5" aria-hidden="true">
      <div className="absolute inset-x-0 top-1.5 h-2 rounded-full bg-muted border border-border" />
      <div
        className="absolute top-1.5 h-2 bg-success/40 border-x-2 border-success"
        style={{ left: `${pct(low)}%`, width: `${pct(range.high) - pct(low)}%` }}
      />
      <div
        data-testid="range-marker"
        className={`absolute top-0 h-5 w-1.5 rounded-full ring-2 ring-card ${flagged ? 'bg-warning' : 'bg-foreground'}`}
        style={{ left: `calc(${pct(value)}% - ${(pct(value) / 100) * 0.375}rem)` }}
      />
    </div>
  );
}

function LabStatus({ flagged, label }) {
  const Icon = !flagged ? CheckCircle2 : label === 'Below range' ? ArrowDown : label === 'Above range' ? ArrowUp : AlertTriangle;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-md border ${flagged ? 'bg-warning/10 text-warning border-warning/30' : 'bg-success/10 text-success border-success/30'}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
    </span>
  );
}

function LabResults({ parsedValues, hasReport }) {
  const flags = labFlags(parsedValues);
  const ratio = lhFshRatio(parsedValues);
  const hasAnyLabValue = ratio !== null || LAB_TESTS.some((t) => toNum(parsedValues[t.key]) !== null);

  const rows = LAB_TESTS
    // Without a ratio there is nothing to show on its row; LH uses its own range.
    .filter((t) => t.key !== 'lh_fsh_ratio' || ratio !== null)
    .map((t) => {
      const isRatio = t.key === 'lh_fsh_ratio';
      const value = isRatio ? ratio : toNum(parsedValues[t.key]);
      const range = LAB_RANGES[t.key];
      const flagged = value === null ? null : isRatio ? outOfRange(value, range) : flags[t.key];
      const byRatio = t.key === 'lh' && ratio !== null;
      let status = null;
      if (flagged !== null) {
        if (byRatio) status = flagged ? 'Flagged by ratio' : 'Not flagged by ratio';
        else if (!flagged) status = 'In range';
        else status = range.low !== undefined && value < range.low ? 'Below range' : 'Above range';
      }
      return { ...t, value, range, flagged, byRatio, status, display: isRatio && value !== null ? formatRatio(value) : value };
    });

  return (
    <section aria-labelledby="labs-heading">
      <h2 id="labs-heading" className="font-display text-xl md:text-2xl font-semibold mb-3">Your lab results</h2>
      <Card>
        <CardContent className="p-0">
          {!hasAnyLabValue && (
            <p className="text-sm text-muted-foreground p-4 md:px-6 border-b">
              {hasReport
                ? "We couldn't read hormone values from this blood report. Check the summary, or upload a clearer copy."
                : 'No blood report was included in this assessment. Upload one to see your hormone values here.'}
            </p>
          )}
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.key} data-testid={`lab-${r.key}`} className="p-4 md:px-6 grid gap-x-6 gap-y-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center">
                <div>
                  <h3 className="text-sm font-semibold">{r.name}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">{r.about}</p>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    {r.value === null
                      ? <span className="text-sm text-muted-foreground">Not in report</span>
                      : <span className="text-lg font-semibold tabular">{r.display} <span className="text-sm font-normal text-muted-foreground">{r.unit}</span></span>}
                    {r.status && <LabStatus flagged={r.flagged} label={r.status} />}
                  </div>
                  {r.byRatio ? (
                    <p className="text-xs text-muted-foreground">With FSH in your report, LH is judged by the LH to FSH ratio, not by a range of its own.</p>
                  ) : (
                    <>
                      {r.value !== null && <RangeBar value={r.value} range={r.range} flagged={r.flagged} />}
                      <p className="text-xs text-muted-foreground tabular">Usual range: {rangeText(r.range, r.unit)}</p>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground border-t p-4 md:px-6">
            Usual ranges differ between labs and with the day of your cycle, so compare with the ranges printed on your report. This is a screening aid, not a diagnosis.
          </p>
        </CardContent>
      </Card>
    </section>
  );
}

// ══════════════════════════════════════════════════════════════════════
// Inline Doctor/Lab Search Panel
// ══════════════════════════════════════════════════════════════════════
function DoctorSearchPanel({ type, riskLevel, onClose }) {
  const hasGeo = typeof navigator !== 'undefined' && !!navigator.geolocation;
  const [location, setLocation] = useState(null);
  const [locationName, setLocationName] = useState('');
  const [loading, setLoading] = useState(hasGeo);
  const [error, setError] = useState(hasGeo ? '' : 'Location is not supported in this browser. Use the Google Maps link below.');

  const isLab = type === 'lab';

  const getSearchQuery = () => {
    if (isLab) return 'pathology+lab+blood+test+near+me';
    if (riskLevel === 'pcos_positive') return 'best+PCOS+specialist+gynecologist+near+me';
    if (riskLevel === 'at_risk') return 'gynecologist+endocrinologist+near+me';
    return 'gynecologist+women+health+near+me';
  };

  const getSeverityMessage = () => {
    if (isLab) {
      return {
        title: 'Nearby pathology labs and sample collection',
        subtitle: 'Get your hormone levels tested: LH, FSH, AMH, testosterone and fasting insulin',
        urgency: riskLevel === 'pcos_positive' ? 'Urgent testing recommended' : 'Recommended for screening',
        urgencyColor: riskLevel === 'pcos_positive' ? 'bg-destructive/10 text-destructive border-destructive/30' : 'bg-warning/10 text-warning border-warning/30',
      };
    }
    if (riskLevel === 'pcos_positive') {
      return { title: 'PCOS specialist consultation (urgent)', subtitle: 'Based on your results, we strongly recommend consulting a PCOS specialist as soon as possible', urgency: 'High priority: book within this week', urgencyColor: 'bg-destructive/10 text-destructive border-destructive/30' };
    }
    if (riskLevel === 'at_risk') {
      return { title: 'Gynecologist or endocrinologist consultation', subtitle: 'Your screening shows some risk indicators. A specialist visit can help with early intervention', urgency: 'Moderate priority: schedule within 2 weeks', urgencyColor: 'bg-warning/10 text-warning border-warning/30' };
    }
    return { title: 'Routine gynecologist check-up', subtitle: 'Maintain your health with regular screening visits', urgency: 'Routine: annual checkup recommended', urgencyColor: 'bg-success/10 text-success border-success/30' };
  };

  useEffect(() => {
    if (!hasGeo) return;
    let active = true;
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        if (!active) return;
        setLocation({ lat: latitude, lng: longitude });
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=12`);
          const data = await res.json();
          if (active) setLocationName(data.address?.city || data.address?.town || data.address?.state_district || 'your area');
        } catch { if (active) setLocationName('your area'); }
        if (active) setLoading(false);
      },
      () => {
        if (!active) return;
        setError('Location access was denied, so we can\'t show nearby results here. Use the Google Maps link below instead.');
        setLoading(false);
      },
      { timeout: 10000 }
    );
    return () => { active = false; };
  }, [hasGeo]);

  const searchQuery = getSearchQuery();
  const severity = getSeverityMessage();
  // The embed needs a Maps key from the environment; without one we skip the
  // map and keep the "open in Google Maps" links, which need no key.
  const getEmbedUrl = () => location && MAPS_KEY ? `https://www.google.com/maps/embed/v1/search?key=${encodeURIComponent(MAPS_KEY)}&q=${searchQuery}&center=${location.lat},${location.lng}&zoom=14` : null;
  const embedUrl = getEmbedUrl();
  const getGoogleMapsUrl = () => location ? `https://www.google.com/maps/search/${searchQuery}/@${location.lat},${location.lng},14z` : `https://www.google.com/maps/search/${searchQuery}`;

  const onlineLabLinks = [
    { name: 'Thyrocare', url: 'https://www.thyrocare.com/', desc: 'Affordable hormone panel tests with home sample collection' },
    { name: 'Practo', url: 'https://www.practo.com/tests', desc: 'Book lab tests online with free home sample pickup' },
    { name: '1mg Labs', url: 'https://www.1mg.com/labs', desc: 'PCOS hormone profile packages with doorstep collection' },
  ];

  return (
    <div className="mt-4 border border-border rounded-xl overflow-hidden bg-card animate-in slide-in-from-top-2 duration-300">
      <div className="bg-secondary text-secondary-foreground p-4 border-b border-border">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {isLab ? <FlaskConical className="h-5 w-5 flex-shrink-0" /> : <Stethoscope className="h-5 w-5 flex-shrink-0" />}
            <div>
              <h3 className="font-semibold text-sm">{severity.title}</h3>
              <p className="text-secondary-foreground/80 text-xs mt-0.5">{severity.subtitle}</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="w-7 h-7 rounded-md hover:bg-background/60 flex items-center justify-center flex-shrink-0">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="px-4 pt-3">
        <span className={`inline-block text-xs font-medium px-3 py-1 rounded-full border ${severity.urgencyColor}`}>{severity.urgency}</span>
      </div>
      <div className="px-4 pt-3 pb-2">
        {locationName && (
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <MapPin className="h-3 w-3" /> Showing results near <span className="font-medium text-foreground">{locationName}</span>
          </p>
        )}
      </div>
      {loading ? (
        <div className="flex items-center justify-center py-12 px-4">
          <Loader2 className="h-6 w-6 animate-spin text-primary mr-3" />
          <span className="text-sm text-muted-foreground">Detecting your location...</span>
        </div>
      ) : error ? (
        <div className="py-8 px-4 text-center space-y-3">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button size="sm" variant="outline" onClick={() => window.open(getGoogleMapsUrl(), '_blank', 'noopener,noreferrer')}>
            <ExternalLink className="mr-2 h-3.5 w-3.5" /> {isLab ? 'Find labs on Google Maps' : 'Find doctors on Google Maps'}
          </Button>
        </div>
      ) : (
        <div className="px-4 pb-4 space-y-3">
          {embedUrl ? (
            <div className="rounded-md overflow-hidden border">
              <iframe title={isLab ? "Nearby Labs" : "Nearby Doctors"} src={embedUrl} width="100%" height="350" style={{ border: 0 }} allowFullScreen loading="lazy" className="rounded-md" />
            </div>
          ) : (
            <p className="text-xs text-muted-foreground rounded-md border border-dashed p-4 text-center">
              The map preview isn't available right now. Open Google Maps to see {isLab ? 'labs' : 'doctors'} near you.
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <Button size="sm" className="flex-1" onClick={() => window.open(getGoogleMapsUrl(), '_blank', 'noopener,noreferrer')}>
              <ExternalLink className="mr-2 h-3.5 w-3.5" /> {isLab ? 'View all labs on Google Maps' : 'View all doctors on Google Maps'}
            </Button>
            {!isLab && riskLevel === 'pcos_positive' && (
              <Button size="sm" variant="outline" className="flex-1" onClick={() => window.open(location ? `https://www.google.com/maps/search/endocrinologist+hormone+specialist+near+me/@${location.lat},${location.lng},14z` : `https://www.google.com/maps/search/endocrinologist+hormone+specialist+near+me`, '_blank', 'noopener,noreferrer')}>
                <ExternalLink className="mr-2 h-3.5 w-3.5" /> Also find endocrinologists
              </Button>
            )}
          </div>
          {isLab && (
            <div className="mt-3">
              <p className="text-sm font-medium mb-2">Online sample collection services</p>
              <div className="space-y-2">
                {onlineLabLinks.map((lab) => (
                  <a key={lab.name} href={lab.url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between p-3 rounded-md border hover:border-primary/30 hover:bg-primary/5 transition-colors group">
                    <div>
                      <p className="text-sm font-medium group-hover:text-primary transition-colors">{lab.name}</p>
                      <p className="text-xs text-muted-foreground">{lab.desc}</p>
                    </div>
                    <ExternalLink className="h-4 w-4 text-muted-foreground group-hover:text-primary flex-shrink-0 ml-3" />
                  </a>
                ))}
              </div>
            </div>
          )}
          {embedUrl && <p className="text-[11px] text-muted-foreground text-center pt-2">Click map pins to see doctor names, ratings, reviews and directions</p>}
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// Exercise preview panel — YouTube tutorial search link
// ──────────────────────────────────────────────────────────────────────

function ExerciseVideoPanel({ exerciseName, onClose }) {
  const [videoId, setVideoId] = useState(null);
  const [videoLoading, setVideoLoading] = useState(true);
  const [videoError, setVideoError] = useState(false);

  const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${exerciseName} exercise tutorial for women beginners PCOS`)}`;

  // Each panel is mounted for one exercise (it unmounts on close), so the
  // initial state above is already the "loading" state for this request.
  useEffect(() => {
  let active = true;
  api.get(`/api/exercise-video?q=${encodeURIComponent(exerciseName)}`)
    .then(data => {
      if (!active) return;
      if (data.videoId) {
        setVideoId(data.videoId);
      } else {
        setVideoError(true);
      }
    })
    .catch(() => { if (active) setVideoError(true); })
    .finally(() => { if (active) setVideoLoading(false); });
  return () => { active = false; };
}, [exerciseName]);

  return (
    <div className="mt-2 rounded-md overflow-hidden border border-border bg-card animate-in slide-in-from-top-2 duration-200">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-muted/60 border-b border-border">
        <div className="flex items-center gap-2">
          <Play className="h-3.5 w-3.5 text-primary" />
          <p className="text-xs font-semibold">How to: {exerciseName}</p>
          {videoLoading && <span className="text-[10px] text-muted-foreground">Finding video...</span>}
          {videoId && !videoLoading && <span className="text-[10px] bg-success/10 text-success px-1.5 py-0.5 rounded-full">Video ready</span>}
        </div>
        <button onClick={onClose} aria-label="Close video" className="w-6 h-6 rounded-md hover:bg-background flex items-center justify-center transition-colors">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Main content */}
      <div className="flex flex-col">

        {/* Embedded YouTube video */}
        <div className="flex-1 flex flex-col">
          {videoLoading && (
            <div className="flex-1 flex flex-col items-center justify-center py-10 gap-3">
              <div className="w-8 h-8 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
              <p className="text-xs text-muted-foreground">Finding the best video for "{exerciseName}"...</p>
            </div>
          )}

          {!videoLoading && videoId && (
            <>
              <iframe
                title={`${exerciseName} tutorial`}
                src={`https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1&autoplay=0`}
                width="100%"
                height="240"
                style={{ border: 0, display: 'block' }}
                allowFullScreen
                allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              />
              <div className="px-3 py-2 flex items-center justify-between bg-muted/40">
                <p className="text-[11px] text-muted-foreground">Check your form before starting</p>
                <a href={ytSearchUrl} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline">
                  More videos <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </>
          )}

          {!videoLoading && videoError && (
            <div className="flex-1 flex flex-col items-center justify-center p-5 gap-3">
              <p className="text-xs text-muted-foreground text-center">Couldn't load the video here. Watch it on YouTube instead.</p>
              <a href={ytSearchUrl} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-medium transition-colors">
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current flex-shrink-0" aria-hidden="true">
                  <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1C4.5 20.4 12 20.4 12 20.4s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1C24 15.9 24 12 24 12s0-3.9-.5-5.8zM9.7 15.5V8.5l6.3 3.5-6.3 3.5z" />
                </svg>
                Watch on YouTube
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// Exercise Plan Card — wraps sections + per-exercise Watch button state
// ──────────────────────────────────────────────────────────────────────
function ExercisePlanCard({ plan, riskColor, intensityColor }) {
  const [openVideoKey, setOpenVideoKey] = useState(null); // "sectionIdx-exIdx"

  const toggleVideo = (key) => setOpenVideoKey(prev => prev === key ? null : key);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className={`text-lg ${riskColor}`}>{plan.label}</CardTitle>
          <span className="text-[11px] bg-muted text-muted-foreground font-medium px-2 py-0.5 rounded-full">
            Tap an exercise to watch a tutorial
          </span>
        </div>
        <p className="text-xs text-muted-foreground">{plan.tagline}</p>
      </CardHeader>
      <CardContent className="space-y-6">
        {(plan.sections || []).map((section, si) => (
          <div key={section.category}>
            <h4 className="font-semibold text-sm mb-3 pb-2 border-b">{section.category}</h4>
            <div className="space-y-2">
              {(section.exercises || []).map((ex, ei) => {
                const key = `${si}-${ei}`;
                const isOpen = openVideoKey === key;
                return (
                  <div key={ei}>
                    <div
                      className={`flex items-center justify-between p-3 rounded-md border transition-colors duration-200 cursor-pointer
                        ${isOpen
                          ? 'border-primary/30 bg-secondary/60'
                          : 'hover:bg-muted/30 hover:border-primary/30'
                        }`}
                      onClick={() => toggleVideo(key)}
                      role="button"
                      tabIndex={0}
                      aria-expanded={isOpen}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleVideo(key); } }}
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-semibold tabular flex items-center justify-center flex-shrink-0">{ei + 1}</span>
                        <div>
                          <p className="font-medium text-sm">{ex.name}</p>
                          <p className="text-xs text-muted-foreground">{ex.detail}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md capitalize ${intensityColor(ex.intensity)}`}>{ex.intensity}</span>
                        <span className={`text-[11px] font-medium px-2 py-1 rounded-md border transition-colors duration-200 flex items-center gap-1
                          ${isOpen
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background text-primary border-primary/30 hover:bg-secondary'
                          }`}>
                          {isOpen ? <><X className="h-3 w-3" /> Hide</> : <><Play className="h-3 w-3" /> Watch</>}
                        </span>
                      </div>
                    </div>
                    {isOpen && (
                      <ExerciseVideoPanel
                        exerciseName={ex.name}
                        category={section.category}
                        onClose={() => setOpenVideoKey(null)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        <div className="p-4 border-t bg-muted/30 rounded-b-xl -mx-6 -mb-6">
          <p className="text-xs text-muted-foreground text-center">
            {plan.tips || 'Always warm up before exercising, and listen to your body.'}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

// ══════════════════════════════════════════════════════════════════════
// AI-POWERED WELLNESS PLAN — Personalized Diet + Exercise
// ══════════════════════════════════════════════════════════════════════
function DietPrefSlider({ value, onChange, disabled }) {
  const isVeg = value === 'veg';
  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-sm font-medium">Your dietary preference</p>
      {/* A real button: focusable, and Space/Enter toggle it */}
      <button
        type="button"
        role="switch"
        aria-checked={!isVeg}
        aria-label="Non-vegetarian plan"
        aria-describedby="diet-pref-hint"
        disabled={disabled}
        onClick={() => onChange(isVeg ? 'nonveg' : 'veg')}
        className={`relative flex items-center w-52 h-11 rounded-full cursor-pointer select-none transition-colors duration-300 border border-border bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
          disabled ? 'opacity-60 cursor-not-allowed' : 'hover:border-primary/40'
        }`}
      >
        {/* Gliding pill */}
        <span
          className={`absolute top-1 h-8 w-[calc(50%-4px)] rounded-full flex items-center justify-center text-xs font-medium bg-primary text-primary-foreground transition-all duration-300 ease-in-out ${
            isVeg ? 'left-1' : 'left-[calc(50%+3px)]'
          }`}
        >
          {isVeg ? 'Veg' : 'Non-veg'}
        </span>
        {/* Labels */}
        <span className={`flex-1 text-center text-xs font-medium transition-colors duration-200 ${isVeg ? 'text-foreground' : 'text-muted-foreground'}`}>Veg</span>
        <span className={`flex-1 text-center text-xs font-medium transition-colors duration-200 ${!isVeg ? 'text-foreground' : 'text-muted-foreground'}`}>Non-veg</span>
      </button>
      <p id="diet-pref-hint" className="text-[11px] text-muted-foreground">
        {isVeg ? 'Plan will be 100% vegetarian: no meat, fish or eggs' : 'Plan may include chicken, fish and eggs (no red meat)'}
      </p>
    </div>
  );
}

function WellnessPlanSection({ riskLevel, riskScore, parsedValues, aiSummary, profile }) {
  const [activeTab, setActiveTab] = useState('diet');
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [generated, setGenerated] = useState(false);
  const [dietPref, setDietPref] = useState('veg');
  const [planPref, setPlanPref] = useState('veg'); // the pref used for the currently shown plan

  const fetchPlan = async (prefOverride) => {
  const pref = prefOverride ?? dietPref;

  setLoading(true);
  setError('');

  try {
    const data = await api.post('/api/wellness', {
      riskLevel,
      riskScore,
      parsedValues,
      aiSummary,
      profile,
      dietaryPreference: pref,
    });

    setPlan(data);
    setPlanPref(pref);
    setGenerated(true);
  } catch (err) {
    console.error('Wellness plan error:', err);
    setError('Failed to generate your wellness plan. Please try again.');
  } finally {
    setLoading(false);
  }
};

  // Generate the first (vegetarian) plan once when the section mounts.
  const autoFetchedRef = useRef(false);
  useEffect(() => {
    if (autoFetchedRef.current) return;
    autoFetchedRef.current = true;
    fetchPlan('veg');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount; fetchPlan reads the latest props itself
  }, []);

  const intensityColor = (i) => {
    const l = (i || '').toLowerCase();
    if (l === 'high') return 'bg-secondary text-secondary-foreground';
    if (l === 'moderate') return 'bg-muted text-foreground';
    return 'bg-muted text-muted-foreground';
  };

  const riskColor = riskLevel === 'pcos_positive' ? 'text-destructive' : riskLevel === 'at_risk' ? 'text-warning' : 'text-success';

  // Check if the user has changed pref since last generation
  const prefChanged = generated && dietPref !== planPref;

  return (
    <div className="mt-10">
      <div className="flex items-center justify-between mb-2 gap-3">
        <h2 className="font-display text-2xl font-semibold">Your wellness plan</h2>
        <span className={AI_BADGE_CLASS}>Personalized by AI</span>
      </div>
      <p className="text-muted-foreground text-sm mb-6">Generated by AI from your hormone levels, BMI and screening results</p>

      {/* ── Veg / Non-Veg Slider ── */}
      {!loading && (
        <div className="mb-6 p-5 rounded-xl border border-border bg-card">
          <DietPrefSlider value={dietPref} onChange={setDietPref} disabled={loading} />
          {prefChanged && (
            <div className="mt-4 flex flex-col items-center gap-2 animate-in slide-in-from-bottom-1 duration-200">
              <p className="text-xs text-warning font-medium flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5" /> You changed your preference. Regenerate the plan to apply it.
              </p>
              <Button
                size="sm"
                onClick={() => fetchPlan(dietPref)}
                disabled={loading}
              >
                Regenerate as {dietPref === 'veg' ? 'vegetarian' : 'non-veg'}
              </Button>
            </div>
          )}
        </div>
      )}

      {loading && (
        <Card>
          <CardContent className="py-16 flex flex-col items-center justify-center text-center space-y-4">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <div>
              <p className="font-semibold text-sm">Generating your personalized plan...</p>
              <p className="text-xs text-muted-foreground mt-1">
                Creating a {dietPref === 'veg' ? 'vegetarian' : 'non-veg'} plan based on your hormone levels and BMI
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {error && !loading && (
        <Card>
          <CardContent className="py-12 text-center space-y-4">
            <p className="text-destructive text-sm">{error}</p>
            <Button onClick={() => fetchPlan(dietPref)} variant="outline" size="sm"><RefreshCw className="mr-2 h-3.5 w-3.5" /> Try again</Button>
          </CardContent>
        </Card>
      )}

      {plan && !loading && (
        <>
          <div className="flex gap-2 mb-6">
            <button onClick={() => setActiveTab('diet')} aria-pressed={activeTab === 'diet'} className={`flex-1 py-2.5 px-4 rounded-md text-sm font-medium transition-colors ${activeTab === 'diet' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
              Diet planner
              <span className={`ml-1.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full ${activeTab === 'diet' ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-background text-muted-foreground'}`}>
                {planPref === 'veg' ? 'Veg' : 'Non-veg'}
              </span>
            </button>
            <button onClick={() => setActiveTab('exercise')} aria-pressed={activeTab === 'exercise'} className={`flex-1 py-2.5 px-4 rounded-md text-sm font-medium transition-colors ${activeTab === 'exercise' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
              Exercise plan
            </button>
          </div>

          {activeTab === 'diet' && plan.diet && (
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <CardTitle className={`text-lg ${riskColor}`}>{plan.diet.label}</CardTitle>
                  <span className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-primary/20 bg-secondary text-secondary-foreground">
                    {planPref === 'veg' ? 'Vegetarian plan' : 'Non-veg plan'}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{plan.diet.tagline}</p>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-muted/50">
                        <th className="text-left p-3 font-medium text-xs text-muted-foreground w-[90px]">Day</th>
                        <th className="text-left p-3 font-medium text-xs text-muted-foreground">Breakfast</th>
                        <th className="text-left p-3 font-medium text-xs text-muted-foreground">Snack</th>
                        <th className="text-left p-3 font-medium text-xs text-muted-foreground">Lunch</th>
                        <th className="text-left p-3 font-medium text-xs text-muted-foreground">Evening snack</th>
                        <th className="text-left p-3 font-medium text-xs text-muted-foreground">Dinner</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(plan.diet.meals || []).map((meal, i) => (
                        <tr key={meal.day || i} className={`border-t ${i % 2 === 0 ? 'bg-card' : 'bg-muted/20'} hover:bg-primary/5 transition-colors`}>
                          <td className="p-3 font-semibold text-primary text-xs">{meal.day}</td>
                          <td className="p-3 text-xs">{meal.breakfast}</td>
                          <td className="p-3 text-xs text-muted-foreground">{meal.snack1}</td>
                          <td className="p-3 text-xs">{meal.lunch}</td>
                          <td className="p-3 text-xs text-muted-foreground">{meal.snack2}</td>
                          <td className="p-3 text-xs">{meal.dinner}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="p-4 border-t bg-muted/30">
                  <p className="text-xs text-muted-foreground text-center">
                    {plan.diet.tips || 'Drink 8–10 glasses of water a day, and consult a nutritionist for adjustments.'}
                  </p>
                </div>
              </CardContent>
            </Card>
          )}

          {activeTab === 'exercise' && plan.exercise && (
            <ExercisePlanCard plan={plan.exercise} riskColor={riskColor} intensityColor={intensityColor} />
          )}

          <div className="flex justify-center mt-4">
            <Button variant="outline" size="sm" onClick={() => fetchPlan(dietPref)} disabled={loading}><RefreshCw className="mr-2 h-3.5 w-3.5" /> Regenerate plan</Button>
          </div>
        </>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════
// Helper — detect clickable medical recommendations
// ══════════════════════════════════════════════════════════════════════
function getRecActionType(title) {
  const lower = (title || '').toLowerCase();
  if (lower.includes('consult') || lower.includes('gynecol') || lower.includes('endocrin') || lower.includes('specialist') || lower.includes('doctor') || lower.includes('appointment')) return 'doctor';
  if (lower.includes('hormon') || lower.includes('testing') || lower.includes('blood') || lower.includes('lab') || lower.includes('test')) return 'lab';
  return null;
}

// ══════════════════════════════════════════════════════════════════════
// Doctor Appointment Prep — AI-generated personalised questions
// ══════════════════════════════════════════════════════════════════════
function DoctorPrepCard({ riskLevel, parsedValues, aiSummary }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);

  const [error, setError] = useState('');

  const generate = async () => {
  // Reuse a good result; a failed or empty one is retried
  if (result?.questions?.length > 0) {
    setOpen(true);
    return;
  }

  setOpen(true);
  setLoading(true);
  setError('');

  try {
    const data = await api.post('/api/ai/doctor-prep', {
      riskLevel,
      parsedValues,
      aiSummary,
    });

    setResult({ ...data, questions: Array.isArray(data?.questions) ? data.questions : [] });
  } catch (err) {
    setResult(null);
    setError(err.message || 'Could not generate questions. Please try again.');
  } finally {
    setLoading(false);
  }
};

  const handleCopy = () => {
    if (!result?.questions?.length) return;
    const text = result.questions.map((q, i) => `${i + 1}. [${q.category}] ${q.question}\n   Why: ${q.why}`).join('\n\n');
    if (!navigator.clipboard?.writeText) { setError("Copying isn't available in this browser. Select the text to copy it."); return; }
    navigator.clipboard.writeText(text)
      .then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })
      .catch(() => setError("Couldn't copy to the clipboard. Select the text to copy it."));
  };

  return (
    <Card className="glass-card">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Stethoscope className="h-4 w-4 text-primary" /> Doctor appointment prep
          </CardTitle>
          <span className={AI_BADGE_CLASS}>AI</span>
        </div>
        <p className="text-xs text-muted-foreground">AI writes questions for your doctor based on your own hormone values, not generic advice.</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {!open ? (
          <button
            onClick={generate}
            className="w-full flex items-center justify-between p-4 rounded-md border border-dashed border-primary/30 hover:border-primary/60 hover:bg-secondary/50 transition-colors group"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-md bg-secondary flex items-center justify-center">
                <ClipboardList className="h-5 w-5 text-primary" />
              </div>
              <div className="text-left">
                <p className="text-sm font-semibold text-primary">Prepare for my doctor visit</p>
                <p className="text-xs text-muted-foreground">Get 6–8 personalized questions based on your lab results</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
          </button>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Your questions {result?.questions?.length > 0 && <span className="tabular text-muted-foreground">({result.questions.length})</span>}</p>
              <div className="flex gap-2">
                {result?.questions?.length > 0 && (
                  <button
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-md bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors"
                  >
                    {copied ? <><Check className="h-3 w-3" /> Copied</> : <><Copy className="h-3 w-3" /> Copy all</>}
                  </button>
                )}
                <button onClick={() => setOpen(false)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                  <X className="h-3 w-3" /> Close
                </button>
              </div>
            </div>

            {loading ? (
              <div className="flex flex-col items-center py-8 gap-3">
                <div className="w-8 h-8 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
                <p className="text-xs text-muted-foreground">Analysing your hormone values...</p>
              </div>
            ) : result?.questions?.length > 0 ? (
              <div className="space-y-2">
                {result.questions.map((q, i) => (
                  <div key={i} className="p-3 rounded-md border border-border hover:border-primary/30 transition-colors">
                    <div className="flex items-start gap-3">
                      <span className="w-6 h-6 rounded-full bg-secondary text-secondary-foreground text-xs font-semibold tabular flex items-center justify-center flex-shrink-0 mt-0.5">{i + 1}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-muted text-muted-foreground">
                            {q.category}
                          </span>
                        </div>
                        <p className="text-sm font-medium leading-snug">{q.question}</p>
                        <p className="text-xs text-muted-foreground mt-1">Why: {q.why}</p>
                      </div>
                    </div>
                  </div>
                ))}
                {result.appointmentTip && (
                  <div className="mt-3 p-3 rounded-md bg-secondary border border-primary/20">
                    <p className="text-xs font-medium text-secondary-foreground mb-1">Appointment tip</p>
                    <p className="text-xs text-muted-foreground">{result.appointmentTip}</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-4 space-y-3">
                <p className={`text-xs ${error ? 'text-destructive' : 'text-muted-foreground'}`} role={error ? 'alert' : undefined}>
                  {error || 'No questions were generated this time.'}
                </p>
                <Button size="sm" variant="outline" className="h-8 text-xs" onClick={generate}>
                  <RefreshCw className="mr-1 h-3 w-3" /> Try again
                </Button>
              </div>
            )}
            {error && result?.questions?.length > 0 && <p role="alert" className="text-xs text-destructive">{error}</p>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ══════════════════════════════════════════════════════════════════════
// Main Results Page
// ══════════════════════════════════════════════════════════════════════
export default function Results() {
  const { id } = useParams();
  const { user } = useAuth();
  const chartColors = useChartColors();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [openPanel, setOpenPanel] = useState(null);
  const [pdfError, setPdfError] = useState('');
  const [allAssessments, setAllAssessments] = useState([]);

  useEffect(() => {
  if (!user) return;

  api.get(`/api/assessments/${user.id}`)
    .then(d => setAllAssessments(Array.isArray(d) ? d : []))
    .catch(() => {});
  }, [user]);

  useEffect(() => {
  let active = true;
  const fetchData = async () => {
    try {
      const json = await api.get(`/api/assessments/detail/${id}`);
      if (!active) return;
      setData(json);
      setError(null);
    } catch (err) {
      console.error('Error fetching results:', err);
      if (!active) return;
      setError(err.status === 404
        ? "We couldn't find this assessment. It may have been deleted."
        : 'Failed to load assessment details. Please check your connection and try again.');
    } finally {
      if (active) setLoading(false);
    }
  };

  if (id) {
    fetchData();
  }
  return () => { active = false; };
}, [id]);

  const handleDownloadPDF = () => {
    if (!data) return;
    const { assessment } = data;
    const recommendations = Array.isArray(data.recommendations) ? data.recommendations : [];
    const pv = assessment?.blood_report?.parsed_values || {};
    const doc = new jsPDF();
    const brand = hexToRgb(colors.primary);
    const darkGray = hexToRgb(colors.ink);
    const lightGray = hexToRgb(colors.muted);

    // Header
    doc.setFillColor(...brand);
    doc.rect(0, 0, 210, 40, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.setFont('helvetica', 'bold');
    doc.text('CycleSync', 15, 20);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text('PCOS Screening Report', 15, 28);
    doc.text(`Generated: ${new Date().toLocaleDateString('en', { year: 'numeric', month: 'long', day: 'numeric' })}`, 15, 35);

    let y = 52;
    // Risk (colour + text)
    doc.setTextColor(...hexToRgb(riskHex(assessment.risk_level)));
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(`Risk level: ${riskLabel(assessment.risk_level)}`, 15, y);
    doc.setTextColor(...darkGray);
    // `??` so a genuine score of 0 prints as 0, not N/A
    doc.text(`Score: ${toNum(assessment.risk_score) ?? 'N/A'}/100`, 150, y);
    y += 12;

    // AI Summary
    doc.setFontSize(12);
    doc.text('AI Summary', 15, y);
    y += 7;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...lightGray);
    const summaryLines = doc.splitTextToSize(assessment.ai_summary || 'No summary', 180);
    doc.text(summaryLines, 15, y);
    y += summaryLines.length * 5 + 8;

    // Clinical Values
    if (y > 240) { doc.addPage(); y = 20; }
    doc.setTextColor(...darkGray);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('Clinical Values', 15, y);
    y += 7;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    const flags = labFlags(pv);
    const vals = [
      ['LH', 'lh', 'mIU/mL'], ['FSH', 'fsh', 'mIU/mL'], ['AMH', 'amh', 'ng/mL'],
      ['Testosterone', 'testosterone', 'ng/mL'], ['Fasting Insulin', 'fasting_insulin', 'µIU/mL']
    ];
    vals.forEach(([label, key, unit]) => {
      const val = toNum(pv[key]);
      const status = flags[key] === true ? '  (flagged)' : flags[key] === false ? '  (in range)' : '';
      doc.setTextColor(...lightGray);
      doc.text(val === null ? `${label}: Not in report` : `${label}: ${val} ${unit}${status}`, 15, y);
      y += 5;
    });
    y += 5;

    // Recommendations
    ['diet', 'exercise', 'lifestyle', 'medical'].forEach(cat => {
      const catRecs = recommendations.filter(r => r.category === cat);
      if (catRecs.length === 0) return;
      if (y > 260) { doc.addPage(); y = 20; }
      doc.setTextColor(...brand);
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text(`${cat.charAt(0).toUpperCase() + cat.slice(1)} Recommendations`, 15, y);
      y += 6;
      catRecs.forEach(rec => {
        doc.setFontSize(9);
        const descLines = doc.splitTextToSize(rec.description || '', 175);
        // Keep a recommendation's title and text on the same page
        if (y + 4 + descLines.length * 4 > 280) { doc.addPage(); y = 20; }
        doc.setTextColor(...darkGray);
        doc.setFont('helvetica', 'bold');
        doc.text(`• ${rec.title || ''}`, 15, y);
        y += 4;
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...lightGray);
        doc.text(descLines, 18, y);
        y += descLines.length * 4 + 3;
      });
      y += 3;
    });

    // Footer
    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(7);
      doc.setTextColor(...lightGray);
      doc.text('CycleSync is a screening tool only. Not a substitute for professional medical diagnosis.', 15, 287);
      doc.text(`Page ${i} of ${pageCount}`, 185, 287);
    }

    const created = new Date(assessment.created_at);
    doc.save(`CycleSync_Report_${toLocalDateStr(Number.isNaN(created.getTime()) ? new Date() : created)}.pdf`);
  };

  const handleDownloadClick = () => {
    setPdfError('');
    try {
      handleDownloadPDF();
    } catch (err) {
      console.error('PDF export failed:', err);
      setPdfError("We couldn't create the PDF. Please try again.");
    }
  };

  if (loading) return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <div className="flex-1 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    </div>
  );

  if (error || !data) return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <div className="flex-1 flex items-center justify-center flex-col space-y-4">
        <p className="text-destructive font-medium">{error || "Data not found"}</p>
        <Button asChild><Link to="/dashboard">Back to dashboard</Link></Button>
      </div>
    </div>
  );

  const { assessment } = data;
  const recommendations = Array.isArray(data.recommendations) ? data.recommendations : [];
  const parsedValues = assessment?.blood_report?.parsed_values || {};

  let BannerIcon = ShieldCheck;
  let bannerColors = "bg-success/10 border-success/40";
  let bannerTextColor = "text-success";
  let bannerMessage = "No PCOS indicators detected. Keep maintaining your healthy habits.";
  if (assessment.risk_level === 'pcos_positive') {
    BannerIcon = ShieldAlert;
    bannerColors = "bg-destructive/10 border-destructive/40";
    bannerTextColor = "text-destructive";
    bannerMessage = "Our AI has detected indicators consistent with PCOS.";
  } else if (assessment.risk_level === 'at_risk') {
    BannerIcon = AlertTriangle;
    bannerColors = "bg-warning/10 border-warning/40";
    bannerTextColor = "text-warning";
    bannerMessage = "Some indicators suggest you may develop PCOS. Early action helps.";
  }

  const groupedRecs = {
    diet: recommendations.filter(r => r.category === 'diet'),
    exercise: recommendations.filter(r => r.category === 'exercise'),
    lifestyle: recommendations.filter(r => r.category === 'lifestyle'),
    medical: recommendations.filter(r => r.category === 'medical'),
  };

  // Render function rather than an inline component: an inline component is a
  // new type each render, which remounted the open doctor/lab panel (and
  // re-requested location) whenever anything on the page changed.
  const renderMedicalRec = (rec) => {
    const actionType = getRecActionType(rec.title);
    const isPanelOpen = openPanel?.recId === rec.id;
    return (
      <div key={rec.id}>
        <div className="group relative">
          <div className="flex justify-between items-start">
            <h4 className="font-semibold text-sm mb-1 pr-16">{rec.title}</h4>
            {rec.frequency && (
              <span className="text-[11px] bg-secondary text-secondary-foreground font-medium px-2 py-0.5 rounded-full flex-shrink-0">{rec.frequency}</span>
            )}
          </div>
          <p className="text-sm text-muted-foreground mb-3">{rec.description}</p>
          <div className="flex items-center gap-2 flex-wrap">
            {actionType && (
              <Button size="sm" className="h-8 text-xs" variant={isPanelOpen ? "secondary" : "default"} onClick={() => setOpenPanel(isPanelOpen ? null : { recId: rec.id, type: actionType })}>
                {actionType === 'doctor' ? <><Stethoscope className="h-3 w-3 mr-1" /> {isPanelOpen ? 'Hide doctors' : 'Find doctors nearby'}</> : <><FlaskConical className="h-3 w-3 mr-1" /> {isPanelOpen ? 'Hide labs' : 'Find labs nearby'}</>}
                {isPanelOpen ? <ChevronUp className="h-3 w-3 ml-1" /> : <ChevronDown className="h-3 w-3 ml-1" />}
              </Button>
            )}
          </div>
        </div>
        {isPanelOpen && <DoctorSearchPanel type={actionType} riskLevel={assessment.risk_level} onClose={() => setOpenPanel(null)} />}
      </div>
    );
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <main className="flex-1 overflow-y-auto w-full">
        <div className="p-4 md:p-8 max-w-5xl mx-auto space-y-8 pb-24 md:pb-8">
          <div className="flex justify-between items-center gap-3">
            <h1 className="font-display text-2xl md:text-3xl font-semibold">Assessment details</h1>
            <Button variant="outline" size="sm" onClick={handleDownloadClick}><Download className="mr-2 h-4 w-4" /> Download report</Button>
          </div>
          {pdfError && <p role="alert" className="text-sm text-destructive -mt-4">{pdfError}</p>}

          {/* Risk result: colour, icon and text together */}
          <div className={`w-full px-4 py-3 rounded-xl border flex items-center gap-3 ${bannerColors}`} role="status">
            <BannerIcon className={`h-6 w-6 flex-shrink-0 ${bannerTextColor}`} aria-hidden="true" />
            <div className="flex-1 min-w-0">
              <p className={`text-base font-semibold ${bannerTextColor}`}>{riskLabel(assessment.risk_level)}</p>
              <p className="text-sm text-foreground">{bannerMessage}</p>
            </div>
            {assessment.risk_score !== null && assessment.risk_score !== undefined && (
              <div className="text-right flex-shrink-0">
                <p className={`text-lg font-semibold tabular ${bannerTextColor}`}>{assessment.risk_score}<span className="text-sm text-muted-foreground">/100</span></p>
                <p className="text-xs text-muted-foreground">Risk score</p>
              </div>
            )}
          </div>

          <LabResults parsedValues={parsedValues} hasReport={Boolean(assessment.blood_report_id)} />

          <Card>
            <CardHeader><CardTitle className="text-base">AI summary</CardTitle></CardHeader>
            <CardContent>
              <p className="text-muted-foreground leading-relaxed text-sm">{assessment.ai_summary}</p>
              <div className="mt-4 pt-4 border-t flex flex-col sm:flex-row sm:justify-between gap-1 text-xs text-muted-foreground">
                <span>Assessed on {new Date(assessment.created_at).toLocaleDateString()}</span>
                <span>AI-generated summary. Screening only, not a diagnosis.</span>
              </div>
            </CardContent>
          </Card>

          <div>
            <h2 className="font-display text-2xl font-semibold mb-6 mt-8">Your personalized plan</h2>
            {recommendations.length === 0 && (
              <p className="text-sm text-muted-foreground -mt-3">No recommendations were saved with this assessment. The wellness plan below is still personalized to your results.</p>
            )}
            <div className="grid md:grid-cols-2 gap-6">
              {Object.entries(groupedRecs).map(([cat, recs]) => {
                if (recs.length === 0) return null;
                const isMedical = cat === 'medical';
                return (
                  <Card key={cat} className={`h-full ${isMedical ? 'md:col-span-2 border-primary/30' : ''}`}>
                    <CardHeader className="pb-3 border-b">
                      <CardTitle className="text-lg text-primary flex items-center gap-2">
                        {isMedical && <Stethoscope className="h-5 w-5" />}
                        {cat.charAt(0).toUpperCase() + cat.slice(1)} insights
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-4 space-y-5">
                      {isMedical ? (
                        recs.map(rec => renderMedicalRec(rec))
                      ) : (
                        recs.map(rec => {
                          return (
                            <div key={rec.id} className="group relative">
                              <div className="flex justify-between items-start">
                                <h4 className="font-semibold text-sm mb-1 pr-16">{rec.title}</h4>
                                {rec.frequency && <span className="text-[11px] bg-secondary text-secondary-foreground font-medium px-2 py-0.5 rounded-full flex-shrink-0">{rec.frequency}</span>}
                              </div>
                              <p className="text-sm text-muted-foreground mb-2">{rec.description}</p>

                            </div>
                          );
                        })
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>

          {/* AI-Powered Wellness Plan */}
          {/* Progress Chart — Risk Score Over Time */}
          {allAssessments.length > 1 && (
            <Card className="glass-card">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-primary" /> Risk score over time
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={200}>
                  <AreaChart data={allAssessments.slice().reverse().map(a => ({
                    date: new Date(a.created_at).toLocaleDateString('en', { month: 'short', day: 'numeric' }),
                    score: a.risk_score || 0,
                    level: riskLabel(a.risk_level)
                  }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 12, fill: chartColors.muted }} axisLine={{ stroke: chartColors.border }} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: chartColors.muted }} axisLine={false} tickLine={false} width={32} />
                    <Tooltip cursor={{ stroke: chartColors.border }} content={({ active, payload }) => active && payload?.length ? (
                      <div className="surface-raised p-2 rounded-md text-xs">
                        <p className="font-semibold">{payload[0].payload.date}</p>
                        <p>Score: <span className="font-semibold tabular">{payload[0].value}</span>/100</p>
                        <p className="text-muted-foreground">{payload[0].payload.level}</p>
                      </div>
                    ) : null} />
                    <Area type="monotone" dataKey="score" stroke={chartColors.primary} fill={chartColors.primary} fillOpacity={chartColors.isDark ? 0.18 : 0.12} strokeWidth={2} dot={{ r: 3, fill: chartColors.surface, stroke: chartColors.primary, strokeWidth: 2 }} activeDot={{ r: 4, fill: chartColors.primary, stroke: chartColors.surface }} />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}

          <WellnessPlanSection
            riskLevel={assessment.risk_level}
            riskScore={assessment.risk_score}
            parsedValues={parsedValues}
            aiSummary={assessment.ai_summary}
            profile={data.profile || {}}
          />

          {/* ═══ AI Symptom Pattern Analysis ═══ */}
          <SymptomPatternsCard userId={user?.id} />

          {/* ═══ AI Smart Diet Swap ═══ */}
          <DietSwapCard riskLevel={assessment.risk_level} />

          {/* ═══ Doctor Appointment Prep AI ═══ */}
          <DoctorPrepCard
            riskLevel={assessment.risk_level}
            parsedValues={parsedValues}
            aiSummary={assessment.ai_summary}
          />

          <div className="bg-muted p-4 rounded-xl text-center mt-12 mb-8">
            <p className="text-xs text-muted-foreground max-w-2xl mx-auto">
              <strong>Disclaimer:</strong> CycleSync is a screening and educational tool designed to highlight potential indicators of PCOS based on uploaded reports. It is <strong>not</strong> a substitute for professional medical diagnosis or treatment. Always consult with a qualified endocrinologist or gynecologist.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

// ═══ AI Symptom Patterns Component ═══
function SymptomPatternsCard({ userId }) {
  const [patterns, setPatterns] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchPatterns = async () => {
  if (!userId) return;

  setLoading(true);
  setError('');

  try {
    const data = await api.post('/api/ai/symptom-patterns', {
      userId,
    });

    setPatterns(data);
  } catch (error) {
    console.error('Error fetching symptom patterns:', error);
    setPatterns(null);
    setError(error.message || "Couldn't analyze your symptoms right now. Please try again.");
  } finally {
    setLoading(false);
  }
};

  return (
    <Card className="glass-card">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Brain className="h-4 w-4 text-primary" /> Symptom pattern analysis
          </CardTitle>
          <div className="flex items-center gap-2">
            <span className={AI_BADGE_CLASS}>AI</span>
            {!patterns && (
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={fetchPatterns} disabled={loading}>
                {loading ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Sparkles className="h-3 w-3 mr-1" />}
                Analyze patterns
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-2">
            <div className="h-4 skeleton-shimmer rounded w-3/4" />
            <div className="h-3 skeleton-shimmer rounded w-full" />
            <div className="h-3 skeleton-shimmer rounded w-2/3" />
          </div>
        ) : patterns?.patterns?.length > 0 ? (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">{patterns.summary}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {patterns.patterns.map((p, i) => (
                <div key={i} className={`p-3 rounded-md border ${
                  p.severity === 'warning' ? 'bg-warning/5 border-warning/30'
                  : p.severity === 'positive' ? 'bg-success/5 border-success/30'
                  : 'bg-muted/40 border-border'
                }`}>
                  <p className={`text-xs font-semibold mb-1 flex items-center gap-1 ${
                    p.severity === 'warning' ? 'text-warning' : p.severity === 'positive' ? 'text-success' : ''
                  }`}>
                    {p.severity === 'warning' && <AlertTriangle className="h-3 w-3 flex-shrink-0" />}
                    {p.severity === 'positive' && <CheckCircle2 className="h-3 w-3 flex-shrink-0" />}
                    {p.title}
                  </p>
                  <p className="text-xs text-muted-foreground">{p.description}</p>
                </div>
              ))}
            </div>
            {patterns.mostCommon && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                <span>Most frequent: <span className="font-semibold text-foreground">{patterns.mostCommon}</span></span>
                <span>Trend: <span className="font-semibold capitalize text-foreground">{patterns.trend}</span></span>
              </div>
            )}
          </div>
        ) : patterns ? (
          <p className="text-xs text-muted-foreground text-center py-3">{patterns.summary || 'Not enough data yet. Log symptoms daily on the dashboard.'}</p>
        ) : error ? (
          <p role="alert" className="text-xs text-destructive text-center py-3">{error}</p>
        ) : (
          <p className="text-xs text-muted-foreground text-center py-3">Select "Analyze patterns" to get insights from your symptom logs.</p>
        )}
      </CardContent>
    </Card>
  );
}

// ═══ AI Smart Diet Swap Component ═══
function DietSwapCard({ riskLevel }) {
  const [swap, setSwap] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const meals = ['White Rice', 'White Bread', 'Sugary Cereal', 'Pasta', 'Fried Snacks', 'Ice Cream', 'Soda', 'Chips'];

  const fetchSwap = async (meal) => {
  setLoading(true);
  setError('');

  try {
    const data = await api.post('/api/ai/diet-swap', {
      currentMeal: meal || meals[Math.floor(Math.random() * meals.length)],
      mealType: 'any',
      riskLevel,
    });

    setSwap(data);
  } catch (error) {
    console.error('Error fetching diet swap:', error);
    setSwap(null);
    setError(error.message || "Couldn't find a swap right now. Please try again.");
  } finally {
    setLoading(false);
  }
};

  return (
    <Card className="glass-card">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-primary" /> Smart diet swap
          </CardTitle>
          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => fetchSwap()} disabled={loading}>
            {loading ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Sparkles className="h-3 w-3 mr-1" />}
            {swap ? 'Try another' : 'Get a swap'}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-2">
            <div className="h-4 skeleton-shimmer rounded w-1/2" />
            <div className="h-3 skeleton-shimmer rounded w-3/4" />
          </div>
        ) : swap ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex-1 bg-muted/40 border border-border rounded-md p-3 text-center">
                <p className="text-[11px] text-muted-foreground mb-1">Instead of</p>
                <p className="text-sm font-semibold">{swap.original}</p>
              </div>
              <ArrowRight className="h-5 w-5 text-muted-foreground flex-shrink-0" aria-hidden="true" />
              <div className="flex-1 bg-success/5 border border-success/30 rounded-md p-3 text-center">
                <p className="text-[11px] text-muted-foreground mb-1">Try this</p>
                <p className="text-sm font-semibold text-success">{swap.alternative}</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{swap.reason}</p>
            {swap.benefits?.length > 0 && (
              <div className="flex gap-2 flex-wrap">
                {swap.benefits.map((b, i) => (
                  <span key={i} className="text-[11px] bg-success/10 text-success px-2 py-0.5 rounded-md">✓ {b}</span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="text-center py-3">
            {error && <p role="alert" className="text-xs text-destructive mb-2">{error}</p>}
            <p className="text-xs text-muted-foreground">Select "Get a swap" or pick a food to find PCOS-friendly alternatives.</p>
            <div className="flex gap-1 flex-wrap justify-center mt-2">
              {meals.slice(0, 4).map(m => (
                <button key={m} onClick={() => fetchSwap(m)} className="text-[11px] px-2 py-1 rounded-md bg-muted hover:bg-muted/80 transition-colors">{m}</button>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
