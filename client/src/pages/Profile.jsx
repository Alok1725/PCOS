import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Sidebar from '../components/layout/Sidebar';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Button } from '../components/ui/button';
import { User, Settings, Save, CheckCircle2, ShieldAlert, AlertTriangle, ShieldCheck, ChevronRight, Clock } from 'lucide-react';
import { api } from '../lib/api';
import { supabase } from '../lib/supabase';

// Display labels for assessment risk levels, matching the dashboard
const RISK_LABELS = {
  none: 'No PCOS indicators',
  at_risk: 'At risk',
  pcos_positive: 'PCOS indicators found',
};

export default function Profile() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [fullName, setFullName] = useState('');
  const [formAge, setFormAge] = useState('');
  const [formWeight, setFormWeight] = useState('');
  const [formHeight, setFormHeight] = useState('');
  const [assessments, setAssessments] = useState([]);
  const [assessmentsLoading, setAssessmentsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [resetState, setResetState] = useState('idle'); // idle | sending | sent | error
  const [resetMessage, setResetMessage] = useState('');

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const data = await api.get(`/api/profile/${user.id}`);
        if (data) {
          setFullName(data.full_name || '');
          setFormAge(data.age?.toString() || '');
          setFormWeight(data.weight_kg?.toString() || '');
          setFormHeight(data.height_cm?.toString() || '');
        }
      } catch (err) {
        console.error('Fetch profile err:', err);
        // Saving a blank form now would wipe what's stored, so block it
        setLoadError("Couldn't load your profile. Refresh the page before making changes.");
      }
      finally { setLoading(false); }
    };
    if (user) fetchProfile();
  }, [user]);

  useEffect(() => {
    if (!user) return;
    api.get(`/api/assessments/${user.id}`)
      .then(d => setAssessments(Array.isArray(d) ? d : []))
      .catch(() => {})
      .finally(() => setAssessmentsLoading(false));
  }, [user]);

  // Blank optional numbers are cleared (null); anything else must parse
  const parseOptional = (v, parse) => {
    if (String(v).trim() === '') return { ok: true, value: null };
    const n = parse(v);
    return Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
  };

  const handleSave = async () => {
    if (loadError) return;
    setSaveSuccess(false);
    setSaveError('');
    const age = parseOptional(formAge, Number);
    const weight = parseOptional(formWeight, Number);
    const height = parseOptional(formHeight, Number);
    if (!age.ok || (age.value !== null && (!Number.isInteger(age.value) || age.value < 10 || age.value > 100))) {
      setSaveError('Please enter an age between 10 and 100, or leave it blank.'); return;
    }
    if (!weight.ok || (weight.value !== null && (weight.value < 20 || weight.value > 400))) {
      setSaveError('Please enter a weight between 20 and 400 kg, or leave it blank.'); return;
    }
    if (!height.ok || (height.value !== null && (height.value < 50 || height.value > 260))) {
      setSaveError('Please enter a height between 50 and 260 cm, or leave it blank.'); return;
    }
    setSaving(true);
    try {
      await api.patch(`/api/profile/${user.id}`, {
        full_name: fullName.trim() || null,
        age: age.value,
        weight_kg: weight.value,
        height_cm: height.value,
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error('Save error:', err);
      setSaveError(err.message || "Couldn't save your profile. Please try again.");
    } finally { setSaving(false); }
  };

  // Sends the same reset email as the "Forgot password" page
  const handleResetPassword = async () => {
    if (!user?.email || resetState === 'sending') return;
    setResetState('sending');
    setResetMessage('');
    const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) {
      setResetState('error');
      setResetMessage(error.message || "Couldn't send the reset email. Please try again.");
    } else {
      setResetState('sent');
      setResetMessage(`We've sent a password reset link to ${user.email}.`);
    }
  };

  const getRiskIcon = (level) => {
    if (level === 'pcos_positive') return <ShieldAlert className="h-4 w-4 text-destructive" aria-hidden="true" />;
    if (level === 'at_risk') return <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />;
    return <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />;
  };
  const getRiskColor = (level) => {
    if (level === 'pcos_positive') return 'border-destructive bg-card';
    if (level === 'at_risk') return 'border-warning bg-card';
    return 'border-success bg-card';
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <main className="flex-1 overflow-y-auto w-full p-4 md:p-8 pb-24 md:pb-8">
        <div className="max-w-3xl mx-auto space-y-6">
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight">Profile</h1>
            <p className="text-muted-foreground">Manage your personal information and health profile.</p>
          </div>

          <div className="grid gap-6">
            {/* Personal Information */}
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <User className="h-5 w-5 text-primary" aria-hidden="true" /> Personal information
                </CardTitle>
                <CardDescription>Basic details used for health screening</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {loading ? <div className="h-40 skeleton-shimmer rounded-md" /> : (
                  <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
                    <div className="space-y-2">
                      <Label htmlFor="profile-full-name">Full name</Label>
                      <Input id="profile-full-name" placeholder="Enter your full name" value={fullName} onChange={e => setFullName(e.target.value)} />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="profile-age">Age</Label>
                        <Input id="profile-age" type="number" placeholder="e.g. 25" value={formAge} onChange={e => setFormAge(e.target.value)} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="profile-weight">Weight (kg)</Label>
                        <Input id="profile-weight" type="number" step="0.1" placeholder="e.g. 58" value={formWeight} onChange={e => setFormWeight(e.target.value)} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="profile-height">Height (cm)</Label>
                        <Input id="profile-height" type="number" placeholder="e.g. 162" value={formHeight} onChange={e => setFormHeight(e.target.value)} />
                      </div>
                    </div>
                    {(loadError || saveError) && (
                      <p role="alert" className="text-sm text-destructive">{loadError || saveError}</p>
                    )}
                    <div className="pt-4 flex justify-end items-center gap-3">
                      {saveSuccess && (
                        <span role="status" className="text-sm text-success flex items-center gap-1">
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Saved
                        </span>
                      )}
                      <Button type="submit" disabled={saving || !!loadError}>
                        <Save className="mr-2 h-4 w-4" aria-hidden="true" /> {saving ? 'Saving...' : 'Save changes'}
                      </Button>
                    </div>
                  </form>
                )}
              </CardContent>
            </Card>

            {/* Account Details */}
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Settings className="h-5 w-5 text-muted-foreground" aria-hidden="true" /> Account details
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1">
                  <p className="text-sm font-medium">Email address</p>
                  <p className="text-sm text-muted-foreground bg-muted p-2 rounded-md">{user?.email}</p>
                </div>
                <Button variant="outline" size="sm" onClick={handleResetPassword} disabled={resetState === 'sending' || resetState === 'sent'}>
                  {resetState === 'sending' ? 'Sending...' : resetState === 'sent' ? 'Reset email sent' : 'Reset password'}
                </Button>
                {resetMessage && (
                  <p role={resetState === 'error' ? 'alert' : 'status'} className={`text-sm ${resetState === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>
                    {resetMessage}
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Medical History Timeline */}
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-5 w-5 text-primary" aria-hidden="true" /> Medical history timeline
                </CardTitle>
                <CardDescription>All your assessments and key findings</CardDescription>
              </CardHeader>
              <CardContent>
                {assessmentsLoading ? (
                  <div className="h-24 skeleton-shimmer rounded-md" />
                ) : assessments.length === 0 ? (
                  <div className="text-center py-8">
                    <p className="text-muted-foreground text-sm">No assessments yet.</p>
                    <Button asChild size="sm" className="mt-3">
                      <Link to="/upload">Upload your first report</Link>
                    </Button>
                  </div>
                ) : (
                  <div className="relative">
                    {/* Timeline line */}
                    <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-border" />
                    <div className="space-y-6">
                      {assessments.map((a) => (
                        <Link key={a.id} to={`/results/${a.id}`} className="block group">
                          <div className="relative flex items-start gap-4 pl-10">
                            {/* Timeline dot */}
                            <div className={`absolute left-2.5 w-3 h-3 rounded-full border-2 ${getRiskColor(a.risk_level)} mt-1.5`} aria-hidden="true" />
                            {/* Content */}
                            <div className="flex-1 p-3 rounded-lg border hover:border-primary/40 hover:bg-muted/40 transition-colors">
                              <div className="flex items-center justify-between mb-1">
                                <div className="flex items-center gap-2">
                                  {getRiskIcon(a.risk_level)}
                                  <span className="text-sm font-semibold">{RISK_LABELS[a.risk_level] || a.risk_level?.replace('_', ' ')}</span>
                                  <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full tabular">Score {a.risk_score}/100</span>
                                </div>
                                <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" aria-hidden="true" />
                              </div>
                              <p className="text-xs text-muted-foreground line-clamp-2">{a.ai_summary}</p>
                              <p className="text-xs text-muted-foreground mt-1.5">
                                {new Date(a.created_at).toLocaleDateString('en', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                              </p>
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
