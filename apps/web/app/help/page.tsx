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
  Package,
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
  { id: 'approvals', label: 'Approval & publishing flow' },
  { id: 'media-sources', label: 'Attaching media' },
  { id: 'troubleshooting', label: 'Common errors & fixes' },
];

const ERRORS = [
  {
    error: 'Instagram publish fails without media',
    fix: 'Instagram needs an image or video. Edit the content item, attach a photo or video in the Media section, then get fresh approval.',
  },
  {
    error: 'No Facebook / Instagram account connected',
    fix: 'Open Social → Connect and connect your page/account. If the button is disabled, the owner must first save the Meta App credentials in Setup & Keys.',
  },
  {
    error: 'Token expired / session invalid',
    fix: 'In Social → Connect, click Reconnect next to the account and approve the Facebook permissions again.',
  },
  {
    error: 'Media upload too large',
    fix: 'For large videos, use the direct URL option or reduce the file size. The upload limit is shown in the form.',
  },
  {
    error: 'Content was edited after approval',
    fix: 'Any text or media change clears the earlier approval. Save the update, send it for approval again, then publish.',
  },
  {
    error: 'Scheduled post did not publish at the due time',
    fix: 'Open the Approvals or Schedule page — due items appear there. While the dashboard is open, the due runner checks every minute; the exact failure reason is shown in the history.',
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
              <h1 className="mt-3 font-display text-3xl font-extrabold sm:text-4xl">How it works</h1>
              <p className="mt-2 text-sm leading-relaxed text-indigo-100 sm:text-base">
                Writing content, getting owner approval and publishing to Facebook / Instagram — in simple steps, for
                the features that are live today.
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
              subtitle="The whole workflow after login, at a glance"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Step n={1} title="Write the content">
                  <p>
                    <Link href="/content/items/create" className="font-semibold text-brand-600 hover:underline">
                      Content
                    </Link>{' '}
                    → <strong>Create New Content</strong>. Add the title, post text, topic and content type.
                  </p>
                </Step>
                <Step n={2} title="Attach media (optional)">
                  <p>
                    Pick from the Media Library, upload from your computer, or paste a direct image/video link. You can
                    attach several images at once.
                  </p>
                </Step>
                <Step n={3} title="Send for approval">
                  <p>
                    Click <strong>Save &amp; Send for Approval</strong> in the form. The status changes to{' '}
                    <em>Pending Approval</em>.
                  </p>
                </Step>
                <Step n={4} title="Approve and publish">
                  <p>
                    The owner approves it on the{' '}
                    <Link href="/approvals" className="font-semibold text-brand-600 hover:underline">
                      Approvals
                    </Link>{' '}
                    page, then publish it now or set a schedule from{' '}
                    <Link href="/social" className="font-semibold text-brand-600 hover:underline">
                      Social
                    </Link>{' '}
                    → <strong>Publish &amp; History</strong>.
                  </p>
                </Step>
              </div>
              <Note>
                Each user&apos;s social accounts are private. The owner can see everything; other users see only their
                own accounts and their own content workflow.
              </Note>
            </HelpCard>

            <HelpCard
              id="meta"
              icon={Share2}
              title="Connecting a Facebook Page & Instagram"
              subtitle="Owner-only Meta App setup, then each user connects their own account"
            >
              <div className="space-y-4">
                <Step n={1} title="Owner: save the Meta App credentials">
                  <p>
                    Open{' '}
                    <Link href="/social" className="font-semibold text-brand-600 hover:underline">
                      Social
                    </Link>{' '}
                    → <strong>Setup &amp; Keys</strong>. Save the Meta App ID and App Secret there. Saved secrets stay
                    encrypted and are never displayed again.
                  </p>
                </Step>
                <Step n={2} title="Add the redirect URL in the Meta App">
                  <p>
                    In Meta for Developers → App → Facebook Login → Valid OAuth Redirect URIs, add the API callback
                    URL. The required permissions also need to be enabled depending on whether the app is in live or
                    test mode.
                  </p>
                </Step>
                <Step n={3} title="Connect the account from the Connect tab">
                  <p>
                    On the <strong>Connect</strong> tab, click Connect on the Facebook Page or Instagram card. In the
                    Facebook login popup, approve the permissions for your Page and the linked Instagram account.
                  </p>
                </Step>
                <Step n={4} title="Verify the connection">
                  <p>
                    As soon as it is connected, the account name, ID and status appear on the card. A read-only live
                    check runs automatically; use Reconnect or Disconnect if needed.
                  </p>
                </Step>
              </div>
              <Note tone="warn">
                Media is mandatory to publish to Instagram. If the content has no image or video, publishing to
                Instagram will fail — attach media first.
              </Note>
            </HelpCard>

            <HelpCard
              id="approvals"
              icon={CheckCircle2}
              title="Approval & publishing flow"
              subtitle="Nothing goes live without owner approval"
            >
              <div className="space-y-4">
                <Step n={1} title="Understand the statuses">
                  <p>
                    <strong>Draft</strong> → <strong>Pending Approval</strong> → <strong>Approved</strong> or{' '}
                    <strong>Rejected</strong> → <strong>Published</strong>. On failure, a <strong>Failed</strong>{' '}
                    status and the exact error message appear in the history.
                  </p>
                </Step>
                <Step n={2} title="Editing means a new approval">
                  <p>
                    Changing the text, media or platform before publishing clears the earlier approval. The update is
                    saved as the latest version and the owner must approve it again.
                  </p>
                </Step>
                <Step n={3} title="Publish &amp; schedule">
                  <p>
                    <Link href="/social" className="font-semibold text-brand-600 hover:underline">
                      Social
                    </Link>{' '}
                    → <strong>Publish &amp; History</strong> lists approved items that are ready. Publish immediately,
                    or let the system auto-publish a scheduled post when its time is due.
                  </p>
                </Step>
                <Step n={4} title="Retry or cancel on failure">
                  <p>
                    The History section shows why a publish failed. Click Retry or cancel the schedule — a live post is
                    never deleted; only a pending schedule is stopped.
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
              title="Attaching media to content"
              subtitle="Three easy ways — AI image generation is still Coming Soon"
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl border border-brand-100 bg-white text-brand-600">
                    <ImageIcon className="h-4 w-4" />
                  </div>
                  <p className="text-sm font-bold text-slate-900">Media Library</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Pick from images and videos you have already uploaded. The same media can be reused across
                    multiple posts.
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl border border-brand-100 bg-white text-brand-600">
                    <Upload className="h-4 w-4" />
                  </div>
                  <p className="text-sm font-bold text-slate-900">Computer upload</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Upload images or videos from your device. You can select several files at once; the allowed size
                    and formats are shown in the attach window.
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl border border-brand-100 bg-white text-brand-600">
                    <FileText className="h-4 w-4" />
                  </div>
                  <p className="text-sm font-bold text-slate-900">Direct link</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Paste a public direct link to an image or video — useful for large videos hosted elsewhere.
                  </p>
                </div>
              </div>
              <Note>
                <span className="inline-flex items-start gap-2">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    AI Image Creator, fal.ai and Gemini image generation are currently in{' '}
                    <Link href="/coming-soon#ai-image-creator" className="font-semibold underline">
                      Coming Soon
                    </Link>
                    . Until then, use the Media Library, computer upload or a direct link.
                  </span>
                </span>
              </Note>
            </HelpCard>

            <HelpCard
              id="troubleshooting"
              icon={AlertTriangle}
              title="Common errors & fixes"
              subtitle="A direct solution for each error you see on screen"
            >
              <div className="table-shell">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/80">
                      <tr>
                        <th className="th">Error / situation</th>
                        <th className="th">What to do</th>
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
                    Every error comes from the real provider response — the app never shows fake success. If a
                    provider fails, the exact reason appears on screen and in the history.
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
                <h2 className="section-title mt-0.5">What works today</h2>
              </div>
              <ul className="divide-y divide-slate-100 text-sm">
                {[
                  { href: '/content', label: 'Content hub & library', icon: FileText },
                  { href: '/content/items/create', label: 'Create new content', icon: Sparkles },
                  { href: '/approvals', label: 'Content approvals', icon: CheckCircle2 },
                  { href: '/products', label: 'Product Master', icon: Package },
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
                AI Generator, AI Content Creator, AI Image Creator, Gemini API, fal.ai, Ads, Google Ads, YouTube and
                LinkedIn — all listed in one new tab.
              </p>
              <Link href="/coming-soon" className="btn-primary btn-sm mt-4 w-full">
                View roadmap <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="card p-5">
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                <KeyRound className="h-4 w-4 text-brand-600" /> Owner Setup &amp; Keys
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Only the owner can save Meta App credentials. Saved keys stay encrypted and the API never returns
                them.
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
