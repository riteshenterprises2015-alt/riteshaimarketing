/**
 * 50+ ready-made themes for the public single-page business website.
 * Each theme is a set of CSS custom properties consumed by `.biz-*` classes
 * in globals.css, so the public page and the theme picker share one source.
 */

export const THEME_CATEGORIES = ['All', 'Classic', 'Modern', 'Luxury', 'Earthy', 'Bold', 'Minimal'] as const;
export type ThemeCategory = (typeof THEME_CATEGORIES)[number];

export interface BusinessTheme {
  id: string;
  name: string;
  category: Exclude<ThemeCategory, 'All'>;
  description: string;
  swatches: [string, string, string];
  vars: Record<string, string>;
}

interface RawTheme {
  id: string;
  name: string;
  cat: Exclude<ThemeCategory, 'All'>;
  bg: string;
  card: string;
  soft: string;
  text: string;
  muted: string;
  line: string;
  p1: string;
  p2: string;
  accent: string;
  chip: string;
  chipText: string;
  onP?: string;
  heroText?: string;
  heroMuted?: string;
}

const RAW_THEMES: RawTheme[] = [
  // ---------------- Classic ----------------
  { id: 'royal-indigo', name: 'Royal Indigo', cat: 'Classic', bg: '#f5f6ff', card: '#ffffff', soft: '#eef2ff', text: '#1e1b4b', muted: '#5b6285', line: '#dfe3ff', p1: '#4338ca', p2: '#6d28d9', accent: '#f59e0b', chip: '#eef2ff', chipText: '#3730a3' },
  { id: 'midnight-sapphire', name: 'Midnight Sapphire', cat: 'Classic', bg: '#0b1220', card: '#111a2e', soft: '#16223b', text: '#e6edff', muted: '#9aa9c9', line: '#1f2d4d', p1: '#2563eb', p2: '#0ea5e9', accent: '#fbbf24', chip: '#14284a', chipText: '#9ec5ff' },
  { id: 'navy-classic', name: 'Navy Classic', cat: 'Classic', bg: '#f4f7fb', card: '#ffffff', soft: '#e8f0fb', text: '#0f2747', muted: '#5b718f', line: '#d6e2f2', p1: '#1e3a8a', p2: '#2563eb', accent: '#d97706', chip: '#e8f0fb', chipText: '#1e3a8a' },
  { id: 'forest-classic', name: 'Forest Classic', cat: 'Classic', bg: '#f3f8f4', card: '#ffffff', soft: '#e6f3ea', text: '#143324', muted: '#4f6f5d', line: '#d3e6da', p1: '#166534', p2: '#0f766e', accent: '#ca8a04', chip: '#e4f5ea', chipText: '#14532d' },
  { id: 'burgundy-wine', name: 'Burgundy Wine', cat: 'Classic', bg: '#faf4f5', card: '#ffffff', soft: '#f6e7ea', text: '#3f0d1c', muted: '#7d5862', line: '#ecd2d7', p1: '#881337', p2: '#be123c', accent: '#d4a017', chip: '#f7e4e8', chipText: '#7f1d1d' },
  { id: 'royal-gold', name: 'Royal Gold', cat: 'Classic', bg: '#fbf8ef', card: '#ffffff', soft: '#f6eed8', text: '#2b1d05', muted: '#806a45', line: '#eadfc0', p1: '#92400e', p2: '#b45309', accent: '#f59e0b', chip: '#f8eed6', chipText: '#78350f' },
  { id: 'skyline-blue', name: 'Skyline Blue', cat: 'Classic', bg: '#f2f8fd', card: '#ffffff', soft: '#e3f2fc', text: '#0c2d48', muted: '#567188', line: '#cfe4f3', p1: '#0369a1', p2: '#38bdf8', accent: '#f59e0b', chip: '#e0f2fe', chipText: '#075985' },
  { id: 'graphite-pro', name: 'Graphite Pro', cat: 'Classic', bg: '#f4f4f5', card: '#ffffff', soft: '#e9e9ec', text: '#18181b', muted: '#62626a', line: '#dcdce1', p1: '#27272a', p2: '#52525b', accent: '#f59e0b', chip: '#e4e4e7', chipText: '#27272a' },

  // ---------------- Modern ----------------
  { id: 'emerald-modern', name: 'Emerald Modern', cat: 'Modern', bg: '#f0fdf6', card: '#ffffff', soft: '#dcfce7', text: '#052e1c', muted: '#4b7a63', line: '#c6ecd5', p1: '#059669', p2: '#0d9488', accent: '#f59e0b', chip: '#d1fae5', chipText: '#065f46' },
  { id: 'ocean-breeze', name: 'Ocean Breeze', cat: 'Modern', bg: '#f0f9ff', card: '#ffffff', soft: '#e0f2fe', text: '#082f49', muted: '#4b7188', line: '#c5e4f7', p1: '#0284c7', p2: '#06b6d4', accent: '#fb923c', chip: '#dbeafe', chipText: '#075985' },
  { id: 'violet-dream', name: 'Violet Dream', cat: 'Modern', bg: '#f7f4ff', card: '#ffffff', soft: '#ede9fe', text: '#2e1065', muted: '#6d5b91', line: '#e0d6fb', p1: '#7c3aed', p2: '#a855f7', accent: '#f59e0b', chip: '#ede9fe', chipText: '#5b21b6' },
  { id: 'rose-quartz', name: 'Rose Quartz', cat: 'Modern', bg: '#fff5f8', card: '#ffffff', soft: '#ffe4ed', text: '#4a0d24', muted: '#8a5a6c', line: '#f8cfdd', p1: '#db2777', p2: '#f472b6', accent: '#f59e0b', chip: '#fce7f3', chipText: '#9d174d' },
  { id: 'teal-breeze', name: 'Teal Breeze', cat: 'Modern', bg: '#f0fdfa', card: '#ffffff', soft: '#ccfbf1', text: '#042f2e', muted: '#497772', line: '#b8ece2', p1: '#0f766e', p2: '#14b8a6', accent: '#f97316', chip: '#ccfbf1', chipText: '#115e59' },
  { id: 'coral-reef', name: 'Coral Reef', cat: 'Modern', bg: '#fff6f3', card: '#ffffff', soft: '#ffe8e0', text: '#431407', muted: '#8b5b4d', line: '#f8d3c7', p1: '#ea580c', p2: '#fb7185', accent: '#0ea5e9', chip: '#ffedd5', chipText: '#9a3412' },
  { id: 'mint-fresh', name: 'Mint Fresh', cat: 'Modern', bg: '#f2fdf8', card: '#ffffff', soft: '#d9fbe9', text: '#053b2a', muted: '#4c7c69', line: '#c0f0d9', p1: '#10b981', p2: '#34d399', accent: '#0f766e', chip: '#d1fae5', chipText: '#065f46' },
  { id: 'sage-serenity', name: 'Sage Serenity', cat: 'Modern', bg: '#f5f8f3', card: '#ffffff', soft: '#e8efe4', text: '#243527', muted: '#617262', line: '#d6e1d2', p1: '#4d7c5f', p2: '#6b9e7d', accent: '#b45309', chip: '#e6efe2', chipText: '#33543f' },
  { id: 'lavender-fields', name: 'Lavender Fields', cat: 'Modern', bg: '#faf7ff', card: '#ffffff', soft: '#f1e9ff', text: '#2d1b4e', muted: '#6f5d8c', line: '#e4d7fa', p1: '#8b5cf6', p2: '#c084fc', accent: '#f59e0b', chip: '#f1e9ff', chipText: '#5b21b6' },
  { id: 'peacock-teal', name: 'Peacock Teal', cat: 'Modern', bg: '#f0fbfa', card: '#ffffff', soft: '#d9f5f2', text: '#06302e', muted: '#477772', line: '#bfe9e4', p1: '#0f766e', p2: '#0891b2', accent: '#f59e0b', chip: '#d6f3ef', chipText: '#115e59' },
  { id: 'aqua-marine', name: 'Aqua Marine', cat: 'Modern', bg: '#f0fbff', card: '#ffffff', soft: '#dff5fe', text: '#062f42', muted: '#4a7285', line: '#c3e9f8', p1: '#0891b2', p2: '#22d3ee', accent: '#f97316', chip: '#d9f3fd', chipText: '#075985' },
  { id: 'turquoise-lagoon', name: 'Turquoise Lagoon', cat: 'Modern', bg: '#f0fdfb', card: '#ffffff', soft: '#d5f8f3', text: '#03302c', muted: '#487771', line: '#b9ece4', p1: '#0d9488', p2: '#2dd4bf', accent: '#f59e0b', chip: '#d3f5f0', chipText: '#115e59' },
  { id: 'cherry-blossom', name: 'Cherry Blossom', cat: 'Modern', bg: '#fff6f9', card: '#ffffff', soft: '#ffe8f0', text: '#47122b', muted: '#8a5a70', line: '#f9cfe0', p1: '#e11d48', p2: '#fb7185', accent: '#8b5cf6', chip: '#fde2ec', chipText: '#9f1239' },

  // ---------------- Luxury ----------------
  { id: 'onyx-gold', name: 'Onyx Gold', cat: 'Luxury', bg: '#0e0e10', card: '#1a1a1e', soft: '#232329', text: '#f7f3ea', muted: '#b3aa96', line: '#3a352a', p1: '#b8860b', p2: '#eab308', accent: '#facc15', chip: '#2a2416', chipText: '#f5d77a' },
  { id: 'pearl-white', name: 'Pearl White', cat: 'Luxury', bg: '#fafafa', card: '#ffffff', soft: '#f3f1ec', text: '#1c1917', muted: '#78716c', line: '#e7e2d9', p1: '#a16207', p2: '#d97706', accent: '#0f766e', chip: '#f5efe2', chipText: '#78350f' },
  { id: 'chocolate-luxe', name: 'Chocolate Luxe', cat: 'Luxury', bg: '#1a120d', card: '#261a13', soft: '#33231a', text: '#f8ede3', muted: '#c4a48c', line: '#4a3325', p1: '#b45309', p2: '#d97706', accent: '#fbbf24', chip: '#3a2618', chipText: '#f6c88a' },
  { id: 'copper-bronze', name: 'Copper Bronze', cat: 'Luxury', bg: '#fbf6f1', card: '#ffffff', soft: '#f4e6d8', text: '#2f1c0d', muted: '#86654c', line: '#ebd5c0', p1: '#9a3412', p2: '#c2410c', accent: '#0f766e', chip: '#f6e5d4', chipText: '#7c2d12' },
  { id: 'plum-velvet', name: 'Plum Velvet', cat: 'Luxury', bg: '#180d1f', card: '#24132d', soft: '#301a3d', text: '#f8ecff', muted: '#bfa4d1', line: '#4a2a5e', p1: '#9333ea', p2: '#c026d3', accent: '#fbbf24', chip: '#331a42', chipText: '#e4c6ff' },
  { id: 'aubergine', name: 'Aubergine', cat: 'Luxury', bg: '#f7f0f8', card: '#ffffff', soft: '#eedff2', text: '#2e1233', muted: '#77578a', line: '#e2cbe9', p1: '#6b21a8', p2: '#86198f', accent: '#ca8a04', chip: '#f0e0f5', chipText: '#581c87' },
  { id: 'charcoal-chic', name: 'Charcoal Chic', cat: 'Luxury', bg: '#15171c', card: '#1e2128', soft: '#282c35', text: '#eef1f6', muted: '#a3adc2', line: '#363c49', p1: '#334155', p2: '#64748b', accent: '#f59e0b', chip: '#252b36', chipText: '#cbd5e1' },
  { id: 'sapphire-luxe', name: 'Sapphire Luxe', cat: 'Luxury', bg: '#0a1024', card: '#101a3a', soft: '#172551', text: '#eaf1ff', muted: '#9cb0dd', line: '#24376b', p1: '#1d4ed8', p2: '#3b82f6', accent: '#eab308', chip: '#162a5c', chipText: '#bcd0ff' },

  // ---------------- Earthy ----------------
  { id: 'sandstone', name: 'Sandstone', cat: 'Earthy', bg: '#fbf6ee', card: '#ffffff', soft: '#f5ead8', text: '#3a2a17', muted: '#856b4f', line: '#ead8bf', p1: '#b45309', p2: '#d97706', accent: '#0f766e', chip: '#f4e6d0', chipText: '#7c2d12' },
  { id: 'terracotta', name: 'Terracotta', cat: 'Earthy', bg: '#fdf4ef', card: '#ffffff', soft: '#fae3d7', text: '#3d1c0e', muted: '#8a5e4b', line: '#f0ccbb', p1: '#c2410c', p2: '#e05d2b', accent: '#0f766e', chip: '#fbe2d4', chipText: '#9a3412' },
  { id: 'olive-grove', name: 'Olive Grove', cat: 'Earthy', bg: '#f7f8ef', card: '#ffffff', soft: '#eef0dd', text: '#262b12', muted: '#6d7350', line: '#dde1c4', p1: '#657a1e', p2: '#849b2c', accent: '#b45309', chip: '#ecefd7', chipText: '#3f4a14' },
  { id: 'desert-camel', name: 'Desert Camel', cat: 'Earthy', bg: '#fbf7f0', card: '#ffffff', soft: '#f3e9d8', text: '#372817', muted: '#826b53', line: '#e7d8c0', p1: '#a16207', p2: '#ca8a04', accent: '#0e7490', chip: '#f2e5d0', chipText: '#713f12' },
  { id: 'mocha-mousse', name: 'Mocha Mousse', cat: 'Earthy', bg: '#f9f5f2', card: '#ffffff', soft: '#f1e6df', text: '#2c1d15', muted: '#7e6558', line: '#e5d2c7', p1: '#7c4a32', p2: '#a16a4d', accent: '#0f766e', chip: '#f0e2d9', chipText: '#4a2a1b' },
  { id: 'dusty-rose', name: 'Dusty Rose', cat: 'Earthy', bg: '#fbf5f6', card: '#ffffff', soft: '#f7e5e8', text: '#3a2026', muted: '#86646b', line: '#ecd0d5', p1: '#9f5b6a', p2: '#c4828f', accent: '#4d7c5f', chip: '#f6e1e5', chipText: '#6b2d3b' },
  { id: 'saffron-spice', name: 'Saffron Spice', cat: 'Earthy', bg: '#fff9ef', card: '#ffffff', soft: '#ffefd2', text: '#3d2404', muted: '#8a6a3e', line: '#f5dfb8', p1: '#d97706', p2: '#f59e0b', accent: '#b91c1c', chip: '#fdeacc', chipText: '#92400e' },
  { id: 'pine-ridge', name: 'Pine Ridge', cat: 'Earthy', bg: '#f1f7f3', card: '#ffffff', soft: '#e2efe6', text: '#10281b', muted: '#536e5d', line: '#cde2d5', p1: '#14532d', p2: '#15803d', accent: '#d97706', chip: '#dcefe2', chipText: '#14532d' },
  { id: 'coffee-house', name: 'Coffee House', cat: 'Earthy', bg: '#f8f4ef', card: '#ffffff', soft: '#efe6dc', text: '#2a1b10', muted: '#7d6655', line: '#e4d5c6', p1: '#6f4e37', p2: '#8b5e3c', accent: '#c2410c', chip: '#eee3d7', chipText: '#4b3222' },

  // ---------------- Bold ----------------
  { id: 'sunset-orange', name: 'Sunset Orange', cat: 'Bold', bg: '#fff7ed', card: '#ffffff', soft: '#ffedd5', text: '#431407', muted: '#8b5a45', line: '#fed7aa', p1: '#ea580c', p2: '#f97316', accent: '#7c3aed', chip: '#ffedd5', chipText: '#9a3412' },
  { id: 'crimson-silk', name: 'Crimson Silk', cat: 'Bold', bg: '#fff5f5', card: '#ffffff', soft: '#fee2e2', text: '#450a0a', muted: '#8c5a5a', line: '#fbcaca', p1: '#b91c1c', p2: '#ef4444', accent: '#f59e0b', chip: '#fee2e2', chipText: '#7f1d1d' },
  { id: 'electric-purple', name: 'Electric Purple', cat: 'Bold', bg: '#faf5ff', card: '#ffffff', soft: '#f3e8ff', text: '#3b0764', muted: '#735c8e', line: '#e5d0fb', p1: '#7e22ce', p2: '#a855f7', accent: '#facc15', chip: '#f3e8ff', chipText: '#581c87' },
  { id: 'magenta-pop', name: 'Magenta Pop', cat: 'Bold', bg: '#fdf2f8', card: '#ffffff', soft: '#fce7f3', text: '#500724', muted: '#8c5672', line: '#f8cfe3', p1: '#be185d', p2: '#ec4899', accent: '#06b6d4', chip: '#fce7f3', chipText: '#831843' },
  { id: 'lime-light', name: 'Lime Light', cat: 'Bold', bg: '#f7fee7', card: '#ffffff', soft: '#ecfccb', text: '#1a2e05', muted: '#5f7340', line: '#d9f2a3', p1: '#4d7c0f', p2: '#84cc16', accent: '#7c3aed', chip: '#ebfac5', chipText: '#3f6212' },
  { id: 'mango-tango', name: 'Mango Tango', cat: 'Bold', bg: '#fffbeb', card: '#ffffff', soft: '#fef3c7', text: '#422006', muted: '#8a6a3c', line: '#fbe3a3', p1: '#d97706', p2: '#facc15', accent: '#dc2626', chip: '#fef0c3', chipText: '#854d0e' },
  { id: 'papaya-punch', name: 'Papaya Punch', cat: 'Bold', bg: '#fff7f2', card: '#ffffff', soft: '#ffe8da', text: '#431a0a', muted: '#8c5f49', line: '#f9d0ba', p1: '#f97316', p2: '#fb923c', accent: '#0d9488', chip: '#ffe4d1', chipText: '#9a3412' },
  { id: 'cranberry', name: 'Cranberry', cat: 'Bold', bg: '#fff5f6', card: '#ffffff', soft: '#ffe0e5', text: '#4c0519', muted: '#8b5261', line: '#f8c4ce', p1: '#9f1239', p2: '#e11d48', accent: '#f59e0b', chip: '#fde2e7', chipText: '#881337' },
  { id: 'tropical-palm', name: 'Tropical Palm', cat: 'Bold', bg: '#f0fdf4', card: '#ffffff', soft: '#dcfce7', text: '#052e16', muted: '#4b7a5f', line: '#bcf0cf', p1: '#15803d', p2: '#22c55e', accent: '#f97316', chip: '#d4f7df', chipText: '#166534' },
  { id: 'amber-glow', name: 'Amber Glow', cat: 'Bold', bg: '#fffbeb', card: '#ffffff', soft: '#fef3c7', text: '#3d2604', muted: '#886939', line: '#f8e1a2', p1: '#b45309', p2: '#f59e0b', accent: '#0f766e', chip: '#fcf0c4', chipText: '#78350f' },

  // ---------------- Minimal ----------------
  { id: 'slate-minimal', name: 'Slate Minimal', cat: 'Minimal', bg: '#f8fafc', card: '#ffffff', soft: '#f1f5f9', text: '#0f172a', muted: '#64748b', line: '#e2e8f0', p1: '#0f172a', p2: '#334155', accent: '#6366f1', chip: '#f1f5f9', chipText: '#334155' },
  { id: 'ivory-elegance', name: 'Ivory Elegance', cat: 'Minimal', bg: '#fdfcf9', card: '#ffffff', soft: '#f7f4ec', text: '#1f1b14', muted: '#7d7566', line: '#ece6d8', p1: '#1f1b14', p2: '#57534e', accent: '#b45309', chip: '#f5f0e4', chipText: '#44403c' },
  { id: 'alpine-snow', name: 'Alpine Snow', cat: 'Minimal', bg: '#f7fbff', card: '#ffffff', soft: '#edf5fc', text: '#0f2233', muted: '#5f768a', line: '#dbe9f4', p1: '#0f4c81', p2: '#3b82f6', accent: '#f59e0b', chip: '#e9f3fb', chipText: '#164e75' },
  { id: 'cobalt-edge', name: 'Cobalt Edge', cat: 'Minimal', bg: '#f5f7ff', card: '#ffffff', soft: '#e8ecff', text: '#14194a', muted: '#5f668f', line: '#d5dbfa', p1: '#1e40af', p2: '#4f46e5', accent: '#f59e0b', chip: '#e6eaff', chipText: '#1e3a8a' },
  { id: 'blueberry-milk', name: 'Blueberry Milk', cat: 'Minimal', bg: '#f6f7ff', card: '#ffffff', soft: '#eceeff', text: '#1e1b5e', muted: '#666a97', line: '#d9dcfb', p1: '#4338ca', p2: '#818cf8', accent: '#f59e0b', chip: '#e9ebff', chipText: '#3730a3' },
  { id: 'steel-blue', name: 'Steel Blue', cat: 'Minimal', bg: '#f4f7f9', card: '#ffffff', soft: '#e8eef3', text: '#14242f', muted: '#5c6f7d', line: '#d6e0e8', p1: '#334e68', p2: '#486581', accent: '#d97706', chip: '#e6edf3', chipText: '#243b53' },
  { id: 'pearl-grey', name: 'Pearl Grey', cat: 'Minimal', bg: '#f8f8f7', card: '#ffffff', soft: '#f0efed', text: '#1c1b19', muted: '#706d67', line: '#e3e1dc', p1: '#3f3f46', p2: '#71717a', accent: '#0f766e', chip: '#efeeeb', chipText: '#3f3f46' },
  { id: 'misty-morning', name: 'Misty Morning', cat: 'Minimal', bg: '#f5f9fa', card: '#ffffff', soft: '#e9f3f5', text: '#12303a', muted: '#5c7984', line: '#d3e6ea', p1: '#0e7490', p2: '#67b7c8', accent: '#f59e0b', chip: '#e5f2f5', chipText: '#155e75' },
];

