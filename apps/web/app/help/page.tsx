import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  AlertTriangle,
  MessageCircle,
  Share2,
  Sparkles,
  ListChecks,
  KeyRound,
  Smartphone,
  Play,
  Link as LinkIcon,
  Target,
  Send,
  ShieldCheck,
  Lock,
  RefreshCw,
  HelpCircle,
} from 'lucide-react';

function Shot({
  src,
  alt,
  caption,
}: {
  src: string;
  alt: string;
  caption: string;
}) {
  return (
    <figure className="my-4 rounded-xl border border-slate-200 bg-slate-50 p-2 shadow-sm">
      <a href={src} target="_blank" rel="noopener noreferrer" title="Full size screenshot kholein">
        <img
          src={src}
          alt={alt}
          loading="lazy"
          className="w-full h-auto rounded-lg border border-slate-200 bg-white"
        />
      </a>
      <figcaption className="text-xs text-slate-500 mt-2 px-1">{caption}</figcaption>
    </figure>
  );
}

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white text-xs font-semibold">
        {n}
      </span>
      <div className="min-w-0">
        <p className="font-semibold text-slate-900">{title}</p>
        <div className="text-sm text-slate-600 mt-0.5 space-y-1">{children}</div>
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
      ? 'border-amber-200 bg-amber-50 text-amber-900'
      : tone === 'ok'
        ? 'border-green-200 bg-green-50 text-green-900'
        : 'border-blue-200 bg-blue-50 text-blue-900';
  return <div className={`rounded-lg border px-3 py-2 text-sm ${cls}`}>{children}</div>;
}

const TOC = [
  { id: 'quick-start', label: '1. Login ke baad auto setup' },
  { id: 'meta', label: '2. Facebook Page & Instagram' },
  { id: 'youtube', label: '3. YouTube' },
  { id: 'google-ads', label: '4. Google Ads' },
  { id: 'linkedin', label: '5. LinkedIn' },
  { id: 'whatsapp', label: '6. WhatsApp approval delivery' },
  { id: 'approvals', label: '7. Approval & publishing' },
  { id: 'ai-gemini', label: '8. Business Profile + AI Generator + Gemini (Social → Setup & Keys)' },
  { id: 'media-sources', label: '9. Content me media — 3 sources' },
  { id: 'troubleshooting', label: '10. Common errors & fixes' },
];

