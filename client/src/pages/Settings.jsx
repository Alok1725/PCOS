import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import Sidebar from '../components/layout/Sidebar';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Bell, Trash2, Download, Shield, Clock, AlertTriangle, ChevronUp, ChevronDown, Check } from 'lucide-react';

import { api } from '../lib/api';
import { todayStr } from '../utils/date';

// ═══ Custom Clock Time Picker ═══
function ClockTimePicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  // Fully controlled: everything is derived from `value`, so the saved time
  // shows once settings load (copying it into state once left it at 9:00 AM).
  // Accepts "HH:MM" or "HH:MM:SS" from the database.
  const [rawHour, rawMinute] = String(value || '09:00').split(':').map(Number);
  const hour = Number.isInteger(rawHour) && rawHour >= 0 && rawHour < 24 ? rawHour : 9;
  const minute = Number.isInteger(rawMinute) && rawMinute >= 0 && rawMinute < 60 ? rawMinute : 0;
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 || 12;
  const displayMinute = minute;

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const updateTime = (h, m, p) => {
    let h24 = h;
    if (p === 'AM' && h === 12) h24 = 0;
    else if (p === 'PM' && h !== 12) h24 = h + 12;
    onChange(`${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
  };

  const adjustHour = (delta) => {
    const newH = ((displayHour - 1 + delta + 12) % 12) + 1;
    updateTime(newH, displayMinute, period);
  };

  const adjustMinute = (delta) => {
    const newM = (displayMinute + delta + 60) % 60;
    updateTime(displayHour, newM, period);
  };

  const togglePeriod = () => {
    const newP = period === 'AM' ? 'PM' : 'AM';
    updateTime(displayHour, displayMinute, newP);
  };

  // Format for display
  const formattedTime = `${displayHour}:${String(displayMinute).padStart(2, '0')} ${period}`;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Reminder time, ${formattedTime}. Change time`}
        className="flex shrink-0 items-center gap-2 whitespace-nowrap min-h-[40px] px-3 py-2 rounded-md border border-input bg-background hover:bg-muted/50 transition-colors"
      >
        <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
        <span className="text-sm font-medium tabular">{formattedTime}</span>
      </button>

      {open && (
        <div role="dialog" aria-label="Set reminder time" className="surface-raised absolute right-0 bottom-12 rounded-xl z-50 p-4 w-56">
          <p className="text-xs font-medium text-muted-foreground mb-3 text-center">Set reminder time</p>

          <div className="flex items-center justify-center gap-2">
            {/* Hour */}
            <div className="flex flex-col items-center">
              <button type="button" aria-label="Increase hour" onClick={() => adjustHour(1)} className="p-1 rounded-md hover:bg-muted transition-colors">
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="w-12 h-12 rounded-md bg-secondary flex items-center justify-center">
                <span className="text-xl font-semibold text-secondary-foreground tabular">{String(displayHour).padStart(2, '0')}</span>
              </div>
              <button type="button" aria-label="Decrease hour" onClick={() => adjustHour(-1)} className="p-1 rounded-md hover:bg-muted transition-colors">
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="text-[11px] text-muted-foreground mt-0.5">Hour</span>
            </div>

            <span className="text-xl font-bold text-muted-foreground mt-[-16px]">:</span>

            {/* Minute */}
            <div className="flex flex-col items-center">
              <button type="button" aria-label="Increase minutes" onClick={() => adjustMinute(5)} className="p-1 rounded-md hover:bg-muted transition-colors">
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="w-12 h-12 rounded-md bg-secondary flex items-center justify-center">
                <span className="text-xl font-semibold text-secondary-foreground tabular">{String(displayMinute).padStart(2, '0')}</span>
              </div>
              <button type="button" aria-label="Decrease minutes" onClick={() => adjustMinute(-5)} className="p-1 rounded-md hover:bg-muted transition-colors">
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="text-[11px] text-muted-foreground mt-0.5">Minute</span>
            </div>

            {/* AM/PM */}
            <div className="flex flex-col items-center">
              <button type="button" aria-label="Switch AM or PM" onClick={togglePeriod} className="p-1 rounded-md hover:bg-muted transition-colors">
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="w-12 h-12 rounded-md bg-muted flex items-center justify-center">
                <span className="text-lg font-semibold">{period}</span>
              </div>
              <button type="button" aria-label="Switch AM or PM" onClick={togglePeriod} className="p-1 rounded-md hover:bg-muted transition-colors">
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="text-[11px] text-muted-foreground mt-0.5">Period</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOpen(false)}
            className="w-full mt-3 text-sm font-medium text-primary-foreground bg-primary rounded-md py-1.5 hover:bg-primary/90 transition-colors"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
}

// ═══ On/off switch ═══
function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 rounded-full flex-shrink-0 transition-colors ${checked ? 'bg-primary' : 'bg-input'}`}
    >
      <span className={`absolute top-0.5 left-0 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${checked ? 'translate-x-5' : 'translate-x-0.5'}`} />
    </button>
  );
}

// ═══ Settings Page ═══
export default function Settings() {
  const { user, signOut } = useAuth();
  const [settings, setSettings] = useState({
    remind_symptoms: true,
    remind_water: true,
    remind_mood: true,
    reminder_time: '09:00',
    email_digest: false,
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    if (!user) return;
    api.get(`/api/settings/${user.id}`)
      .then(d => setSettings(s => ({ ...s, ...(d && typeof d === 'object' ? d : {}) })))
      .catch(() => setLoadError("Couldn't load your saved preferences. The values below are defaults; refresh before saving."))
      .finally(() => setLoadingSettings(false));
  }, [user]);

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      const { remind_symptoms, remind_water, remind_mood, reminder_time, email_digest } = settings;
      const data = await api.put(`/api/settings/${user.id}`, { remind_symptoms, remind_water, remind_mood, reminder_time, email_digest });
      if (data && typeof data === 'object') setSettings(s => ({ ...s, ...data }));
      setLoadError('');
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      // Let the notification bell pick up the new reminder settings right away
      window.dispatchEvent(new CustomEvent('cyclesync:settings-updated'));
    } catch (err) {
      setSaveError(err.message || "Couldn't save your preferences. Please try again.");
    }
    setSaving(false);
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setDeleteError('');
    try {
      await api.delete(`/api/settings/${user.id}`);
      signOut();
    } catch (err) {
      setDeleteError(err.message || "Couldn't delete your account. You are still signed in; please try again.");
      setDeleting(false);
    }
  };

  const handleExportData = async () => {
    setExporting(true);
    setExportMessage({ type: '', text: '' });
    const failed = [];
    const get = (label, path, fallback) => api.get(path).catch(() => { failed.push(label); return fallback; });
    try {
      const [profile, assessments, symptoms, water, mood, cycle, supplements, reminderSettings] = await Promise.all([
        get('profile', `/api/profile/${user.id}`, null),
        get('assessments', `/api/assessments/${user.id}`, []),
        get('symptoms', `/api/symptoms/${user.id}`, []),
        get('water', `/api/water/${user.id}`, null),
        get('mood', `/api/mood/${user.id}`, []),
        get('cycle', `/api/cycle/${user.id}`, []),
        get('supplements', `/api/supplements/${user.id}`, []),
        get('settings', `/api/settings/${user.id}`, null),
      ]);
      if (failed.length === 8) throw new Error('all failed');
      const data = { profile, assessments, symptoms, water_today: water, mood, cycle, supplements, settings: reminderSettings, exported_at: new Date().toISOString() };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cyclesync_data_${todayStr()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportMessage(failed.length
        ? { type: 'error', text: `Downloaded, but some sections couldn't be loaded: ${failed.join(', ')}.` }
        : { type: 'ok', text: 'Your data has been downloaded.' });
    } catch {
      setExportMessage({ type: 'error', text: "Couldn't export your data. Please check your connection and try again." });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <main className="flex-1 overflow-y-auto w-full pb-24 md:pb-0">
        <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-6">
          <div>
            <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight">Settings</h1>
            <p className="text-sm text-muted-foreground mt-1">Manage your preferences and data</p>
          </div>

          {/* In-app Reminder Preferences */}
          <Card className="glass-card">
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <Bell className="h-4 w-4 text-primary" aria-hidden="true" /> In-app reminders
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted-foreground bg-muted/60 rounded-md px-3 py-2">
                These reminders appear in your <strong>notification bell</strong> on the dashboard when you haven't logged daily activities.
              </p>

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Symptom reminders</p>
                  <p className="text-xs text-muted-foreground">Show notification if symptoms haven't been logged today</p>
                </div>
                <Toggle label="Symptom reminders" checked={settings.remind_symptoms} onChange={v => setSettings(s => ({ ...s, remind_symptoms: v }))} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Water intake reminders</p>
                  <p className="text-xs text-muted-foreground">Show notification if water hasn't been tracked today</p>
                </div>
                <Toggle label="Water intake reminders" checked={settings.remind_water} onChange={v => setSettings(s => ({ ...s, remind_water: v }))} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Mood check-ins</p>
                  <p className="text-xs text-muted-foreground">Show notification if mood hasn't been logged today</p>
                </div>
                <Toggle label="Mood check-ins" checked={settings.remind_mood} onChange={v => setSettings(s => ({ ...s, remind_mood: v }))} />
              </div>

              <div className="border-t pt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium">Reminder time</p>
                    <p className="text-xs text-muted-foreground">When reminders become active each day</p>
                  </div>
                  <ClockTimePicker
                    value={settings.reminder_time}
                    onChange={v => setSettings(s => ({ ...s, reminder_time: v }))}
                  />
                </div>
              </div>

              {(loadError || saveError) && (
                <p role="alert" className="text-sm text-destructive">{saveError || loadError}</p>
              )}
              <Button onClick={handleSave} disabled={saving || loadingSettings} className="w-full">
                {saving ? 'Saving...' : saved ? <><Check className="h-4 w-4 mr-2" aria-hidden="true" /> Saved</> : 'Save preferences'}
              </Button>
            </CardContent>
          </Card>

          {/* Data Management */}
          <Card className="glass-card">
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary" aria-hidden="true" /> Data and privacy
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Export my data</p>
                  <p className="text-xs text-muted-foreground">Download all your health data as JSON</p>
                </div>
                <Button variant="outline" size="sm" onClick={handleExportData} disabled={exporting}>
                  <Download className="h-4 w-4 mr-2" aria-hidden="true" /> {exporting ? 'Exporting...' : 'Export'}
                </Button>
              </div>
              {exportMessage.text && (
                <p role={exportMessage.type === 'error' ? 'alert' : 'status'} className={`text-xs ${exportMessage.type === 'error' ? 'text-destructive' : 'text-success'}`}>
                  {exportMessage.text}
                </p>
              )}
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Your email</p>
                  <p className="text-xs text-muted-foreground">{user?.email || 'Not available'}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Danger Zone */}
          <Card className="border-destructive/30">
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Danger zone
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!deleteConfirm ? (
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium">Delete account and data</p>
                    <p className="text-xs text-muted-foreground">Permanently delete your account and all your data. This cannot be undone.</p>
                  </div>
                  <Button variant="destructive" size="sm" onClick={() => setDeleteConfirm(true)}>
                    <Trash2 className="h-4 w-4 mr-2" aria-hidden="true" /> Delete
                  </Button>
                </div>
              ) : (
                <div className="bg-destructive/5 border border-destructive/20 rounded-lg p-4 space-y-3">
                  <p className="text-sm font-semibold text-destructive">Are you absolutely sure?</p>
                  <p className="text-xs text-muted-foreground">This will permanently delete your account, reports, assessments, symptom logs, mood data, cycle history, community posts, and settings.</p>
                  <div className="flex gap-2">
                    <Button variant="destructive" size="sm" onClick={handleDeleteAccount} disabled={deleting}>
                      {deleting ? 'Deleting...' : 'Yes, delete everything'}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => { setDeleteConfirm(false); setDeleteError(''); }} disabled={deleting}>Cancel</Button>
                  </div>
                  {deleteError && <p role="alert" className="text-xs text-destructive">{deleteError}</p>}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
