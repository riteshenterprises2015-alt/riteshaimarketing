/**
 * Development seed for Ritesh AI Marketing (MargERP reseller — Ritesh Enterprises).
 *
 * What this does:
 *   1. Creates / refreshes the two dev users with REAL bcrypt password hashes so login works.
 *      Dev password (override with SEED_PASSWORD):
 *        owner@ritesheenterprises.example.com    / Ritesh@2018   (OWNER)
 *        marketer@ritesheenterprises.example.com / Ritesh@2018   (MARKETER)
 *   2. Upserts the business profile.
 *   3. Seeds shared content topics + topic-wise content items for FMCG and Medical segments.
 *      Each topic gets all 7 requested formats: image_post, text_post, whatsapp_message,
 *      reel, youtube_video, pdf, blog — each with a ContentVersion v1.
 *      Content is grounded in margcompusoft.com (FMCG distribution & pharma distribution pages).
 *   4. Seeds dev leads + activities.
 *
 * This script is idempotent (safe to re-run) and never publishes anything. Every content item
 * is created as DRAFT; publishing / sending requires owner approval in the app.
 * Development only — do NOT run in production.
 */

import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load repo-root .env if present (DATABASE_URL).
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const prisma = new PrismaClient();

const SEED_PASSWORD = process.env.SEED_PASSWORD || 'Ritesh@2018';
const OWNER_EMAIL = 'owner@ritesheenterprises.example.com';
const MARKETER_EMAIL = 'marketer@ritesheenterprises.example.com';

// Library-only mode is safe for production:
//   node apps/api/scripts/seed.js --library-only --owner-email=you@example.com
// It imports ONLY the shared business profile + FMCG/Medical content topics and
// content items (all DRAFT) attributed to an existing OWNER/ADMIN user.
// It does NOT create users, does NOT set passwords, and does NOT create leads.
const cliArgs = process.argv.slice(2);
const LIBRARY_ONLY = cliArgs.includes('--library-only') || process.env.SEED_LIBRARY_ONLY === 'true';
const ownerEmailArg =
  (cliArgs.find((a) => a.startsWith('--owner-email=')) || '').slice('--owner-email='.length) ||
  process.env.SEED_OWNER_EMAIL ||
  '';

// ============================================================================
// Format metadata (7 formats per topic)
// ============================================================================

const FORMATS = {
  image_post: { label: 'Image Post', platforms: ['facebook', 'instagram'], priority: 4 },
  text_post: { label: 'Text Post', platforms: ['facebook', 'linkedin'], priority: 2 },
  whatsapp_message: { label: 'WhatsApp Message', platforms: ['facebook'], priority: 5 },
  reel: { label: 'Reel', platforms: ['instagram', 'facebook'], priority: 4 },
  youtube_video: { label: 'YouTube Video', platforms: ['youtube'], priority: 4 },
  pdf: { label: 'PDF (Brochure / Guide)', platforms: ['facebook', 'linkedin'], priority: 3 },
  blog: { label: 'Blog / Article', platforms: ['linkedin', 'facebook'], priority: 3 },
};

function buildVersionFields(pack, format) {
  const base = { hashtags: pack.hashtags, cta: pack.cta };
  switch (format) {
    case 'image_post':
      return {
        ...base,
        hook: pack.hook,
        caption: pack.caption,
        imagePrompt: pack.imagePrompt,
        facebookCaption: pack.facebookCaption || pack.caption,
        instagramCaption: pack.instagramCaption || pack.caption,
      };
    case 'text_post':
      return {
        ...base,
        hook: pack.hook,
        caption: pack.caption,
        linkedinPost: pack.linkedinPost,
      };
    case 'whatsapp_message':
      return {
        ...base,
        caption: pack.message,
      };
    case 'reel':
      return {
        ...base,
        hook: pack.reelHook,
        script: pack.reelScript,
        caption: pack.reelCaption || pack.caption,
        instagramCaption: pack.reelCaption || pack.caption,
      };
    case 'youtube_video':
      return {
        ...base,
        hook: pack.hook,
        script: pack.videoScript,
        youtubeTitle: pack.videoTitle,
        youtubeDescription: pack.videoDescription,
        caption: pack.caption,
      };
    case 'pdf':
      return {
        ...base,
        hook: pack.hook,
        caption: pack.pdfCaption,
        script: pack.pdfOutline,
      };
    case 'blog':
      return {
        ...base,
        hook: pack.hook,
        script: pack.blogBody,
        caption: pack.caption,
        linkedinPost: pack.linkedinPost,
      };
    default:
      return base;
  }
}

// ============================================================================
// FMCG & Medical content packs — topic-wise, option-wise (source: margcompusoft.com)
// ============================================================================

