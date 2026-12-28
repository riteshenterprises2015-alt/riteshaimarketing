import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  Image as ImageIcon,
  KeyRound,
  MessageCircle,
  RefreshCw,
  Rocket,
  Share2,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';

export const metadata: Metadata = {
  title: 'Help & Guide · Ritesh AI Marketing',
  description: 'Step-by-step guide for content, approvals and Facebook / Instagram publishing.',
};

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-[11px] font-bold text-white shadow-brand">
        {n}
      </span>
      <div className="min-w-0">
        <p className="font-semibold text-slate-900">{title}</p>
        <div className="mt-0.5 space-y-1 text-sm leading-relaxed text-slate-600">{children}</div>
      </div>
    </div>
  );
}

function Note({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'warn' | 'ok';
  children: React.ReactNode;
}) {
  const cls =
    tone === 'warn'
      ? 'alert-warning'
      : tone === 'ok'
        ? 'alert-success'
        : 'alert-info';
  return <div className={`${cls} text-sm`}>{children}</div>;
}

function HelpCard({
  id,
  icon: Icon,
  title,
  subtitle,
  children,
}: {
  id: string;
  icon: any;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="card scroll-mt-24 p-5 sm:p-6">
      <div className="mb-5 flex items-start gap-3">
        <div className="icon-tile">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <h2 className="section-title">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

const TOC = [
  { id: 'quick-start', label: 'Quick start' },
  { id: 'meta', label: 'Facebook & Instagram connect' },
  { id: 'whatsapp', label: 'WhatsApp approvals (manual)' },
  { id: 'approvals', label: 'Approval & publishing flow' },
  { id: 'media-sources', label: 'Media attach karna' },
  { id: 'troubleshooting', label: 'Common errors & fixes' },
];

const ERRORS = [
  {
    error: 'Instagram publish fails without media',
    fix: 'Instagram ko image ya video chahiye. Content item edit karke Media section se photo/video attach karein, phir fresh approval lein.',
  },
  {
    error: 'No Facebook / Instagram account connected',
    fix: 'Social → Connect tab kholein aur page/account connect karein. Agar button disabled hai to owner pehle Setup & Keys me Meta App credentials save karein.',
  },
  {
    error: 'Token expired / session invalid',
    fix: 'Social → Connect tab me account ke saamne Reconnect dabayein aur Facebook permissions dobara approve karein.',
  },
  {
    error: 'Media upload too large',
    fix: 'Bade videos ke liye direct URL option use karein ya file size chhota karein. Upload limit form me dikhti hai.',
  },
  {
    error: 'Approval ke baad content edit ho gaya',
    fix: 'Koi bhi text ya media change purani approval clear kar deta hai. Naya version banao, dobara approval bhejein, phir publish karein.',
  },
  {
    error: 'Scheduled post due time par publish nahi hua',
    fix: 'Approvals page ya Schedule page kholein — due items wahan dikhte hain. Dashboard khula ho to due runner har minute check karta hai; failure ka exact reason history me dikhta hai.',
  },
];

export default function HelpPage() {
  return (
    <div className="app-page">
      <div className="container-app">
        {/* Header */}
        <section className="animate-fade-up relative mb-6 overflow-hidden rounded-3xl bg-brand-gradient p-6 text-white shadow-glow sm:p-9">
          <div className="pointer-events-none absolute inset-0 bg-grid-dark opacity-50" aria-hidden="true" />
          <div
            className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-violet-400/30 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative flex flex-wrap items-end justify-between gap-5">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200 backdrop-blur">
                <BookOpen className="h-3.5 w-3.5" /> Help &amp; Guide
              </span>
              <h1 className="mt-3 font-display text-3xl font-extrabold sm:text-4xl">Kaise kaam karta hai</h1>
              <p className="mt-2 text-sm leading-relaxed text-indigo-100 sm:text-base">
                Content likhna, owner approval lena aur Facebook / Instagram par publish karna — simple steps me.
                Hinglish guide, live features ke liye.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/social"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-indigo-900 shadow-lg transition hover:bg-indigo-50"
              >
                <Share2 className="h-4 w-4" /> Open Social
              </Link>
              <Link
                href="/approvals"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
              >
                <CheckCircle2 className="h-4 w-4" /> Approvals
              </Link>
              <Link
                href="/coming-soon"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
              >
                <Rocket className="h-4 w-4" /> Coming Soon
              </Link>
            </div>
          </div>
        </section>

        {/* TOC */}
        <nav aria-label="Guide sections" className="mb-6 flex flex-wrap gap-2">
          {TOC.map((item, idx) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-brand-300 hover:text-brand-700"
            >
              <span className="text-brand-600">{idx + 1}.</span> {item.label}
            </a>
          ))}
        </nav>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-6">
            <HelpCard
              id="quick-start"
              icon={Sparkles}
              title="Quick start — 4 simple steps"
              subtitle="Login ke baad ka pura workflow ek nazar me"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Step n={1} title="Content likhein">
                  <p>
                    <Link href="/content" className="font-semibold text-brand-600 hover:underline">
                      Content
                    </Link>{' '}
                    → <strong>Naya Content Likho</strong>. Title, post text, segment (FMCG / Medical) aur format
                    choose karein.
                  </p>
                </Step>
                <Step n={2} title="Media attach karein (optional)">
                  <p>Media Library se choose karein ya computer se upload karein. Direct image/video URL bhi chalega.</p>
                </Step>
                <Step n={3} title="Approval ke liye bhejein">
                  <p>
                    Form me <strong>Approval ke liye bhejein</strong> dabayein. Status{' '}
                    <em>Pending Approval</em> ho jata hai.
                  </p>
                </Step>
                <Step n={4} title="Approve karke publish karein">
                  <p>
                    <Link href="/approvals" className="font-semibold text-brand-600 hover:underline">
                      Approvals
                    </Link>{' '}
                    page se owner Approve kare, phir{' '}
                    <Link href="/social" className="font-semibold text-brand-600 hover:underline">
                      Social
                    </Link>{' '}
                    → <strong>Publish &amp; History</strong> se abhi publish karein ya schedule set karein.
                  </p>
                </Step>
              </div>
              <Note>
                Har user ke apne social accounts private hote hain. Owner ko dikhte hain sab, baaki users ko sirf apne
                accounts aur apna content workflow.
              </Note>
            </HelpCard>

            <HelpCard
              id="meta"
              icon={Share2}
              title="Facebook Page & Instagram connect karna"
              subtitle="Owner-only Meta App setup, phir har user apna account connect karta hai"
            >
              <div className="space-y-4">
                <Step n={1} title="Owner: Meta App credentials save karein">
                  <p>
                    <Link href="/social" className="font-semibold text-brand-600 hover:underline">
                      Social
                    </Link>{' '}
                    → <strong>Setup &amp; Keys</strong> tab kholein. Meta App ID aur App Secret wahan save karein.
                    Saved secrets encrypted rehte hain aur dobara kabhi display nahi hote.
                  </p>
                </Step>
                <Step n={2} title="Meta App me redirect URL add karein">
                  <p>
                    Meta for Developers → App → Facebook Login → Valid OAuth Redirect URIs me API ka callback URL
                    add karein. App live/test mode ke hisaab se permissions bhi enable hone chahiye.
                  </p>
                </Step>
                <Step n={3} title="Connect tab se account connect karein">
                  <p>
                    <strong>Connect</strong> tab par Facebook Page ya Instagram card par Connect dabayein. Facebook
                    login popup me apne Page aur linked Instagram account ki permissions approve karein.
                  </p>
                </Step>
                <Step n={4} title="Connection verify karein">
                  <p>
                    Connect hote hi card par account name, ID aur status dikhta hai. Read-only live check automatic
                    hota hai; zarurat ho to Reconnect ya Disconnect use karein.
                  </p>
                </Step>
              </div>
              <Note tone="warn">
                Instagram publish ke liye media mandatory hai. Agar content me image/video nahi hai to Instagram par
                publish fail hoga — pehle media attach karein.
              </Note>
            </HelpCard>

            <HelpCard
              id="whatsapp"
              icon={MessageCircle}
              title="WhatsApp approvals — manual mode"
              subtitle="Abhi automatic WhatsApp delivery ki jagah manual mode active hai"
            >
              <div className="space-y-4">
                <Step n={1} title="Content item kholein">
                  <p>
                    Content Library se pending item kholein. Wahan <strong>Open WhatsApp</strong> aur{' '}
                    <strong>Copy message</strong> options milte hain.
                  </p>
                </Step>
                <Step n={2} title="Approval request bhejein">
                  <p>
                    Open WhatsApp dabane par owner ke number ke saath ready message khulta hai. Aap use review karke
                    khud send karein — app koi automatic message nahi bhejta.
                  </p>
                </Step>
                <Step n={3} title="Approvals page par approve karein">
                  <p>
                    Owner{' '}
                    <Link href="/approvals" className="font-semibold text-brand-600 hover:underline">
                      Approvals
                    </Link>{' '}
                    page kholkar Approve ya Reject karta hai. Approve hone ke baad hi post publish ho sakti hai.
                  </p>
                </Step>
              </div>
              <Note tone="warn">
                Automatic WhatsApp approval delivery (Twilio/Meta) abhi{' '}
                <Link href="/coming-soon#whatsapp-connection" className="font-semibold underline">
                  Coming Soon
                </Link>{' '}
                hai. Tab tak manual mode hi active rahega — approval workflow pehle jaisa chalta rahega.
              </Note>
            </HelpCard>

            <HelpCard
              id="approvals"
              icon={CheckCircle2}
              title="Approval & publishing flow"
              subtitle="Kuch bhi owner approval ke bina live nahi hota"
            >
              <div className="space-y-4">
                <Step n={1} title="Status samajhein">
                  <p>
                    <strong>Draft</strong> → <strong>Pending Approval</strong> → <strong>Approved</strong> ya{' '}
                    <strong>Rejected</strong> → <strong>Published</strong>. Failure par <strong>Failed</strong> status
                    aur exact error message history me dikhta hai.
                  </p>
                </Step>
                <Step n={2} title="Edit ka matlab naya approval">
                  <p>
                    Publish hone se pehle text, media ya platform badalne par purani approval clear ho jati hai. Naya
                    version banega aur owner ko dobara approval dena hoga.
                  </p>
                </Step>
                <Step n={3} title="Publish &amp; schedule">
                  <p>
                    <Link href="/social" className="font-semibold text-brand-600 hover:underline">
                      Social
                    </Link>{' '}
                    → <strong>Publish &amp; History</strong> me approved items ready dikhte hain. Turant publish karein
                    ya scheduled post ka time aane par system due time par auto-publish karta hai.
                  </p>
                </Step>
                <Step n={4} title="Failure par retry ya cancel">
                  <p>
                    History section me failed publish ka reason dikhta hai. Retry dabayein ya schedule cancel karein —
                    live post kabhi delete nahi hoti, sirf pending schedule rukta hai.
                  </p>
                </Step>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/approvals" className="btn-primary btn-sm">
                  Open Approvals <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link href="/schedule" className="btn-secondary btn-sm">
                  <CalendarClock className="h-3.5 w-3.5" /> Schedule
                </Link>
              </div>
            </HelpCard>

            <HelpCard
              id="media-sources"
              icon={ImageIcon}
              title="Content me media attach karna"
              subtitle="Teen aasan tarike — AI image generation abhi Coming Soon hai"
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl border border-brand-100 bg-white text-brand-600">
                    <ImageIcon className="h-4 w-4" />
                  </div>
                  <p className="text-sm font-bold text-slate-900">Media Library</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Pehle se uploaded images/videos me se choose karein. Ek hi media kai posts me use ho sakti hai.
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl border border-brand-100 bg-white text-brand-600">
                    <Upload className="h-4 w-4" />
                  </div>
                  <p className="text-sm font-bold text-slate-900">Computer upload</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Apne device se image ya video upload karein. Form me allowed size aur formats dikhte hain.
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl border border-brand-100 bg-white text-brand-600">
                    <FileText className="h-4 w-4" />
                  </div>
                  <p className="text-sm font-bold text-slate-900">Direct URL</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Public image ya video ka direct link paste karein — bade videos ke liye useful.
                  </p>
                </div>
              </div>
              <Note>
                <span className="inline-flex items-start gap-2">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    AI Image Creator, fal.ai aur Gemini image generation abhi{' '}
                    <Link href="/coming-soon#ai-image-creator" className="font-semibold underline">
                      Coming Soon
                    </Link>{' '}
                    me hain. Tab tak Media Library, upload aur direct URL use karein.
                  </span>
                </span>
              </Note>
            </HelpCard>

            <HelpCard
              id="troubleshooting"
              icon={AlertTriangle}
              title="Common errors & fixes"
              subtitle="Jo error screen par dikhe, uska seedha solution"
            >
              <div className="table-shell">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/80">
                      <tr>
                        <th className="th">Error / situation</th>
                        <th className="th">Kya karein</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ERRORS.map((row) => (
                        <tr key={row.error}>
                          <td className="td w-[38%] font-semibold text-slate-900">{row.error}</td>
                          <td className="td leading-relaxed">{row.fix}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <Note tone="ok">
                <span className="inline-flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Har error real provider response se aata hai — app kabhi fake success nahi dikhata. Agar provider
                    fail ho to exact reason screen par aur history me dikhega.
                  </span>
                </span>
              </Note>
            </HelpCard>
          </div>

          {/* Sidebar */}
          <aside className="space-y-4">
            <div className="card overflow-hidden">
              <div className="border-b border-slate-100 bg-gradient-to-r from-brand-50 via-white to-violet-50 px-5 py-4">
                <p className="eyebrow">Live now</p>
                <h2 className="section-title mt-0.5">Aaj kya kaam karta hai</h2>
              </div>
              <ul className="divide-y divide-slate-100 text-sm">
                {[
                  { href: '/content', label: 'Content hub & library', icon: FileText },
                  { href: '/content/items/create', label: 'Naya content form', icon: Sparkles },
                  { href: '/approvals', label: 'Manual WhatsApp approvals', icon: MessageCircle },
                  { href: '/social', label: 'Facebook & Instagram publish', icon: Share2 },
                  { href: '/analytics', label: 'Live analytics', icon: ShieldCheck },
                ].map((l) => (
                  <li key={l.href}>
                    <Link
                      href={l.href}
                      className="flex items-center gap-2.5 px-5 py-3 text-slate-700 transition hover:bg-brand-50/50 hover:text-brand-700"
                    >
                      <l.icon className="h-4 w-4 text-brand-600" /> {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="card p-5">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-sm">
                <Clock className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-bold text-slate-900">Coming Soon tab</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                AI Generator, AI Content Creator, AI Image Creator, Gemini API, fal.ai, Ads, Google Ads, YouTube,
                LinkedIn aur WhatsApp Connection Setup — sab ek naye tab me.
              </p>
              <Link href="/coming-soon" className="btn-primary btn-sm mt-4 w-full">
                Roadmap dekhein <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="card p-5">
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                <KeyRound className="h-4 w-4 text-brand-600" /> Owner Setup &amp; Keys
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Meta App credentials sirf owner save kar sakta hai. Saved keys encrypted rehti hain aur API kabhi wapas
                nahi dikhata.
              </p>
              <div className="mt-3 flex flex-col gap-2">
                <Link href="/social?tab=setup" className="btn-secondary btn-sm w-full">
                  <Share2 className="h-3.5 w-3.5" /> Social → Setup &amp; Keys
                </Link>
                <Link href="/settings" className="btn-ghost btn-sm w-full">
                  <RefreshCw className="h-3.5 w-3.5" /> Settings &amp; Business Profile
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
