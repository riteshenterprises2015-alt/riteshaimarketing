import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  KeyRound,
  Link2,
  Megaphone,
  PenTool,
  Play,
  Rocket,
  ShieldCheck,
  Sparkles,
  Target,
  Wand2,
  Zap,
} from 'lucide-react';

export const metadata: Metadata = {
  title: 'Coming Soon · Ritesh AI Marketing',
  description: 'Upcoming features on the Ritesh AI Marketing roadmap.',
};

interface RoadmapFeature {
  id: string;
  title: string;
  icon: any;
  tagline: string;
  description: string;
  points: string[];
  note?: string;
}

const GROUPS: Array<{
  id: string;
  title: string;
  subtitle: string;
  icon: any;
  accent: string;
  features: RoadmapFeature[];
}> = [
  {
    id: 'ai-studio',
    title: 'AI Studio',
    subtitle: 'New smart tools for creating content',
    icon: Sparkles,
    accent: 'from-violet-500 to-indigo-600',
    features: [
      {
        id: 'ai-generator',
        title: 'AI Generator',
        icon: Bot,
        tagline: 'From an idea to a ready post',
        description:
          'Give a topic or a short prompt and AI will draft the post caption, hook, script and hashtags. Schedule a draft and it publishes automatically.',
        points: ['Topic-wise captions and hooks', 'Reel / video script drafts', 'Draft, schedule and auto-publish'],
      },
      {
        id: 'ai-content-creator',
        title: 'AI Content Creator',
        icon: PenTool,
        tagline: 'A complete content post in one click',
        description:
          'Build a complete post from your Business Profile details (products, offers, tone) — with text, hashtags and a CTA.',
        points: ['Personalized from Business Profile', 'Ready templates for FMCG, pharma and retail', 'Edit the draft, schedule it and publish'],
      },
      {
        id: 'ai-image-creator',
        title: 'AI Image Creator',
        icon: ImageIcon,
        tagline: 'Creative visuals from a prompt',
        description:
          'Generate professional offer banners, product visuals and social graphics for your posts — without any design software.',
        points: ['Square, portrait and landscape sizes', 'Generated images saved straight to Media Library', 'Easy to attach to a content item'],
        note: 'Your saved image provider keys are encrypted and safe.',
      },
      {
        id: 'gemini-api',
        title: 'Gemini API',
        icon: KeyRound,
        tagline: 'Google Gemini integration',
        description:
          'Gemini API connection for text and creative suggestions. The saved Gemini key is encrypted in the backend and used as soon as it launches.',
        points: ['Text generation and rewriting', 'Owner-only setup', 'Saved Gemini key stays safe'],
        note: 'The saved Gemini API key is encrypted and safe — the API never returns the key.',
      },
      {
        id: 'fal-ai',
        title: 'fal.ai',
        icon: Zap,
        tagline: 'Image & video generation models',
        description:
          'fal.ai multi-model image and video tools for offer videos and product visuals. They will be available directly in the Media Library at launch.',
        points: ['Image and short video models', 'Auto-saved to Media Library', 'Attach to a content item and publish'],
        note: 'The saved fal.ai key is encrypted and safe.',
      },
    ],
  },
  {
    id: 'ads-video',
    title: 'Ads & Video',
    subtitle: 'Paid campaigns and video platforms',
    icon: Target,
    accent: 'from-sky-500 to-blue-600',
    features: [
      {
        id: 'ads',
        title: 'Ads',
        icon: Megaphone,
        tagline: 'One dashboard for ad campaigns',
        description:
          'Plan and monitor Facebook, Instagram and search ads in one place. No campaign or budget change happens without owner approval.',
        points: ['Campaign performance overview', 'Owner approval and audit trail', 'Hard spend limits'],
      },
      {
        id: 'google-ads',
        title: 'Google Ads',
        icon: Target,
        tagline: 'Search & display campaigns',
        description:
          'Connect a Google Ads account for read-only checks and campaign performance. Campaign changes will always require owner approval and keep a safety cap.',
        points: ['Read-only account connection', 'Approval-based campaign changes', 'Spend cap safety'],
        note: 'Saved Google integration details are encrypted and safe; setup will start from here at launch.',
      },
      {
        id: 'youtube',
        title: 'YouTube',
        icon: Play,
        tagline: 'Shorts and long-video publishing',
        description:
          'Connect a YouTube channel and publish Shorts and videos directly. Until then, Facebook and Instagram publishing is active.',
        points: ['Channel connection and live check', 'Scheduled video publishing', 'Recorded in publishing history'],
        note: 'Saved Google integration details are encrypted and safe; channel connection will start from here at launch.',
      },
    ],
  },
  {
    id: 'connections',
    title: 'Connections',
    subtitle: 'More platforms coming soon',
    icon: Link2,
    accent: 'from-emerald-500 to-teal-600',
    features: [
      {
        id: 'linkedin',
        title: 'LinkedIn',
        icon: Link2,
        tagline: 'B2B posts and distributor updates',
        description:
          'Connect a LinkedIn profile or company page to publish B2B posts. Until launch, use Facebook and Instagram.',
        points: ['Profile / company page connection', 'Scheduled B2B post publishing', 'Same review and safety rules'],
        note: 'Saved LinkedIn Client ID / Secret are encrypted and safe.',
      },
    ],
  },
];

