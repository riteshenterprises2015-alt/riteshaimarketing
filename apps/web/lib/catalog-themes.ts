/**
 * Catalog (ecommerce storefront) themes + business-segment presets.
 *
 * Each catalog page reads its theme id from the owner's publicProfile.catalog
 * settings and applies the returned CSS variables. Every theme is available
 * for every business; the segment presets simply recommend a fitting starting
 * theme so "har business segment" gets a sensible design out of the box.
 */

export interface CatalogThemeVars {
  page: string;
  surface: string;
  soft: string;
  text: string;
  muted: string;
  line: string;
  headerBg: string;
  headerText: string;
  headerMuted: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  chipBg: string;
  chipText: string;
  price: string;
  badgeBg: string;
  badgeText: string;
  radius: string;
}

export type CatalogThemeStyle = 'grid' | 'list' | 'magazine';

export interface CatalogTheme {
  id: string;
  name: string;
  description: string;
  /** Primary business segment this design is tuned for. */
  segment: string;
  /** Theme family shown as a filter in the picker. */
  group: string;
  style: CatalogThemeStyle;
  dark?: boolean;
  vars: CatalogThemeVars;
}

export const CATALOG_THEMES: CatalogTheme[] = [
  {
    id: 'classic-bazaar',
    name: 'Classic Bazaar',
    description: 'Indigo header with amber accents — a dependable all-round storefront.',
    segment: 'Retail & General',
    group: 'Classic',
    style: 'grid',
    vars: {
      page: '#f8fafc', surface: '#ffffff', soft: '#eef2ff', text: '#0f172a', muted: '#64748b', line: '#e2e8f0',
      headerBg: '#1e1b4b', headerText: '#ffffff', headerMuted: '#c7d2fe', accent: '#f59e0b', accentText: '#1f1300',
      accentSoft: '#fef3c7', chipBg: '#e0e7ff', chipText: '#3730a3', price: '#b45309', badgeBg: '#dc2626',
      badgeText: '#ffffff', radius: '16px',
    },
  },
  {
    id: 'fresh-mandi',
    name: 'Fresh Mandi',
    description: 'Leafy greens on a warm cream canvas — ideal for kirana and grocery stores.',
    segment: 'Grocery & Kirana',
    group: 'Grocery & Food',
    style: 'grid',
    vars: {
      page: '#f7f5ee', surface: '#fffdf7', soft: '#ecfdf5', text: '#1c1917', muted: '#6b7280', line: '#e7e2d3',
      headerBg: '#14532d', headerText: '#ffffff', headerMuted: '#bbf7d0', accent: '#16a34a', accentText: '#ffffff',
      accentSoft: '#dcfce7', chipBg: '#dcfce7', chipText: '#166534', price: '#15803d', badgeBg: '#f97316',
      badgeText: '#ffffff', radius: '14px',
    },
  },
  {
    id: 'spice-shelf',
    name: 'Spice Shelf',
    description: 'Saffron and maroon warmth for spices, dry fruits and packaged foods.',
    segment: 'Grocery & Kirana',
    group: 'Grocery & Food',
    style: 'grid',
    vars: {
      page: '#fff7ed', surface: '#ffffff', soft: '#ffedd5', text: '#431407', muted: '#9a6b4a', line: '#fed7aa',
      headerBg: '#7c2d12', headerText: '#fff7ed', headerMuted: '#fed7aa', accent: '#ea580c', accentText: '#ffffff',
      accentSoft: '#ffedd5', chipBg: '#ffedd5', chipText: '#9a3412', price: '#c2410c', badgeBg: '#b91c1c',
      badgeText: '#ffffff', radius: '12px',
    },
  },
  {
    id: 'restaurant-tandoor',
    name: 'Tandoor House',
    description: 'Charcoal and chilli red — appetising for restaurants, tiffins and caterers.',
    segment: 'Food & Restaurant',
    group: 'Grocery & Food',
    style: 'magazine',
    vars: {
      page: '#fef2f2', surface: '#ffffff', soft: '#fee2e2', text: '#1c1917', muted: '#78716c', line: '#fecaca',
      headerBg: '#1c1917', headerText: '#fef2f2', headerMuted: '#fca5a5', accent: '#dc2626', accentText: '#ffffff',
      accentSoft: '#fee2e2', chipBg: '#fee2e2', chipText: '#991b1b', price: '#b91c1c', badgeBg: '#ea580c',
      badgeText: '#ffffff', radius: '18px',
    },
  },
  {
    id: 'cafe-crema',
    name: 'Cafe Crema',
    description: 'Espresso brown and buttery cream for cafes, bakeries and confectioneries.',
    segment: 'Cafe & Bakery',
    group: 'Grocery & Food',
    style: 'magazine',
    vars: {
      page: '#fefce8', surface: '#fffdf5', soft: '#f5efe6', text: '#292524', muted: '#78716c', line: '#e7dccb',
      headerBg: '#44403c', headerText: '#fffbeb', headerMuted: '#d6d3d1', accent: '#b45309', accentText: '#ffffff',
      accentSoft: '#fef3c7', chipBg: '#f5efe6', chipText: '#78350f', price: '#92400e', badgeBg: '#0f766e',
      badgeText: '#ffffff', radius: '20px',
    },
  },
  {
    id: 'mithai-shop',
    name: 'Mithai Shop',
    description: 'Festive pink and marigold for sweet shops and gift hampers.',
    segment: 'Cafe & Bakery',
    group: 'Grocery & Food',
    style: 'grid',
    vars: {
      page: '#fff1f2', surface: '#ffffff', soft: '#ffe4e6', text: '#4c0519', muted: '#9f6b78', line: '#fecdd3',
      headerBg: '#9d174d', headerText: '#fff1f2', headerMuted: '#fbcfe8', accent: '#f59e0b', accentText: '#422006',
      accentSoft: '#fef3c7', chipBg: '#ffe4e6', chipText: '#9f1239', price: '#be123c', badgeBg: '#f97316',
      badgeText: '#ffffff', radius: '22px',
    },
  },
  {
    id: 'tech-circuit',
    name: 'Tech Circuit',
    description: 'Deep navy with electric cyan — sharp and trustworthy for electronics.',
    segment: 'Electronics & Mobile',
    group: 'Electronics & Tech',
    style: 'grid',
    vars: {
      page: '#f1f5f9', surface: '#ffffff', soft: '#e0f2fe', text: '#0f172a', muted: '#64748b', line: '#cbd5e1',
      headerBg: '#0f172a', headerText: '#f8fafc', headerMuted: '#94a3b8', accent: '#06b6d4', accentText: '#062a33',
      accentSoft: '#cffafe', chipBg: '#e0f2fe', chipText: '#075985', price: '#0369a1', badgeBg: '#f43f5e',
      badgeText: '#ffffff', radius: '12px',
    },
  },
  {
    id: 'gadget-neon',
    name: 'Gadget Neon',
    description: 'Dark mode with violet neon highlights for mobiles and accessories.',
    segment: 'Electronics & Mobile',
    group: 'Electronics & Tech',
    style: 'grid',
    dark: true,
    vars: {
      page: '#0b1020', surface: '#151b2e', soft: '#1e2740', text: '#e2e8f0', muted: '#94a3b8', line: '#2a3552',
      headerBg: '#0b1020', headerText: '#f8fafc', headerMuted: '#a5b4fc', accent: '#a855f7', accentText: '#ffffff',
      accentSoft: '#2e1065', chipBg: '#2e1065', chipText: '#e9d5ff', price: '#facc15', badgeBg: '#ec4899',
      badgeText: '#ffffff', radius: '14px',
    },
  },
  {
    id: 'software-slate',
    name: 'Software Slate',
    description: 'Clean indigo SaaS look for software licences, POS and IT services.',
    segment: 'IT & Software',
    group: 'Electronics & Tech',
    style: 'grid',
    vars: {
      page: '#eef2ff', surface: '#ffffff', soft: '#e0e7ff', text: '#1e1b4b', muted: '#6366f1', line: '#c7d2fe',
      headerBg: '#312e81', headerText: '#ffffff', headerMuted: '#c7d2fe', accent: '#4f46e5', accentText: '#ffffff',
      accentSoft: '#e0e7ff', chipBg: '#e0e7ff', chipText: '#3730a3', price: '#4338ca', badgeBg: '#f59e0b',
      badgeText: '#1f1300', radius: '14px',
    },
  },
  {
    id: 'pharmacy-care',
    name: 'Pharmacy Care',
    description: 'Calm teal and clean white for pharmacies and medical stores.',
    segment: 'Pharmacy & Health',
    group: 'Health & Pharmacy',
    style: 'grid',
    vars: {
      page: '#f0fdfa', surface: '#ffffff', soft: '#ccfbf1', text: '#134e4a', muted: '#5f8a86', line: '#99f6e4',
      headerBg: '#0f766e', headerText: '#ffffff', headerMuted: '#99f6e4', accent: '#14b8a6', accentText: '#ffffff',
      accentSoft: '#ccfbf1', chipBg: '#ccfbf1', chipText: '#115e59', price: '#0f766e', badgeBg: '#ef4444',
      badgeText: '#ffffff', radius: '14px',
    },
  },
  {
    id: 'wellness-leaf',
    name: 'Wellness Leaf',
    description: 'Sage and lime for ayurvedic products, nutrition and wellness.',
    segment: 'Health & Wellness',
    group: 'Health & Pharmacy',
    style: 'grid',
    vars: {
      page: '#f7fee7', surface: '#ffffff', soft: '#ecfccb', text: '#1a2e05', muted: '#65784a', line: '#d9f99d',
      headerBg: '#3f6212', headerText: '#f7fee7', headerMuted: '#d9f99d', accent: '#65a30d', accentText: '#ffffff',
      accentSoft: '#ecfccb', chipBg: '#ecfccb', chipText: '#365314', price: '#3f6212', badgeBg: '#0d9488',
      badgeText: '#ffffff', radius: '18px',
    },
  },
  {
    id: 'boutique-rose',
    name: 'Boutique Rose',
    description: 'Soft blush and berry tones for boutiques, sarees and fashion retail.',
    segment: 'Fashion & Boutique',
    group: 'Fashion & Beauty',
    style: 'magazine',
    vars: {
      page: '#fdf2f8', surface: '#ffffff', soft: '#fce7f3', text: '#500724', muted: '#9d6b85', line: '#fbcfe8',
      headerBg: '#831843', headerText: '#fff1f2', headerMuted: '#fbcfe8', accent: '#db2777', accentText: '#ffffff',
      accentSoft: '#fce7f3', chipBg: '#fce7f3', chipText: '#9d174d', price: '#be185d', badgeBg: '#f59e0b',
      badgeText: '#1f1300', radius: '20px',
    },
  },
  {
    id: 'fashion-mono',
    name: 'Fashion Mono',
    description: 'High-contrast black and white editorial layout for apparel brands.',
    segment: 'Fashion & Boutique',
    group: 'Fashion & Beauty',
    style: 'magazine',
    vars: {
      page: '#fafafa', surface: '#ffffff', soft: '#f4f4f5', text: '#09090b', muted: '#71717a', line: '#e4e4e7',
      headerBg: '#09090b', headerText: '#fafafa', headerMuted: '#a1a1aa', accent: '#18181b', accentText: '#ffffff',
      accentSoft: '#f4f4f5', chipBg: '#f4f4f5', chipText: '#18181b', price: '#09090b', badgeBg: '#dc2626',
      badgeText: '#ffffff', radius: '2px',
    },
  },
  {
    id: 'ethnic-royal',
    name: 'Ethnic Royal',
    description: 'Royal purple and antique gold for ethnic wear and handlooms.',
    segment: 'Fashion & Boutique',
    group: 'Fashion & Beauty',
    style: 'magazine',
    vars: {
      page: '#faf5ff', surface: '#ffffff', soft: '#f3e8ff', text: '#3b0764', muted: '#7e6a94', line: '#e9d5ff',
      headerBg: '#3b0764', headerText: '#fef3c7', headerMuted: '#d8b4fe', accent: '#d97706', accentText: '#ffffff',
      accentSoft: '#fef3c7', chipBg: '#f3e8ff', chipText: '#6b21a8', price: '#b45309', badgeBg: '#9333ea',
      badgeText: '#ffffff', radius: '10px',
    },
  },
  {
    id: 'salon-glow',
    name: 'Salon Glow',
    description: 'Plum and peach for salons, cosmetics and skincare studios.',
    segment: 'Beauty & Salon',
    group: 'Fashion & Beauty',
    style: 'grid',
    vars: {
      page: '#fff7fb', surface: '#ffffff', soft: '#fae8ff', text: '#4a044e', muted: '#97688f', line: '#f5d0fe',
      headerBg: '#701a75', headerText: '#ffffff', headerMuted: '#f5d0fe', accent: '#ec4899', accentText: '#ffffff',
      accentSoft: '#fce7f3', chipBg: '#fae8ff', chipText: '#86198f', price: '#be185d', badgeBg: '#f97316',
      badgeText: '#ffffff', radius: '22px',
    },
  },
  {
    id: 'hardware-steel',
    name: 'Hardware Steel',
    description: 'Industrial slate with safety-orange highlights for hardware stores.',
    segment: 'Hardware & Building',
    group: 'Hardware & Industrial',
    style: 'list',
    vars: {
      page: '#f1f5f9', surface: '#ffffff', soft: '#e2e8f0', text: '#0f172a', muted: '#64748b', line: '#cbd5e1',
      headerBg: '#334155', headerText: '#f8fafc', headerMuted: '#cbd5e1', accent: '#f97316', accentText: '#ffffff',
      accentSoft: '#ffedd5', chipBg: '#e2e8f0', chipText: '#334155', price: '#c2410c', badgeBg: '#0f172a',
      badgeText: '#ffffff', radius: '8px',
    },
  },
  {
    id: 'buildmax',
    name: 'BuildMax',
    description: 'Bold black and hazard-yellow for cement, pipes and building material.',
    segment: 'Hardware & Building',
    group: 'Hardware & Industrial',
    style: 'list',
    vars: {
      page: '#fafaf9', surface: '#ffffff', soft: '#fef9c3', text: '#18181b', muted: '#71717a', line: '#e4e4e7',
      headerBg: '#18181b', headerText: '#fef08a', headerMuted: '#d4d4d8', accent: '#eab308', accentText: '#1c1917',
      accentSoft: '#fef9c3', chipBg: '#fef9c3', chipText: '#713f12', price: '#a16207', badgeBg: '#dc2626',
      badgeText: '#ffffff', radius: '6px',
    },
  },
  {
    id: 'wholesale-bulk',
    name: 'Wholesale Bulk',
    description: 'Dense list layout with deep ocean blue for wholesalers and distributors.',
    segment: 'Wholesale & B2B',
    group: 'Wholesale & B2B',
    style: 'list',
    vars: {
      page: '#f0f9ff', surface: '#ffffff', soft: '#e0f2fe', text: '#082f49', muted: '#5b7f96', line: '#bae6fd',
      headerBg: '#0c4a6e', headerText: '#ffffff', headerMuted: '#bae6fd', accent: '#0ea5e9', accentText: '#ffffff',
      accentSoft: '#e0f2fe', chipBg: '#e0f2fe', chipText: '#075985', price: '#0369a1', badgeBg: '#f97316',
      badgeText: '#ffffff', radius: '8px',
    },
  },
  {
    id: 'jewellery-aura',
    name: 'Jewellery Aura',
    description: 'Black and gold luxury with fine borders for jewellers.',
    segment: 'Jewellery',
    group: 'Luxury & Lifestyle',
    style: 'magazine',
    vars: {
      page: '#fffbeb', surface: '#ffffff', soft: '#fef3c7', text: '#292524', muted: '#8a7a5c', line: '#f3e2b3',
      headerBg: '#1c1917', headerText: '#fde68a', headerMuted: '#d6c7a1', accent: '#d4af37', accentText: '#1c1917',
      accentSoft: '#fef3c7', chipBg: '#fef3c7', chipText: '#78350f', price: '#a16207', badgeBg: '#b91c1c',
      badgeText: '#ffffff', radius: '6px',
    },
  },
  {
    id: 'furniture-oak',
    name: 'Furniture Oak',
    description: 'Warm wood tones and forest green for furniture and home decor.',
    segment: 'Furniture & Home',
    group: 'Luxury & Lifestyle',
    style: 'magazine',
    vars: {
      page: '#fefce8', surface: '#fffdf7', soft: '#f5ebd9', text: '#292524', muted: '#8a7359', line: '#e7d8bf',
      headerBg: '#422006', headerText: '#fef3c7', headerMuted: '#e7c891', accent: '#a16207', accentText: '#ffffff',
      accentSoft: '#f5ebd9', chipBg: '#f5ebd9', chipText: '#713f12', price: '#854d0e', badgeBg: '#166534',
      badgeText: '#ffffff', radius: '14px',
    },
  },
  {
    id: 'education-ink',
    name: 'Education Ink',
    description: 'Royal blue and crisp white for coaching centres and book stores.',
    segment: 'Education & Coaching',
    group: 'Services & Education',
    style: 'grid',
    vars: {
      page: '#eff6ff', surface: '#ffffff', soft: '#dbeafe', text: '#172554', muted: '#64748b', line: '#bfdbfe',
      headerBg: '#1e3a8a', headerText: '#ffffff', headerMuted: '#bfdbfe', accent: '#2563eb', accentText: '#ffffff',
      accentSoft: '#dbeafe', chipBg: '#dbeafe', chipText: '#1e40af', price: '#1d4ed8', badgeBg: '#f59e0b',
      badgeText: '#1f1300', radius: '12px',
    },
  },
  {
    id: 'automobile-garage',
    name: 'Auto Garage',
    description: 'Gunmetal and racing red for auto parts and accessories.',
    segment: 'Automobile',
    group: 'Hardware & Industrial',
    style: 'list',
    vars: {
      page: '#f4f4f5', surface: '#ffffff', soft: '#e4e4e7', text: '#18181b', muted: '#71717a', line: '#d4d4d8',
      headerBg: '#18181b', headerText: '#ffffff', headerMuted: '#a1a1aa', accent: '#ef4444', accentText: '#ffffff',
      accentSoft: '#fee2e2', chipBg: '#e4e4e7', chipText: '#27272a', price: '#b91c1c', badgeBg: '#f97316',
      badgeText: '#ffffff', radius: '8px',
    },
  },
  {
    id: 'agri-harvest',
    name: 'Agri Harvest',
    description: 'Field green and wheat gold for seeds, fertilisers and farm equipment.',
    segment: 'Agriculture',
    group: 'Services & Education',
    style: 'grid',
    vars: {
      page: '#fefce8', surface: '#ffffff', soft: '#ecfccb', text: '#1a2e05', muted: '#6b7f4a', line: '#d9f99d',
      headerBg: '#365314', headerText: '#fefce8', headerMuted: '#d9f99d', accent: '#ca8a04', accentText: '#1a2e05',
      accentSoft: '#fef9c3', chipBg: '#ecfccb', chipText: '#3f6212', price: '#4d7c0f', badgeBg: '#b45309',
      badgeText: '#ffffff', radius: '12px',
    },
  },
  {
    id: 'services-pro',
    name: 'Services Pro',
    description: 'Sky blue and slate for repair services, AMC and professional services.',
    segment: 'Services & Repairs',
    group: 'Services & Education',
    style: 'grid',
    vars: {
      page: '#f0f9ff', surface: '#ffffff', soft: '#e0f2fe', text: '#0f172a', muted: '#64748b', line: '#bae6fd',
      headerBg: '#075985', headerText: '#ffffff', headerMuted: '#bae6fd', accent: '#0ea5e9', accentText: '#ffffff',
      accentSoft: '#e0f2fe', chipBg: '#e0f2fe', chipText: '#075985', price: '#0369a1', badgeBg: '#4f46e5',
      badgeText: '#ffffff', radius: '14px',
    },
  },
  {
    id: 'gift-celebration',
    name: 'Gift Celebration',
    description: 'Coral and teal for gift shops, stationery and party supplies.',
    segment: 'Gift & Stationery',
    group: 'Luxury & Lifestyle',
    style: 'grid',
    vars: {
      page: '#fff7ed', surface: '#ffffff', soft: '#ccfbf1', text: '#134e4a', muted: '#6b7f7c', line: '#99f6e4',
      headerBg: '#115e59', headerText: '#ffffff', headerMuted: '#99f6e4', accent: '#fb7185', accentText: '#ffffff',
      accentSoft: '#ffe4e6', chipBg: '#ccfbf1', chipText: '#115e59', price: '#e11d48', badgeBg: '#f97316',
      badgeText: '#ffffff', radius: '20px',
    },
  },
  {
    id: 'pet-paw',
    name: 'Pet Paw',
    description: 'Playful orange and teal for pet supplies and pet care.',
    segment: 'Pet Supplies',
    group: 'Luxury & Lifestyle',
    style: 'grid',
    vars: {
      page: '#fffbeb', surface: '#ffffff', soft: '#ccfbf1', text: '#1c1917', muted: '#78716c', line: '#99f6e4',
      headerBg: '#0f766e', headerText: '#ffffff', headerMuted: '#99f6e4', accent: '#f97316', accentText: '#ffffff',
      accentSoft: '#ffedd5', chipBg: '#ccfbf1', chipText: '#115e59', price: '#c2410c', badgeBg: '#0ea5e9',
      badgeText: '#ffffff', radius: '24px',
    },
  },
  {
    id: 'sports-energy',
    name: 'Sports Energy',
    description: 'Black and lime energy for sports gear and fitness equipment.',
    segment: 'Sports & Fitness',
    group: 'Luxury & Lifestyle',
    style: 'grid',
    dark: true,
    vars: {
      page: '#09090b', surface: '#18181b', soft: '#27272a', text: '#fafafa', muted: '#a1a1aa', line: '#3f3f46',
      headerBg: '#09090b', headerText: '#fafafa', headerMuted: '#bef264', accent: '#84cc16', accentText: '#142000',
      accentSoft: '#365314', chipBg: '#27272a', chipText: '#d9f99d', price: '#bef264', badgeBg: '#f43f5e',
      badgeText: '#ffffff', radius: '10px',
    },
  },
  {
    id: 'luxury-noir',
    name: 'Luxury Noir',
    description: 'Midnight black with champagne gold for premium and luxury catalogs.',
    segment: 'Luxury & General',
    group: 'Luxury & Lifestyle',
    style: 'magazine',
    dark: true,
    vars: {
      page: '#0c0a09', surface: '#1c1917', soft: '#292524', text: '#f5f5f4', muted: '#a8a29e', line: '#44403c',
      headerBg: '#0c0a09', headerText: '#fde68a', headerMuted: '#d6c7a1', accent: '#d4af37', accentText: '#1c1917',
      accentSoft: '#3b2f13', chipBg: '#292524', chipText: '#fde68a', price: '#fbbf24', badgeBg: '#b91c1c',
      badgeText: '#ffffff', radius: '4px',
    },
  },
];