export default function HelpPage() {
  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap mb-6">
          <div className="max-w-3xl">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-7 h-7 text-blue-600" /> Help &amp; Setup Guide
            </h1>
            <p className="text-slate-600 mt-2">
              Har social account (Facebook Page, Instagram, YouTube, Google Ads, LinkedIn), Social → Setup &amp; Keys me
              Google Gemini (text + image) connection, Settings me Business Profile (AI knowledge base), simple AI
              Generator, 3-source media attach aur WhatsApp approval delivery ka step-by-step guide — screenshots ke
              saath, Hinglish me. Login ke baad aap seedha{' '}
              <span className="font-medium text-slate-800">Social → Connect &amp; Setup</span> par pahunchte hain jahan{' '}
              <span className="font-medium text-slate-800">Auto Setup Assistant</span> real status check karke agla exact
              step batata hai.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/social"
              className="px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5"
            >
              <Share2 className="w-4 h-4" /> Open Social &amp; Setup
            </Link>
            <Link
              href="/social#auto-setup"
              className="px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4 text-blue-600" /> Auto Setup Assistant
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-6 items-start">
          {/* TOC */}
          <aside className="lg:sticky lg:top-24 bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2 flex items-center gap-1.5">
              <ListChecks className="w-4 h-4" /> Contents
            </p>
            <nav className="space-y-1">
              {TOC.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className="block rounded-md px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1.5">
              <p className="flex items-start gap-1.5">
                <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" /> App keys sirf owner save kar sakta hai (Social → Setup
                &amp; Keys).
              </p>
              <p className="flex items-start gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 mt-0.5 shrink-0" /> Koi post ya customer message owner approval ke
                bina publish/send nahi hota.
              </p>
            </div>
          </aside>

          {/* Content */}
          <div className="space-y-8 min-w-0">
            {/* 1. Quick start */}
            <section id="quick-start" className="scroll-mt-24 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-blue-600" /> 1. Login ke baad kya hota hai (Auto Setup)
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Login karte hi aap Social → Connect &amp; Setup par pahunchte hain. Wahan Auto Setup Assistant:
              </p>
              <div className="mt-4 space-y-4">
                <Step n={1} title="Real status load karta hai">
                  <p>
                    Owner app keys, connected accounts, WhatsApp delivery status, Google Ads connection aur content
                    approval counts API se padhta hai — koi numbers fake nahi hote.
                  </p>
                </Step>
                <Step n={2} title="Connected accounts ka read-only live check chalata hai">
                  <p>
                    Har active account par automatically “Live check OK” ya exact provider error dikhta hai (ye sirf
                    read-only fetch hai — koi post publish nahi hoti).
                  </p>
                </Step>
                <Step n={3} title="Agla step aur one-click button deta hai">
                  <p>
                    Progress (jaise 3/4 required steps) aur “Next step” card me exact button: Open Setup &amp; Keys,
                    Connect platform, Open Approvals, etc. Step complete hone par hi green tick aata hai.
                  </p>
                </Step>
              </div>
              <Shot
                src="/help/02-social-auto-setup.png"
                alt="Social page Auto Setup Assistant panel with progress and next step"
                caption="Screenshot 1: Login ke baad Social → Connect & Setup par Auto Setup Assistant, progress aur Next step button."
              />
              <Shot
                src="/help/01-login.png"
                alt="Login page"
                caption="Screenshot 2: Login page — email aur password daal kar Sign in karein; default landing Social setup hub hai."
              />
              <Note tone="info">
                <span className="font-semibold">Login redirect:</span> normal login ke baad aap seedha{' '}
                <code className="text-xs bg-white/60 rounded px-1">/social</code> par jate hain. Agar aap kisi link se
                aaye the (jaise <code className="text-xs bg-white/60 rounded px-1">next=/approvals</code>), to wahi page
                khulega.
              </Note>
            </section>

            {/* 2. Meta */}
            <section id="meta" className="scroll-mt-24 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-blue-600" /> 2. Facebook Page &amp; Instagram connect karna
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Facebook Page aur usse juda Instagram Business account ek hi Meta app se connect hote hain. Ye setup
                sirf owner karta hai (Social → Setup &amp; Keys → Meta App Setup).
              </p>

              <h3 className="font-semibold text-slate-900 mt-5 mb-3">A. Meta App ID &amp; App Secret save karein</h3>
              <div className="space-y-4">
                <Step n={1} title="Meta for Developers par app kholein ya banayein">
                  <p>
                    <a
                      href="https://developers.facebook.com/apps/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline font-medium"
                    >
                      developers.facebook.com/apps
                    </a>{' '}
                    → apna app chunein (ya Create App → Business type).
                  </p>
                </Step>
                <Step n={2} title="App ID aur App Secret copy karein">
                  <p>
                    App Dashboard → <strong>App Settings → Basic</strong> me <strong>App ID</strong> aur{' '}
                    <strong>App Secret</strong> (Show dabakar) copy karein.
                  </p>
                </Step>
                <Step n={3} title="Social → Setup & Keys → Meta App Setup me save karein">
                  <p>
                    App ID aur App Secret paste karke <strong>Save</strong> dabayein. Secret encrypted save hota hai aur
                    API kabhi wapas nahi dikhati.
                  </p>
                </Step>
                <Step n={4} title="Dono Redirect URIs exact copy karein aur Meta app me add karein">
                  <p>
                    Card par <strong>Facebook Redirect URI</strong> aur <strong>Instagram Redirect URI</strong> ke aage{' '}
                    <strong>Copy</strong> button hai. Meta App Dashboard → <strong>Facebook Login for Business →
                    Settings</strong> me:
                  </p>
                  <ul className="list-disc pl-5 space-y-0.5">
                    <li>
                      <strong>Valid OAuth Redirect URIs</strong> me dono URIs paste karein (exact match, http/https aur
                      trailing slash ka dhyan rakhein).
                    </li>
                    <li>
                      <strong>App Settings → Basic</strong> me App Domains me app ka domain add karein.
                    </li>
                  </ul>
                </Step>
                <Step n={5} title="“Check Meta setup” dabayein">
                  <p>
                    Card ke verify button se live check hota hai. Saare items green hone chahiye — red item ka matlab
                    wahi cheez Meta dashboard me fix karni hai.
                  </p>
                </Step>
                <Shot
                  src="/help/05-meta-setup.png"
                  alt="Meta App Setup card in Social Setup and Keys tab"
                  caption="Screenshot 3: Owner-only Meta App Setup card — App ID, App Secret, exact Redirect URIs aur Check Meta setup."
                />
              </div>

              <h3 className="font-semibold text-slate-900 mt-6 mb-3">B. Facebook Page aur Instagram connect karein</h3>
              <div className="space-y-4">
                <Step n={1} title="Connect & Setup tab me Facebook Page card dekhein">
                  <p>
                    Keys save hote hi <strong>Connect Facebook</strong> button active ho jata hai. Keys save hone se
                    pehle card amber hint dikhata hai aur owner ke liye “Open setup card” button deta hai.
                  </p>
                </Step>
                <Step n={2} title="Connect Facebook dabayein aur permissions approve karein">
                  <p>
                    Facebook login window me sabhi requested permissions (pages show/list/manage, business management)
                    allow karein. Permission deny karne par connection fail ho jata hai.
                  </p>
                </Step>
                <Step n={3} title="Page select karein">
                  <p>
                    Apni <strong>Ritesh Enterprises</strong> page (ya jo page manage karte hain) select karein. Agar
                    page se linked Instagram Business account hai to wo bhi automatically discover ho jata hai.
                  </p>
                </Step>
                <Step n={4} title="Social par wapas aakar status verify karein">
                  <p>
                    Success message aata hai: “Facebook Page connected successfully. Linked Instagram account(s) were
                    also connected.” Neeche <strong>Your Connected Accounts</strong> me auto live check green aana
                    chahiye. Instagram connect button bhi available hota hai agar alag se connect karna ho.
                  </p>
                </Step>
                <Shot
                  src="/help/03-connect-platforms.png"
                  alt="Connect a Platform grid with Facebook, Instagram, YouTube, LinkedIn and Google Ads cards"
                  caption="Screenshot 4: Connect a Platform grid — Facebook, Instagram, YouTube, LinkedIn aur Google Ads cards, plus WhatsApp approval status."
                />
              </div>
              <Note tone="warn">
                <span className="font-semibold">Common Meta errors:</span> “redirect_uri_mismatch / Not whitelisted” →
                dono exact URIs Facebook Login for Business → Settings me add karein. “Permissions not granted” → dobara
                Connect dabayein aur saare permissions allow karein. Instagram connect nahi ho raha → Instagram account
                Business/Creator hona chahiye aur Page se linked hona chahiye.
              </Note>
            </section>

            {/* 3. YouTube */}
            <section id="youtube" className="scroll-mt-24 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Play className="w-5 h-5 text-red-600" /> 3. YouTube connect karna
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                YouTube ke liye Google OAuth Client ID &amp; Client Secret chahiye. Yahi Google OAuth client Google Ads
                ke liye bhi kaam karta hai.
              </p>
              <div className="mt-4 space-y-4">
                <Step n={1} title="Google Cloud project me YouTube Data API v3 enable karein">
                  <p>
                    <a
                      href="https://console.cloud.google.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline font-medium"
                    >
                      console.cloud.google.com
                    </a>{' '}
                    → project select/create → <strong>APIs &amp; Services → Library</strong> → “YouTube Data API v3” →
                    Enable.
                  </p>
                </Step>
                <Step n={2} title="OAuth consent screen configure karein">
                  <p>
                    User Type <strong>External</strong> chunein; Testing me ho to apna YouTube wala Gmail{' '}
                    <strong>Test users</strong> me add karein (warna “access blocked” aayega). Publishing ke liye app
                    verification/publish zaroori ho sakta hai.
                  </p>
                </Step>
                <Step n={3} title="OAuth Client ID (Web application) banayein">
                  <p>
                    <strong>Credentials → Create Credentials → OAuth client ID → Web application</strong>. Social →
                    Setup &amp; Keys → Google OAuth Setup par dikh rahe <strong>dono exact Redirect URIs</strong> copy
                    karke Authorized redirect URIs me paste karein (YouTube callback + Google Ads callback), phir Create.
                  </p>
                </Step>
                <Step n={4} title="Client ID & Client Secret Social me save karein">
                  <p>
                    Social → Setup &amp; Keys → Google OAuth Setup me Client ID &amp; Client Secret paste karke Save
                    dabayein, phir <strong>Check Google setup</strong> se red/green items verify karein.
                  </p>
                </Step>
                <Shot
                  src="/help/06-google-oauth.png"
                  alt="Google OAuth Setup card with Client ID, Client Secret, redirect URIs and Check Google setup"
                  caption="Screenshot 5: Google OAuth Setup card — copy both exact redirect URIs, save Client ID & Secret, phir Check Google setup."
                />
                <Step n={5} title="Connect & Setup → Connect YouTube">
                  <p>
                    Google account choose karein, YouTube upload permission approve karein, aur channel select karein.
                    Return ke baad YouTube card “Connected” aur account neeche live check ke saath dikhega.
                  </p>
                </Step>
              </div>
              <Note tone="warn">
                <span className="font-semibold">YouTube errors:</span> “redirect_uri_mismatch” → OAuth client “Web
                application” type ka ho aur redirect URI card se copy kiya hua exact ho. “Access blocked” → OAuth consent
                screen me apna Gmail test user add karein ya app publish karein. “API not enabled” → YouTube Data API v3
                enable karein.
              </Note>
            </section>

            {/* 4. Google Ads */}
            <section id="google-ads" className="scroll-mt-24 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Target className="w-5 h-5 text-emerald-600" /> 4. Google Ads connect karna
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Google Ads connection owner-only hai aur read-only account checks ke liye hai. Koi campaign change ya
                spend owner approval, audit log aur hard ₹10 lakh budget cap ke bina nahi hota. Same Google OAuth client
                use hota hai jo YouTube ke liye save kiya tha.
              </p>
              <div className="mt-4 space-y-4">
                <Step n={1} title="Google OAuth Client pehle save karein">
                  <p>
                    Agar abhi tak nahi kiya, to upar YouTube step 1–4 follow karein. Google Ads card bhi tab tak amber
                    “Open Google OAuth setup” dikhayega.
                  </p>
                </Step>
                <Step n={2} title="Google Ads Customer ID aur Developer Token copy karein">
                  <p>
                    <strong>Customer ID</strong>: Google Ads top bar me 10-digit ID (jaise 123-456-7890).{' '}
                    <strong>Developer Token</strong>: Google Ads → Tools → API Center (Manager/MCC account ke andar).
                    Manager account se access kar rahe hain to <strong>Login Customer ID (MCC)</strong> bhi daalein.
                  </p>
                </Step>
                <Step n={3} title="Social → Setup & Keys → Google Ads me save karein">
                  <p>
                    Customer ID, optional Login Customer ID aur Developer Token bhar kar <strong>Save Google Ads
                    settings</strong> dabayein. Secrets encrypted save hote hain.
                  </p>
                </Step>
                <Step n={4} title="Connect Google Ads dabayein">
                  <p>
                    Card par <strong>Connect Google Ads</strong> (ya Connect &amp; Setup ke Google Ads card par) dabayein
                    → Google account se approve karein → browser wapas Social par <code className="text-xs">?connected=google_ads</code>{' '}
                    ke saath aata hai aur card “Connected” ho jata hai.
                  </p>
                </Step>
                <Shot
                  src="/help/07-google-ads.png"
                  alt="Google Ads setup card with customer id, developer token, save and connect buttons"
                  caption="Screenshot 6: Google Ads card — Customer ID, optional Login Customer ID (MCC), Developer Token, Save aur Connect Google Ads."
                />
                <Shot
                  src="/help/04-owner-setup-keys.png"
                  alt="Owner Setup and Keys tab showing encrypted secrets notice and setup cards"
                  caption="Screenshot 7: Social → Setup & Keys tab (sirf owner ko dikhta hai) — Meta, Google OAuth, LinkedIn, Google Ads aur WhatsApp cards ek jagah."
                />
              </div>
              <Note tone="warn">
                <span className="font-semibold">Google Ads errors:</span> “developer token is not approved” → API Center
                me Basic access apply karein ya test account use karein. “PERMISSION_DENIED” → Google account ko us
                Customer ID ka access ho aur Login Customer ID (MCC) sahi ho. “invalid_grant / token expired” → dobara
                Connect Google Ads dabayein.
              </Note>
            </section>

            {/* 5. LinkedIn */}
            <section id="linkedin" className="scroll-mt-24 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <LinkIcon className="w-5 h-5 text-sky-700" /> 5. LinkedIn connect karna
              </h2>
              <div className="mt-4 space-y-4">
                <Step n={1} title="LinkedIn app kholein ya banayein">
                  <p>
                    <a
                      href="https://www.linkedin.com/developers/apps"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline font-medium"
                    >
                      linkedin.com/developers/apps
                    </a>{' '}
                    → Create app → company page associate karein aur verify karein.
                  </p>
                </Step>
                <Step n={2} title="Products add karein">
                  <p>
                    App ke <strong>Products</strong> tab me <strong>Share on LinkedIn</strong> aur{' '}
                    <strong>Sign In with LinkedIn using OpenID Connect</strong> add karein.
                  </p>
                </Step>
                <Step n={3} title="Authorized redirect URL add karein">
                  <p>
                    App ke <strong>Auth</strong> tab me Social → Setup &amp; Keys → LinkedIn OAuth Setup par dikh raha
                    exact Redirect URI copy karke “Authorized redirect URLs for your app” me add karein aur Update/Save
                    dabayein.
                  </p>
                </Step>
                <Step n={4} title="Client ID & Client Secret save karke verify karein">
                  <p>
                    Auth tab se Client ID aur Primary Client Secret copy karein → Social → Setup &amp; Keys → LinkedIn
                    OAuth Setup me Save → <strong>Check LinkedIn setup</strong> se green checks confirm karein.
                  </p>
                </Step>
                <Shot
                  src="/help/09-linkedin.png"
                  alt="LinkedIn OAuth Setup card with client id, secret, redirect URI and verify button"
                  caption="Screenshot 8: LinkedIn OAuth Setup card — Client ID, Client Secret, exact Redirect URI aur Check LinkedIn setup."
                />
                <Step n={5} title="Connect & Setup → Connect LinkedIn">
                  <p>
                    LinkedIn se login karke permissions approve karein. Return ke baad LinkedIn card “Connected” aur
                    account live check ke saath dikhega.
                  </p>
                </Step>
              </div>
              <Note tone="warn">
                <span className="font-semibold">LinkedIn errors:</span> “redirect_uri mismatch” → Auth tab ka URL card ke
                Redirect URI se exact match kare. “unauthorized scope / product missing” → Share on LinkedIn aur OpenID
                Connect products add karein. Company page post ke liye admin access zaroori hai.
              </Note>
            </section>

            {/* 6. WhatsApp */}
            <section id="whatsapp" className="scroll-mt-24 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <MessageCircle className="w-5 h-5 text-green-600" /> 6. WhatsApp approval delivery setup
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Owner approval requests owner number (+91 96049 19747) par Automatic (Twilio/Meta API) ya Manual (aap
                khud WhatsApp Business App se bhejein) mode me ho sakti hain. Owner: Social → Setup &amp; Keys → WhatsApp
                Approval Delivery card me mode choose karein. Non-owner ko Connect &amp; Setup tab me sirf read-only
                status dikhta hai.
              </p>

              <h3 className="font-semibold text-slate-900 mt-5 mb-2">Option 1 — Manual WhatsApp mode (no Meta API needed)</h3>
              <p className="text-sm text-slate-600">
                Meta/Twilio API billing ya template issue ho to card me <strong>Manual (WhatsApp Business App)</strong>{' '}
                choose karke save karein. Is mode me app koi automatic WhatsApp API message nahi bhejta aur cron/schedule
                automatic approval request nahi banata. Content item kholkar{' '}
                <strong>Create manual approval request</strong> dabayein, phir <strong>Open WhatsApp</strong> ya{' '}
                <strong>Copy message</strong> se message apne WhatsApp Business App se owner number par bhejein (8-character
                approval code message me hota hai), aur website ke Approvals page ya content item par{' '}
                <strong>Approve / Reject / Request modification</strong> dabayein. Approve hone ke baad scheduled post apne
                due time par auto-publish hota hai; koi bhi post owner approval ke bina publish nahi hota. Twilio/Meta
                credentials save rehte hain — Automatic mode select karte hi wapas use hone lagte hain.
              </p>

              <h3 className="font-semibold text-slate-900 mt-5 mb-2">Connect &amp; Setup status card (sab users)</h3>
              <p className="text-sm text-slate-600">
                WhatsApp live connected hone par Connect &amp; Setup tab par ye card green “Live delivery” dikhata hai aur
                owner number confirm karta hai. Owner ko “Open WhatsApp Setup” button seedha Setup &amp; Keys card par le
                jata hai; non-owner sirf read-only status dekhta hai.
              </p>
              <Shot
                src="/help/12-social-whatsapp-status.png"
                alt="WhatsApp approval delivery status card on Social Connect and Setup tab"
                caption="Screenshot 9: Social → Connect & Setup — WhatsApp approval delivery status card (Live delivery + owner number)."
              />

              <h3 className="font-semibold text-slate-900 mt-6 mb-3">Option A — Meta WhatsApp Cloud API (recommended)</h3>
              <div className="space-y-4">
                <Step n={1} title="Meta App ke WhatsApp setup se credentials copy karein">
                  <p>
                    developers.facebook.com → apna app → <strong>WhatsApp → API Setup</strong>: Phone Number ID, WhatsApp
                    Business Account ID aur permanent Access Token (System User token). App Settings → Basic se{' '}
                    <strong>App Secret</strong> copy karein (webhook signature verify ke liye).
                  </p>
                </Step>
                <Step n={2} title="Card me provider Meta WhatsApp Business chunein aur values bhar dein">
                  <p>
                    Provider <strong>Meta WhatsApp Business</strong> → Phone Number ID, Business Account ID, Access
                    Token, App Secret, Verify Token (koi bhi random secret string) aur Owner WhatsApp Number bhar kar{' '}
                    <strong>Save WhatsApp settings</strong> dabayein.
                  </p>
                </Step>
                <Step n={3} title="Webhook configure karein">
                  <p>
                    Card par dikh raha <strong>Webhook URL</strong> copy karein. Meta app → WhatsApp → Configuration →
                    Webhook → Callback URL paste karein, Verify Token wahi daalein jo card me daala, Verify &amp; Save
                    dabayein, aur <strong>messages</strong> field subscribe karein. Isse delivery status aur approve/reject
                    replies capture hote hain.
                  </p>
                </Step>
                <Step n={4} title="“Send test message” dabayein">
                  <p>
                    Ye saved live config par real message bhejta hai. Success par hi delivery live maanein; fail hone par
                    card exact provider error dikhata hai (neeche fixes dekhein).
                  </p>
                </Step>
                <Shot
                  src="/help/08-whatsapp.png"
                  alt="WhatsApp Approval Delivery setup card with provider selection and Meta Cloud API fields"
                  caption="Screenshot 10: Owner WhatsApp Approval Delivery card — Twilio ya Meta Cloud API credentials, Webhook URL, Owner WhatsApp number aur Send test message (secrets masked)."
                />
              </div>

              <h3 className="font-semibold text-slate-900 mt-6 mb-2">Option B — Twilio WhatsApp</h3>
              <p className="text-sm text-slate-600">
                Provider <strong>Twilio WhatsApp</strong> chunein → Account SID, Auth Token aur Twilio WhatsApp From number
                (jaise <code className="text-xs">whatsapp:+14155238886</code>) bhar kar Save karein, phir Send test
                message dabayein. Twilio sandbox me recipient number pehle opt-in/join karna zaroori hai.
              </p>

              <h3 className="font-semibold text-slate-900 mt-6 mb-2">WhatsApp troubleshooting — exact errors &amp; fixes</h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-3 py-2 font-medium text-slate-500">Error / symptom</th>
                      <th className="px-3 py-2 font-medium text-slate-500">Matlab</th>
                      <th className="px-3 py-2 font-medium text-slate-500">Fix</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 align-top">
                    <tr>
                      <td className="px-3 py-2 font-mono text-xs">131047</td>
                      <td className="px-3 py-2 text-slate-600">
                        24-hour customer service window band hai (owner ne business number ko message nahi kiya).
                      </td>
                      <td className="px-3 py-2 text-slate-600">
                        Owner apne personal WhatsApp se business number ko pehle “Hi” bheje (window khul jati hai) ya
                        approved Utility template use karein.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-mono text-xs">131037</td>
                      <td className="px-3 py-2 text-slate-600">Business display name abhi Meta review me pending hai.</td>
                      <td className="px-3 py-2 text-slate-600">
                        WhatsApp Manager me display name approval complete karein, ya apna verified real business number
                        connect karein.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-mono text-xs">131030</td>
                      <td className="px-3 py-2 text-slate-600">Test number sirf allowlisted recipients ko message bhej sakta hai.</td>
                      <td className="px-3 py-2 text-slate-600">
                        Meta App → WhatsApp → API Setup me owner number (+91 96049 19747) ko test recipient allowlist me
                        add karein.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-mono text-xs">141006 / 131042</td>
                      <td className="px-3 py-2 text-slate-600">Payment method issue — business-initiated conversations block hain.</td>
                      <td className="px-3 py-2 text-slate-600">
                        WhatsApp Manager (business.facebook.com) → <strong>Billing &amp; payments</strong> me valid payment
                        method add/fix karein.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-mono text-xs">190 / 100 / 10</td>
                      <td className="px-3 py-2 text-slate-600">Access token invalid/expired ya permission missing.</td>
                      <td className="px-3 py-2 text-slate-600">
                        System User permanent token dobara generate karein aur card me replace karein.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 text-slate-700">MOCK mode</td>
                      <td className="px-3 py-2 text-slate-600">WhatsApp credentials save nahi hain; messages simulate hote hain.</td>
                      <td className="px-3 py-2 text-slate-600">
                        Owner live credentials save kare aur card me “Live delivery” green ho tabhi approval requests real
                        deliver hongi.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 text-slate-700">Approval message nahi aaya</td>
                      <td className="px-3 py-2 text-slate-600">Pending approval pehle hi bana hua hai ya resend zaroori hai.</td>
                      <td className="px-3 py-2 text-slate-600">
                        Content item page par pending approval ke saath <strong>Resend WhatsApp approval</strong> dabayein
                        (same approval link/code dobara bheja jata hai) ya naya approval request bhejein.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <Note tone="warn">
                Meta-side payment/display-name fix ke baad hi message deliver hoga — app code us provider block ko bypass
                nahi kar sakta; UI aapko exact error dikhata hai.
              </Note>
            </section>

            {/* 7. Approvals */}
            <section id="approvals" className="scroll-mt-24 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-slate-700" /> 7. Approval &amp; publishing flow
              </h2>
              <div className="mt-4 space-y-4">
                <Step n={1} title="Content bana kar WhatsApp approval bhejein">
                  <p>
                    Content Library me post tayyar karein, platforms aur schedule set karein, phir “Send for WhatsApp
                    approval” dabayein. Status PENDING_APPROVAL ho jata hai.
                  </p>
                </Step>
                <Step n={2} title="Owner WhatsApp par Approve / Reject karein">
                  <p>
                    Approval message me link/code hota hai. Owner approve kare tabhi content APPROVED hota hai. Message
                    na aaye to upar WhatsApp troubleshooting dekhein; content item page par pending approval ke saath{' '}
                    <strong>Resend WhatsApp approval</strong> button hota hai.
                  </p>
                </Step>
                <Step n={3} title="Publish karein ya schedule auto-publish hone dein">
                  <p>
                    Approved content Social → Publish &amp; History se turant publish kar sakte hain. Scheduled posts
                    due time par automatically publish hote hain (cron + open dashboard runner), lekin tabhi jab valid
                    owner approval latest version se match karta ho.
                  </p>
                </Step>
                <Step n={4} title="Failed publish ko Retry karein">
                  <p>
                    History me FAILED row ka exact error dikhta hai; fix ke baad <strong>Retry</strong> dabayein — wahi
                    record update hota hai, duplicate publish nahi hota.
                  </p>
                </Step>
                <Shot
                  src="/help/10-publish-history.png"
                  alt="Publish Approved Content form and Publishing History table on Social page"
                  caption="Screenshot 11: Social → Publish & History tab — approved content select karke publish karein, aur neeche history me exact error + Retry."
                />
                <Shot
                  src="/help/11-approvals.png"
                  alt="Approvals page showing pending approval with Approve, Reject and Modify actions"
                  caption="Screenshot 12: Approvals page — pending approval, Approve / Reject / Modify actions aur expiry time."
                />
                <Shot
                  src="/help/13-content-resend.png"
                  alt="Content item page with Send for WhatsApp approval button and approval preview"
                  caption="Screenshot 13: Content item page — “Send for WhatsApp approval” button; pending approval hone par wahi button “Resend WhatsApp approval” ban jata hai."
                />
              </div>
              <Note tone="ok">
                Safety gates: koi bhi post ya customer message owner approval ke bina publish/send nahi hota. Approved
                scheduled post due time par bina second approval ke publish hota hai. Edited/rejected/expired content kabhi
                auto-publish nahi hota.
              </Note>
            </section>

            {/* 8. Business Profile + AI Generator + Google Gemini */}
            <section id="ai-gemini" className="scroll-mt-24 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                <Sparkles className="w-5 h-5 text-blue-600" /> 8. Business Profile + AI Generator + Gemini (Social → Setup &amp; Keys)
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  Coming Soon
                </span>
              </h2>
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <strong>AI Generator aur Gemini API abhi Coming Soon hain.</strong> Aapki saved Gemini API key encrypted
                aur safe hai. Tab tak Content Library se ready content use karein ya “Naya Content Likho” se simple form
                me content banayein. Neeche ke steps feature launch hone par use honge.
              </div>
              <p className="text-sm text-slate-600 mt-1">
                Pehle business ki poori details <strong>Settings → Business Profile</strong> me bhar dein — AI Generator
                unhi ko use karega. Google Gemini API key ab <strong>Social → Setup &amp; Keys → Google Gemini API
                Connection</strong> me save hoti hai; AI Generator me sirf prompt + document attach karke generate karna hai.
              </p>
              <div className="mt-4 space-y-4">
                <Step n={1} title="Settings → Business Profile bharein (AI knowledge base)">
                  <p>
                    <strong>Settings</strong> kholein aur <strong>Business Profile (AI Knowledge Base)</strong> card me
                    business name, category, address, mobile no, email, website, about, brand voice, CTA aur logo /
                    profile photo upload karein. Neeche <strong>Business Segments</strong>, <strong>Topics</strong>,{' '}
                    <strong>FAQs</strong> (AI answer ke liye), <strong>Items</strong> (naam, details, price, photo) aur{' '}
                    <strong>Gallery photos</strong> add karein. Sirf owner save/edit kar sakta hai; baaki roles read-only
                    dekh sakte hain. Ye saari details har AI generation me automatically inject hoti hain.
                  </p>
                </Step>
                <Step n={2} title="Gemini API key Social → Setup & Keys me save karein">
                  <p>
                    <strong>Social</strong> page kholein → <strong>Connect &amp; Setup</strong> tab →{' '}
                    <strong>Setup &amp; Keys</strong> section me{' '}
                    <strong>Google Gemini API Connection</strong> card (owner-only editable).{' '}
                    <a
                      href="https://aistudio.google.com/app/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 underline"
                    >
                      Google AI Studio → Get API key
                    </a>{' '}
                    se key copy karein, card me paste karein aur <strong>Save &amp; Verify</strong> dabayein. Key sirf
                    save ke waqt browser se API ko jaati hai; server par encrypted store hoti hai aur kisi bhi API
                    response me wapas nahi bheji jaati. Verify check karta hai: key valid hai ya nahi, text model
                    available hai ya nahi, aur image model available hai ya nahi.
                  </p>
                </Step>
                <Step n={3} title="AI Generator me prompt likhein + document attach karein">
                  <p>
                    Sidebar se <strong>AI Generator</strong> kholein. Text me bas prompt likhein (jaise “Diwali offer par
                    Facebook aur Instagram post likho”) aur zarurat ho to related document attach karein — TXT, MD, CSV,
                    JSON, PDF, JPG, PNG, WebP, GIF (text document prompt me jaate hain, PDF/images Gemini ko inline
                    bheje jaate hain). Upar Business Profile ka summary dikhta hai; change karna ho to{' '}
                    <strong>Edit in Settings</strong> use karein. <strong>Generate</strong> dabayein — result screen par
                    copy kar sakte hain, prompt badalkar dobara generate kar sakte hain, ya “New content item” se content
                    me le ja sakte hain (result apne aap content me save nahi hota).
                  </p>
                </Step>
                <Step n={4} title="Image & Video Studio (Gemini image models)">
                  <p>
                    AI Generator ke <strong>Image &amp; Video Studio</strong> tab me <strong>Google Gemini</strong>{' '}
                    provider card connected ho jata hai aur Gemini image models (default Nano Banana 2 /{' '}
                    <code className="text-xs bg-slate-100 px-1 rounded">gemini-3.1-flash-image</code>) select ho sakte
                    hain. Generated image Postgres me save hoti hai aur Media Library me dikhti hai.
                  </p>
                </Step>
                <Step n={5} title="Key verify / badalna / remove karna">
                  <p>
                    Social → Setup &amp; Keys ke card me <strong>Verify</strong> se dobara live check chala sakte hain,
                    nayi key save kar sakte hain, ya <strong>Remove</strong> se saved key hata sakte hain. Server env{' '}
                    <code className="text-xs bg-slate-100 px-1 rounded">GEMINI_API_KEY</code> set ho to owner-saved key
                    remove karne ke baad bhi Gemini env fallback se chalu rehta hai (card sach me source dikhata hai).
                  </p>
                </Step>
              </div>
              <Note tone="info">
                Gemini key save hone par bhi koi silent fallback nahi hota: agar Google key invalid, API disabled, rate
                limit/billing ya model not found error de, to wahi exact error AI Generator me dikhta hai. Bina Gemini
                key ke Text Generator labeled Mock AI mode me hi rehta hai.
              </Note>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href="/content/generate"
                  className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" /> Open AI Generator <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/settings#business-profile"
                  className="px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <KeyRound className="w-4 h-4" /> Business Profile (Settings)
                </Link>
                <Link
                  href="/social?tab=setup#gemini-connection-card"
                  className="px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <KeyRound className="w-4 h-4" /> Gemini Connection (Social → Setup &amp; Keys)
                </Link>
              </div>
            </section>

            {/* 9. Media 3 sources */}
            <section id="media-sources" className="scroll-mt-24 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-blue-600" /> 9. Content me Image / Video — 3 sources
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Content item create karte waqt ya edit/media tab me jab aap image/video add karte hain, app poochta hai
                ki media kahan se leni hai:
              </p>
              <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="font-semibold text-slate-900">1. Media Library se</p>
                  <p className="text-slate-600 mt-1 text-xs leading-relaxed">
                    Pehle se uploaded ya AI generated READY media ki grid se <strong>Choose</strong> dabayein. Naya
                    content create karte waqt selection draft save hote hi attach hoti hai; edit page par turant attach
                    hoti hai.
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="font-semibold text-slate-900">2. Computer se upload</p>
                  <p className="text-slate-600 mt-1 text-xs leading-relaxed">
                    Image (JPG/PNG/WebP/GIF) ya video (MP4/MOV/WebM) max 4 MB choose karein. Upload hone par file Media
                    Library me bhi save hoti hai. 4 MB se badi video ke liye external URL option use karein.
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="font-semibold text-slate-900">3. AI se generate</p>
                  <p className="text-slate-600 mt-1 text-xs leading-relaxed">
                    AI image model chunein (Google Gemini ya fal.ai), prompt likhein aur generate karein. Image Media
                    Library me save hoti hai aur content item se attach ho jati hai. Key configured na ho to card
                    seedha sahi setup link dikhata hai.
                  </p>
                </div>
              </div>
              <Note tone="info">
                External image / video URL (YouTube / Vimeo links supported) ka option neeche alag se maujood hai. Koi
                bhi media change pehle wali approval clear kar deta hai — publish se pehle fresh WhatsApp approval
                bhejein.
              </Note>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href="/content/items/create"
                  className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" /> New content item <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/content/generate?tab=media"
                  className="px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <KeyRound className="w-4 h-4" /> Image &amp; Video Studio
                </Link>
              </div>
            </section>

            {/* 10. Troubleshooting */}
            <section id="troubleshooting" className="scroll-mt-24 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-slate-700" /> 10. Common errors &amp; quick fixes
              </h2>
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                {[
                  {
                    title: '“Not configured” amber hint dikh raha hai',
                    body: 'Us platform ke app keys save nahi hain. Owner Social → Setup & Keys me card khole aur credentials save kare (owner ke liye card par direct “Open setup card” button hai).',
                  },
                  {
                    title: 'OAuth ke baad wapas Social par error aata hai',
                    body: 'Error message me exact code + detail hota hai. Window band mat karein — wahi code card ke “Check setup” me red item ke roop me dikhta hai. Fix karke dobara Connect dabayein.',
                  },
                  {
                    title: 'Connected account “Unverified” ya auto-check fail',
                    body: 'Account card par “Test connection” dabayein; exact error dikhega (token expired, permission revoked). Reconnect karne par status fresh ho jata hai.',
                  },
                  {
                    title: 'WhatsApp approval deliver nahi ho raha',
                    body: 'Pehle Social → Connect & Setup par WhatsApp card me “Live delivery” check karein. Phir section 6 ke error table me apna exact error code dekhein (payment method, display name, 24h window, allowlist). Pending approval resend karne ke liye content item page kholein.',
                  },
                  {
                    title: 'YouTube / Google Ads redirect_uri_mismatch',
                    body: 'Google Cloud Console → Credentials → Web application client → Authorized redirect URIs me card se copy kiya hua exact URI (http vs https, trailing slash) add karein. Save ke baad 5–10 min tak propagate ho sakta hai.',
                  },
                  {
                    title: 'Publish fail hua par approval tha',
                    body: 'Social → Publish & History me error message padhein. Instagram ko downloadable image/video file chahiye (YouTube page link seedha IG par publish nahi hota); fix/approved content ke saath Retry dabayein.',
                  },
                  {
                    title: 'Gemini “API key invalid” ya “API not enabled” error',
                    body: 'Social → Setup & Keys → Google Gemini API Connection card me poora key (bina extra space) dobara paste karein. Agar Google kahe API disabled/restricted hai to Google Cloud Console me “Generative Language API” enable karein ya AI Studio se nayi key banayein, phir Verify dabayein.',
                  },
                  {
                    title: 'Gemini model not found (404) ya rate limit / billing',
                    body: 'Social → Setup & Keys wale Gemini card ka verify checklist exact model batata hai jo is key ke liye available nahi. Rate limit (429) par Google Cloud billing/quota check karein. Image model generate karte waqt Google ka exact message AI Generator me dikhta hai — koi doosra provider chupke se use nahi hota.',
                  },
                  {
                    title: 'AI Generator me business details ya items nahi aa rahe',
                    body: 'Settings → Business Profile me details bhar kar Save karein (sirf owner save kar sakta hai). AI Generator par Business Profile summary me saved details dikhte hain; wahi details, items, FAQs aur gallery photos har generation me automatically use hote hain.',
                  },
                  {
                    title: 'Content me media add karte waqt source poocha ja raha hai',
                    body: 'Ye expected hai — Media Library se, Computer se upload, ya AI se generate me se ek chunein. AI generate ke liye us provider ki key save honi chahiye (Gemini: Social → Setup & Keys; fal.ai: Settings → AI Image & Video). Media change hone par fresh WhatsApp approval zaroori hai.',
                  },
                ].map((item) => (
                  <div key={item.title} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="font-semibold text-slate-900 flex items-start gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" /> {item.title}
                    </p>
                    <p className="text-slate-600 mt-1 text-xs leading-relaxed">{item.body}</p>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                <Link
                  href="/social"
                  className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" /> Open Auto Setup Assistant <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/social#setup-keys"
                  className="px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <KeyRound className="w-4 h-4" /> Owner Setup &amp; Keys
                </Link>
                <Link
                  href="/approvals"
                  className="px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <Send className="w-4 h-4" /> Approvals
                </Link>
                <Link
                  href="/settings#business-profile"
                  className="px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-4 h-4" /> Business Profile (Settings)
                </Link>
              </div>
            </section>

            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />
              <p>
                Ye screenshots real app se liye gaye hain (owner account, secrets masked). UI copy ya flow badalne par
                screenshots update kiye jayenge. Koi bhi step confusing lage to Social → Auto Setup Assistant ka “Next
                step” button follow karein — wahi exact agla kaam kholta hai.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
