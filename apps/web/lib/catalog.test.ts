import { beforeEach, describe, expect, it } from 'vitest';
import {
  EMPTY_CATALOG_FILTER,
  addToCart,
  cartQuantity,
  clearCart,
  filterCatalogProducts,
  formatRate,
  parseRate,
  readCart,
  removeFromCart,
  resolveCart,
  setCartQuantity,
  type CatalogProduct,
} from './catalog';
import {
  CATALOG_SEGMENT_PRESETS,
  CATALOG_THEMES,
  DEFAULT_CATALOG_THEME_ID,
  catalogThemeCssVars,
  getCatalogTheme,
  isKnownCatalogTheme,
  recommendCatalogTheme,
} from './catalog-themes';

function product(overrides: Partial<CatalogProduct> & { id: string; name: string }): CatalogProduct {
  return {
    index: Number(overrides.id),
    company: '',
    category: '',
    details: '',
    price: '',
    mrp: '',
    rate: null,
    mrpValue: null,
    photos: [],
    photoUrl: '',
    productUrl: '',
    ...overrides,
  };
}

const PRODUCTS: CatalogProduct[] = [
  product({ id: '0', name: 'MargERP 9+', company: 'Marg ERP Ltd.', category: 'Accounting software', price: '16,000', rate: 16000, mrpValue: 20000 }),
  product({ id: '1', name: 'Shree Masala 500g', company: 'Shree Foods', category: 'Grocery', price: '₹240', rate: 240, mrpValue: 300 }),
  product({ id: '2', name: 'Paracetamol 650', company: 'Cipla', category: 'Pharmacy', price: '85.50', rate: 85.5, mrpValue: null }),
  product({ id: '3', name: 'Basmati Rice 5kg', company: 'India Gate', category: 'Grocery', price: '650', rate: 650, mrpValue: null }),
  product({ id: '4', name: 'Custom Billing Setup', company: '', category: 'Services', price: 'On request', rate: null, mrpValue: null }),
];

describe('catalog price helpers', () => {
  it('parses rates from free-text price labels', () => {
    expect(parseRate('₹11,250.00')).toBe(11250);
    expect(parseRate('1200/-')).toBe(1200);
    expect(parseRate('Rs. 999')).toBe(999);
    expect(parseRate('On request')).toBeNull();
    expect(parseRate('')).toBeNull();
    expect(parseRate(-50)).toBeNull();
  });

  it('formats rates as Indian rupees', () => {
    expect(formatRate(16000)).toContain('16,000');
    expect(formatRate(85.5)).toContain('85.50');
    expect(formatRate(null)).toBe('');
  });
});

describe('filterCatalogProducts', () => {
  it('returns all products with the empty filter', () => {
    expect(filterCatalogProducts(PRODUCTS, { ...EMPTY_CATALOG_FILTER })).toHaveLength(5);
  });

  it('searches by product name, company and category', () => {
    const byName = filterCatalogProducts(PRODUCTS, { ...EMPTY_CATALOG_FILTER, q: 'paracetamol' });
    expect(byName.map((p) => p.id)).toEqual(['2']);

    const byCompany = filterCatalogProducts(PRODUCTS, { ...EMPTY_CATALOG_FILTER, q: 'marg erp' });
    expect(byCompany.map((p) => p.id)).toEqual(['0']);

    const byCategory = filterCatalogProducts(PRODUCTS, { ...EMPTY_CATALOG_FILTER, category: 'grocery' });
    expect(byCategory.map((p) => p.id).sort()).toEqual(['1', '3']);
  });

  it('filters by company exactly (case-insensitive)', () => {
    const res = filterCatalogProducts(PRODUCTS, { ...EMPTY_CATALOG_FILTER, company: 'SHREE FOODS' });
    expect(res.map((p) => p.id)).toEqual(['1']);
  });

  it('filters by min and max rate and excludes unpriced items', () => {
    const res = filterCatalogProducts(PRODUCTS, { ...EMPTY_CATALOG_FILTER, minRate: '200', maxRate: '700' });
    expect(res.map((p) => p.id).sort()).toEqual(['1', '3']);
  });

  it('searches by rate text', () => {
    const res = filterCatalogProducts(PRODUCTS, { ...EMPTY_CATALOG_FILTER, q: '16000' });
    expect(res.map((p) => p.id)).toEqual(['0']);
  });

  it('sorts by rate and company', () => {
    const desc = filterCatalogProducts(PRODUCTS, { ...EMPTY_CATALOG_FILTER, sort: 'rate-desc' });
    expect(desc[0].id).toBe('0');
    expect(desc[desc.length - 1].id).toBe('4');

    const company = filterCatalogProducts(PRODUCTS, { ...EMPTY_CATALOG_FILTER, sort: 'company' });
    expect(company.map((p) => p.company)).toEqual(['', 'Cipla', 'India Gate', 'Marg ERP Ltd.', 'Shree Foods']);
  });
});