export const DEFAULT_CATALOG_THEME_ID = 'classic-bazaar';

const THEME_MAP = new Map(CATALOG_THEMES.map((theme) => [theme.id, theme] as const));

export function getCatalogTheme(id: string | null | undefined): CatalogTheme {
  const key = String(id || '').trim().toLowerCase();
  return THEME_MAP.get(key) || THEME_MAP.get(DEFAULT_CATALOG_THEME_ID)!;
}

export function isKnownCatalogTheme(id: string | null | undefined): boolean {
  return THEME_MAP.has(String(id || '').trim().toLowerCase());
}

/** Theme ids grouped for the picker (stable picker order). */
export const CATALOG_THEME_GROUPS: Array<{ name: string; themes: CatalogTheme[] }> = (() => {
  const order = ['Classic', 'Grocery & Food', 'Electronics & Tech', 'Health & Pharmacy', 'Fashion & Beauty', 'Hardware & Industrial', 'Wholesale & B2B', 'Luxury & Lifestyle', 'Services & Education'];
  const groups: Array<{ name: string; themes: CatalogTheme[] }> = [];
  for (const name of order) {
    const themes = CATALOG_THEMES.filter((theme) => theme.group === name);
    if (themes.length) groups.push({ name, themes });
  }
  return groups;
})();