function toTheme(raw: RawTheme): BusinessTheme {
  const heroText = raw.heroText || '#ffffff';
  const heroMuted = raw.heroMuted || 'rgba(255,255,255,0.82)';
  return {
    id: raw.id,
    name: raw.name,
    category: raw.cat,
    description: `${raw.name} — a ${raw.cat.toLowerCase()} theme for your business page.`,
    swatches: [raw.p1, raw.p2, raw.card],
    vars: {
      '--bp-bg': raw.bg,
      '--bp-surface': raw.card,
      '--bp-soft': raw.soft,
      '--bp-text': raw.text,
      '--bp-muted': raw.muted,
      '--bp-line': raw.line,
      '--bp-primary': raw.p1,
      '--bp-primary-2': raw.p2,
      '--bp-on-primary': raw.onP || '#ffffff',
      '--bp-accent': raw.accent,
      '--bp-chip-bg': raw.chip,
      '--bp-chip-text': raw.chipText,
      '--bp-hero': `linear-gradient(135deg, ${raw.p1} 0%, ${raw.p2} 100%)`,
      '--bp-hero-text': heroText,
      '--bp-hero-muted': heroMuted,
    },
  };
}

/* ---------------------------------------------------------------------------
   Public page design layouts.
   Themes change colours; layouts change structure, spacing and typography.
   Both are stored in publicProfile and combined on the public business page.
   --------------------------------------------------------------------------- */
