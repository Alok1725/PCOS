import { Link } from 'react-router-dom';
import {
  CalendarDays, ClipboardList, Smile, GlassWater, Pill, Camera, MessagesSquare, Stethoscope,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import Navbar from '../components/layout/Navbar';

// Example values for the hero panel. Not a real patient.
// status: 'ok' = in the usual range, 'look' = worth a closer look.
const sampleResults = [
  {
    name: 'LH',
    value: '12.4',
    unit: 'mIU/mL',
    range: 'see ratio',
    status: 'ok',
    note: 'Read together with FSH, using the ratio below.',
  },
  {
    name: 'FSH',
    value: '4.8',
    unit: 'mIU/mL',
    range: '3.5–12.5',
    status: 'ok',
    note: 'In the usual range.',
  },
  {
    name: 'LH to FSH ratio',
    value: '2.6',
    unit: '',
    range: '2 or lower',
    status: 'look',
    note: 'A ratio above 2 is often seen in PCOS.',
  },
  {
    name: 'AMH',
    value: '6.1',
    unit: 'ng/mL',
    range: '4.7 or lower',
    status: 'look',
    note: 'Higher than the typical range. High AMH is linked to PCOS.',
  },
  {
    name: 'Fasting insulin',
    value: '9',
    unit: 'µIU/mL',
    range: '15 or lower',
    status: 'ok',
    note: 'In the usual range. Insulin resistance is common with PCOS, so it is worth rechecking.',
  },
  {
    name: 'Total testosterone',
    value: '0.5',
    unit: 'ng/mL',
    range: '0.6 or lower',
    status: 'ok',
    note: 'In the usual range.',
  },
];

const steps = [
  {
    title: 'Upload a report',
    body: 'Add a blood test or an ultrasound report. A PDF from your lab works, and so does a clear photo taken on your phone.',
  },
  {
    title: 'Read it in plain words',
    body: 'CycleSync reads the values and points out the ones linked to PCOS, with a short explanation of what each one means.',
  },
  {
    title: 'Decide what to do next',
    body: 'Get a risk summary and suggestions for diet, exercise and lifestyle. Keep tracking your cycle and symptoms, so you have a fuller picture at your next appointment.',
  },
];

const trackers = [
  { icon: CalendarDays, title: 'Period and cycle', body: 'Log when your period starts and ends. CycleSync predicts the next one from your past cycles.' },
  { icon: ClipboardList, title: 'Daily symptoms', body: 'Note acne, bloating, cramps, hair loss and more, and see a 30-day view of what keeps coming back.' },
  { icon: Smile, title: 'Mood', body: 'Record how you feel each day, from happy to tired or stressed.' },
  { icon: GlassWater, title: 'Water', body: 'Count glasses of water through the day.' },
  { icon: Pill, title: 'Supplements', body: 'List what you take, such as inositol or vitamin D, and tick it off each day.' },
  { icon: Camera, title: 'Meal score', body: 'Take a photo of a meal and get a score for how well it suits a PCOS-friendly diet, with a swap idea.' },
  { icon: MessagesSquare, title: 'Community', body: 'Ask questions and share what has helped you with other members.' },
  { icon: Stethoscope, title: 'Doctor reviews', body: 'Find gynecologists and endocrinologists near you, and read or write reviews.' },
];

function StatusDot({ status }) {
  return (
    <span
      aria-hidden="true"
      className={`mt-[0.45rem] h-2 w-2 shrink-0 rounded-full ${status === 'look' ? 'bg-warning' : 'bg-success'}`}
    />
  );
}

function SampleReport() {
  const lookCount = sampleResults.filter((r) => r.status === 'look').length;

  return (
    <figure className="rounded-xl border border-border bg-card text-card-foreground shadow-[0_1px_2px_hsl(var(--foreground)/0.04),0_16px_40px_-20px_hsl(var(--foreground)/0.25)]">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border px-5 py-4 sm:px-6">
        <span className="font-display text-lg font-medium">Example blood report</span>
        <span className="text-sm text-muted-foreground">Example values, not a real patient</span>
      </figcaption>

      <div
        aria-hidden="true"
        className="hidden grid-cols-[minmax(0,1fr)_6rem_4.75rem] gap-x-4 border-b border-border px-6 py-2 text-xs text-muted-foreground sm:grid"
      >
        <span className="pl-5">Test</span>
        <span className="text-right">Result</span>
        <span className="text-right">Usual range</span>
      </div>

      <ul className="stagger-in divide-y divide-border">
        {sampleResults.map((r) => (
          <li
            key={r.name}
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 px-5 py-3.5 sm:grid-cols-[minmax(0,1fr)_6rem_4.75rem] sm:px-6"
          >
            <div className="row-span-2 flex gap-3 sm:row-span-1">
              <StatusDot status={r.status} />
              <div className="min-w-0">
                <p className="font-medium">{r.name}</p>
                <p className="mt-0.5 text-sm leading-snug text-muted-foreground">
                  {r.status === 'look' && (
                    <span className="font-medium text-warning">Worth a closer look. </span>
                  )}
                  {r.note}
                </p>
              </div>
            </div>
            <p className="col-start-2 whitespace-nowrap text-right">
              <span className="tabular font-semibold">{r.value}</span>
              {r.unit && <span className="ml-1 text-xs text-muted-foreground">{r.unit}</span>}
            </p>
            <p className="tabular col-start-2 whitespace-nowrap text-right text-xs text-muted-foreground sm:col-start-3 sm:pt-0.5 sm:text-sm">
              <span className="sm:hidden">Usual </span>
              {r.range}
            </p>
          </li>
        ))}
      </ul>

      <div className="border-t border-border px-5 py-4 text-sm sm:px-6">
        <p>
          <span className="tabular">{lookCount}</span> values are worth discussing with your doctor.
        </p>
        <p className="mt-1 text-muted-foreground">Usual ranges differ between labs and across the cycle.</p>
      </div>
    </figure>
  );
}

const wrap = 'mx-auto w-full max-w-[1120px] px-5 sm:px-8';

export default function Landing() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />

      <main className="flex-1">
        {/* Hero */}
        <section className={`${wrap} grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,35rem)] lg:gap-14 lg:py-24`}>
          <div className="max-w-[34rem]">
            <h1 className="font-display text-[2.4rem] font-medium leading-[1.1] tracking-[-0.01em] sm:text-5xl lg:text-[3.4rem]">
              Understand your reports before your next appointment.
            </h1>
            <p className="mt-6 max-w-[60ch] text-lg leading-relaxed text-muted-foreground">
              Upload a blood test or ultrasound report. CycleSync explains each value in plain words
              and points out the ones often linked to PCOS, so you know what to ask your doctor.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
              <Button asChild size="lg" className="h-12 px-6 text-base">
                <Link to="/signup">Create a free account</Link>
              </Button>
              <a
                href="#how-it-works"
                className="rounded-md text-base font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
              >
                See how it works
              </a>
            </div>
          </div>

          <SampleReport />
        </section>

        {/* How it works */}
        <section
          id="how-it-works"
          aria-labelledby="how-heading"
          className="scroll-mt-16 border-t border-border"
        >
          <div className={`${wrap} grid gap-10 py-16 sm:py-20 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-16`}>
            <div>
              <h2 id="how-heading" className="font-display text-3xl font-medium leading-tight sm:text-4xl">
                How it works
              </h2>
              <p className="mt-4 max-w-[40ch] text-muted-foreground">
                Three steps, using the report you already have.
              </p>
            </div>
            <ol className="divide-y divide-border border-y border-border">
              {steps.map((step, i) => (
                <li key={step.title} className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-4 py-7 sm:grid-cols-[3.5rem_minmax(0,1fr)]">
                  <span className="font-display text-3xl font-medium leading-none text-primary tabular" aria-hidden="true">
                    {i + 1}
                  </span>
                  <div className="max-w-[62ch]">
                    <h3 className="text-lg font-semibold">
                      <span className="sr-only">Step {i + 1}: </span>
                      {step.title}
                    </h3>
                    <p className="mt-2 leading-relaxed text-muted-foreground">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* What you can track */}
        <section aria-labelledby="track-heading" className="border-t border-border">
          <div className={`${wrap} py-16 sm:py-20`}>
            <h2 id="track-heading" className="font-display text-3xl font-medium leading-tight sm:text-4xl">
              What you can track
            </h2>
            <p className="mt-4 max-w-[60ch] text-muted-foreground">
              Lab reports are one part of the picture. Between appointments, you can keep a daily
              record in the same place.
            </p>
            <ul className="mt-10 grid gap-x-16 gap-y-8 sm:grid-cols-2">
              {trackers.map(({ icon, title, body }) => {
                const Icon = icon;
                return (
                <li key={title} className="flex gap-4">
                  <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                  <div className="max-w-[48ch]">
                    <h3 className="font-semibold">{title}</h3>
                    <p className="mt-1 leading-relaxed text-muted-foreground">{body}</p>
                  </div>
                </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* Honest section */}
        <section aria-labelledby="honest-heading" className="border-t border-border bg-muted/50">
          <div className={`${wrap} py-16 sm:py-20`}>
            <h2 id="honest-heading" className="font-display text-3xl font-medium leading-tight sm:text-4xl">
              What CycleSync is, and what it isn't
            </h2>
            <div className="mt-10 grid gap-12 md:grid-cols-2 md:gap-16">
              <div className="max-w-[60ch] space-y-4 leading-relaxed">
                <p>
                  CycleSync is a screening and tracking aid. It can show you which values on a report
                  are often linked to PCOS and help you notice patterns in your cycle and symptoms.
                </p>
                <p>
                  It can't diagnose PCOS or any other condition. A diagnosis needs a doctor, who looks at
                  your history, an examination and your tests together. Take your results to a
                  gynecologist or endocrinologist, and ask about anything that worries you.
                </p>
              </div>
              <div className="max-w-[60ch]">
                <h3 className="text-lg font-semibold">Your reports and your data</h3>
                <ul className="mt-4 space-y-3 leading-relaxed">
                  <li className="flex gap-3">
                    <span aria-hidden="true" className="mt-[0.6rem] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    Reports and results are tied to your account. Only you can see your results.
                  </li>
                  <li className="flex gap-3">
                    <span aria-hidden="true" className="mt-[0.6rem] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    To read your reports and produce results, CycleSync sends them to third-party AI services.
                  </li>
                  <li className="flex gap-3">
                    <span aria-hidden="true" className="mt-[0.6rem] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    From Settings, you can download a copy of your data, or delete your account and all of your data.
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Closing prompt */}
        <section aria-labelledby="start-heading" className="border-t border-border">
          <div className={`${wrap} flex flex-col gap-8 py-16 sm:py-20 md:flex-row md:items-end md:justify-between`}>
            <div className="max-w-[40rem]">
              <h2 id="start-heading" className="font-display text-3xl font-medium leading-tight sm:text-4xl">
                Start with the report you already have.
              </h2>
              <p className="mt-4 max-w-[60ch] text-muted-foreground">
                Create an account, upload a blood test or ultrasound, and read your results in plain words.
              </p>
            </div>
            <div className="flex flex-col items-start gap-3">
              <Button asChild size="lg" className="h-12 px-6 text-base">
                <Link to="/signup">Create a free account</Link>
              </Button>
              <p className="text-sm text-muted-foreground">
                Already have an account?{' '}
                <Link to="/login" className="rounded-sm font-medium text-primary underline underline-offset-4">
                  Log in
                </Link>
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-muted/50">
        <div className={`${wrap} flex flex-col gap-4 pb-28 pt-8 text-sm md:flex-row md:justify-between md:gap-16`}>
          <p className="max-w-[70ch] leading-relaxed text-foreground/80">
            <span className="font-medium text-foreground">Medical disclaimer.</span>{' '}
            CycleSync is a screening and tracking aid, not a medical diagnosis or a substitute for care
            from a qualified doctor. Always talk to your doctor about your results, and before changing
            any medicine, diet or exercise routine.
          </p>
          <p className="shrink-0 text-muted-foreground">© {new Date().getFullYear()} CycleSync</p>
        </div>
      </footer>
    </div>
  );
}
