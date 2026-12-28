import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  FileText,
  MessageCircle,
  ShieldCheck,
  Share2,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';

const LIVE_FEATURES = [
  {
    icon: FileText,
    title: 'FMCG & Medical content library',
    desc: 'Ready topic-wise content — image, text, WhatsApp message, reel, PDF and blog — built for Ritesh Enterprises.',
  },
  {
    icon: Share2,
    title: 'Facebook & Instagram publishing',
    desc: 'Har user apne connected Facebook Page aur Instagram account se approved content publish karta hai.',
  },
  {
    icon: MessageCircle,
    title: 'Owner approval via WhatsApp',
    desc: 'Manual WhatsApp approval active hai — kuch bhi owner ke approve kiye bina publish nahi hota.',
  },
  {
    icon: Users,
    title: 'Lead management',
    desc: 'Leads capture karein, suggested replies approve karein aur WhatsApp par bhejein — auto-reply kabhi nahi.',
  },
  {
    icon: BarChart3,
    title: 'Live analytics',
    desc: 'Dashboards aur analytics sirf real data dikhate hain — koi fake numbers nahi.',
  },
  {
    icon: ShieldCheck,
    title: 'Secure setup',
    desc: 'Integration keys owner-only hain aur encrypted storage me rehti hain.',
  },
];

const ROADMAP = [
  { icon: Sparkles, label: 'AI Generator', desc: 'Caption, hook aur script drafts' },
  { icon: Sparkles, label: 'AI Content Creator', desc: 'Business Profile se poori post' },
  { icon: Sparkles, label: 'AI Image Creator', desc: 'Prompt se professional visuals' },
  { icon: MessageCircle, label: 'WhatsApp Connection Setup', desc: 'Automatic approval delivery' },
  { icon: Share2, label: 'LinkedIn & YouTube', desc: 'B2B posts aur video publishing' },
  { icon: Zap, label: 'Ads & Google Ads', desc: 'Campaign dashboard with approval safety' },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-950 text-white">
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-grid-dark opacity-70" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-indigo-600/30 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-24 top-24 h-72 w-72 rounded-full bg-violet-500/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -left-24 bottom-0 h-72 w-72 rounded-full bg-amber-400/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative mx-auto max-w-6xl px-6 pb-20 pt-16 sm:pt-24">
          <nav className="mb-14 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 font-display text-lg font-extrabold shadow-brand">
                R
              </span>
              <div className="leading-tight">
                <p className="font-display text-sm font-bold tracking-tight">Ritesh Enterprises</p>
                <p className="text-[11px] font-medium text-indigo-200/80">AI Marketing Platform</p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Link
                href="/login"
                className="rounded-xl px-4 py-2 font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="rounded-xl bg-white px-4 py-2 font-semibold text-slate-900 transition hover:bg-indigo-50"
              >
                Create account
              </Link>
            </div>
          </nav>

          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200 backdrop-blur">
              <Sparkles className="h-3.5 w-3.5" /> Marketing automation, simplified
            </span>
            <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl md:text-6xl">
              Content se approval tak,{' '}
              <span className="bg-gradient-to-r from-indigo-300 via-violet-300 to-amber-200 bg-clip-text text-transparent">
                publish tak
              </span>{' '}
              — ek hi platform par.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Ritesh Enterprises ke liye banaya gaya marketing workflow — MargERP content library, owner approval aur
              Facebook / Instagram publishing. Har post owner ke approve karne ke baad hi live hoti hai.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 py-3 text-sm font-semibold text-white shadow-glow transition hover:brightness-110"
              >
                Sign in <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
              >
                Create account
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white"
              >
                Marketing Dashboard <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Owner approval pehle
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Facebook &amp; Instagram live
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Manual WhatsApp approvals
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Live features */}
      <section className="relative border-t border-white/10 bg-slate-950/60 py-16">
        <div className="mx-auto max-w-6xl px-6">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-300">Live right now</p>
              <h2 className="mt-1.5 font-display text-2xl font-bold sm:text-3xl">Jo aaj kaam karta hai</h2>
            </div>
            <p className="max-w-md text-sm text-slate-400">
              Simple workflow: content likho, owner se approval lo, phir Facebook / Instagram par publish karo.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {LIVE_FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur transition hover:-translate-y-0.5 hover:border-indigo-400/40 hover:bg-white/[0.07]"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/30 to-violet-500/20 text-indigo-200">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 font-display text-base font-bold text-white">{f.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Coming soon */}
      <section className="border-t border-white/10 py-16">
        <div className="mx-auto max-w-6xl px-6">
          <div className="rounded-3xl border border-indigo-400/20 bg-gradient-to-br from-indigo-950/80 via-slate-900 to-slate-950 p-6 sm:p-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-2 rounded-full border border-amber-300/25 bg-amber-300/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200">
                  <Clock className="h-3.5 w-3.5" /> Coming Soon
                </span>
                <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">Roadmap par kya aa raha hai</h2>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-400">
                  Naye AI tools, ads platforms aur extra connections launch hote hi Coming Soon tab se access honge.
                  Saved keys encrypted aur safe hain.
                </p>
              </div>
              <Link
                href="/coming-soon"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-indigo-900 transition hover:bg-indigo-50"
              >
                Full roadmap dekhein <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ROADMAP.map((r) => {
                const Icon = r.icon;
                return (
                  <div
                    key={r.label}
                    className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-200">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-white">{r.label}</p>
                      <p className="text-xs text-slate-400">{r.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 text-xs text-slate-500">
          <p>Ritesh Enterprises · MargERP authorised reseller · India</p>
          <p className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Owner-approved publishing only
          </p>
        </div>
      </footer>
    </main>
  );
}
