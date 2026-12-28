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
  MessageCircle,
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
    subtitle: 'Content banane ke naye smart tools',
    icon: Sparkles,
    accent: 'from-violet-500 to-indigo-600',
    features: [
      {
        id: 'ai-generator',
        title: 'AI Generator',
        icon: Bot,
        tagline: 'Idea se ready post tak',
        description:
          'Topic ya chhota sa prompt dein — AI post ka caption, hook, script aur hashtags draft kar dega. Har draft owner approval ke baad hi publish hoga.',
        points: ['Topic-wise caption aur hook', 'Reel / video script draft', 'Owner approval pehle, publish baad me'],
      },
      {
        id: 'ai-content-creator',
        title: 'AI Content Creator',
        icon: PenTool,
        tagline: 'Ek click me poori content post',
        description:
          'Business Profile ki details (products, offers, tone) ke hisaab se poori post taiyaar hogi — text, hashtags aur CTA ke saath.',
        points: ['Business Profile se personalized', 'FMCG, pharma aur retail ke liye ready templates', 'Draft ko edit karke approval bhejein'],
      },
      {
        id: 'ai-image-creator',
        title: 'AI Image Creator',
        icon: ImageIcon,
        tagline: 'Prompt se creative visuals',
        description:
          'Post ke liye professional offer banners, product visuals aur social graphics generate karein — bina kisi design software ke.',
        points: ['Square, portrait aur landscape sizes', 'Generated images seedha Media Library me', 'Content item se attach karna aasan'],
        note: 'Aapke saved image provider keys encrypted aur safe hain.',
      },
      {
        id: 'gemini-api',
        title: 'Gemini API',
        icon: KeyRound,
        tagline: 'Google Gemini integration',
        description:
          'Text aur creative suggestions ke liye Gemini API connection. Save ki hui Gemini key backend me encrypted hai aur launch par wahi use hogi.',
        points: ['Text generation aur rewrite', 'Setup owner-only hoga', 'Saved Gemini key safe hai'],
        note: 'Saved Gemini API key encrypted aur safe hai — API kabhi key wapas nahi dikhata.',
      },
      {
        id: 'fal-ai',
        title: 'fal.ai',
        icon: Zap,
        tagline: 'Image & video generation models',
        description:
          'fal.ai ke multi-model image aur video tools — offer videos aur product visuals banane ke liye. Launch hone par Media Library me seedha available honge.',
        points: ['Image aur short video models', 'Media Library me auto-save', 'Owner approval ke baad hi publish'],
        note: 'Saved fal.ai key encrypted aur safe hai.',
      },
    ],
  },
  {
    id: 'ads-video',
    title: 'Ads & Video',
    subtitle: 'Paid campaigns aur video platforms',
    icon: Target,
    accent: 'from-sky-500 to-blue-600',
    features: [
      {
        id: 'ads',
        title: 'Ads',
        icon: Megaphone,
        tagline: 'Ad campaigns ka ek dashboard',
        description:
          'Facebook, Instagram aur search ads ko ek jagah se plan aur monitor karein. Koi bhi campaign ya budget change owner approval ke bina nahi hoga.',
        points: ['Campaign performance overview', 'Owner approval aur audit trail', 'Hard spend limits'],
      },
      {
        id: 'google-ads',
        title: 'Google Ads',
        icon: Target,
        tagline: 'Search & display campaigns',
        description:
          'Google Ads account connect karke read-only checks aur campaign performance dekhein. Campaign changes ke liye owner approval aur safety cap lagu rahega.',
        points: ['Read-only account connection', 'Approval-based campaign changes', 'Spend cap safety'],
        note: 'Saved Google integration details encrypted aur safe hain; launch par setup yahin se hoga.',
      },
      {
        id: 'youtube',
        title: 'YouTube',
        icon: Play,
        tagline: 'Shorts aur long videos publishing',
        description:
          'YouTube channel connect karke approved Shorts aur videos seedha publish karein. Tab tak Facebook aur Instagram publishing active hai.',
        points: ['Channel connect aur live check', 'Approved video publish', 'Publishing history me record'],
        note: 'Saved Google integration details encrypted aur safe hain; launch par channel connect yahin se hoga.',
      },
    ],
  },
  {
    id: 'connections',
    title: 'Connections',
    subtitle: 'Aur platforms aur automatic approval delivery',
    icon: Link2,
    accent: 'from-emerald-500 to-teal-600',
    features: [
      {
        id: 'linkedin',
        title: 'LinkedIn',
        icon: Link2,
        tagline: 'B2B posts aur distributor updates',
        description:
          'LinkedIn profile ya company page connect karke B2B posts publish karein. Launch hone tak Facebook aur Instagram use karein.',
        points: ['Profile / company page connect', 'Approved B2B post publish', 'Same approval safety rules'],
        note: 'Saved LinkedIn Client ID / Secret encrypted aur safe hain.',
      },
      {
        id: 'whatsapp-connection',
        title: 'WhatsApp Connection Setup',
        icon: MessageCircle,
        tagline: 'Automatic approval delivery',
        description:
          'Twilio / Meta WhatsApp API se approval requests seedha owner ke WhatsApp par bhejein. Abhi ke liye Manual WhatsApp approval active hai — Approvals page se message copy/open karke bhejein.',
        points: ['Automatic approval request delivery', 'Delivery status aur retry', 'Manual mode hamesha available'],
        note: 'Manual WhatsApp approval abhi live hai — Approvals page par kaam karta rehta hai.',
      },
    ],
  },
];

const LIVE_NOW = [
  { href: '/content', label: 'Content Library', desc: 'Ready content, topics aur simple create form' },
  { href: '/social', label: 'Social Publishing', desc: 'Facebook Page aur Instagram connect & publish' },
  { href: '/approvals', label: 'WhatsApp Approvals', desc: 'Manual approval flow — Open WhatsApp / Copy message' },
  { href: '/analytics', label: 'Analytics', desc: 'Live performance data, koi fake numbers nahi' },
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
              Naye AI tools, ad platforms aur extra connections ab ek hi jagah. Ye features abhi ban rahe hain —
              launch hote hi yahan se seedha access milega. Tab tak aapka content, approval aur
              Facebook/Instagram publishing workflow pehle jaisa chalta rahega.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-white">
                <Clock className="h-3.5 w-3.5 text-amber-300" /> {total} features on the roadmap
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-white">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" /> Saved keys encrypted &amp; safe
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-white">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> Owner approval always required
              </span>
            </div>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/content"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-indigo-900 shadow-lg transition hover:bg-indigo-50"
              >
                Content Library kholein <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/social"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
              >
                Social connect karein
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
                          <Wand2 className="h-3.5 w-3.5 text-brand-500" /> Launch hone par yahin se milega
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
              <h2 className="section-title mt-1">Tab tak ye sab kaam karta rahega</h2>
              <p className="mt-1 text-sm text-slate-600">
                Coming Soon features ka intezaar kiye bina aaj hi ye tools use karein.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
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
                Saved API keys aur integration details backend me encrypted hain — is page par sirf roadmap dikhta hai.
              </p>
              <Link href="/help" className="font-semibold text-brand-600 hover:underline">
                Help &amp; Guide kholein
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
