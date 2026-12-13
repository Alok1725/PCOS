import { useEffect, useState, useRef, useSyncExternalStore } from 'react';

const PCOS_SUPPLEMENTS = [
  'Inositol (Myo-Inositol)',
  'D-Chiro-Inositol',
  'Myo-Inositol + D-Chiro-Inositol',
  'Metformin',
  'Vitamin D3',
  'Vitamin B12',
  'Vitamin B6',
  'Spearmint Tea',
  'Spearmint Extract',
  'Magnesium Glycinate',
  'Omega-3 Fish Oil',
  'NAC (N-Acetyl Cysteine)',
  'Berberine',
  'Zinc',
  'Iron',
  'Chromium Picolinate',
  'Coenzyme Q10',
  'Probiotics',
  'Evening Primrose Oil',
  'Ashwagandha',
  'Vitex (Chasteberry)',
  'Folate / Folic Acid',
];
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import Sidebar from '../components/layout/Sidebar';
import NotificationBell from '../components/NotificationBell';
import QuoteBanner from '../components/QuoteBanner';
import {
  Upload, FileText, Activity, Droplets, Smile, Frown, Meh, Moon as MoonIcon,
  Angry, ChevronLeft, ChevronRight, Flame, Sparkles, Heart, TrendingUp,
  Calendar, Zap, RefreshCw, Brain, AlertCircle, TrendingDown, CheckCircle2,
  Clock, Target, BarChart3, Pill, Camera, X as XIcon, Plus, Trash2
} from 'lucide-react';

import { api } from '../lib/api';
import { todayStr, toLocalDateStr, daysBetween } from '../utils/date';

const SYMPTOMS = [
  { id: 'acne', label: 'Acne' },
  { id: 'bloating', label: 'Bloating' },
  { id: 'fatigue', label: 'Fatigue' },
  { id: 'mood_swings', label: 'Mood swings' },
  { id: 'hair_loss', label: 'Hair loss' },
  { id: 'cramps', label: 'Cramps' },
  { id: 'headache', label: 'Headache' },
  { id: 'insomnia', label: 'Insomnia' },
];

const MOODS = [
  { id: 'happy', icon: Smile, label: 'Happy' },
  { id: 'neutral', icon: Meh, label: 'Okay' },
  { id: 'sad', icon: Frown, label: 'Sad' },
  { id: 'angry', icon: Zap, label: 'Stressed' },
  { id: 'tired', icon: MoonIcon, label: 'Tired' },
];

// Display labels for assessment risk levels (none | at_risk | pcos_positive)
const RISK_LABELS = {
  none: 'No PCOS indicators',
  at_risk: 'At risk',
  pcos_positive: 'PCOS indicators found',
};
const riskTextClass = (level) =>
  level === 'pcos_positive' ? 'text-destructive' : level === 'at_risk' ? 'text-warning' : 'text-success';
const riskBarClass = (level) =>
  level === 'pcos_positive' ? 'bg-destructive' : level === 'at_risk' ? 'bg-warning' : 'bg-success';

const DIGEST_MAX_AGE_MS = 60 * 60 * 1000;
const DIGEST_MIN_GAP_MS = 5 * 60 * 1000;
const DIGEST_QUIET_MS = 15 * 1000;

// Phones get two tabs; from md up both sections are on the page and the tabs are hidden.
const DASH_TABS = [
  { id: 'today', label: 'Today' },
  { id: 'insights', label: 'Insights and tools' },
];
const phoneQuery = window.matchMedia('(max-width: 767px)');
const subscribePhone = (onChange) => {
  phoneQuery.addEventListener('change', onChange);
  return () => phoneQuery.removeEventListener('change', onChange);
};