const LIVE_NOW = [
  { href: '/content', label: 'Content Library', desc: 'Ready content, topics and a simple create form' },
  { href: '/products', label: 'Product Master', desc: 'Manage your product catalog with photos and prices' },
  { href: '/social', label: 'Social Publishing', desc: 'Connect and publish to Facebook Page and Instagram' },
  { href: '/schedule', label: 'Schedule & Auto-Publish', desc: 'Calendar with day-wise upload counts and automatic publishing' },
  { href: '/analytics', label: 'Analytics', desc: 'Live performance data, no fake numbers' },
  { href: '/settings', label: 'Business Profile & Public Page', desc: 'Business details, catalog, payments and licences with 50+ themes' },
];

export default function ComingSoonPage() {
  const total = GROUPS.reduce((sum, g) => sum + g.features.length, 0);

  return (
    <div className="app-page">
      <div className="container-app">
        {/* Hero */}
        <section className="animate-fade-up relative mb-8 overflow-hidden rounded-3xl bg-brand-gradient p-6 text-white shadow-glow sm:p-10">
          <div className="pointer-events-none absolute inset-0 bg-grid-dark opacity-60" aria-hidden="true" />
          <div
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-violet-400/30 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-sky-400/20 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200 backdrop-blur">
              <Rocket className="h-3.5 w-3.5" /> Product Roadmap
            </span>
            <h1 className="mt-4 font-display text-3xl font-extrabold leading-tight sm:text-4xl">
              Coming Soon
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-indigo-100 sm:text-base">
              New AI tools, ad platforms and extra connections in one place. These features are being built — they
              will be directly accessible here at launch. Until then, your content, scheduling and Facebook/Instagram
              publishing workflow continues to work as before.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-white">
                <Clock className="h-3.5 w-3.5 text-amber-300" /> {total} features on the roadmap
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-white">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" /> Saved keys encrypted &amp; safe
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-white">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> Every account sees only its own data
              </span>
            </div>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/content"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-indigo-900 shadow-lg transition hover:bg-indigo-50"
              >
                Open Content Library <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/social"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
              >
                Connect Social
              </Link>
            </div>
          </div>
        </section>

        {/* In-page nav */}
        <nav aria-label="Roadmap sections" className="mb-8 flex flex-wrap gap-2">
          {GROUPS.map((g) => (
            <a
              key={g.id}
              href={`#${g.id}`}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-brand-300 hover:text-brand-700"
            >
              <g.icon className="h-3.5 w-3.5 text-brand-600" />
              {g.title}
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                {g.features.length}
              </span>
            </a>
          ))}
        </nav>

        {/* Groups */}
        <div className="space-y-10">
          {GROUPS.map((group) => (
            <section key={group.id} id={group.id} className="scroll-mt-24">
              <div className="mb-4 flex items-start gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${group.accent} text-white shadow-brand`}
                >
                  <group.icon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="section-title">{group.title}</h2>
                  <p className="mt-0.5 text-sm text-slate-500">{group.subtitle}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {group.features.map((f) => (
                  <article
                    key={f.id}
                    id={f.id}
                    className="card card-hover relative flex scroll-mt-24 flex-col overflow-hidden p-5 sm:p-6"
                    data-coming-soon-feature={f.id}
                  >
                    <div
                      className={`pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${group.accent} opacity-80`}
                      aria-hidden="true"
                    />
                    <div className="mb-4 flex items-start justify-between gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand-100 bg-gradient-to-br from-brand-50 to-violet-50 text-brand-600">
                        <f.icon className="h-5 w-5" />
                      </div>
                      <span className="badge border-amber-200 bg-amber-50 text-amber-800">
                        <Clock className="h-3 w-3" /> Coming Soon
                      </span>
                    </div>

                    <h3 className="font-display text-lg font-bold text-slate-900">{f.title}</h3>
                    <p className="mt-0.5 text-xs font-semibold uppercase tracking-wide text-brand-600">{f.tagline}</p>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600">{f.description}</p>

                    <ul className="mt-4 space-y-2">
                      {f.points.map((p) => (
                        <li key={p} className="flex items-start gap-2 text-[13px] leading-snug text-slate-700">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          <span>{p}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-auto pt-5">
                      {f.note ? (
                        <p className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
                          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span>{f.note}</span>
                        </p>
                      ) : (
                        <p className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
                          <Wand2 className="h-3.5 w-3.5 text-brand-500" /> Available here at launch
                        </p>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>

        {/* Live now */}
        <section className="mt-12">
          <div className="card overflow-hidden">
            <div className="border-b border-slate-100 bg-gradient-to-r from-brand-50 via-white to-violet-50 px-5 py-5 sm:px-6">
              <span className="eyebrow">Live right now</span>
              <h2 className="section-title mt-1">Everything that works today</h2>
              <p className="mt-1 text-sm text-slate-600">
                Start using these tools today while the Coming Soon features are being built.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
              {LIVE_NOW.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group rounded-2xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-card-hover"
                >
                  <p className="flex items-center justify-between text-sm font-bold text-slate-900">
                    {item.label}
                    <ArrowRight className="h-4 w-4 text-brand-500 transition group-hover:translate-x-0.5" />
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">{item.desc}</p>
                </Link>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-4 text-xs text-slate-500 sm:px-6">
              <p>
                Saved API keys and integration details are encrypted in the backend — this page only shows the
                roadmap.
              </p>
              <Link href="/help" className="font-semibold text-brand-600 hover:underline">
                Open Help &amp; Guide
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