export type BusinessLayoutId = 'classic' | 'showcase' | 'spotlight' | 'editorial' | 'sidebar' | 'compact';

export interface BusinessLayoutDefinition {
  id: BusinessLayoutId;
  name: string;
  tagline: string;
  description: string;
  bestFor: string;
}

export const BUSINESS_LAYOUTS: BusinessLayoutDefinition[] = [
  {
    id: 'classic',
    name: 'Classic',
    tagline: 'Balanced hero + card sections',
    description:
      'A colourful hero with a two-column overview, pill tabs and a three-column product grid. The original layout.',
    bestFor: 'Most local businesses',
  },
  {
    id: 'showcase',
    name: 'Showcase',
    tagline: 'Wide, product-first display',
    description:
      'A full-width banner with a large three-column catalog grid, a dense photo gallery and underlined tabs.',
    bestFor: 'Retail shops & product catalogs',
  },
  {
    id: 'spotlight',
    name: 'Spotlight',
    tagline: 'Centered hero + floating highlights',
    description:
      'A bold centered brand hero with a floating summary card, generously rounded cards and a spacious product grid.',
    bestFor: 'Service brands, studios & consultants',
  },
  {
    id: 'editorial',
    name: 'Editorial',
    tagline: 'Magazine-style split layout',
    description:
      'A split hero, serif headings, sharp-cornered cards, underlined section tabs and horizontal product rows.',
    bestFor: 'Premium services & B2B firms',
  },
  {
    id: 'sidebar',
    name: 'Sidebar Studio',
    tagline: 'Sticky brand panel + content',
    description:
      'Keeps your logo, contact buttons and quick facts in a sticky left panel on desktop while visitors browse the content on the right.',
    bestFor: 'Businesses with lots of information',
  },
  {
    id: 'compact',
    name: 'Compact Card',
    tagline: 'Narrow, clean single column',
    description:
      'A slim header and narrow single-column page with stacked cards — like a digital business card that is easy to share.',
    bestFor: 'WhatsApp & mobile-first sharing',
  },
];

const LAYOUT_IDS = new Set<string>(BUSINESS_LAYOUTS.map((layout) => layout.id));

/** Normalize any stored layout id; unknown or missing values fall back to classic. */
export function normalizeBusinessLayout(value?: string | null): BusinessLayoutId {
  const raw = String(value || '').trim().toLowerCase();
  return (LAYOUT_IDS.has(raw) ? raw : 'classic') as BusinessLayoutId;
}

export function getBusinessLayout(id?: string | null): BusinessLayoutDefinition {
  const key = normalizeBusinessLayout(id);
  return BUSINESS_LAYOUTS.find((layout) => layout.id === key) || BUSINESS_LAYOUTS[0];
}

export const BUSINESS_THEMES: BusinessTheme[] = RAW_THEMES.map(toTheme);

const THEME_MAP = new Map(BUSINESS_THEMES.map((theme) => [theme.id, theme]));

export const DEFAULT_BUSINESS_THEME = BUSINESS_THEMES[0];

export function getBusinessTheme(id?: string | null): BusinessTheme {
  const key = String(id || '').trim().toLowerCase();
  return THEME_MAP.get(key) || DEFAULT_BUSINESS_THEME;
}
