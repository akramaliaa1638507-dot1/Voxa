import { useState } from 'react';
import { ArrowRight, Mic, Moon, Sun } from 'lucide-react';

interface LandingViewProps {
  onSignIn: () => Promise<void>;
  isDark: boolean;
  onToggleTheme: () => void;
  authError: string | null;
}

export function LandingView({ onSignIn, isDark, onToggleTheme, authError }: LandingViewProps) {
  const [signingIn, setSigningIn] = useState(false);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#0D1117] text-[#111827] dark:text-[#F0F3F6] flex flex-col">
      {/* Strict 3-zone top bar contract */}
      <header className="w-full max-w-[1200px] mx-auto px-6 py-5 flex items-center justify-between gap-8 border-b border-[#E2E6EC] dark:border-[#242C37]">
        <a
          href="#top"
          className="text-lg font-bold tracking-tight text-[#111827] dark:text-[#F0F3F6] whitespace-nowrap shrink-0"
        >
          VoxaOS
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#526071] dark:text-[#8B97A6]">
          <a href="#commands" className="hover:text-[#111827] dark:hover:text-[#F0F3F6] transition-colors whitespace-nowrap shrink-0">
            Voice Dashboard
          </a>
          <a href="#doctor" className="hover:text-[#111827] dark:hover:text-[#F0F3F6] transition-colors whitespace-nowrap shrink-0">
            Doctor Mode
          </a>
          <a href="#office" className="hover:text-[#111827] dark:hover:text-[#F0F3F6] transition-colors whitespace-nowrap shrink-0">
            Office Mode
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="p-2 rounded-lg text-[#526071] dark:text-[#8B97A6] hover:bg-[#ECEFF3] dark:hover:bg-[#1E2530] transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      </header>

      <main id="top" className="flex-1 w-full max-w-[1200px] mx-auto px-6 py-14 md:py-20 space-y-24">
        {/* Hero Split */}
        <section className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-sm font-medium text-[#0F766E] dark:text-[#5EEAD4]">
              Urdu &amp; English Voice Workspace
            </p>
            <h1 className="text-4xl md:text-5xl font-bold tracking-tight leading-[1.1] text-[#111827] dark:text-[#F0F3F6] [text-wrap:balance]">
              Speak naturally in Urdu or English. Turn voice into clinical &amp; office records.
            </h1>
            <p className="text-base leading-relaxed text-[#526071] dark:text-[#9CA8B8] max-w-xl">
              VoxaOS listens to bilingual dictation, routes intent automatically, drafts structured prescriptions ready for A4 PDF export, and manages your emails and daily tasks in one calm workspace.
            </p>
            <p className="font-urdu text-lg text-[#334155] dark:text-[#CBD5E1]" dir="rtl">
              اردو یا انگریزی میں بولیں — نسخے، ای میلز اور ٹاسکس سیکنڈوں میں تیار کریں۔
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handleSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Mic className="w-4 h-4" />
                <span>{signingIn ? 'Opening Google Sign-In...' : 'Open VoxaOS Workspace'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-xs text-[#64748B] dark:text-[#8B97A6]">
                Private workspace · Synced to PostgreSQL
              </span>
            </div>

            {authError && (
              <p className="text-sm text-[#B91C1C] dark:text-[#F87171]" role="alert">
                {authError}
              </p>
            )}
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[320px] rounded-xl overflow-hidden border border-[#E2E6EC] dark:border-[#242C37] bg-[#E8ECEF] dark:bg-[#161B22]">
              <img
                src="/src/assets/images/hero_voxaos_studio_1798010731743.jpg"
                alt="Minimalist VoxaOS desk with studio microphone, tablet, and linen notebook"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </section>

        {/* Three Capabilities Strip */}
        <section id="commands" className="border-t border-[#E2E6EC] dark:border-[#242C37] pt-12 grid md:grid-cols-3 gap-10">
          <div className="space-y-2.5">
            <p className="text-xs font-mono text-[#64748B] dark:text-[#8B97A6] tabular-nums">01.</p>
            <h2 className="text-lg font-semibold text-[#111827] dark:text-[#F0F3F6]">
              Voice Command Dashboard
            </h2>
            <p className="text-sm leading-relaxed text-[#526071] dark:text-[#9CA8B8]">
              Record speech in Urdu, Roman Urdu, or English. Commands transcribe accurately, play back aloud, and link directly to the created record.
            </p>
          </div>
          <div className="space-y-2.5">
            <p className="text-xs font-mono text-[#64748B] dark:text-[#8B97A6] tabular-nums">02.</p>
            <h2 className="text-lg font-semibold text-[#111827] dark:text-[#F0F3F6]">
              Doctor Mode &amp; PDF Rx
            </h2>
            <p className="text-sm leading-relaxed text-[#526071] dark:text-[#9CA8B8]">
              Dictate patient complaints and medications once to generate a clean bilingual prescription with Nastaliq Urdu patient instructions ready for A4 PDF print.
            </p>
          </div>
          <div className="space-y-2.5">
            <p className="text-xs font-mono text-[#64748B] dark:text-[#8B97A6] tabular-nums">03.</p>
            <h2 className="text-lg font-semibold text-[#111827] dark:text-[#F0F3F6]">
              Office Email &amp; Tasks
            </h2>
            <p className="text-sm leading-relaxed text-[#526071] dark:text-[#9CA8B8]">
              Draft polished English or Urdu emails, adjust tone or translate in one click, and capture prioritized tasks with deadlines automatically.
            </p>
          </div>
        </section>

        {/* Visual Mode Showcase */}
        <section className="grid md:grid-cols-2 gap-8 items-stretch">
          <article
            id="doctor"
            className="rounded-xl overflow-hidden border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] flex flex-col"
          >
            <div className="aspect-[4/3] w-full bg-[#ECEFF3] dark:bg-[#1E2530] overflow-hidden">
              <img
                src="/src/assets/images/mode_doctor_clinic_1798010730801.jpg"
                alt="Physician desk with stethoscope, prescription pad, and fountain pen"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 space-y-2 flex-1 flex flex-col justify-between">
              <div className="space-y-2">
                <p className="text-xs text-[#64748B] dark:text-[#8B97A6]">
                  Clinical workflow · Bilingual A4 PDF
                </p>
                <h3 className="text-xl font-semibold text-[#111827] dark:text-[#F0F3F6]">
                  Doctor Mode
                </h3>
                <p className="text-sm leading-relaxed text-[#526071] dark:text-[#9CA8B8]">
                  Structured medication schedules, vitals, follow-up dates, clinic letterhead customization, and automatic Urdu patient guidance.
                </p>
              </div>
            </div>
          </article>

          <article
            id="office"
            className="rounded-xl overflow-hidden border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] flex flex-col"
          >
            <div className="aspect-[4/3] w-full bg-[#ECEFF3] dark:bg-[#1E2530] overflow-hidden">
              <img
                src="/src/assets/images/mode_office_desk_1798010730889.jpg"
                alt="Executive study desk with laptop, stationery notebook, and coffee cup"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 space-y-2 flex-1 flex flex-col justify-between">
              <div className="space-y-2">
                <p className="text-xs text-[#64748B] dark:text-[#8B97A6]">
                  Executive workflow · Drafts &amp; reminders
                </p>
                <h3 className="text-xl font-semibold text-[#111827] dark:text-[#F0F3F6]">
                  Office Mode
                </h3>
                <p className="text-sm leading-relaxed text-[#526071] dark:text-[#9CA8B8]">
                  Turn quick voice memos into formal emails, instant Urdu/English translations, and organized task checklists with priority tracking.
                </p>
              </div>
            </div>
          </article>
        </section>
      </main>

      <footer className="w-full max-w-[1200px] mx-auto px-6 py-8 border-t border-[#E2E6EC] dark:border-[#242C37] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#64748B] dark:text-[#8B97A6]">
        <span>VoxaOS · Bilingual Voice AI Workspace</span>
        <span>English &amp; اردو supported across all modes</span>
      </footer>
    </div>
  );
}
