import { useState } from 'react';
import { X, HeartPulse, Upload, FileText, Activity, Stethoscope, Users, CheckCircle2 } from 'lucide-react';
import { Button } from './ui/button';
import { useAuth } from '../context/AuthContext';

const STEPS = [
  { title: 'Welcome to CycleSync', description: 'Your AI-powered PCOS health companion. Let\'s take a quick tour of what you can do.', icon: HeartPulse },
  { title: 'Upload your reports', description: 'Upload USG and blood test reports. Our AI will analyze them for PCOS indicators, hormone imbalances, and more.', icon: Upload },
  { title: 'Get AI analysis', description: 'Receive a detailed risk assessment with extracted hormone values, AI summary, and personalized recommendations.', icon: FileText },
  { title: 'Track your health', description: 'Log your periods, symptoms, water intake, and mood daily. See trends and patterns over time on your dashboard.', icon: Activity },
  { title: 'Find specialists', description: 'Find nearby gynecologists, endocrinologists, and labs directly from your results. Book telehealth consultations.', icon: Stethoscope },
  { title: 'Join the community', description: 'Connect with other PCOS warriors. Share stories, tips, and support each other anonymously.', icon: Users },
  { title: 'You\'re all set', description: 'Start by uploading your first report or explore your dashboard. Your AI assistant is always available via the chat button.', icon: CheckCircle2 },
];

export default function OnboardingTour() {
  const { user } = useAuth();
  const [dismissedFor, setDismissedFor] = useState(null);
  const [step, setStep] = useState(0);

  // Per-user onboarding — each account gets their own flag. Derived during
  // render (no effect + setState), so it's correct on the first paint too.
  const key = user ? `cyclesync-onboarding-done-${user.id}` : null;
  let seen = true;
  try { seen = !key || !!localStorage.getItem(key); } catch { seen = true; }
  const show = !!user && !seen && dismissedFor !== user.id;

  const finish = () => {
    if (user) {
      setDismissedFor(user.id);
      try { localStorage.setItem(`cyclesync-onboarding-done-${user.id}`, 'true'); } catch { /* storage unavailable: hide for this session only */ }
    }
  };

  if (!show) return null;

  const current = STEPS[step];
  const StepIcon = current.icon;
  const isLast = step === STEPS.length - 1;

  return (
    <div className="fixed inset-0 z-[100] bg-foreground/40 dark:bg-black/60 flex items-end sm:items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-tour-title"
        className="surface-raised rounded-xl max-w-md w-full p-6 relative"
      >
        {/* Skip button */}
        <button
          type="button"
          onClick={finish}
          aria-label="Skip tour"
          className="absolute top-2 right-2 h-10 w-10 flex items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Content */}
        <div className="text-center pt-4">
          <div className="w-12 h-12 rounded-xl bg-secondary flex items-center justify-center mx-auto mb-4">
            <StepIcon className="h-6 w-6 text-primary" aria-hidden="true" />
          </div>
          <h2 id="onboarding-tour-title" className="font-display text-xl font-semibold mb-2 text-foreground">{current.title}</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">{current.description}</p>
        </div>

        {/* Progress dots */}
        <p className="sr-only" aria-live="polite">Step {step + 1} of {STEPS.length}</p>
        <div className="flex justify-center gap-1.5 my-6" aria-hidden="true">
          {STEPS.map((_, i) => (
            <div key={i} className={`h-1.5 rounded-full transition-all duration-200 ${i === step ? 'w-6 bg-primary' : 'w-1.5 bg-border'}`} />
          ))}
        </div>

        {/* Navigation */}
        <div className="flex gap-2">
          {step > 0 && (
            <Button variant="outline" size="sm" onClick={() => setStep(s => s - 1)} className="flex-1">
              Back
            </Button>
          )}
          <Button
            size="sm"
            onClick={isLast ? finish : () => setStep(s => s + 1)}
            className="flex-1"
          >
            {isLast ? 'Get started' : 'Next'}
          </Button>
        </div>
      </div>
    </div>
  );
}