const CONTENT_PACKS = [
  // ---------------------------------------------------------------- FMCG 1
  {
    businessSegment: 'fmcg',
    category: 'product_feature',
    title: 'Marg ERP FMCG Distribution Software — One System for Orders, Billing & Dispatch',
    description:
      'How FMCG distributors and wholesalers use Marg ERP to connect retailer order booking, GST billing, batch/expiry stock, dispatch and collections.',
    keywords: [
      'Marg ERP', 'FMCG distribution software', 'GST billing', 'e-invoicing',
      'ERP-to-ERP ordering', 'mobile order booking', 'dispatch management', 'credit limit management',
    ],
    itemLabel: 'Marg FMCG Distribution Software',
    hook: 'Still running your FMCG distribution on phone orders, notebooks and three different registers?',
    imagePrompt:
      "Split-layout Indian FMCG godown scene: a distributor's dispatch team with stacked cartons of soaps, biscuits and packaged snacks; overlaid clean dashboard UI showing GST invoice, batch/expiry stock and delivery route. Professional, bright, realistic, 1080x1080, text-free.",
    caption:
      'FMCG distribution moves fast — orders, billing, stock, dispatch and collections need to stay in sync.\n\nMarg FMCG Distribution Software connects every step in one system:\n• Retailer orders via ERP-to-ERP connectivity or mobile order booking\n• Real-time stock check with batch, expiry and scheme details\n• GST-compliant billing with automatic e-invoicing\n• Dispatch, delivery tracking and purchase/sale claims in one flow\n• Credit limits and outstanding dues updated automatically after each sale\n\nTrusted by 1 Million+ businesses, with 850+ sales & support centres across India.\n\nCall now for a free demo.',
    message:
      'Namaste! 👋 We help FMCG distributors simplify order booking, GST billing, expiry tracking and dispatch with Marg ERP.\n\n✅ ERP-to-ERP retailer ordering\n✅ Near-expiry & slow-moving stock alerts\n✅ GST billing + e-invoicing\n✅ Mobile order booking for sales teams\n\nBook a free demo today and see how it fits your godown and routes.',
    linkedinPost:
      'Why do so many FMCG distributors still lose margin in the gaps between order taking, billing and dispatch?\n\nMarg FMCG Distribution Software connects order booking, real-time stock checks, GST-compliant billing, e-invoicing, dispatch and collections in one system.\n\nKey capabilities for Indian distributors and wholesalers:\n→ ERP-to-ERP ordering with retailers\n→ Mobile order booking for field sales\n→ Batch & expiry tracking with near-expiry alerts\n→ Purchase and sale claims tracked inside billing\n→ Credit limit monitoring and outstanding updates\n\nBacked by 33+ years of industry experience and 850+ sales & support centres.\n\nCall now for a free demo.',
    reelHook: '3 places FMCG distributors quietly lose money every month 👇',
    reelScript:
      "Scene 1 (0-3s): Close-up of a distributor's order register and a buzzing phone. VO: 'Order aaya, par entry baad mein...'\nScene 2 (3-8s): Screen shows Marg ERP order booking from ERP-to-ERP ordering and a mobile app. VO: 'Retailer orders go directly into Marg ERP — no missed calls, no manual entry.'\nScene 3 (8-13s): Stock screen shows a near-expiry alert and batch details. VO: 'Near-expiry stock gets flagged before it becomes a write-off.'\nScene 4 (13-18s): GST invoice with e-invoice generated. VO: 'GST billing, e-invoicing, dispatch and credit dues — all updated automatically.'\nScene 5 (18-22s): Distributor with the dispatch team. VO: 'One system. Less manual work. Better control.'\nEnd card: 'Marg FMCG Distribution Software — Book a free demo today.'",
    videoTitle: 'Marg FMCG Distribution Software Explained | Orders, GST Billing, Expiry Tracking & Dispatch',
    videoDescription:
      'See how Marg FMCG Distribution Software connects retailer ordering, real-time stock checks, GST-compliant billing, e-invoicing, dispatch tracking and credit management in one system for Indian FMCG distributors and wholesalers.\n\nIn this video:\n0:00 The FMCG distribution challenge\n0:35 Retailer places an order (ERP-to-ERP / mobile app)\n1:10 Real-time stock & near-expiry check\n1:50 GST invoice and e-invoice generation\n2:30 Dispatch, delivery tracking & claims\n3:10 Credit limits, outstanding dues & reports\n\n1 Million+ businesses served worldwide | 850+ sales & support centres\nBook a free demo today.',
    videoScript:
      "Opening: 'If you distribute FMCG products in India, you know the pressure — dozens of retailer orders, expiry dates, schemes, credit limits and GST compliance.'\nStep 1 — Retailer places an order: through ERP-to-ERP connectivity, a mobile app or a salesman visit.\nStep 2 — Stock is checked in real time: available inventory, near-expiry batches and schemes are verified before confirming the order.\nStep 3 — GST-compliant invoice is generated: the correct GST rate is applied automatically and an e-invoice is created where required.\nStep 4 — Order moves to dispatch: billing, packing and delivery are tracked in the system.\nStep 5 — Credit & outstanding update: credit limits and dues update automatically after the sale.\nStep 6 — Reports reflect the transaction: stock, sales and claims data update for reporting and reordering.\nClosing: 'Marg FMCG Distribution Software — built for how Indian distributors actually work. Call now for a free demo.'",
    pdfCaption:
      'Free guide: 6 steps of a connected FMCG distribution workflow with Marg ERP — from retailer order to GST invoice, dispatch, credit control and claims.',
    pdfOutline:
      '1. The FMCG distribution challenge — phone orders, manual entry, expiry losses, credit risk.\n2. Step-by-step workflow: order → stock check → GST invoice → dispatch → credit update → reports.\n3. Core features: ERP-to-ERP ordering, mobile order booking, batch & expiry tracking, near-expiry alerts, barcode billing, purchase & sale claims, credit limit management, Push Sale.\n4. Who it fits: FMCG distributors, wholesalers & super stockists, combined pharma & FMCG businesses, field sales teams.\n5. Common mistakes to avoid: manual near-expiry tracking, phone-only ordering, ignoring credit limits, claims outside billing, e-invoicing gaps.\n6. Next step: free demo and product walkthrough.',
    blogBody:
      "The Indian FMCG distribution business runs on speed — and on details. A distributor may process hundreds of retailer orders a week across soaps, snacks, beverages and staples, each with its own batch, expiry date, scheme and GST rate.\n\nWhen order taking, stock and billing live in separate places, small gaps add up: missed calls, duplicate entries, near-expiry stock discovered too late, and credit dues that are only reviewed at month-end.\n\nMarg FMCG Distribution Software brings the whole workflow into one system. Retailers can place orders through ERP-to-ERP connectivity or mobile order booking. Before the order is confirmed, the system checks available stock, near-expiry batches and applicable schemes. A GST-compliant invoice is generated automatically, with e-invoicing where required, and the order moves into dispatch and delivery tracking.\n\nAfter the sale, credit limits and outstanding dues update automatically. Purchase and sale claims stay inside the billing system rather than in a separate register, and stock, sales and claims reports update for reordering.\n\nFor growing distributors, the practical wins are clear: fewer manual entries, better control of near-expiry and slow-moving stock, faster billing and fewer disputes. With 1 Million+ businesses served worldwide and 850+ sales & support centres, Marg ERP is built for how Indian distributors actually work.\n\nReady to see it on your own product list? Book a free demo.",
    hashtags: ['#MargERP', '#FMCGDistribution', '#FMCGSoftware', '#GSTBilling', '#InventoryManagement', '#ERPSoftware', '#Distributors', '#Wholesalers', '#IndianBusiness', '#DigitalIndia'],
    cta: 'Call now for a free demo — see Marg FMCG Distribution Software on your own products and routes.',
  },

  // ---------------------------------------------------------------- FMCG 2
  {
    businessSegment: 'fmcg',
    category: 'customer_problem',
    title: 'FMCG Stock Loss Problems — Near-Expiry, Slow-Moving Stock & Scheme Claim Leaks',
    description:
      'Common FMCG distribution mistakes — manual near-expiry tracking, phone-only ordering, ignored credit limits, claims outside billing and e-invoicing gaps — and how Marg ERP fixes them.',
    keywords: [
      'near-expiry alerts', 'batch expiry tracking', 'negative stock alerts', 'FMCG schemes',
      'purchase and sale claims', 'Push Sale', 'credit limit', 'e-invoicing',
    ],
    itemLabel: 'FMCG Stock Loss Fixes',
    hook: "Expired cartons in the godown? Slow-moving stock eating your margin? You're not alone.",
    imagePrompt:
      'Indian FMCG godown aisle: a distributor checking cartons, one shelf highlighted with near-expiry tags and a tablet showing an alert dashboard with a red expiry warning. Realistic, natural light, 1080x1080, no readable brand text.',
    caption:
      '5 mistakes that quietly cost FMCG distributors money:\n\n1️⃣ Tracking near-expiry stock by hand — usually caught too late\n2️⃣ Taking orders only by phone or field visit\n3️⃣ Not reviewing credit limits per retailer\n4️⃣ Managing schemes and claims outside billing\n5️⃣ Ignoring GST e-invoicing requirements\n\nMarg ERP closes each gap:\n✅ Automated near-expiry alerts\n✅ ERP-to-ERP ordering with retailers\n✅ Credit limits & outstanding dues visible in real time\n✅ Purchase and sales claims tracked inside billing\n✅ GST billing with e-invoicing\n\nBook a free demo and audit where your stock is leaking margin.',
    message:
      'Quick question for FMCG distributors: how much stock did you write off last month due to expiry or slow movement? 🤔\n\nMarg ERP helps you fix the 5 common leaks:\n• Near-expiry alerts so stock moves before write-off\n• ERP-to-ERP ordering to cut manual entry\n• Credit limits & dues visible weekly, not just month-end\n• Purchase/sale claims tracked inside billing\n• GST billing + e-invoicing\n\nReply DEMO or call now for a free walkthrough.',
    linkedinPost:
      "Most FMCG distribution losses don't come from one big mistake. They come from five small gaps repeated every month:\n\n1. Near-expiry stock tracked by hand — caught too late\n2. Orders taken only by phone or field visit\n3. Credit limits per retailer not reviewed\n4. Schemes and claims managed outside billing\n5. GST e-invoicing treated as an afterthought\n\nMarg FMCG Distribution Software closes each gap: automated near-expiry and negative stock alerts, ERP-to-ERP retailer ordering, credit control in the billing flow, claims tracked inside the system, and GST billing with e-invoicing.\n\nThe result: less wastage, fewer manual errors, and fewer month-end surprises.\n\nCall now for a free demo.",
    reelHook: "Your godown is leaking money — and it's not the rent 💸",
    reelScript:
      "Scene 1 (0-3s): Distributor looking at cartons marked near-expiry. VO: 'Yeh cartons yahin pade rah gaye — aur expiry paas aa gayi.'\nScene 2 (3-8s): Phone ringing during billing. VO: 'Order sirf phone pe? Entry mein galti aur orders miss.'\nScene 3 (8-13s): Tablet showing near-expiry alert + negative stock alert in Marg ERP. VO: 'Marg ERP alerts karta hai near-expiry aur negative stock pehle hi.'\nScene 4 (13-18s): ERP-to-ERP order screen + credit limit and claims dashboard. VO: 'Retailers seedha ERP se order karein, claims billing ke andar track hon.'\nScene 5 (18-22s): Distributor smiling with the dispatch team. End card: 'Avoid preventable distribution losses. Free demo — Marg FMCG Distribution Software.'",
    videoTitle: '5 Costly FMCG Distribution Mistakes (And How Marg ERP Fixes Them)',
    videoDescription:
      'Near-expiry stock, phone-only ordering, unchecked credit limits, claims outside billing and e-invoicing gaps — these five mistakes quietly drain FMCG distributor margins.\n\nLearn how Marg FMCG Distribution Software uses automated near-expiry alerts, ERP-to-ERP ordering, in-system claims tracking, credit control and GST e-invoicing to prevent avoidable losses.\n\nBook a free demo today.',
    videoScript:
      "Intro: 'Agar aap FMCG distribute karte hain, ye 5 mistakes aapki margin chupke se kha rahi hain.'\nMistake 1 — Near-expiry stock by hand: fix with automated near-expiry alerts so stock moves before write-off.\nMistake 2 — Only phone/visit orders: fix with ERP-to-ERP ordering with retailers who support it.\nMistake 3 — Credit limits ignored: fix by reviewing credit limits and outstanding dues inside the system, weekly.\nMistake 4 — Schemes & claims outside billing: fix by tracking purchase and sales claims inside Marg ERP.\nMistake 5 — E-invoicing gaps: fix with GST-compliant billing and e-invoicing from the same system.\nClosing: 'Automate the repetitive work and keep your FMCG operations under control. Call now for a free demo.'",
    pdfCaption:
      'Checklist for FMCG distributors: 5 common mistakes that cause stock write-offs and how to fix each one inside Marg ERP.',
    pdfOutline:
      '1. Mistake 1 — Manual near-expiry tracking → automated near-expiry alerts\n2. Mistake 2 — Phone/visit-only ordering → ERP-to-ERP ordering + mobile order booking\n3. Mistake 3 — Ignored credit limits → credit limit management & outstanding review\n4. Mistake 4 — Claims in separate registers → purchase & sale claims inside billing\n5. Mistake 5 — E-invoicing gaps → GST billing & e-invoicing\n6. Best practices: weekly reviews, Push Sale for slow-moving stock, updated mobile sales apps\n7. Free demo checklist.',
    blogBody:
      "FMCG distribution is a low-margin, high-volume business. A few percentage points lost to expired stock or uncollected dues can wipe out a month's profit.\n\nYet most losses come from five avoidable mistakes. Near-expiry stock is tracked by hand and discovered when it's too late. Orders arrive only by phone or field visit, so entry errors and missed calls multiply. Credit limits are reviewed only at month-end. Schemes and claims live in separate registers outside billing. And GST e-invoicing is treated as a year-end formality rather than part of the billing workflow.\n\nMarg FMCG Distribution Software addresses each gap directly. Automated near-expiry alerts flag stock early so it can be pushed before it becomes a write-off. ERP-to-ERP ordering lets retailers place orders digitally and reduces manual entry. Credit limits and outstanding dues are visible inside the system. Purchase and sale claims are tracked within billing, not outside it. GST-compliant billing and e-invoicing run from the same platform.\n\nFor slow-moving stock, Push Sale helps move the right product to the right retailer based on purchase history. The result is less wastage, fewer mistakes and a distribution operation under control.\n\nWant to audit where your stock is leaking margin? Book a free demo.",
    hashtags: ['#MargERP', '#FMCGDistributors', '#ExpiryControl', '#FMCGStock', '#GSTBilling', '#InventoryManagement', '#ClaimsManagement', '#BusinessTips'],
    cta: 'Book a free demo — audit your near-expiry, credit and claims gaps with Marg ERP.',
  },

  // ---------------------------------------------------------------- FMCG 3
  {
    businessSegment: 'fmcg',
    category: 'offer',
    title: 'Marg FMCG Software Price & Editions — Nano, Basic, Silver & Gold Plans',
    description:
      'Simple FMCG software pricing: Marg ERP Nano from ₹5,550, Basic ₹10,300, Silver ₹13,900 and Gold ₹26,000 (18% GST extra), with edition features and user/company limits.',
    keywords: [
      'Marg FMCG software price', 'Marg ERP Nano', 'Basic Edition', 'Silver Edition',
      'Gold Edition', 'FMCG billing software price',
    ],
    itemLabel: 'Marg FMCG Software Pricing',
    hook: 'FMCG software that fits your budget — plans starting at ₹5,550 (18% GST extra).',
    imagePrompt:
      'Clean pricing comparison graphic for Indian business software: four cards labelled Nano ₹5550, Basic ₹10300, Silver ₹13900, Gold ₹26000 with subtle icons for billing, inventory, multi-user and multi-company. White background, blue and slate accents, modern flat style, 1080x1080.',
    caption:
      'Marg FMCG Software — simple pricing for every stage of your business:\n\n🔹 Nano Edition — ₹5,550 (18% GST extra)\nUp to 2 users, up to 2 companies; extra user/company ₹3,000 each\n🔹 Basic (Limited) Edition — ₹10,300 (18% GST extra)\nUp to 2 users, up to 2 companies; extra user/company ₹3,000 each\n🔹 Silver Edition — ₹13,900 (18% GST extra)\n1 full-rights user + 1 view-only user; extra user/company ₹3,000 each\n🔹 Gold Edition — ₹26,000 (18% GST extra)\nUnlimited users and unlimited extra companies\n\nAll editions include Marg\'s core FMCG distribution workflows: GST billing, e-invoicing, batch/expiry tracking, near-expiry alerts, ERP-to-ERP ordering and more.\n\nPrices are for India & South Asia. Call now for a free demo and edition recommendation.',
    message:
      'Marg FMCG Software plans — simple and affordable 💼\n\n• Nano — ₹5,550*\n• Basic — ₹10,300*\n• Silver — ₹13,900*\n• Gold — ₹26,000*\n\n*18% GST extra. Nano & Basic: up to 2 users and 2 companies. Silver: 1 full-rights + 1 view-only user. Gold: unlimited users and companies.\n\nNot sure which edition fits your team? Reply DEMO or call us — we\'ll walk through your products, godowns and user count for free.',
    linkedinPost:
      "Choosing FMCG distribution software shouldn't require an enterprise budget.\n\nMarg ERP's India & South Asia pricing is straightforward:\n\n• Nano Edition — ₹5,550 (18% GST extra): up to 2 users, up to 2 companies\n• Basic Edition — ₹10,300 (18% GST extra): up to 2 users, up to 2 companies\n• Silver Edition — ₹13,900 (18% GST extra): 1 full-rights user + 1 view-only user\n• Gold Edition — ₹26,000 (18% GST extra): unlimited users and unlimited extra companies\n\nExtra user/company add-ons are ₹3,000 each on Nano, Basic and Silver.\n\nEvery edition supports core FMCG distribution workflows — GST billing, e-invoicing, batch & expiry tracking, near-expiry alerts and ERP-to-ERP ordering.\n\nCall now for a free demo and a recommendation for your business.",
    reelHook: 'FMCG software price: ₹5,550 se shuru — kaunsa plan aapke liye sahi hai?',
    reelScript:
      "Scene 1 (0-3s): Distributor counting users on fingers. VO: 'Kitne log billing karte hain aapke godown mein?'\nScene 2 (3-8s): On-screen cards: Nano ₹5,550 | Basic ₹10,300 (up to 2 users, 2 companies, 18% GST extra). VO: 'Chhoti team ke liye Nano ya Basic.'\nScene 3 (8-13s): Silver card ₹13,900: 1 full-rights + 1 view-only user. VO: 'Owner ko full rights, partner ko view-only — Silver.'\nScene 4 (13-18s): Gold card ₹26,000: unlimited users & companies. VO: 'Badi team aur multi-company ke liye Gold.'\nScene 5 (18-22s): Owner reviewing GST invoice on screen. End card: 'Marg FMCG Software — Book a free demo today.'",
    videoTitle: 'Marg FMCG Software Price & Editions Explained | Nano, Basic, Silver, Gold',
    videoDescription:
      'A quick, honest breakdown of Marg FMCG Distribution Software pricing for India & South Asia:\n\nNano — ₹5,550 (18% GST extra)\nBasic — ₹10,300 (18% GST extra)\nSilver — ₹13,900 (18% GST extra)\nGold — ₹26,000 (18% GST extra)\n\nWhich edition fits a 2-person billing counter, an owner with a view-only partner, or a multi-company distribution house? Watch this quick guide, then book a free demo.',
    videoScript:
      "Intro: 'Marg FMCG Software ka price aur edition — 30 second mein clear.'\nNano: ₹5,550 + 18% GST — up to 2 users, up to 2 companies. Extra user/company ₹3,000 each.\nBasic: ₹10,300 + 18% GST — up to 2 users, up to 2 companies. Extra user/company ₹3,000 each.\nSilver: ₹13,900 + 18% GST — 1 user with full rights + 1 view-only user; extra user/company ₹3,000 each.\nGold: ₹26,000 + 18% GST — unlimited users and unlimited extra companies.\nOutro: 'Kaunsa edition aapke business ke liye sahi hai? Free demo book karein.'",
    pdfCaption:
      'Editions, prices and user/company limits for Marg FMCG Software — Nano, Basic, Silver and Gold.',
    pdfOutline:
      '1. Nano Edition — ₹5,550 (18% GST extra); up to 2 users, up to 2 companies; extra user/company ₹3,000 each\n2. Basic Edition — ₹10,300 (18% GST extra); up to 2 users, up to 2 companies; extra user/company ₹3,000 each\n3. Silver Edition — ₹13,900 (18% GST extra); 1 full-rights user + 1 view-only user; extra user/company ₹3,000 each\n4. Gold Edition — ₹26,000 (18% GST extra); unlimited users, unlimited extra companies\n5. Included workflows across editions: GST billing, e-invoicing, batch & expiry tracking, near-expiry alerts, ERP-to-ERP ordering, mobile order booking\n6. How to choose your edition\n7. Next step: free demo',
    blogBody:
      "If you're comparing FMCG distribution software for a small or mid-size distribution business, the first question is usually price. Here is Marg ERP's published pricing for India and South Asia.\n\nNano Edition — ₹5,550 (18% GST extra). Ideal for a small distribution counter: up to 2 users and up to 2 companies, with extra users or companies at ₹3,000 each.\n\nBasic (Limited) Edition — ₹10,300 (18% GST extra). Also supports up to 2 users and 2 companies, with extra users/companies at ₹3,000 each.\n\nSilver Edition — ₹13,900 (18% GST extra). Includes 1 user with full rights and 1 view-only user, with extra users/companies at ₹3,000 each.\n\nGold Edition — ₹26,000 (18% GST extra). Built for larger teams: unlimited users and unlimited extra companies.\n\nEvery edition includes the core FMCG distribution workflows — GST billing and e-invoicing, batch and expiry tracking, near-expiry alerts, negative stock alerts, ERP-to-ERP ordering and mobile order booking. The right edition depends mainly on how many people need to bill, view reports or manage multiple companies.\n\nPrices exclude 18% GST. To see the software on your own products and decide on an edition, book a free demo.",
    hashtags: ['#MargERP', '#FMCGSoftware', '#FMCGSoftwarePrice', '#GSTBilling', '#FMCGDistribution', '#SmallBusinessIndia', '#BillingSoftware'],
    cta: 'Call now for a free demo — get the right Marg FMCG edition for your team.',
  },

  // ---------------------------------------------------------------- MEDICAL 1
  {
    businessSegment: 'medical',
    category: 'product_feature',
    title: 'Marg Pharma Distribution Software — Billing, Inventory & ERP-to-ERP Ordering for Stockists',
    description:
      'Complete pharma distribution software for stockists, wholesalers, C&Fs and distributors — GST billing, expiry & rack management, ERP-to-ERP chemist ordering, Marg Pay, Marg Wallet and 1000+ MIS reports.',
    keywords: [
      'pharma distribution software', 'pharma billing software', 'pharma inventory management',
      'ERP-to-ERP ordering', 'expiry management', 'Marg Pay', 'Marg Wallet', 'PharmaNXT',
    ],
    itemLabel: 'Marg Pharma Distribution Software',
    hook: "Chemists' orders, expiry tracking, GST billing and payments — running pharma distribution on calls and registers costs more than you think.",
    imagePrompt:
      'Indian pharma distribution warehouse: clean shelves of medicine boxes, a stockist checking a tablet showing batch/expiry and order dashboard; foreground includes a billing counter with a GST invoice. Realistic, bright, professional, 1080x1080, no readable brand names.',
    caption:
      "Marg Pharma Distribution Software — built for stockists, wholesalers, C&Fs and pharma distributors.\n\nWhat it brings to your business:\n📦 Batch & expiry tracking with near-expiry alerts, rack management and re-order points\n🧾 GST-compliant B2B billing with e-invoicing and e-way bill generation\n🔄 ERP-to-ERP ordering — chemists' orders arrive directly in your ERP with real-time stock, rates and schemes\n💳 Marg Pay for bill-wise reconciliation and digital collections\n💬 Marg Wallet — send invoices via WhatsApp/SMS with payment links and auto-payment reminders\n🏦 Connected banking & auto reconciliation with leading banks\n📊 1000+ MIS reports and PharmaNXT drug information\n\n33+ years of industry leadership. Call now for a free demo.",
    message:
      'Pharma distributors, yeh message aapke liye hai 👇\n\nMarg Pharma Distribution Software ek hi system mein:\n• Chemists ke orders seedha ERP mein (ERP-to-ERP ordering)\n• Batch, expiry & rack management with near-expiry alerts\n• GST billing, e-invoicing & e-way bills\n• Marg Wallet se WhatsApp invoice + auto payment reminders\n• Marg Pay bill-wise reconciliation\n• 1000+ MIS reports\n\nFree demo ke liye reply DEMO ya abhi call karein.',
    linkedinPost:
      "For pharma stockists and C&Fs, every order carries three risks: stock accuracy, expiry and collection.\n\nMarg Pharma Distribution Software addresses all three in one ERP:\n\n→ ERP-to-ERP ordering: chemists' orders arrive directly in your system with live stock, prices and schemes\n→ Inventory control: batch, expiry and rack management with near-expiry alerts, re-order points and warehouse tracking\n→ GST compliance: B2B invoicing, e-invoicing, e-way bills, credit/debit notes and returns support\n→ Payments: Marg Pay for bill-wise reconciliation, Marg Wallet for WhatsApp/SMS invoices with payment links and auto reminders, connected banking with leading banks\n→ Visibility: 1000+ MIS reports on stock, sales and outstanding\n\nBacked by 33+ years of industry leadership, 850+ support centres and 8500+ sales & service professionals.\n\nCall now for a free demo.",
    reelHook: 'Chemist ke order se payment tak — pharma distribution ka pura flow 📦💊',
    reelScript:
      "Scene 1 (0-3s): Chemist shop counter, phone ringing for an order. VO: 'Pharma distributor ke din phone orders se shuru hote hain.'\nScene 2 (3-8s): ERP screen receiving an order directly. VO: 'Marg ERP mein chemists khud order bhejte hain — live stock, rate aur scheme ke saath.'\nScene 3 (8-13s): Near-expiry alert and rack location on screen. VO: 'Batch, expiry aur rack — sab track, near-expiry alert ke saath.'\nScene 4 (13-18s): WhatsApp invoice with payment link and Marg Pay reconciliation. VO: 'Invoice WhatsApp pe, payment link ke saath — aur Marg Pay se bill-wise reconciliation.'\nScene 5 (18-23s): Distributor reviewing an MIS report. VO: '1000+ reports se stock, sales aur dues par pura control.'\nEnd card: 'Marg Pharma Distribution Software — Free demo book karein.'",
    videoTitle: 'Marg Pharma Distribution Software — GST Billing, Expiry Management & ERP-to-ERP Ordering',
    videoDescription:
      "A complete walkthrough of Marg Pharma Distribution Software for stockists, wholesalers, C&Fs and pharma distributors.\n\nWhat's covered:\n• ERP-to-ERP ordering from chemists\n• Batch, expiry, rack and warehouse management\n• GST billing, e-invoicing, e-way bills and connected banking\n• Marg Pay, Marg Wallet and WhatsApp payment reminders\n• PharmaNXT drug helpline and 1000+ MIS reports\n\nBook a free demo today.",
    videoScript:
      "Intro: 'Pharma distribution mein stock, expiry aur collection — teen sabse badi challenges.'\n1. Ordering: ERP-to-ERP ordering sends chemists' orders directly into your Marg ERP with real-time stock, rates and schemes — no missed calls, no manual errors.\n2. Inventory: track batch, expiry, rack and multiple warehouses with near-expiry alerts and re-order points.\n3. Billing & compliance: GST-compliant B2B invoicing, e-invoicing, auto e-way bill generation and connected banking.\n4. Payments: Marg Pay for bill-wise reconciliation and same-day settlement; Marg Wallet to send invoices on WhatsApp/SMS with payment links and automatic reminders.\n5. Intelligence: PharmaNXT gives details on 4.5 lakh+ medicines; 1000+ MIS reports give complete inventory and sales visibility.\nClosing: 'Marg Pharma Distribution Software — book a free demo today.'",
    pdfCaption:
      'Brochure: Marg Pharma Distribution Software — ordering, inventory, GST compliance, digital payments and MIS for pharma stockists and distributors.',
    pdfOutline:
      "1. Who it's for: pharma stockists, wholesalers, C&Fs and distributors\n2. Core features: GST compliance, inventory & expiry management, ERP-to-ERP ordering, Marg Pay, ECOD Secure, Marg Wallet, PharmaNXT, connected banking, cloud backup, photo-to-purchase import, Marg Mart, e-Business apps\n3. Additional features: e-invoicing, digital payments, smart deliveries via eDelivery app, order calling via QR, purchase import, re-order management, warehouse & rack management, quick billing, Google Map customer search, credit limit management\n4. Benefits: fewer manual errors, lower expiry losses, faster collections, complete visibility\n5. Support: 33+ years of leadership, 850+ support centres, 8500+ professionals\n6. Next step: book a free demo",
    blogBody:
      "Pharmaceutical distribution is unforgiving. Stock must be accurate to the batch, expiry dates cannot be ignored, GST compliance is non-negotiable, and every outstanding bill affects cash flow.\n\nMarg Pharma Distribution Software brings these moving parts into one ERP for stockists, wholesalers, C&Fs and pharma distributors.\n\nOrdering: ERP-to-ERP ordering lets chemists send orders directly into your system with real-time stock, price and scheme visibility, cutting missed calls and manual entry.\n\nInventory: batch and expiry tracking, near-expiry alerts and re-order points help reduce expiry losses. Rack and warehouse management show where stock is kept, while Push Sale uses purchase history to move near-expiry or slow-moving stock.\n\nBilling & compliance: GST-compliant B2B invoicing with accurate HSN mapping, e-invoicing, automated e-way bill generation and credit/debit note management. Quick searches, shortcuts and barcode scanning support faster billing.\n\nPayments: Marg Pay enables digital collections with bill-wise reconciliation. Marg Wallet sends invoices through WhatsApp or SMS with payment links and automatic payment reminders, while connected banking integrates with banks such as SBI, ICICI, Axis, J&K Bank and IndusInd.\n\nVisibility: PharmaNXT provides a free drug helpline with complete details of 4.5 lakh+ medicines, and 1000+ MIS reports cover stock, sales, outstanding and purchase analysis.\n\nWith 33+ years of industry leadership, this is a practical, India-ready system for pharma distributors. Book a free demo to see it with your own product list.",
    hashtags: ['#MargERP', '#PharmaDistribution', '#PharmaSoftware', '#PharmaBilling', '#GSTCompliance', '#InvoiceManagement', '#MargPay', '#MargWallet', '#PharmaNXT', '#Stockists'],
    cta: 'Call now for a free demo — see Marg Pharma Distribution Software on your own stock and routes.',
  },

  // ---------------------------------------------------------------- MEDICAL 2
  {
    businessSegment: 'medical',
    category: 'customer_problem',
    title: 'Chemist & Pharma Distributor Problems — Expiry Losses, Manual Orders & Payment Follow-ups',
    description:
      'Pharma distributors and chemists lose margin to expiry write-offs, missed orders, manual billing errors and late payment follow-ups. How Marg ERP solves each problem.',
    keywords: [
      'expiry management', 'near-expiry alerts', 'pharma distributor problems', 'ERP-to-ERP ordering',
      'payment reminders', 'Marg Wallet', 're-order management', 'credit limit',
    ],
    itemLabel: 'Pharma Expiry & Collection Fixes',
    hook: "Expired strips, missed chemist orders and pending payments — pharma distribution's three silent profit killers.",
    imagePrompt:
      'Split image: left side a pharmacist checking near-expiry medicine boxes with a worried expression; right side a clean dashboard showing a near-expiry alert, order list and payment reminder notification. Realistic Indian pharmacy setting, soft blue and white tones, 1080x1080.',
    caption:
      "Every pharma distributor knows these three pains:\n\n❌ Expired & near-expiry stock returned too late\n❌ Chemists' orders missed in phone calls and manual entry\n❌ Payments followed up on calls with no reminder system\n\nMarg Pharma Distribution Software fixes all three:\n✅ Expiry management — track expired & near-expiry products on shelves and return to supplier before expiry\n✅ ERP-to-ERP ordering — chemists' orders land directly in your ERP with live stock, rates and schemes\n✅ Marg Wallet — send invoices on WhatsApp/SMS with payment links and automatic payment reminders\n✅ Marg Pay — bill-wise reconciliation and digital collections\n✅ Re-order management — reorder based on product sale, profit and stock levels\n\nDon't let small gaps become big losses. Book a free demo.",
    message:
      'Pharma distributors ke 3 sabse bade leaks 👇\n\n1. Near-expiry stock time par return nahi hota\n2. Chemist ke orders phone/WhatsApp pe miss ho jaate hain\n3. Payments ke liye baar-baar follow-up karna padta hai\n\nMarg ERP ka solution:\n• Expiry management + near-expiry alerts\n• ERP-to-ERP ordering — chemists ka order seedha ERP mein\n• Marg Wallet — WhatsApp/SMS invoice with payment link & auto reminders\n• Marg Pay — bill-wise payment reconciliation\n\nFree demo ke liye reply DEMO.',
    linkedinPost:
      "Pharma distributors rarely lose margin on one large transaction. They lose it on recurring operational gaps:\n\n1. Expiry losses — near-expiry stock is noticed late, after it can no longer be returned to the supplier.\n2. Order leakage — orders received over calls and WhatsApp are entered manually, causing errors and missed items.\n3. Collection delays — payment follow-ups depend on someone remembering to call.\n\nMarg Pharma Distribution Software closes these gaps:\n• Expiry & rack management with near-expiry alerts and re-order points\n• ERP-to-ERP ordering so chemists' orders reach your system directly with live stock, rates and schemes\n• Marg Wallet to send invoices via WhatsApp/SMS with payment links and automatic reminders\n• Marg Pay for bill-wise reconciliation and digital collections\n• Re-order management based on sale, profit and stock levels\n\nBook a free demo and see your own gaps closed.",
    reelHook: 'Pharma distributor ke 3 silent leaks — aur unka fix 🩺',
    reelScript:
      "Scene 1 (0-3s): Pharmacist pointing at a near-expiry strip box. VO: 'Yeh stock time par return nahi hua — loss distributor ka.'\nScene 2 (3-8s): Busy counter, phone taking an order, paper note. VO: 'Chemist ka order phone pe aaya, aur manual entry mein reh gaya.'\nScene 3 (8-13s): ERP screen receiving a chemist's order. VO: 'Marg ERP mein order seedha aata hai — ERP-to-ERP ordering.'\nScene 4 (13-18s): Phone showing WhatsApp invoice with a payment link + reminder. VO: 'Invoice WhatsApp pe, auto payment reminders ke saath — Marg Wallet.'\nScene 5 (18-22s): Dashboard showing payment received and expiry alerts. End card: 'Book a free demo — Marg Pharma Distribution Software.'",
    videoTitle: '3 Silent Profit Leaks in Pharma Distribution | Expiry, Orders & Payments — Marg ERP Fixes',
    videoDescription:
      'Expiry write-offs, manual order entry and late payment follow-ups quietly drain pharma distributor margins. See how Marg Pharma Distribution Software solves each one with expiry management, ERP-to-ERP ordering, Marg Wallet payment reminders and Marg Pay.\n\nBook a free demo today.',
    videoScript:
      "Intro: 'Pharma distribution mein profit un 3 jagah se leak hota hai jahan aap dekh nahi paate.'\nLeak 1 — Expiry: fix with expiry management and near-expiry alerts. Return products to the supplier before expiry and cut losses.\nLeak 2 — Orders: fix with ERP-to-ERP ordering — chemists' orders reach your system directly with real-time stock, rates and schemes. No missed calls, no manual errors.\nLeak 3 — Payments: fix with Marg Wallet — send invoices on WhatsApp/SMS with payment links and automatic reminders — and Marg Pay for bill-wise reconciliation.\nClosing: 'Small gaps ko badi losses banne se pehle rokiye. Marg Pharma Distribution Software — free demo book karein.'",
    pdfCaption:
      'Guide for pharma distributors: 3 silent profit leaks — expiry, order entry and payment follow-ups — and how Marg ERP closes each one.',
    pdfOutline:
      '1. Leak 1 — Expiry losses: near-expiry alerts, expiry management, return to supplier before expiry\n2. Leak 2 — Order leakage: ERP-to-ERP ordering, live stock/rate/scheme visibility, error-free ordering\n3. Leak 3 — Collection delays: Marg Wallet invoices on WhatsApp/SMS with payment links, auto reminders, Marg Pay bill-wise reconciliation\n4. Bonus controls: re-order management, credit limit management, rack & warehouse management, Push Sale\n5. Business impact: lower expiry losses, faster collections, better customer satisfaction\n6. Next step: free demo',
    blogBody:
      "Pharma distribution operates on thin margins and strict compliance. Three operational leaks cause most of the preventable losses.\n\nLeak 1: Expiry losses. When near-expiry stock isn't flagged early, products sit on shelves until they expire and cannot be returned. Marg ERP's expiry management tracks expired and near-expiry products so they can be returned to the supplier before expiry, while near-expiry alerts and Push Sale help move stock in time.\n\nLeak 2: Order leakage. Chemists' orders arrive by phone, WhatsApp or sales visits and are re-entered manually. ERP-to-ERP ordering lets chemists place orders directly into your Marg ERP with real-time stock, rates and schemes — reducing missed items and manual errors. Re-order management and mobile apps such as eOrder support field teams.\n\nLeak 3: Collection delays. Payment follow-ups depend on someone remembering to call. Marg Wallet sends invoices through WhatsApp or SMS with payment links and automatic payment reminders, while Marg Pay provides digital collections with bill-wise reconciliation synced back to the ERP. Credit limit management keeps exposure in check.\n\nTogether, these features turn three chronic headaches into managed workflows. Book a free demo to see how they fit your business.",
    hashtags: ['#MargERP', '#PharmaDistribution', '#PharmaDistributors', '#ExpiryManagement', '#PaymentReminders', '#MargWallet', '#MargPay', '#GSTBilling', '#InventoryControl', '#Chemists'],
    cta: 'Book a free demo — close your expiry, order and payment leaks with Marg Pharma Distribution Software.',
  },

  // ---------------------------------------------------------------- MEDICAL 3
  {
    businessSegment: 'medical',
    category: 'product_feature',
    title: 'Pharma Distributor Growth Toolkit — Marg Pay, Marg Wallet, PharmaNXT, Marg Mart & Mobile Apps',
    description:
      'Go beyond billing: how pharma distributors use Marg Pay, Marg Wallet, PharmaNXT, Marg Mart, eOrder, eOwner, eDelivery and 1000+ MIS reports to grow sales and speed up collections.',
    keywords: [
      'Marg Pay', 'Marg Wallet', 'PharmaNXT', 'Marg Mart', 'eOrder', 'eDelivery',
      'eOwner', 'pharma distributor growth', 'connected banking',
    ],
    itemLabel: 'Pharma Distributor Growth Toolkit',
    hook: 'Billing software records your sales. The right toolkit grows them.',
    imagePrompt:
      'Modern collage of an Indian pharma distributor using a smartphone with order and payment apps, a laptop showing a business website and dashboard, medicine warehouse shelves in the background. Clean blue-white palette, realistic, 1080x1080, no readable logos.',
    caption:
      "What if your pharma distribution software also helped you sell more and collect faster?\n\nMarg ERP's growth toolkit for pharma distributors:\n💳 Marg Pay — digital collections with bill-wise reconciliation and same-day settlement\n💬 Marg Wallet — send invoices via WhatsApp/SMS with payment links and auto payment reminders\n💊 PharmaNXT — free drug helpline with details of 4.5 lakh+ medicines, supplier locations and online orders\n🌐 Marg Mart — launch your business website in minutes, integrated with Marg ERP data\n📱 eOrder, eOwner & eDelivery apps — mobile order booking, monitoring and smart deliveries\n🏦 Connected banking — auto reconciliation with 140+ banks\n📊 1000+ MIS reports — inventory, sales and outstanding at a glance\n\nCall now for a free demo.",
    message:
      'Sirf billing nahi — growth ka pura toolkit 📈\n\nPharma distributors ke liye Marg ERP:\n• Marg Pay — digital payment collection + bill-wise reconciliation\n• Marg Wallet — WhatsApp/SMS invoice with payment link & auto reminders\n• PharmaNXT — 4.5 lakh+ medicines ki complete details\n• Marg Mart — apni business website, minutes mein\n• eOrder / eOwner / eDelivery — mobile ordering, monitoring aur delivery\n• 1000+ MIS reports\n\nFree demo ke liye reply DEMO.',
    linkedinPost:
      "Pharma distributors often ask: 'We already bill in ERP — how do we actually grow sales and collect faster?'\n\nMarg ERP's growth toolkit answers that with tools that sit on top of your billing data:\n\n• Marg Pay — digital collections with bill-wise reconciliation and same-day settlement\n• Marg Wallet — send invoices via WhatsApp/SMS with payment links and automatic payment reminders\n• PharmaNXT — free drug helpline with complete details of 4.5 lakh+ medicines, supplier location and availability, and online order visibility\n• Marg Mart — create a business website in minutes, integrated with Marg ERP data\n• eOrder, eOwner and eDelivery apps — mobile order booking, business monitoring and smart deliveries with live tracking\n• Connected banking — auto bank reconciliation across 140+ banks\n• 1000+ MIS reports — clear view of inventory, sales and outstanding\n\nBetter collections, wider reach and fewer manual follow-ups — from one platform.\n\nCall now for a free demo.",
    reelHook: 'Billing se aage — pharma distributors ka growth toolkit 📈',
    reelScript:
      "Scene 1 (0-3s): Distributor looking at an outstanding list. VO: 'Sales ho gayi, par payment aur follow-up?'\nScene 2 (3-8s): WhatsApp invoice with a payment link on a phone. VO: 'Marg Wallet invoice WhatsApp pe bheje, payment link ke saath — aur auto reminders.'\nScene 3 (8-13s): Marg Pay reconciliation screen. VO: 'Marg Pay se bill-wise reconciliation — accounts sync.'\nScene 4 (13-18s): Phone showing a business website and PharmaNXT search. VO: 'Marg Mart se business website, PharmaNXT se 4.5 lakh+ medicines ki info.'\nScene 5 (18-23s): eOrder/eDelivery app screens. VO: 'eOrder, eOwner, eDelivery — mobile se orders, monitoring aur delivery.'\nEnd card: 'Marg Pharma Growth Toolkit — Book a free demo.'",
    videoTitle: 'Grow Your Pharma Distribution Business | Marg Pay, Marg Wallet, PharmaNXT, Marg Mart & Mobile Apps',
    videoDescription:
      'Billing is only the start. See how pharma distributors use Marg Pay, Marg Wallet, PharmaNXT, Marg Mart, eOrder, eOwner, eDelivery and 1000+ MIS reports to improve collections, launch an online presence and run field operations from mobile.\n\nBook a free demo today.',
    videoScript:
      "Intro: 'Pharma distribution mein billing zaroori hai — par growth ke liye collections, reach aur field visibility bhi chahiye.'\n1. Marg Pay: digital collections with bill-wise reconciliation and same-day settlement, synced with Marg ERP.\n2. Marg Wallet: send invoices via WhatsApp/SMS with payment links and automatic payment reminders.\n3. PharmaNXT: free drug helpline with complete details of 4.5 lakh+ medicines, supplier location and availability, and free supplier registration.\n4. Marg Mart: create a business website in about five minutes, integrated with Marg ERP data.\n5. Mobile apps: eOrder for order booking, eOwner for monitoring and eDelivery for smart deliveries with live tracking.\n6. Connected banking: auto reconciliation with 140+ banks including SBI, ICICI, Axis, J&K Bank and IndusInd.\n7. 1000+ MIS reports for inventory, sales and outstanding.\nClosing: 'Marg Pharma Growth Toolkit — call now for a free demo.'",
    pdfCaption:
      'Toolkit overview: Marg Pay, Marg Wallet, PharmaNXT, Marg Mart, eOrder/eOwner/eDelivery, connected banking and MIS reporting for pharma distributors.',
    pdfOutline:
      "1. Why billing alone isn't enough\n2. Faster collections: Marg Pay (bill-wise reconciliation, same-day settlement) and Marg Wallet (WhatsApp/SMS invoices, payment links, auto reminders)\n3. More reach: PharmaNXT drug helpline (4.5 lakh+ medicines), Marg Mart business website\n4. Field operations: eOrder, eOwner, eDelivery, SFAXpert apps; delivery tracking and instant order alerts\n5. Finance control: connected banking with 140+ banks, auto reconciliation\n6. Decision support: 1000+ MIS reports\n7. Next step: free demo",
    blogBody:
      "Most pharma distributors already use billing software. The difference between average and growing distributors is what they do with the data after the invoice is generated.\n\nMarg ERP bundles a growth toolkit on top of its pharma distribution platform.\n\nCollect faster: Marg Pay enables digital collections with bill-wise reconciliation and same-day settlement, synced directly with the ERP. Marg Wallet sends invoices over WhatsApp or SMS with payment links and automatic payment reminders, reducing manual follow-up.\n\nReach more customers: PharmaNXT is a free drug helpline inside Marg ERP with complete details of 4.5 lakh+ medicines, supplier location and availability, and free supplier registration so retailers can find you and send online orders. Marg Mart helps you launch a business website in minutes, integrated with Marg ERP data.\n\nRun field operations: eOrder supports mobile order booking, eOwner gives owners on-the-go monitoring, and eDelivery offers instant order alerts, auto reminders, live tracking and real-time delivery status.\n\nControl finance: connected banking integrates with banks such as SBI, ICICI, Axis, J&K Bank and IndusInd, and supports auto reconciliation across 140+ banks.\n\nDecide with data: 1000+ MIS reports cover stock, sales, outstanding and purchase analysis.\n\nTo see how these pieces fit your distribution business, book a free demo.",
    hashtags: ['#MargERP', '#PharmaDistribution', '#MargPay', '#MargWallet', '#PharmaNXT', '#MargMart', '#eOrder', '#eDelivery', '#ConnectedBanking', '#PharmaBusiness', '#GSTBilling'],
    cta: 'Call now for a free demo — get the full Marg pharma growth toolkit working for your team.',
  },
];