export default function Dashboard() {
  const isPhone = useSyncExternalStore(subscribePhone, () => phoneQuery.matches);
  const [tab, setTab] = useState('today');
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [assessments, setAssessments] = useState([]);
  const [loading, setLoading] = useState(true);

  // Widget states
  const [cycleLogs, setCycleLogs] = useState([]);
  const [calMonth, setCalMonth] = useState(new Date());
  const [todaySymptoms, setTodaySymptoms] = useState([]);
  const [symptomLogs, setSymptomLogs] = useState([]);
  const [waterGlasses, setWaterGlasses] = useState(0);
  const [moodLogs, setMoodLogs] = useState([]);
  const [todayMood, setTodayMood] = useState(null);
  const [tips, setTips] = useState([]);
  const [tipsLoading, setTipsLoading] = useState(false);
  const [activeTip, setActiveTip] = useState(0);

  // New: Phase 2 widgets
  const [weeklyDigest, setWeeklyDigest] = useState(null);
  const [digestLoading, setDigestLoading] = useState(false);
  const [riskTrend, setRiskTrend] = useState(null);
  const [trendLoading, setTrendLoading] = useState(false);

  // Supplement Tracker state
  const [supplements, setSupplements] = useState([]);
  const [suppLoading, setSuppLoading] = useState(false);
  const [newSuppName, setNewSuppName] = useState('');
  const [newSuppTiming, setNewSuppTiming] = useState('morning');
  const [addingSupp, setAddingSupp] = useState(false);
  const [showAddSupp, setShowAddSupp] = useState(false);
  const [suppError, setSuppError] = useState('');

  // Daily check-in save errors (symptoms, mood, water, period)
  const [logError, setLogError] = useState('');
  const [periodSaving, setPeriodSaving] = useState(false);

  // Food Scorer state
  const [foodImage, setFoodImage] = useState(null);   // base64
  const [foodMime, setFoodMime] = useState('image/jpeg');
  const [foodPreview, setFoodPreview] = useState(null);
  const [foodScore, setFoodScore] = useState(null);
  const [foodLoading, setFoodLoading] = useState(false);
  const [foodError, setFoodError] = useState('');

  const initialLoadRef = useRef(null);
  const aiTipsRef = useRef(null);
  const tipsReqRef = useRef(0);
  const foodPreviewRef = useRef(null);
  const digestRef = useRef(null);
  const trendRef = useRef(null);

  // Fetch all data
  useEffect(() => {
    if (!user) {
    initialLoadRef.current = null;
    return;
  }

  if (initialLoadRef.current === user.id) return;

  initialLoadRef.current = user.id;

  const userId = user.id;

    setLoading(true);
    setSuppLoading(true);

    Promise.all([
      api.get(`/api/profile/${userId}`).catch(() => null),
      api.get(`/api/assessments/${userId}`).catch(() => []),
      api.get(`/api/cycle/${userId}`).catch(() => []),
      api.get(`/api/symptoms/${userId}`).catch(() => []),
      api.get(`/api/water/${userId}?date=${todayStr()}`).catch(() => ({ glasses: 0 })),
      api.get(`/api/mood/${userId}`).catch(() => []),
      api.get(`/api/supplements/${userId}?date=${todayStr()}`).catch(() => []),
    ]).then(([prof, assess, cycles, symps, water, moods, supps]) => {
      setProfile(prof);
      setAssessments(Array.isArray(assess) ? assess : []);
      setCycleLogs(Array.isArray(cycles) ? cycles : []);
      setSymptomLogs(Array.isArray(symps) ? symps : []);
      setWaterGlasses(water?.glasses || 0);
      setMoodLogs(Array.isArray(moods) ? moods : []);
      setSupplements(Array.isArray(supps) ? supps : []);
      setSuppLoading(false);
      const today = todayStr();
      const todayLog = (Array.isArray(symps) ? symps : []).find(s => s.log_date === today);
      if (todayLog) setTodaySymptoms(todayLog.symptoms || []);
      const todayMoodLog = (Array.isArray(moods) ? moods : []).find(m => m.log_date === today);
      if (todayMoodLog) setTodayMood(todayMoodLog.mood);
      setLoading(false);
    });
  }, [user]);

  // Fetch AI tips
  useEffect(() => {
  if (!user || loading) return;

  const latestAssessmentId = assessments[0]?.id || 'none';
  const symptomKey = [...todaySymptoms].sort().join(',');
  const key = `${user.id}:${latestAssessmentId}:${symptomKey}`;

  if (aiTipsRef.current === key) return;

  // First load fetches right away; later symptom toggles wait until the user
  // stops clicking so a burst of toggles costs one AI call, not one per click.
  const isFirst = aiTipsRef.current === null;
  const latestRisk = assessments[0]?.risk_level || 'none';

  const timer = setTimeout(() => {
    aiTipsRef.current = key;
    const reqId = ++tipsReqRef.current;
    setTipsLoading(true);
    api.post('/api/ai/tips', {
      riskLevel: latestRisk,
      symptoms: todaySymptoms,
    })
      .then((data) => {
        // Ignore a slower, older response that lands after a newer request
        if (reqId === tipsReqRef.current) { setTips(data.tips || []); setActiveTip(0); }
      })
      .catch((err) => {
        console.error('AI tips error:', err);
      })
      .finally(() => {
        if (reqId === tipsReqRef.current) setTipsLoading(false);
      });
  }, isFirst ? 0 : 1500);

  return () => clearTimeout(timer);
}, [user, loading, assessments, todaySymptoms]);

  // Fetch AI Weekly Digest. The cached copy is reused until the logs change or it is
  // about an hour old; changes are batched so logging doesn't cost one AI call per click.
  const digestSignature = JSON.stringify([
    waterGlasses,
    symptomLogs.map(s => [s.log_date, s.symptoms]),
    moodLogs.map(m => [m.log_date, m.mood]),
    cycleLogs.map(c => [c.start_date, c.end_date]),
  ]);

  useEffect(() => {
    if (!user || loading) return;

    const cacheKey = `pcos-weekly-digest-${user.id}`;
    let cached = null;
    try { cached = JSON.parse(sessionStorage.getItem(cacheKey)); } catch { /* unreadable: fetch again */ }
    if (cached?.data) setWeeklyDigest(cached.data);

    const age = cached?.at ? Date.now() - cached.at : Infinity;
    const expired = age >= DIGEST_MAX_AGE_MS;
    if (!expired && cached.signature === digestSignature) return;

    // No digest or an old one: fetch now. Otherwise wait for a pause in logging,
    // and leave at least DIGEST_MIN_GAP_MS between calls.
    const wait = expired ? 0 : Math.max(DIGEST_QUIET_MS, DIGEST_MIN_GAP_MS - age);
    const timer = setTimeout(() => {
      const requestKey = `${user.id}:${digestSignature}`;
      if (digestRef.current === requestKey) return;
      digestRef.current = requestKey;
      if (!cached?.data) setDigestLoading(true);
      api.post('/api/ai/weekly-digest', {})
        .then((data) => {
          // Ignore an older response that lands after a newer request
          if (digestRef.current !== requestKey) return;
          setWeeklyDigest(data);
          sessionStorage.setItem(cacheKey, JSON.stringify({ data, at: Date.now(), signature: digestSignature }));
        })
        .catch((err) => {
          console.error('Weekly digest error:', err);
        })
        .finally(() => {
          if (digestRef.current === requestKey) setDigestLoading(false);
        });
    }, wait);

    return () => clearTimeout(timer);
  }, [user, loading, digestSignature]);

  // Fetch AI Risk Trend
  useEffect(() => {
  if (!user || loading || assessments.length < 2) return;

  const latestAssessmentId = assessments[0]?.id || 'none';
  const key = `${user.id}:${assessments.length}:${latestAssessmentId}`;

  if (trendRef.current === key) return;
  trendRef.current = key;

  setTrendLoading(true);

  api.post('/api/ai/risk-trend', {})
    .then((data) => {
      setRiskTrend(data);
    })
    .catch((err) => {
      console.error('Risk trend error:', err);
    })
    .finally(() => {
      setTrendLoading(false);
    });
}, [user, loading, assessments]);

  // Auto-rotate tips
  useEffect(() => {
    if (tips.length <= 1) return;
    const interval = setInterval(() => setActiveTip(p => (p + 1) % tips.length), 5000);
    return () => clearInterval(interval);
  }, [tips.length]);

  // ─── Handlers ─────────────────────────────────
  // Replace-or-add a log row (by id) so the heatmap, "days tracked" and the
  // 7-day mood strip reflect what was just saved without a reload.
  const upsertLog = (rows, row) => {
    if (!row?.id) return rows;
    return rows.some(r => r.id === row.id) ? rows.map(r => (r.id === row.id ? row : r)) : [row, ...rows];
  };

  const handleWater = async (action) => {
    const prev = waterGlasses;
    const next = action === 'add' ? Math.min(waterGlasses + 1, 12) : Math.max(waterGlasses - 1, 0);
    if (next === prev) return;
    setWaterGlasses(next);
    setLogError('');
    try {
      await api.post('/api/water', { glasses: next, date: todayStr() });
    } catch (err) {
      setWaterGlasses(prev);
      setLogError(err.message || "Couldn't save your water intake. Please try again.");
    }
  };

  const handleSymptomToggle = async (symptomId) => {
    const previous = todaySymptoms;
    const updated = todaySymptoms.includes(symptomId)
      ? todaySymptoms.filter(s => s !== symptomId)
      : [...todaySymptoms, symptomId];
    setTodaySymptoms(updated);
    setLogError('');
    try {
      const saved = await api.post('/api/symptoms', { symptoms: updated, severity: updated.length, date: todayStr() });
      setSymptomLogs(prevLogs => upsertLog(prevLogs, saved));
    } catch (err) {
      setTodaySymptoms(previous);
      setLogError(err.message || "Couldn't save your symptoms. Please try again.");
    }
  };

  const handleMood = async (moodId) => {
    const previous = todayMood;
    setTodayMood(moodId);
    setLogError('');
    try {
      const saved = await api.post('/api/mood', { mood: moodId, date: todayStr() });
      setMoodLogs(prevLogs => upsertLog(prevLogs, saved));
    } catch (err) {
      setTodayMood(previous);
      setLogError(err.message || "Couldn't save your mood. Please try again.");
    }
  };

  const handleLogPeriod = async () => {
    if (periodSaving) return;
    const today = todayStr();
    const ongoing = cycleLogs.find(c => !c.end_date);
    setPeriodSaving(true);
    setLogError('');
    try {
      if (ongoing) {
        const data = await api.patch(`/api/cycle/${ongoing.id}`, { endDate: today });
        setCycleLogs(prev => prev.map(c => c.id === ongoing.id ? { ...c, ...(data || {}), end_date: today } : c));
      } else {
        const data = await api.post('/api/cycle', { startDate: today });
        if (data?.id) setCycleLogs(prev => [data, ...prev]);
      }
    } catch (err) {
      setLogError(err.message || "Couldn't update your cycle. Please try again.");
    } finally {
      setPeriodSaving(false);
    }
  };

  // ─── Supplement handlers ──────────────────────────────
  const handleToggleSupp = async (supp) => {
    const next = !supp.takenToday;
    setSuppError('');
    setSupplements(prev => prev.map(s => s.id === supp.id ? { ...s, takenToday: next } : s));
    try {
      await api.patch(`/api/supplements/${supp.id}/toggle`, { taken: next, date: todayStr() });
    } catch (err) {
      setSupplements(prev => prev.map(s => s.id === supp.id ? { ...s, takenToday: !next } : s));
      setSuppError(err.message || "Couldn't update that supplement. Please try again.");
    }
  };

  const handleAddSupp = async () => {
    if (!newSuppName.trim() || addingSupp) return;
    setAddingSupp(true);
    setSuppError('');
    try {
      const data = await api.post('/api/supplements', { name: newSuppName.trim(), timing: newSuppTiming });
      setSupplements(prev => [...prev, data]);
      setNewSuppName('');
      setShowAddSupp(false);
    } catch (err) {
      setSuppError(err.message || "Couldn't add that supplement. Please try again.");
    } finally { setAddingSupp(false); }
  };

  const handleDeleteSupp = async (id) => {
    const snapshot = supplements;
    setSuppError('');
    setSupplements(prev => prev.filter(s => s.id !== id));
    try {
      await api.delete(`/api/supplements/${id}`);
    } catch (err) {
      setSupplements(snapshot);
      setSuppError(err.message || "Couldn't remove that supplement. Please try again.");
    }
  };

  // ─── Food Scorer handlers ─────────────────────────────
  // One object URL per chosen photo, released when it's replaced or on unmount.
  const setFoodPreviewUrl = (url) => {
    if (foodPreviewRef.current) URL.revokeObjectURL(foodPreviewRef.current);
    foodPreviewRef.current = url;
    setFoodPreview(url);
  };
  useEffect(() => () => {
    if (foodPreviewRef.current) URL.revokeObjectURL(foodPreviewRef.current);
  }, []);

  const resetFood = () => {
    setFoodPreviewUrl(null);
    setFoodImage(null);
    setFoodScore(null);
    setFoodError('');
  };

  const handleFoodImage = (e) => {
    const file = e.target.files?.[0];
    // Clear the input so choosing the same file again still fires onChange
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFoodError('Please choose an image file (JPG, PNG or WEBP).');
      return;
    }
    setFoodScore(null);
    setFoodError('');
    setFoodImage(null);
    const objectUrl = URL.createObjectURL(file);
    setFoodPreviewUrl(objectUrl);

    // Compress image via canvas before base64 encoding (avoids 413)
    const img = new Image();
    img.onerror = () => setFoodError("We couldn't read that image. Try a different photo.");
    img.onload = () => {
      const MAX = 800; // max dimension in px
      let { width, height } = img;
      if (width > MAX || height > MAX) {
        if (width > height) { height = Math.round(height * MAX / width); width = MAX; }
        else { width = Math.round(width * MAX / height); height = MAX; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.75); // JPEG, 75% quality
      setFoodMime('image/jpeg');
      setFoodImage(dataUrl.split(',')[1]); // base64 only
    };
    img.src = objectUrl;
  };

  const handleScoreFood = async () => {
    if (!foodImage) return;
    setFoodLoading(true);
    setFoodError('');
    try {
      const data = await api.post('/api/food-score', { imageBase64: foodImage, mimeType: foodMime, riskLevel });
      setFoodScore(data);
    } catch (err) { setFoodError(err.message || 'Failed to analyse. Please try again.'); }
    finally { setFoodLoading(false); }
  };

  // ─── Computed values ──────────────────────────
  const latestAssessment = assessments[0];
  const healthScore = latestAssessment?.risk_score ?? null;
  const riskLevel = latestAssessment?.risk_level || 'none';
  const firstName = profile?.full_name?.split(' ')[0] || 'there';

  const lastPeriod = cycleLogs[0];
  const daysSincePeriod = lastPeriod?.start_date
    ? Math.max(0, daysBetween(lastPeriod.start_date) ?? 0)
    : null;

  // Period prediction with accuracy
  const cycleLengths = [];
  for (let i = 0; i < cycleLogs.length - 1; i++) {
    if (cycleLogs[i].start_date && cycleLogs[i + 1].start_date) {
      const days = daysBetween(cycleLogs[i + 1].start_date, cycleLogs[i].start_date);
      if (days > 15 && days < 60) cycleLengths.push(days);
    }
  }
  const avgCycleLength = cycleLengths.length > 0 ? Math.round(cycleLengths.reduce((a, b) => a + b, 0) / cycleLengths.length) : 28;
  const nextPeriodDays = daysSincePeriod !== null ? Math.max(0, avgCycleLength - daysSincePeriod) : null;
  const predictionAccuracy = cycleLengths.length >= 3 ? Math.min(95, 60 + cycleLengths.length * 5) : cycleLengths.length > 0 ? 40 + cycleLengths.length * 10 : null;
  const ongoingPeriod = cycleLogs.find(c => !c.end_date);

  // Health score color
  const scoreColor = healthScore === null ? 'text-muted-foreground'
    : healthScore <= 30 ? 'text-success'
    : healthScore <= 60 ? 'text-warning'
    : 'text-destructive';
  const scoreRingColor = healthScore === null ? 'stroke-muted'
    : healthScore <= 30 ? 'stroke-success'
    : healthScore <= 60 ? 'stroke-warning'
    : 'stroke-destructive';
  const riskLabel = latestAssessment ? (RISK_LABELS[riskLevel] || riskLevel.replace('_', ' ')) : 'No assessment yet';

  // Calendar helpers
  const calYear = calMonth.getFullYear();
  const calMon = calMonth.getMonth();
  const daysInMonth = new Date(calYear, calMon + 1, 0).getDate();
  const firstDayOfWeek = new Date(calYear, calMon, 1).getDay();
  const calDays = [];
  for (let i = 0; i < firstDayOfWeek; i++) calDays.push(null);
  for (let d = 1; d <= daysInMonth; d++) calDays.push(d);

  const isPeriodDay = (day) => {
    if (!day) return false;
    const dateStr = `${calYear}-${String(calMon + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return cycleLogs.some(c => {
      const start = c.start_date;
      const end = c.end_date || todayStr();
      return dateStr >= start && dateStr <= end;
    });
  };

  const isToday = (day) => {
    if (!day) return false;
    const today = new Date();
    return day === today.getDate() && calMon === today.getMonth() && calYear === today.getFullYear();
  };

  // Symptom heatmap — last 30 days
  const heatmapDays = Array.from({ length: 30 }).map((_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (29 - i));
    const dateStr = toLocalDateStr(d);
    const log = symptomLogs.find(s => s.log_date === dateStr);
    const count = log?.symptoms?.length || 0;
    return { date: d, dateStr, count, day: d.getDate() };
  });

  const aiBadge = (
    <span className="text-[10px] font-medium bg-secondary text-secondary-foreground px-2 py-0.5 rounded-full">AI</span>
  );

  if (loading) return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <div className="flex-1 flex items-center justify-center">
        <div className="space-y-3 w-64">
          <div className="h-4 skeleton-shimmer rounded w-3/4 mx-auto" />
          <div className="h-4 skeleton-shimmer rounded w-full" />
          <div className="h-4 skeleton-shimmer rounded w-2/3 mx-auto" />
        </div>
      </div>
    </div>
  );

  // Inactive content is hidden with CSS, not unmounted, so nothing refetches.
  const tabPanelProps = (id) => ({
    id: `panel-${id}`,
    ...(isPhone && { role: 'tabpanel', 'aria-labelledby': `tab-${id}` }),
  });

  const handleTabKey = (e) => {
    const i = DASH_TABS.findIndex(t => t.id === tab);
    const last = DASH_TABS.length - 1;
    const next = {
      ArrowRight: i === last ? 0 : i + 1,
      ArrowLeft: i === 0 ? last : i - 1,
      Home: 0,
      End: last,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setTab(DASH_TABS[next].id);
    document.getElementById(`tab-${DASH_TABS[next].id}`)?.focus();
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <main className="flex-1 overflow-y-auto w-full pb-24 md:pb-0">
        <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6">

          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="font-display text-2xl md:text-3xl font-semibold">Hello, {firstName}</h1>
              <p className="text-sm text-muted-foreground mt-1">Here's your health overview for today</p>
            </div>
            <div className="flex items-center gap-2">
              <NotificationBell />
            </div>
          </div>

          {/* Quote Banner */}
          <QuoteBanner riskLevel={riskLevel} />

          {/* New accounts that skipped onboarding have no profile yet */}
          {!profile?.full_name && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-md border border-primary/30 bg-secondary/60 px-4 py-3">
              <div>
                <p className="text-sm font-medium">Finish setting up your profile</p>
                <p className="text-xs text-muted-foreground mt-0.5">Add your age, cycle history and symptoms so your insights and predictions are personal to you.</p>
              </div>
              <Button asChild size="sm" className="shrink-0">
                <Link to="/onboarding">Complete profile</Link>
              </Button>
            </div>
          )}

          <div role="tablist" aria-label="Dashboard sections" className="md:hidden grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted p-1">
            {DASH_TABS.map(t => (
              <button
                key={t.id}
                type="button"
                id={`tab-${t.id}`}
                role="tab"
                aria-selected={tab === t.id}
                aria-controls={`panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={handleTabKey}
                className={`min-h-[44px] rounded-md px-2 text-sm font-medium border ${tab === t.id ? 'border-primary bg-card text-primary' : 'border-transparent text-muted-foreground'}`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div {...tabPanelProps('today')} className={`space-y-6 ${tab === 'today' ? '' : 'max-md:hidden'}`}>
          {/* ═══ Overview: Health Score + Quick Stats ═══ */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Health Score Ring */}
            <Card className="glass-card">
              <CardContent className="p-4 sm:p-6 flex flex-row md:flex-col items-center gap-4 md:gap-0 h-full md:justify-center">
                <div className="relative w-24 h-24 md:w-32 md:h-32 md:mb-3 shrink-0">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                    <circle cx="60" cy="60" r="52" fill="none" strokeWidth="8" className="score-ring-bg" />
                    <circle
                      cx="60" cy="60" r="52" fill="none" strokeWidth="8"
                      className={`score-ring-fill ${scoreRingColor}`}
                      strokeLinecap="round"
                      strokeDasharray={`${2 * Math.PI * 52}`}
                      strokeDashoffset={healthScore !== null ? `${2 * Math.PI * 52 * (1 - healthScore / 100)}` : `${2 * Math.PI * 52}`}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className={`font-display text-2xl md:text-3xl font-medium tabular ${scoreColor}`}>{healthScore !== null ? healthScore : '—'}</span>
                    <span className="text-xs text-muted-foreground">Risk score</span>
                  </div>
                </div>
                <div className="flex flex-col items-start md:items-center gap-1 md:text-center">
                <p className={`text-sm font-medium ${latestAssessment ? riskTextClass(riskLevel) : 'text-muted-foreground'}`}>{riskLabel}</p>
                {latestAssessment ? (
                  <p className="text-xs text-muted-foreground">Based on your latest assessment</p>
                ) : (
                  <Link to="/upload" className="text-sm font-medium text-primary underline-offset-4 hover:underline">Upload a report to get your score</Link>
                )}
                </div>
              </CardContent>
            </Card>

            {/* Quick Stats */}
            <div className="md:col-span-2 grid grid-cols-2 gap-3">
              <Card className="glass-card">
                <CardContent className="p-4 sm:p-5">
                  <div className="w-8 h-8 rounded-md bg-secondary flex items-center justify-center mb-3">
                    <Calendar className="h-5 w-5 text-primary" />
                  </div>
                  <p className="font-display text-3xl font-medium tabular leading-none">{daysSincePeriod !== null ? daysSincePeriod : '—'}</p>
                  <p className="text-xs text-muted-foreground mt-2">Days since period</p>
                </CardContent>
              </Card>
              <Card className="glass-card">
                <CardContent className="p-4 sm:p-5">
                  <div className="w-8 h-8 rounded-md bg-secondary flex items-center justify-center mb-3">
                    <Target className="h-5 w-5 text-primary" />
                  </div>
                  <p className="font-display text-3xl font-medium tabular leading-none">{nextPeriodDays !== null ? `~${nextPeriodDays}` : '—'}</p>
                  <p className="text-xs text-muted-foreground mt-2">
                    Days to next cycle
                    {predictionAccuracy && <span className="ml-1 tabular">({predictionAccuracy}% accuracy)</span>}
                  </p>
                </CardContent>
              </Card>
              <Card className="glass-card">
                <CardContent className="p-4 sm:p-5">
                  <div className="w-8 h-8 rounded-md bg-secondary flex items-center justify-center mb-3">
                    <FileText className="h-5 w-5 text-primary" />
                  </div>
                  <p className="font-display text-3xl font-medium tabular leading-none">{assessments.length}</p>
                  <p className="text-xs text-muted-foreground mt-2">Assessments done</p>
                </CardContent>
              </Card>
              <Card className="glass-card">
                <CardContent className="p-4 sm:p-5">
                  <div className="w-8 h-8 rounded-md bg-secondary flex items-center justify-center mb-3">
                    <Flame className="h-5 w-5 text-primary" />
                  </div>
                  <p className="font-display text-3xl font-medium tabular leading-none">{symptomLogs.length}</p>
                  <p className="text-xs text-muted-foreground mt-2">Days tracked</p>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* ═══ Today: daily check-ins ═══ */}
          <section className="space-y-4" aria-labelledby="today-heading">
            <div>
              <h2 id="today-heading" className="max-md:sr-only font-display text-xl font-semibold">Today</h2>
              <p className="text-sm text-muted-foreground mt-0.5">Log how you're doing. It takes a few seconds.</p>
            </div>

            {logError && (
              <div role="alert" className="flex items-start justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                <span>{logError}</span>
                <button onClick={() => setLogError('')} aria-label="Dismiss" className="shrink-0 hover:opacity-70"><XIcon className="h-4 w-4" /></button>
              </div>
            )}

            {/* Symptom Tracker + Mood Journal */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Symptom Tracker */}
              <Card className="glass-card">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Activity className="h-4 w-4 text-primary" /> Today's symptoms
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {SYMPTOMS.map(s => {
                      const active = todaySymptoms.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          onClick={() => handleSymptomToggle(s.id)}
                          aria-pressed={active}
                          className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full border text-sm transition-colors duration-200
                            ${active
                              ? 'border-primary bg-secondary text-secondary-foreground font-medium'
                              : 'border-border bg-card text-foreground hover:bg-muted'
                            }
                          `}
                        >
                          {active && <CheckCircle2 className="h-3.5 w-3.5 -ml-1" aria-hidden="true" />}
                          <span className="leading-tight">{s.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {todaySymptoms.length > 0 && (
                    <p className="text-xs text-muted-foreground mt-3 text-center">
                      {todaySymptoms.length} symptom{todaySymptoms.length > 1 ? 's' : ''} logged today
                    </p>
                  )}
                </CardContent>
              </Card>

              {/* Mood Journal */}
              <Card className="glass-card">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Smile className="h-4 w-4 text-primary" /> How are you feeling?
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap justify-center gap-1 sm:gap-2 mb-3">
                    {MOODS.map(m => (
                      <button
                        key={m.id}
                        onClick={() => handleMood(m.id)}
                        aria-pressed={todayMood === m.id}
                        className={`flex flex-col items-center min-w-[52px] px-2 py-2 rounded-md border transition-colors duration-200
                          ${todayMood === m.id
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-transparent text-muted-foreground hover:bg-muted'
                          }
                        `}
                      >
                        <m.icon className="h-6 w-6" aria-hidden="true" />
                        <span className="text-xs font-medium mt-1">{m.label}</span>
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground text-center mt-4 mb-2">Past 7 days</p>
                  <div className="flex justify-center gap-1.5">
                    {Array.from({ length: 7 }).map((_, i) => {
                      const date = new Date(); date.setDate(date.getDate() - (6 - i));
                      const dateStr = toLocalDateStr(date);
                      const log = moodLogs.find(m => m.log_date === dateStr);
                      const moodData = log ? MOODS.find(m => m.id === log.mood) : null;
                      return (
                        <div key={i} className="flex flex-col items-center gap-0.5">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center ${moodData ? 'bg-primary/10 text-primary' : 'bg-muted'}`}
                            title={moodData ? moodData.label : 'Not logged'}
                            role="img"
                            aria-label={`${date.toLocaleDateString('en', { weekday: 'long' })}: ${moodData ? moodData.label : 'not logged'}`}
                          >
                            {moodData && <moodData.icon className="h-4 w-4" aria-hidden="true" />}
                          </div>
                          <span className="text-[10px] text-muted-foreground">{date.toLocaleDateString('en', { weekday: 'narrow' })}</span>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Cycle Calendar + Water Intake */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Cycle Tracker Calendar */}
              <Card className="glass-card md:col-span-2">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Heart className="h-4 w-4 text-primary" /> Cycle tracker
                    </CardTitle>
                    <div className="flex items-center gap-1">
                      <button onClick={() => setCalMonth(new Date(calYear, calMon - 1))} className="h-10 w-10 flex items-center justify-center rounded-md hover:bg-muted" aria-label="Previous month"><ChevronLeft className="h-4 w-4" /></button>
                      <span className="text-xs font-medium w-28 text-center">{calMonth.toLocaleString('default', { month: 'long', year: 'numeric' })}</span>
                      <button onClick={() => setCalMonth(new Date(calYear, calMon + 1))} className="h-10 w-10 flex items-center justify-center rounded-md hover:bg-muted" aria-label="Next month"><ChevronRight className="h-4 w-4" /></button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-7 gap-1 text-center mb-2">
                    {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => (
                      <span key={d} className="text-xs font-medium text-muted-foreground">{d}</span>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {calDays.map((day, i) => {
                      const period = isPeriodDay(day);
                      const td = isToday(day);
                      return (
                        <div
                          key={i}
                          className={`h-8 rounded-md flex items-center justify-center text-xs font-medium tabular
                            ${!day ? '' : period ? 'bg-primary text-primary-foreground' : td ? 'ring-2 ring-primary bg-primary/10 font-semibold' : 'hover:bg-muted cursor-default'}
                          `}
                        >
                          {day || ''}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-sm bg-primary" /> Period</span>
                      <span className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-sm ring-2 ring-primary" /> Today</span>
                    </div>
                    <Button size="sm" variant={ongoingPeriod ? 'outline' : 'default'} onClick={handleLogPeriod} disabled={periodSaving}>
                      {periodSaving ? 'Saving...' : ongoingPeriod ? 'End period' : 'Log period start'}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Water Intake */}
              <Card className="glass-card">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Droplets className="h-4 w-4 text-primary" /> Water intake
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-center gap-3 mb-3">
                    <button onClick={() => handleWater('remove')} aria-label="Remove a glass" className="w-10 h-10 rounded-md border border-input bg-card hover:bg-muted flex items-center justify-center text-lg font-semibold transition-transform active:scale-95">−</button>
                    <div className="text-center">
                      <span className="text-3xl font-semibold text-primary tabular">{waterGlasses}</span>
                      <span className="text-muted-foreground text-sm tabular">/8</span>
                    </div>
                    <button onClick={() => handleWater('add')} aria-label="Add a glass" className="w-10 h-10 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 flex items-center justify-center text-lg font-semibold transition-transform active:scale-95">+</button>
                  </div>
                  <div className="flex justify-center gap-1">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div key={i} className={`w-5 h-8 rounded-md border overflow-hidden flex items-end transition-colors duration-300 ${i < waterGlasses ? 'border-primary bg-primary/10' : 'bg-muted border-border'}`}>
                        <div className={`w-full water-fill ${i < waterGlasses ? 'h-full bg-primary' : 'h-0'}`} />
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground text-center mt-2">
                    {waterGlasses >= 8 ? 'Goal reached' : `${8 - waterGlasses} more to go`}
                  </p>
                </CardContent>
              </Card>
            </div>
          </section>

          </div>

          {/* ═══ Insights and tools ═══ */}
          <div {...tabPanelProps('insights')} className={tab === 'insights' ? '' : 'max-md:hidden'}>
          <section className="space-y-4 md:pt-6 md:border-t border-border" aria-labelledby="insights-heading">
            <div className="max-md:sr-only">
              <h2 id="insights-heading" className="font-display text-lg font-medium text-muted-foreground">Insights and tools</h2>
            </div>

            {/* Weekly Digest */}
            <Card className="glass-card">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Brain className="h-4 w-4 text-primary" /> Weekly health digest
                  </CardTitle>
                  {aiBadge}
                </div>
              </CardHeader>
              <CardContent>
                {digestLoading ? (
                  <div className="space-y-2">
                    <div className="h-4 skeleton-shimmer rounded w-full" />
                    <div className="h-3 skeleton-shimmer rounded w-3/4" />
                    <div className="h-3 skeleton-shimmer rounded w-1/2" />
                  </div>
                ) : weeklyDigest?.summary ? (
                  <div className="space-y-4">
                    <p className="text-sm text-muted-foreground leading-relaxed">{weeklyDigest.summary}</p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {/* Highlights */}
                      {weeklyDigest.highlights?.length > 0 && (
                        <div className="bg-success/5 rounded-md p-3 border border-success/30">
                          <p className="text-xs font-medium text-success mb-1.5 flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> Highlights</p>
                          <ul className="space-y-1 list-disc pl-4 marker:text-muted-foreground">
                            {weeklyDigest.highlights.map((h, i) => (
                              <li key={i} className="text-xs text-muted-foreground">{h}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {/* Improvements */}
                      {weeklyDigest.improvements?.length > 0 && (
                        <div className="bg-warning/5 rounded-md p-3 border border-warning/30">
                          <p className="text-xs font-medium text-warning mb-1.5 flex items-center gap-1"><AlertCircle className="h-3.5 w-3.5" /> To improve</p>
                          <ul className="space-y-1 list-disc pl-4 marker:text-muted-foreground">
                            {weeklyDigest.improvements.map((h, i) => (
                              <li key={i} className="text-xs text-muted-foreground">{h}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {/* Tracking Score */}
                      <div className="bg-secondary rounded-md p-3 border border-primary/20 flex flex-col items-center justify-center text-center">
                        <p className="text-xs font-medium text-secondary-foreground mb-1">Tracking score</p>
                        <p className="text-3xl font-semibold text-primary tabular">{typeof weeklyDigest.trackingScore === 'number' ? weeklyDigest.trackingScore : '—'}<span className="text-sm text-muted-foreground">/10</span></p>
                        <p className="text-xs text-muted-foreground mt-1">{weeklyDigest.encouragement}</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-4">
                    <Brain className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
                    <p className="text-xs text-muted-foreground">Track daily to unlock your weekly digest.</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Symptom Heatmap + AI Risk Trend */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Symptom Heatmap */}
              <Card className="glass-card">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-primary" /> 30-day symptom heatmap
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-10 gap-1">
                    {heatmapDays.map((d, i) => {
                      const intensity = d.count === 0 ? 'bg-muted' : d.count <= 2 ? 'bg-primary/25' : d.count <= 4 ? 'bg-primary/55' : 'bg-primary';
                      return (
                        <div key={i} className="relative group">
                          <div className={`w-full aspect-square rounded-sm ${intensity} cursor-default`} />
                          <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-foreground text-background text-[10px] px-1.5 py-0.5 rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none z-10">
                            {d.date.toLocaleDateString('en', { month: 'short', day: 'numeric' })}: {d.count} symptom{d.count === 1 ? '' : 's'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between mt-3">
                    <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                      <span>Less</span>
                      <div className="w-3 h-3 rounded-sm bg-muted" />
                      <div className="w-3 h-3 rounded-sm bg-primary/25" />
                      <div className="w-3 h-3 rounded-sm bg-primary/55" />
                      <div className="w-3 h-3 rounded-sm bg-primary" />
                      <span>More</span>
                    </div>
                    <span className="text-[10px] text-muted-foreground tabular">{symptomLogs.length} day{symptomLogs.length === 1 ? '' : 's'} logged</span>
                  </div>
                </CardContent>
              </Card>

              {/* AI Risk Trend */}
              <Card className="glass-card">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-primary" /> Risk trend
                    </CardTitle>
                    {aiBadge}
                  </div>
                </CardHeader>
                <CardContent>
                  {trendLoading ? (
                    <div className="space-y-2">
                      <div className="h-4 skeleton-shimmer rounded w-3/4" />
                      <div className="h-3 skeleton-shimmer rounded w-full" />
                      <div className="h-3 skeleton-shimmer rounded w-2/3" />
                    </div>
                  ) : riskTrend?.analysis ? (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        {riskTrend.analysis.trend === 'improving' ? (
                          <div className="w-8 h-8 rounded-full bg-success/10 flex items-center justify-center"><TrendingDown className="h-4 w-4 text-success" /></div>
                        ) : riskTrend.analysis.trend === 'worsening' ? (
                          <div className="w-8 h-8 rounded-full bg-warning/10 flex items-center justify-center"><TrendingUp className="h-4 w-4 text-warning" /></div>
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center"><BarChart3 className="h-4 w-4 text-muted-foreground" /></div>
                        )}
                        <div>
                          <p className={`text-sm font-medium capitalize ${riskTrend.analysis.trend === 'improving' ? 'text-success' : riskTrend.analysis.trend === 'worsening' ? 'text-warning' : ''}`}>{riskTrend.analysis.trend}</p>
                          <p className="text-xs text-muted-foreground">{riskTrend.assessmentCount} assessments analyzed</p>
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">{riskTrend.analysis.summary}</p>
                      <div className="bg-secondary rounded-md p-2.5">
                        <p className="text-xs font-medium text-secondary-foreground">{riskTrend.analysis.celebration}</p>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-4">
                      <BarChart3 className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
                      <p className="text-xs text-muted-foreground">Upload at least 2 reports to see your risk trend analysis</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* AI Tips + Recent Assessments */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* AI Tips Carousel */}
              <Card className={`glass-card overflow-hidden ${assessments.length > 0 ? '' : 'md:col-span-2'}`}>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-primary" /> Health tips
                    </CardTitle>
                    {aiBadge}
                  </div>
                </CardHeader>
                <CardContent>
                  {tipsLoading ? (
                    <div className="space-y-2">
                      <div className="h-4 skeleton-shimmer rounded w-3/4" />
                      <div className="h-3 skeleton-shimmer rounded w-full" />
                      <div className="h-3 skeleton-shimmer rounded w-2/3" />
                    </div>
                  ) : tips.length > 0 ? (
                    <div className="relative min-h-[100px]">
                      <div key={activeTip}>
                        <p className="text-sm font-medium">{tips[activeTip]?.title}</p>
                        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{tips[activeTip]?.tip}</p>
                      </div>
                      <div className="flex justify-center gap-1 mt-3">
                        {tips.map((_, i) => (
                          <button
                            key={i}
                            onClick={() => setActiveTip(i)}
                            aria-label={`Show tip ${i + 1}`}
                            className={`h-1.5 rounded-full transition-all ${i === activeTip ? 'w-4 bg-primary' : 'w-1.5 bg-muted-foreground/30'}`}
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-4">
                      <Sparkles className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
                      <p className="text-xs text-muted-foreground">Upload a report to get personalized tips.</p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Recent Assessments */}
              {assessments.length > 0 && (
                <Card className="glass-card">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm">Recent assessments</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2">
                      {assessments.slice(0, 3).map((a) => (
                        <Link key={a.id} to={`/results/${a.id}`} className="flex items-center justify-between p-3 rounded-md border hover:bg-muted/50 transition-colors group">
                          <div className="flex items-center gap-3">
                            <div className={`w-1.5 h-8 rounded-full ${riskBarClass(a.risk_level)}`} />
                            <div>
                              <p className="text-sm font-medium group-hover:text-primary transition-colors">Assessment, {new Date(a.created_at).toLocaleDateString()}</p>
                              <p className="text-xs text-muted-foreground">
                                <span className={`font-medium ${riskTextClass(a.risk_level)}`}>{RISK_LABELS[a.risk_level] || a.risk_level?.replace('_', ' ')}</span>
                                <span className="ml-2 tabular">Score {a.risk_score}/100</span>
                              </p>
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                        </Link>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>

            {/* Supplement Tracker */}
            <Card className="glass-card">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Pill className="h-4 w-4 text-primary" /> Supplement and medication tracker
                  </CardTitle>
                  <button
                    onClick={() => setShowAddSupp(v => !v)}
                    className="flex items-center gap-1 text-sm font-medium min-h-[36px] px-3 rounded-md bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
                <p className="text-xs text-muted-foreground">Track daily supplements such as inositol, vitamin D and spearmint.</p>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* Add supplement form */}
                {showAddSupp && (
                  <div className="flex items-center gap-2 p-3 rounded-md bg-muted/50 border border-border">
                    <input
                      type="text" placeholder="Supplement name"
                      list="supp-suggestions"
                      value={newSuppName} onChange={e => setNewSuppName(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleAddSupp()}
                      className="flex-1 text-xs bg-transparent outline-none placeholder:text-muted-foreground"
                      autoFocus
                    />
                    <datalist id="supp-suggestions">
                      {PCOS_SUPPLEMENTS.map(s => <option key={s} value={s} />)}
                    </datalist>
                    <select
                      value={newSuppTiming} onChange={e => setNewSuppTiming(e.target.value)}
                      className="text-xs bg-background border border-input rounded-md px-1.5 py-1"
                    >
                      <option value="morning">Morning</option>
                      <option value="with_meal">With meal</option>
                      <option value="evening">Evening</option>
                      <option value="bedtime">Bedtime</option>
                    </select>
                    <button onClick={handleAddSupp} disabled={addingSupp || !newSuppName.trim()}
                      className="text-xs font-medium px-3 py-1 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors">
                      {addingSupp ? 'Adding...' : 'Add'}
                    </button>
                    <button onClick={() => setShowAddSupp(false)} aria-label="Cancel" className="text-muted-foreground hover:text-foreground"><XIcon className="h-3.5 w-3.5" /></button>
                  </div>
                )}

                {suppError && (
                  <p role="alert" className="text-xs text-destructive">{suppError}</p>
                )}

                {suppLoading ? (
                  <div className="flex items-center gap-2 py-4">
                    <div className="w-4 h-4 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
                    <p className="text-xs text-muted-foreground">Loading supplements...</p>
                  </div>
                ) : supplements.length === 0 ? (
                  <div className="text-center py-6 space-y-2">
                    <Pill className="h-8 w-8 text-muted-foreground/30 mx-auto" />
                    <p className="text-xs text-muted-foreground">No supplements added yet.</p>
                    <button onClick={() => setShowAddSupp(true)} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"><Plus className="h-3.5 w-3.5" /> Add your first supplement</button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {supplements.map(s => {
                      const timingLabels = { morning: 'Morning', with_meal: 'With meal', evening: 'Evening', bedtime: 'Bedtime' };
                      return (
                        <div key={s.id} className={`flex items-center gap-3 p-3 rounded-md border transition-colors duration-200 ${
                          s.takenToday ? 'border-primary/30 bg-secondary/60' : 'border-border hover:bg-muted/30'
                        }`}>
                          {/* Checkbox */}
                          <button
                            onClick={() => handleToggleSupp(s)}
                            aria-pressed={!!s.takenToday}
                            aria-label={s.takenToday ? `Mark ${s.name} as not taken` : `Mark ${s.name} as taken`}
                            className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 transition-colors duration-200 ${
                              s.takenToday
                                ? 'bg-primary text-primary-foreground'
                                : 'border-2 border-muted-foreground/30 hover:border-primary'
                            }`}
                          >
                            {s.takenToday && <CheckCircle2 className="h-4 w-4" />}
                          </button>

                          {/* Name + hint */}
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm font-medium leading-tight ${s.takenToday ? 'line-through text-muted-foreground' : ''}`}>{s.name}</p>
                            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                              <span className="text-xs text-muted-foreground">{timingLabels[s.timing] || s.timing}</span>
                              {s.hint?.hint && <span className="text-[10px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded-md">{s.hint.hint}</span>}
                            </div>
                          </div>

                          {/* Delete */}
                          <button onClick={() => handleDeleteSupp(s.id)} aria-label={`Remove ${s.name}`} className="h-9 w-9 -mr-1.5 flex items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-muted transition-colors flex-shrink-0">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                    <p className="text-xs text-muted-foreground text-center pt-1 tabular">
                      {supplements.filter(s => s.takenToday).length}/{supplements.length} taken today
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Food PCOS Scorer */}
            <Card className="glass-card">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Camera className="h-4 w-4 text-primary" /> Food PCOS scorer
                  </CardTitle>
                  {aiBadge}
                </div>
                <p className="text-xs text-muted-foreground">Upload a photo of your meal. AI rates it from 0 to 100 for PCOS-friendliness and suggests a swap.</p>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col sm:flex-row gap-4">
                  {/* Upload area */}
                  <div className="sm:w-48 flex-shrink-0">
                    <label htmlFor="food-upload" className={`flex flex-col items-center justify-center w-full h-36 rounded-md border-2 border-dashed cursor-pointer transition-colors ${
                      foodPreview ? 'border-transparent p-0 overflow-hidden' : 'border-border hover:border-primary/50 bg-muted/40'
                    }`}>
                      {foodPreview ? (
                        <img src={foodPreview} alt="Meal preview" className="w-full h-full object-cover rounded-md" />
                      ) : (
                        <div className="flex flex-col items-center gap-2 text-center p-4">
                          <Camera className="h-8 w-8 text-muted-foreground" />
                          <p className="text-xs text-muted-foreground">Click to upload a meal photo</p>
                          <p className="text-[10px] text-muted-foreground">JPG, PNG, WEBP</p>
                        </div>
                      )}
                    </label>
                    <input id="food-upload" type="file" accept="image/*" className="hidden" onChange={handleFoodImage} />
                    {foodPreview && (
                      <Button
                        size="sm"
                        onClick={handleScoreFood}
                        disabled={foodLoading || !foodImage}
                        className="mt-2 w-full text-xs"
                      >
                        {foodLoading ? 'Analysing...' : 'Score my meal'}
                      </Button>
                    )}
                  </div>

                  {/* Results */}
                  <div className="flex-1">
                    {!foodPreview && (
                      <div className="flex flex-col items-center justify-center h-36 text-center gap-2">
                        <p className="text-xs text-muted-foreground">Upload a photo of your meal to get your PCOS score</p>
                      </div>
                    )}
                    {foodLoading && (
                      <div className="flex flex-col items-center justify-center h-36 gap-3">
                        <div className="w-8 h-8 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
                        <p className="text-xs text-muted-foreground">Identifying your food...</p>
                      </div>
                    )}
                    {foodError && <p className="text-xs text-destructive mt-4">{foodError}</p>}
                    {foodScore && !foodLoading && (
                      <div className="space-y-3">
                        {/* Score meter */}
                        <div className="flex items-center gap-4">
                          <div className="relative w-20 h-20 flex-shrink-0">
                            <svg viewBox="0 0 80 80" className="w-full h-full -rotate-90">
                              <circle cx="40" cy="40" r="32" fill="none" strokeWidth="7" className="stroke-muted" />
                              <circle cx="40" cy="40" r="32" fill="none" strokeWidth="7"
                                strokeLinecap="round"
                                strokeDasharray={`${2 * Math.PI * 32}`}
                                strokeDashoffset={foodScore.score !== null ? `${2 * Math.PI * 32 * (1 - foodScore.score / 100)}` : `${2 * Math.PI * 32}`}
                                className={foodScore.score >= 70 ? 'stroke-success' : foodScore.score >= 40 ? 'stroke-warning' : 'stroke-destructive'}
                                style={{ transition: 'stroke-dashoffset 1s ease' }}
                              />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center">
                              <span className={`text-lg font-semibold tabular ${foodScore.score >= 70 ? 'text-success' : foodScore.score >= 40 ? 'text-warning' : 'text-destructive'}`}>
                                {foodScore.score ?? '?'}
                              </span>
                              <span className="text-[10px] text-muted-foreground">/ 100</span>
                            </div>
                          </div>
                          <div>
                            <p className={`text-sm font-semibold ${foodScore.score >= 70 ? 'text-success' : foodScore.score >= 40 ? 'text-warning' : 'text-destructive'}`}>
                              {foodScore.verdict}
                            </p>
                            <p className="text-xs text-muted-foreground mt-0.5">{foodScore.message}</p>
                            {foodScore.swapTip && (
                              <p className="text-xs mt-1.5 bg-secondary text-secondary-foreground px-2 py-1 rounded-md">
                                <span className="font-medium">Swap:</span> {foodScore.swapTip}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Foods detected */}
                        {foodScore.foods?.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {foodScore.positives?.map((p, i) => (
                              <span key={i} className="text-xs bg-success/10 text-success px-2 py-0.5 rounded-md">✓ {p.split(' —')[0].split(':')[0]}</span>
                            ))}
                            {foodScore.negatives?.map((n, i) => (
                              <span key={i} className="text-xs bg-warning/10 text-warning px-2 py-0.5 rounded-md">✗ {n.split(' —')[0].split(':')[0]}</span>
                            ))}
                          </div>
                        )}

                        <button onClick={resetFood} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                          <RefreshCw className="h-3 w-3" /> Try another meal
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </section>
          </div>

        </div>
      </main>
    </div>
  );
}
