import Link from 'next/link';

const FEATURES = [
  { title: 'FMCG & Medical content library', desc: 'Ready topic-wise content — image, text, WhatsApp message, reel, video, PDF and blog — built from margcompusoft.com.' },
  { title: 'AI content generator (Coming Soon)', desc: 'Gemini-powered hooks, scripts, captions and hashtags are coming soon. Tab tak ready content library aur simple content form use karein.' },
  { title: 'Human approval via WhatsApp', desc: 'Nothing is published or auto-sent without owner approval. Manual WhatsApp approval abhi active hai; auto WhatsApp & LinkedIn connection Coming Soon.' },
  { title: 'Lead generation & follow-up', desc: 'Capture leads, get AI-suggested replies and approve them before sending.' },
  { title: 'Per-user social accounts', desc: 'Each user connects and publishes only through their own Facebook, Instagram or YouTube account. LinkedIn connection Coming Soon hai.' },
  { title: 'Real data, no fake numbers', desc: 'Dashboards and analytics use live data. Mock integrations are clearly labelled.' },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="max-w-5xl mx-auto px-6 py-20">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-blue-500 rounded-xl font-bold text-2xl mb-6">
            R
          </div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight">Ritesh AI Marketing</h1>
          <p className="text-lg text-slate-300 mt-4 max-w-2xl mx-auto">
            AI marketing automation for Ritesh Enterprises — MargERP accounting, inventory &amp; GST
            software sales and service across India. FMCG, pharma and retail distribution segments.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/login"
              className="px-6 py-3 bg-white text-slate-900 rounded-lg font-semibold hover:bg-slate-200 transition"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="px-6 py-3 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-500 transition"
            >
              Create account
            </Link>
            <Link
              href="/dashboard"
              className="px-6 py-3 border border-slate-600 text-slate-200 rounded-lg font-semibold hover:bg-slate-800 transition"
            >
              Marketing Dashboard
            </Link>
          </div>
        </div>

        <div className="mt-16 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
              <h3 className="font-semibold text-white">{f.title}</h3>
              <p className="text-sm text-slate-400 mt-2">{f.desc}</p>
            </div>
          ))}
        </div>

        <p className="text-center text-xs text-slate-500 mt-14">
          Ritesh Enterprises · MargERP authorised reseller · India
        </p>
      </div>
    </main>
  );
}