/** Business segments → recommended catalog theme (design tuned for that trade). */
export const CATALOG_SEGMENT_PRESETS: Array<{ segment: string; themeId: string; note: string }> = [
  { segment: 'Grocery & Kirana', themeId: 'fresh-mandi', note: 'Green on cream, product-first grid.' },
  { segment: 'Electronics & Mobile', themeId: 'tech-circuit', note: 'Navy and cyan, spec-friendly cards.' },
  { segment: 'IT & Software', themeId: 'software-slate', note: 'Clean indigo SaaS look for licences.' },
  { segment: 'Pharmacy & Health', themeId: 'pharmacy-care', note: 'Calm teal for trust and clarity.' },
  { segment: 'Food & Restaurant', themeId: 'restaurant-tandoor', note: 'Appetising charcoal and red.' },
  { segment: 'Cafe & Bakery', themeId: 'cafe-crema', note: 'Coffee brown with soft cream.' },
  { segment: 'Fashion & Boutique', themeId: 'boutique-rose', note: 'Blush magazine layout for apparel.' },
  { segment: 'Beauty & Salon', themeId: 'salon-glow', note: 'Plum and peach glow.' },
  { segment: 'Hardware & Building', themeId: 'hardware-steel', note: 'Industrial slate with safety orange.' },
  { segment: 'Wholesale & B2B', themeId: 'wholesale-bulk', note: 'Dense list layout for bulk buyers.' },
  { segment: 'Jewellery', themeId: 'jewellery-aura', note: 'Black and gold luxury.' },
  { segment: 'Furniture & Home', themeId: 'furniture-oak', note: 'Warm wood and forest green.' },
  { segment: 'Education & Coaching', themeId: 'education-ink', note: 'Royal blue, easy to read.' },
  { segment: 'Automobile', themeId: 'automobile-garage', note: 'Gunmetal and racing red.' },
  { segment: 'Agriculture', themeId: 'agri-harvest', note: 'Field green and wheat gold.' },
  { segment: 'Services & Repairs', themeId: 'services-pro', note: 'Sky blue professional grid.' },
  { segment: 'Gift & Stationery', themeId: 'gift-celebration', note: 'Coral and teal, cheerful cards.' },
  { segment: 'Pet Supplies', themeId: 'pet-paw', note: 'Playful orange and teal.' },
  { segment: 'Sports & Fitness', themeId: 'sports-energy', note: 'Dark with lime energy.' },
  { segment: 'Luxury & General', themeId: 'luxury-noir', note: 'Midnight and champagne gold.' },
  { segment: 'Retail & General', themeId: 'classic-bazaar', note: 'Indigo and amber all-rounder.' },
];