describe('catalog cart', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('adds products, merges quantities and persists per slug', () => {
    addToCart('acme', '0', 1);
    addToCart('acme', '0', 2);
    addToCart('acme', '1', 1);
    addToCart('other-business', '3', 5);
    expect(readCart('acme')).toEqual([
      { productId: '0', quantity: 3 },
      { productId: '1', quantity: 1 },
    ]);
    expect(cartQuantity(readCart('acme'))).toBe(4);
    expect(readCart('other-business')).toEqual([{ productId: '3', quantity: 5 }]);
  });

  it('updates quantity, removes at zero and clears the cart', () => {
    addToCart('acme', '0', 2);
    addToCart('acme', '1', 1);
    setCartQuantity('acme', '0', 5);
    expect(readCart('acme')[0]).toEqual({ productId: '0', quantity: 5 });
    setCartQuantity('acme', '1', 0);
    expect(readCart('acme')).toEqual([{ productId: '0', quantity: 5 }]);
    addToCart('acme', '2', 1);
    removeFromCart('acme', '0');
    expect(readCart('acme')).toEqual([{ productId: '2', quantity: 1 }]);
    clearCart('acme');
    expect(readCart('acme')).toEqual([]);
  });

  it('ignores corrupt storage and drops removed products from resolved lines', () => {
    window.localStorage.setItem('riteshe-catalog-cart:acme', '{not valid json');
    expect(readCart('acme')).toEqual([]);

    addToCart('acme', '0', 2);
    addToCart('acme', '99', 1);
    const resolved = resolveCart(readCart('acme'), PRODUCTS);
    expect(resolved).toHaveLength(1);
    expect(resolved[0].product.id).toBe('0');
    expect(resolved[0].quantity).toBe(2);
    expect(resolved[0].lineTotal).toBe(32000);
  });

  it('computes line totals only for priced products', () => {
    addToCart('acme', '2', 3);
    addToCart('acme', '4', 1);
    const resolved = resolveCart(readCart('acme'), PRODUCTS);
    const priced = resolved.find((r) => r.product.id === '2');
    const unpriced = resolved.find((r) => r.product.id === '4');
    expect(priced?.lineTotal).toBe(256.5);
    expect(unpriced?.lineTotal).toBeNull();
  });
});

describe('catalog themes', () => {
  it('ships at least 28 unique designs covering multiple groups and styles', () => {
    expect(CATALOG_THEMES.length).toBeGreaterThanOrEqual(28);
    const ids = new Set(CATALOG_THEMES.map((t) => t.id));
    expect(ids.size).toBe(CATALOG_THEMES.length);
    expect(new Set(CATALOG_THEMES.map((t) => t.group)).size).toBeGreaterThanOrEqual(8);
    expect(new Set(CATALOG_THEMES.map((t) => t.style)).size).toBeGreaterThanOrEqual(3);
  });

  it('falls back to the default theme for unknown ids', () => {
    expect(isKnownCatalogTheme('classic-bazaar')).toBe(true);
    expect(isKnownCatalogTheme('does-not-exist')).toBe(false);
    expect(getCatalogTheme('does-not-exist').id).toBe(DEFAULT_CATALOG_THEME_ID);
    expect(getCatalogTheme('').id).toBe(DEFAULT_CATALOG_THEME_ID);
  });

  it('maps every segment preset to a known, distinct-in-group theme', () => {
    expect(CATALOG_SEGMENT_PRESETS.length).toBeGreaterThanOrEqual(20);
    for (const preset of CATALOG_SEGMENT_PRESETS) {
      expect(isKnownCatalogTheme(preset.themeId)).toBe(true);
      expect(getCatalogTheme(preset.themeId).segment).toBe(preset.segment);
    }
  });

  it('recommends a segment design from free-text business type', () => {
    expect(recommendCatalogTheme('Marg ERP software and GST billing').id).toBe('software-slate');
    expect(recommendCatalogTheme('Retail pharmacy and medical store').id).toBe('pharmacy-care');
    expect(recommendCatalogTheme('Kirana general store and grocery').id).toBe('fresh-mandi');
    expect(recommendCatalogTheme('Fashion boutique for sarees').id).toBe('boutique-rose');
    expect(recommendCatalogTheme('Unknown unrelated text').id).toBe(DEFAULT_CATALOG_THEME_ID);
    expect(recommendCatalogTheme('').id).toBe(DEFAULT_CATALOG_THEME_ID);
  });

  it('exposes CSS variables for every theme', () => {
    for (const theme of CATALOG_THEMES) {
      const vars = catalogThemeCssVars(theme);
      for (const key of ['--cat-bg', '--cat-surface', '--cat-text', '--cat-accent', '--cat-accent-text', '--cat-header-bg', '--cat-price', '--cat-radius']) {
        expect(vars[key]).toBeTruthy();
      }
    }
  });
});