// ============================================================================
// Legacy dev topics + leads (kept, idempotent)
// ============================================================================

const LEGACY_TOPICS = [
  {
    title: 'MargERP billing made easy',
    category: 'product_feature',
    description: 'How MargERP simplifies GST billing for small businesses',
    businessSegment: 'retail_trader',
    keywords: ['MargERP', 'GST billing', 'invoicing'],
  },
  {
    title: 'Stock mismatch problems',
    category: 'customer_problem',
    description: 'Retailers struggle with inventory mismatch across multiple stores',
    businessSegment: 'retail_trader',
    keywords: ['inventory mismatch', 'stock management'],
  },
  {
    title: 'AMC discount offer',
    category: 'offer',
    description: 'Annual Maintenance Contract discount for MargERP users',
    businessSegment: 'general',
    keywords: ['AMC', 'discount', 'maintenance'],
  },
];

async function main() {
  console.log(
    LIBRARY_ONLY
      ? 'Seeding shared content library only (no users, no leads)...'
      : '🌱 Seeding development data (users, MargERP FMCG/Medical content, leads)...'
  );

  // ------------------------------------------------------------------ users
  let ownerUser;
  let marketerUser;

  if (LIBRARY_ONLY) {
    if (!ownerEmailArg) {
      throw new Error(
        'Library-only mode needs an owner email: add --owner-email=you@example.com (the account must already be registered in the app).'
      );
    }
    ownerUser = await prisma.user.findUnique({ where: { email: ownerEmailArg } });
    if (!ownerUser) {
      throw new Error(`No registered user found for ${ownerEmailArg}. Register this account in the app first, then run again.`);
    }
    if (ownerUser.role !== 'OWNER' && ownerUser.role !== 'ADMIN') {
      throw new Error(`User ${ownerEmailArg} has role ${ownerUser.role}; content library can only be attributed to an OWNER or ADMIN.`);
    }
    // Content topics/items are a shared business library; attribute them to the owner.
    marketerUser = ownerUser;
    console.log(`👤 Users: using existing ${ownerUser.email} (${ownerUser.role}) - no users created or modified`);
  } else {
    const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);

    ownerUser = await prisma.user.upsert({
      where: { email: OWNER_EMAIL },
      update: { passwordHash, role: 'OWNER', isActive: true },
      create: {
        email: OWNER_EMAIL,
        passwordHash,
        fullName: 'Business Owner',
        role: 'OWNER',
        phone: '+919604919747',
        whatsappOptIn: true,
      },
    });

    marketerUser = await prisma.user.upsert({
      where: { email: MARKETER_EMAIL },
      update: { passwordHash, role: 'MARKETER', isActive: true },
      create: {
        email: MARKETER_EMAIL,
        passwordHash,
        fullName: 'Marketing Executive',
        role: 'MARKETER',
        phone: '+919876543211',
        whatsappOptIn: true,
      },
    });

    console.log(`👤 Users ready: ${ownerUser.email} (OWNER), ${marketerUser.email} (MARKETER)`);
    console.log(`   Dev password: ${SEED_PASSWORD} (change SEED_PASSWORD env to override)`);
  }

  // -------------------------------------------------------- business profile
  await prisma.businessProfile.upsert({
    where: { id: '00000000-0000-0000-0000-000000000001' },
    update: LIBRARY_ONLY
      ? {}
      : {
          ctaPhone: '+919604919747',
          ctaText: 'Call now for free demo',
        },
    create: {
      id: '00000000-0000-0000-0000-000000000001',
      businessName: 'Ritesh Enterprises',
      businessType: 'MargERP accounting & inventory software sales & service',
      location: 'India',
      website: 'https://ritesheenterprises.example.com',
      brandVoice: 'professional, trustworthy, helpful',
      ctaText: 'Call now for free demo',
      ctaPhone: '+919604919747',
      ctaWebsite: 'https://ritesheenterprises.example.com',
      brandColors: { primary: '#0f172a', secondary: '#0ea5e9' },
      about:
        'Ritesh Enterprises is a MargERP software reseller and support partner in India, helping FMCG distributors, wholesalers, chemists and medical retailers with billing, inventory, GST compliance and online sale support.',
    },
  });

  // ---------------------------------------------------------------- topics
  let topicsCreated = 0;
  let topicsExisting = 0;

  for (const t of LEGACY_TOPICS) {
    const exists = await prisma.contentTopic.findFirst({ where: { title: t.title } });
    if (exists) {
      topicsExisting++;
    } else {
      await prisma.contentTopic.create({ data: { ...t, createdBy: marketerUser.id } });
      topicsCreated++;
    }
  }

  for (const pack of CONTENT_PACKS) {
    let topic = await prisma.contentTopic.findFirst({ where: { title: pack.title } });
    if (!topic) {
      topic = await prisma.contentTopic.create({
        data: {
          title: pack.title,
          category: pack.category,
          description: pack.description,
          businessSegment: pack.businessSegment,
          keywords: pack.keywords,
          isActive: true,
          createdBy: marketerUser.id,
        },
      });
      topicsCreated++;
    } else {
      topicsExisting++;
    }

    // -------------------------------------------------- 7 content items/topic
    for (const [format, meta] of Object.entries(FORMATS)) {
      const title = `${pack.itemLabel} — ${meta.label}`;
      const existingItem = await prisma.contentItem.findFirst({
        where: { topicId: topic.id, format, title },
      });
      if (existingItem) continue;

      await prisma.contentItem.create({
        data: {
          topicId: topic.id,
          title,
          format,
          targetPlatforms: meta.platforms,
          businessSegment: pack.businessSegment,
          status: 'DRAFT',
          priority: meta.priority,
          createdBy: marketerUser.id,
          versions: {
            create: {
              versionNumber: 1,
              createdBy: marketerUser.id,
              ...buildVersionFields(pack, format),
            },
          },
        },
      });
    }
  }

  console.log(`📚 Topics: ${topicsCreated} created, ${topicsExisting} already present`);

  // ----------------------------------------------------------------- leads
  // Demo leads are development-only data; never created in library-only mode.
  if (!LIBRARY_ONLY) {
  const testLeads = [
    {
      name: 'Rajesh Kumar', phone: '+919876543210', email: 'rajesh@example.com',
      source: 'FACEBOOK_COMMENT', sourcePlatform: 'facebook', status: 'NEW',
      interest: 'MargERP billing software', budget: '50000-100000', timeline: '1-3 months',
      notes: 'Interested in GST billing module for retail shop', assignedTo: marketerUser.id,
    },
    {
      name: 'Sita Sharma', phone: '+919876543211', email: 'sita@example.com',
      source: 'INSTAGRAM_DM', sourcePlatform: 'instagram', status: 'CONTACTED',
      interest: 'Inventory management', budget: '100000-200000', timeline: '3-6 months',
      notes: 'Wants demo for multi-store inventory tracking', assignedTo: marketerUser.id,
    },
    {
      name: 'Vikram Singh', phone: '+919876543212', email: 'vikram@example.com',
      source: 'WHATSAPP_DIRECT', sourcePlatform: 'whatsapp', status: 'QUALIFIED',
      interest: 'AMC discount offer', budget: '25000', timeline: '1 month',
      notes: 'Ready to purchase annual maintenance contract', assignedTo: ownerUser.id,
    },
    {
      name: 'Priya Patel', phone: '+919876543213', source: 'META_LEAD_AD', sourcePlatform: 'facebook',
      status: 'DEMO_BOOKED', interest: 'Full accounting software', budget: '200000-500000',
      timeline: '1-3 months', notes: 'Demo scheduled for next week', assignedTo: ownerUser.id,
    },
    {
      name: 'Amit Gupta', phone: '+919876543214', email: 'amit@example.com',
      source: 'WEBSITE', status: 'CLOSED_WON', interest: 'MargERP complete suite', budget: '300000',
      timeline: 'Closed', notes: 'Purchased full MargERP suite with installation', assignedTo: ownerUser.id,
    },
    {
      name: 'Sunita Reddy', phone: '+919876543215', source: 'REFERRAL', status: 'CLOSED_LOST',
      interest: 'Basic billing', budget: '10000', timeline: 'Not interested',
      notes: 'Chose competitor due to lower price', assignedTo: marketerUser.id,
    },
  ];

  let leadsCreated = 0;
  let leadsExisting = 0;

  for (const leadData of testLeads) {
    const existingLead = await prisma.lead.findFirst({ where: { phone: leadData.phone } });
    if (existingLead) {
      leadsExisting++;
      continue;
    }
    const lead = await prisma.lead.create({ data: leadData });
    await prisma.leadActivity.create({
      data: {
        leadId: lead.id,
        type: 'MESSAGE_RECEIVED',
        direction: 'inbound',
        message: `Initial inquiry from ${leadData.source}`,
        autoResponded: false,
      },
    });
    leadsCreated++;
  }

  console.log(`🎯 Leads: ${leadsCreated} created, ${leadsExisting} already present`);
  }

  // ---------------------------------------------------------------- summary
  const [users, topics, items, versions, leads] = await Promise.all([
    prisma.user.count(),
    prisma.contentTopic.count(),
    prisma.contentItem.count(),
    prisma.contentVersion.count(),
    prisma.lead.count(),
  ]);
  const bySegment = await prisma.contentItem.groupBy({
    by: ['businessSegment', 'format'],
    _count: { _all: true },
    orderBy: [{ businessSegment: 'asc' }, { format: 'asc' }],
  });

  console.log(`📊 Totals → users: ${users}, topics: ${topics}, content items: ${items}, versions: ${versions}, leads: ${leads}`);
  console.log('📊 Content items by segment/format:');
  for (const row of bySegment) {
    console.log(`   ${row.businessSegment || 'none'} / ${row.format}: ${row._count._all}`);
  }
  console.log('✅ Seed complete. All content items are DRAFT (nothing published or sent).');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