/** Suggest a catalog theme for a free-text business type/segment. */
export function recommendCatalogTheme(segmentText: string | null | undefined): CatalogTheme {
  const text = String(segmentText || '').toLowerCase();
  if (text) {
    const direct = CATALOG_SEGMENT_PRESETS.find((p) => text.includes(p.segment.toLowerCase()) || p.segment.toLowerCase().includes(text));
    if (direct) return getCatalogTheme(direct.themeId);
    const keywords: Array<[RegExp, string]> = [
      [/grocery|kirana|supermarket|general store|provision|grain|daily/, 'fresh-mandi'],
      [/spice|masala|dry fruit|food product|snack|namkeen/, 'spice-shelf'],
      [/restaurant|hotel|caterer|tiffin|dhaba|cloud kitchen/, 'restaurant-tandoor'],
      [/cafe|bakery|bake|sweet|mithai|confection|chocolate|cake/, 'cafe-crema'],
      [/electronic|mobile|computer|laptop|appliance|gadget|accessor/, 'tech-circuit'],
      [/software|it |information tech|pos|erp|billing|saas|digital/, 'software-slate'],
      [/pharma|medical|medicine|chemist|clinic|hospital|drug/, 'pharmacy-care'],
      [/wellness|ayurved|nutrition|supplement|organic|herbal/, 'wellness-leaf'],
      [/fashion|boutique|apparel|clothing|garment|saree|textile|footwear/, 'boutique-rose'],
      [/beauty|salon|cosmetic|skincare|makeup|spa|parlour/, 'salon-glow'],
      [/hardware|paint|sanitary|plumb|electric|tool|building|cement|steel|tile/, 'hardware-steel'],
      [/wholesale|distribut|dealer|b2b|bulk|trad/, 'wholesale-bulk'],
      [/jewel|gold|silver|diamond|ornament/, 'jewellery-aura'],
      [/furniture|home decor|interior|mattress|sofa/, 'furniture-oak'],
      [/education|coaching|school|college|book|stationery|gift|toy|art/, 'education-ink'],
      [/auto|car|bike|vehicle|spare|garage|tyre/, 'automobile-garage'],
      [/agri|farm|seed|fertilizer|pesticide|tractor|nursery/, 'agri-harvest'],
      [/service|repair|amc|consult|agency|studio/, 'services-pro'],
      [/pet|animal|veterinary/, 'pet-paw'],
      [/sport|fitness|gym|cycle|cricket|gym equipment/, 'sports-energy'],
      [/luxury|premium|watch|perfume/, 'luxury-noir'],
    ];
    for (const [pattern, id] of keywords) {
      if (pattern.test(text)) return getCatalogTheme(id);
    }
  }
  return getCatalogTheme(DEFAULT_CATALOG_THEME_ID);
}

/** CSS custom properties consumed by the catalog storefront pages and previews. */
export function catalogThemeCssVars(theme: CatalogTheme | string | null | undefined): Record<string, string> {
  const t = typeof theme === 'string' || !theme ? getCatalogTheme(theme as string) : theme;
  const v = t.vars;
  return {
    '--cat-bg': v.page,
    '--cat-surface': v.surface,
    '--cat-soft': v.soft,
    '--cat-text': v.text,
    '--cat-muted': v.muted,
    '--cat-line': v.line,
    '--cat-header-bg': v.headerBg,
    '--cat-header-text': v.headerText,
    '--cat-header-muted': v.headerMuted,
    '--cat-accent': v.accent,
    '--cat-accent-text': v.accentText,
    '--cat-accent-soft': v.accentSoft,
    '--cat-chip-bg': v.chipBg,
    '--cat-chip-text': v.chipText,
    '--cat-price': v.price,
    '--cat-badge-bg': v.badgeBg,
    '--cat-badge-text': v.badgeText,
    '--cat-radius': v.radius,
  };
}
