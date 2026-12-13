import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { todayStr } from '../utils/date';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Checkbox } from '../components/ui/checkbox';
import { Progress } from '../components/ui/progress';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '../components/ui/card';

const SYMPTOMS_LIST = [
  { id: 'irregular_periods', label: 'Irregular periods' },
  { id: 'acne', label: 'Acne' },
  { id: 'hair_loss', label: 'Hair loss' },
  { id: 'weight_gain', label: 'Weight gain' },
  { id: 'fatigue', label: 'Fatigue' },
  { id: 'mood_swings', label: 'Mood swings' },
  { id: 'excess_facial_hair', label: 'Excess facial hair' },
  { id: 'difficulty_conceiving', label: 'Difficulty conceiving' },
];

export default function Onboarding() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);

  const [formData, setFormData] = useState({
    fullName: '',
    age: '',
    height: '',
    weight: '',
    cycleRegularity: '',
    lastPeriodDate: '',
    symptoms: [],
  });

  const [error, setError] = useState('');

  // Returning users can revisit onboarding to update answers, so start from
  // whatever they saved before instead of a blank form.
  useEffect(() => {
    if (!user) return;
    let active = true;
    api.get(`/api/profile/${user.id}`)
      .catch(() => null)
      .then((data) => {
        if (!active || !data?.id) return;
        setFormData((prev) => ({
          fullName: prev.fullName || data.full_name || '',
          age: prev.age || (data.age != null ? String(data.age) : ''),
          height: prev.height || (data.height_cm != null ? String(data.height_cm) : ''),
          weight: prev.weight || (data.weight_kg != null ? String(data.weight_kg) : ''),
          cycleRegularity: prev.cycleRegularity || data.cycle_regularity || '',
          lastPeriodDate: prev.lastPeriodDate || data.last_period_date || '',
          symptoms: prev.symptoms.length ? prev.symptoms : (Array.isArray(data.symptoms) ? data.symptoms : []),
        }));
      });
    return () => { active = false; };
  }, [user]);

  // Returns an error message for the current step, or '' if it's fine.
  const validateStep = (s) => {
    if (s === 1) {
      if (!formData.fullName.trim()) return 'Please enter your name.';
      const age = Number(formData.age);
      if (!Number.isInteger(age) || age < 10 || age > 100) return 'Please enter an age between 10 and 100.';
      if (formData.weight !== '') {
        const w = Number(formData.weight);
        if (!Number.isFinite(w) || w < 20 || w > 400) return 'Please enter a weight between 20 and 400 kg, or leave it blank.';
      }
      if (formData.height !== '') {
        const h = Number(formData.height);
        if (!Number.isFinite(h) || h < 50 || h > 260) return 'Please enter a height between 50 and 260 cm, or leave it blank.';
      }
    }
    if (s === 2 && formData.lastPeriodDate && formData.lastPeriodDate > todayStr()) {
      return "Your last period date can't be in the future.";
    }
    return '';
  };

  const handleNext = () => {
    const msg = validateStep(step);
    setError(msg);
    if (!msg) setStep(step + 1);
  };
  const handlePrev = () => { setError(''); setStep(step - 1); };

  const handleSymptomToggle = (symptomId) => {
    setFormData((prev) => {
      const isSelected = prev.symptoms.includes(symptomId);
      if (isSelected) {
        return { ...prev, symptoms: prev.symptoms.filter((id) => id !== symptomId) };
      } else {
        return { ...prev, symptoms: [...prev.symptoms, symptomId] };
      }
    });
  };

  const handleSubmit = async () => {
    const msg = validateStep(1) || validateStep(2);
    if (msg) { setError(msg); return; }
    setError('');
    setLoading(true);
    // Blank optional numbers are saved as null, never NaN
    const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
    try {
      const updates = {
        full_name: formData.fullName.trim(),
        age: num(formData.age),
        height_cm: num(formData.height),
        weight_kg: num(formData.weight),
        cycle_regularity: formData.cycleRegularity || null,
        last_period_date: formData.lastPeriodDate || null,
        symptoms: formData.symptoms,
      };

      // Through the API rather than a direct upsert: a brand-new user has no
      // profile row, and a direct insert failed on the NOT NULL `email`
      // column. The API fills email on insert and validates every field.
      await api.patch(`/api/profile/${user.id}`, updates);

      navigate('/dashboard');
    } catch (error) {
      console.error('Error saving profile:', error);
      setError(error.status === 400 && error.message
        ? error.message
        : "We couldn't save your profile. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-background">
      <div className="w-full max-w-lg space-y-4">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-semibold text-center text-foreground">Let's build your profile</h1>
          <Progress value={(step / 3) * 100} className="h-2" />
          <p className="text-center text-sm text-muted-foreground tabular">Step {step} of 3</p>
        </div>

        <Card className="mt-4">
          <CardContent className="pt-6">
            {step === 1 && (
              <div className="space-y-4">
                <CardTitle>Basic information</CardTitle>
                <CardDescription>Tell us a bit about yourself.</CardDescription>
                
                <div className="space-y-2">
                  <Label htmlFor="fullName">Full name</Label>
                  <Input 
                    id="fullName" 
                    value={formData.fullName} 
                    onChange={(e) => setFormData({...formData, fullName: e.target.value})} 
                    placeholder="Jane Doe"
                  />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="age">Age</Label>
                    <Input id="age" type="number" value={formData.age} onChange={(e) => setFormData({...formData, age: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="weight">Weight (kg)</Label>
                    <Input id="weight" type="number" step="0.1" value={formData.weight} onChange={(e) => setFormData({...formData, weight: e.target.value})} />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="height">Height (cm)</Label>
                  <Input id="height" type="number" value={formData.height} onChange={(e) => setFormData({...formData, height: e.target.value})} />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <CardTitle>Menstrual history</CardTitle>
                <CardDescription>Help us understand your cycle.</CardDescription>
                
                <div className="space-y-2">
                  <Label>Cycle regularity</Label>
                  <Select value={formData.cycleRegularity} onValueChange={(val) => setFormData({...formData, cycleRegularity: val})}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select regularity" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="regular">Regular (21-35 days)</SelectItem>
                      <SelectItem value="irregular">Irregular (varies widely)</SelectItem>
                      <SelectItem value="absent">Absent (no periods)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="lastPeriod">Last period date</Label>
                  <Input
                    id="lastPeriod"
                    type="date"
                    max={todayStr()}
                    value={formData.lastPeriodDate}
                    onChange={(e) => setFormData({...formData, lastPeriodDate: e.target.value})}
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <CardTitle>Symptoms</CardTitle>
                <CardDescription>Select any symptoms you consistently experience.</CardDescription>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                  {SYMPTOMS_LIST.map((symptom) => (
                    // The whole row is the checkbox's <label>, so a click anywhere
                    // toggles exactly once (a row onClick plus onCheckedChange
                    // used to fire twice and cancel out).
                    <label key={symptom.id} htmlFor={symptom.id} className={`flex items-center space-x-2 border p-3 rounded-md cursor-pointer transition-colors ${formData.symptoms.includes(symptom.id) ? 'border-primary/40 bg-secondary' : 'hover:bg-muted'}`}>
                      <Checkbox
                        id={symptom.id}
                        checked={formData.symptoms.includes(symptom.id)}
                        onCheckedChange={() => handleSymptomToggle(symptom.id)}
                      />
                      <span className="text-sm font-medium leading-none cursor-pointer">{symptom.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            {error && (
              <p role="alert" className="mt-4 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </CardContent>
          <CardFooter className="flex justify-between pb-6">
            {step > 1 ? (
              <Button variant="outline" onClick={handlePrev}>Back</Button>
            ) : (
              <div></div> // Spacer
            )}
            
            {step < 3 ? (
              <Button onClick={handleNext} disabled={step === 1 && (!formData.fullName || !formData.age)}>
                Next step
              </Button>
            ) : (
              <Button onClick={handleSubmit} disabled={loading}>
                {loading ? 'Saving...' : 'Complete profile'}
              </Button>
            )}
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
