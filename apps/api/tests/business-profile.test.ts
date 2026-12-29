import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { dbMock } = vi.hoisted(() => {
  const dbMock: any = {
    businessProfile: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    businessAsset: { create: vi.fn(), findUnique: vi.fn(), delete: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  return { dbMock };
});

vi.mock('../src/lib/db', () => ({ db: dbMock }));

import { env } from '../src/config';
import businessProfileRouter from '../src/modules/settings/business-profile';

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const UPDATED_AT = new Date('2026-12-27T10:00:00.000Z');

function tokenFor(role: 'OWNER' | 'ADMIN' | 'MARKETER' | 'VIEWER', userId = 'user-1') {
  return jwt.sign(
    { userId, email: `${userId}@riteshenterprises.in`, role },
    env.JWT_SECRET as jwt.Secret,
    { expiresIn: '5m' }
  );
}

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use('/api', businessProfileRouter);

const FULL_PAYLOAD = {
  businessName: 'Shree Traders',
  businessType: 'FMCG distribution',
  businessCategory: 'FMCG distributor & wholesaler',
  address: '12 MG Road, Indore, MP 452001',
  mobile: '+91 98765 43210',
  email: 'sales@shreetraders.in',
  website: 'https://shreetraders.in',
  brandVoice: 'friendly, trustworthy',
  ctaText: 'Call now for dealership enquiry',
  ctaPhone: '+91 98765 43210',
  ctaWebsite: 'https://shreetraders.in/contact',
  logoUrl: 'https://api.example/api/settings/business-profile/assets/logo-1',
  profilePhotoUrl: 'https://api.example/api/settings/business-profile/assets/photo-1',
  about: 'Leading FMCG distributor in Indore since 2005.',
  businessSegments: ['fmcg', 'medical'],
  topics: ['GST billing', 'Expiry tracking'],
  faqs: [{ question: 'Do you deliver in Indore?', answer: 'Yes, same-day delivery in Indore city.' }],
  items: [
    { name: 'Shree Masala 500g', details: 'Premium masala pack', price: '₹120', photoUrl: 'https://cdn.example/masala.jpg' },
  ],
  photos: ['https://cdn.example/shop.jpg'],
};

function makeRow(overrides: Record<string, any> = {}) {
  return {
    id: 'bp-1',
    businessName: 'Shree Traders',
    businessType: 'FMCG distribution',
    businessCategory: 'FMCG distributor & wholesaler',
    location: '12 MG Road, Indore, MP 452001',
    address: '12 MG Road, Indore, MP 452001',
    mobile: '+91 98765 43210',
    email: 'sales@shreetraders.in',
    website: 'https://shreetraders.in',
    brandVoice: 'friendly, trustworthy',
    ctaText: 'Call now for dealership enquiry',
    ctaPhone: '+91 98765 43210',
    ctaWebsite: 'https://shreetraders.in/contact',
    logoUrl: 'https://api.example/api/settings/business-profile/assets/logo-1',
    profilePhotoUrl: 'https://api.example/api/settings/business-profile/assets/photo-1',
    about: 'Leading FMCG distributor in Indore since 2005.',
    businessSegments: ['fmcg', 'medical'],
    topics: ['GST billing', 'Expiry tracking'],
    faqs: [{ question: 'Do you deliver in Indore?', answer: 'Yes, same-day delivery in Indore city.' }],
    items: [
      { name: 'Shree Masala 500g', details: 'Premium masala pack', price: '₹120', photoUrl: 'https://cdn.example/masala.jpg' },
    ],
    photos: ['https://cdn.example/shop.jpg'],
    updatedAt: UPDATED_AT,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.businessProfile.findFirst.mockResolvedValue(null);
  dbMock.businessProfile.findMany.mockResolvedValue([]);
  dbMock.businessProfile.create.mockImplementation(async ({ data }: any) => ({
    id: 'bp-new',
    ...data,
    updatedAt: UPDATED_AT,
  }));
  dbMock.businessProfile.update.mockImplementation(async ({ where, data }: any) => ({
    id: where.id,
    ...data,
    updatedAt: UPDATED_AT,
  }));
  dbMock.auditLog.create.mockResolvedValue({ id: 'audit-1' });
  dbMock.businessAsset.create.mockImplementation(async ({ data }: any) => ({ ...data, createdAt: UPDATED_AT }));
  dbMock.businessAsset.delete.mockResolvedValue({});
});

describe('GET /api/settings/business-profile', () => {
  it('requires authentication', async () => {
    const res = await request(app).get('/api/settings/business-profile');
    expect(res.status).toBe(401);
  });

  it('returns a neutral empty profile (never the owner defaults) for a non-owner with no saved row', async () => {
    const res = await request(app)
      .get('/api/settings/business-profile')
      .set('Authorization', `Bearer ${tokenFor('MARKETER', 'komal-1')}`);

    expect(res.status).toBe(200);
    expect(res.body.saved).toBe(false);
    expect(res.body.updatedAt).toBeNull();
    // A new user must never inherit Ritesh Enterprises defaults or data.
    expect(res.body.profile.businessName).toBe('');
    expect(res.body.profile.businessType).toBe('');
    expect(res.body.profile.location).toBe('');
    expect(res.body.profile.businessSegments).toEqual([]);
    expect(res.body.profile.faqs).toEqual([]);
    expect(res.body.profile.items).toEqual([]);
    // Non-owners only ever look up their OWN row (no legacy unowned-row fallback).
    expect(dbMock.businessProfile.findFirst).toHaveBeenCalledTimes(1);
    expect(dbMock.businessProfile.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'komal-1' } })
    );
  });

  it('keeps the legacy owner defaults when the OWNER has no saved row yet', async () => {
    const res = await request(app)
      .get('/api/settings/business-profile')
      .set('Authorization', `Bearer ${tokenFor('OWNER', 'owner-1')}`);

    expect(res.status).toBe(200);
    expect(res.body.saved).toBe(false);
    expect(res.body.profile.businessName).toBe('Ritesh Enterprises');
  });

  it('returns the saved profile normalized for any signed-in user', async () => {
    dbMock.businessProfile.findFirst.mockResolvedValue(makeRow());

    const res = await request(app)
      .get('/api/settings/business-profile')
      .set('Authorization', `Bearer ${tokenFor('VIEWER')}`);

    expect(res.status).toBe(200);
    expect(res.body.saved).toBe(true);
    expect(dbMock.businessProfile.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-1' } })
    );
    expect(res.body.updatedAt).toBe(UPDATED_AT.toISOString());
    expect(res.body.profile).toMatchObject({
      businessName: 'Shree Traders',
      businessCategory: 'FMCG distributor & wholesaler',
      address: '12 MG Road, Indore, MP 452001',
      mobile: '+91 98765 43210',
      email: 'sales@shreetraders.in',
      businessSegments: ['fmcg', 'medical'],
      topics: ['GST billing', 'Expiry tracking'],
      photos: ['https://cdn.example/shop.jpg'],
    });
    expect(res.body.profile.faqs).toHaveLength(1);
    expect(res.body.profile.items[0]).toMatchObject({ name: 'Shree Masala 500g', price: '₹120' });
  });
});

describe('PUT /api/settings/business-profile', () => {
  it('lets any signed-in user save their own profile (no longer owner-only)', async () => {
    for (const role of ['ADMIN', 'MARKETER', 'VIEWER'] as const) {
      dbMock.businessProfile.create.mockClear();
      const res = await request(app)
        .put('/api/settings/business-profile')
        .set('Authorization', `Bearer ${tokenFor(role, 'user-2')}`)
        .send(FULL_PAYLOAD);
      expect(res.status).toBe(200);
      expect(dbMock.businessProfile.create).toHaveBeenCalledTimes(1);
      const data = dbMock.businessProfile.create.mock.calls[0][0].data;
      expect(data.userId).toBe('user-2');
      expect(data.businessName).toBe('Shree Traders');
    }
  });

  it('never lets a non-owner edit the legacy unowned (owner) profile row', async () => {
    const legacyRow = makeRow({ id: 'legacy-owner-row', userId: null, businessName: 'Ritesh Enterprises' });
    // Only the legacy row exists; lookups scoped to another user find nothing.
    dbMock.businessProfile.findFirst.mockImplementation(async ({ where }: any) => {
      if (where?.userId === null || where?.userId === undefined) return legacyRow;
      return null;
    });

    const res = await request(app)
      .put('/api/settings/business-profile')
      .set('Authorization', `Bearer ${tokenFor('MARKETER', 'komal-1')}`)
      .send({ ...FULL_PAYLOAD, businessName: 'Komal Traders' });

    expect(res.status).toBe(200);
    expect(dbMock.businessProfile.update).not.toHaveBeenCalled();
    expect(dbMock.businessProfile.create).toHaveBeenCalledTimes(1);
    const data = dbMock.businessProfile.create.mock.calls[0][0].data;
    expect(data.userId).toBe('komal-1');
    expect(data.businessName).toBe('Komal Traders');
    // And their GET never falls back to the legacy owner row.
    dbMock.businessProfile.findFirst.mockClear();
    const got = await request(app)
      .get('/api/settings/business-profile')
      .set('Authorization', `Bearer ${tokenFor('MARKETER', 'komal-1')}`);
    expect(got.status).toBe(200);
    expect(got.body.saved).toBe(false);
    expect(got.body.profile.businessName).toBe('');
    expect(dbMock.businessProfile.findFirst).toHaveBeenCalledTimes(1);
  });

  it('validates required fields and email format', async () => {
    const missingName = await request(app)
      .put('/api/settings/business-profile')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({ ...FULL_PAYLOAD, businessName: '   ' });
    expect(missingName.status).toBe(400);

    const badEmail = await request(app)
      .put('/api/settings/business-profile')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({ ...FULL_PAYLOAD, email: 'not-an-email' });
    expect(badEmail.status).toBe(400);
    expect(dbMock.businessProfile.create).not.toHaveBeenCalled();
  });

  it('creates the single profile row when none exists and logs an audit entry', async () => {
    const res = await request(app)
      .put('/api/settings/business-profile')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send(FULL_PAYLOAD);

    expect(res.status).toBe(200);
    expect(res.body.saved).toBe(true);
    expect(res.body.profile).toMatchObject({
      businessName: 'Shree Traders',
      businessCategory: 'FMCG distributor & wholesaler',
      address: '12 MG Road, Indore, MP 452001',
      mobile: '+91 98765 43210',
      email: 'sales@shreetraders.in',
      logoUrl: FULL_PAYLOAD.logoUrl,
      profilePhotoUrl: FULL_PAYLOAD.profilePhotoUrl,
    });

    expect(dbMock.businessProfile.create).toHaveBeenCalledTimes(1);
    const data = dbMock.businessProfile.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      businessName: 'Shree Traders',
      businessCategory: 'FMCG distributor & wholesaler',
      location: '12 MG Road, Indore, MP 452001',
      address: '12 MG Road, Indore, MP 452001',
      mobile: '+91 98765 43210',
      email: 'sales@shreetraders.in',
      businessSegments: ['fmcg', 'medical'],
      topics: ['GST billing', 'Expiry tracking'],
      faqs: FULL_PAYLOAD.faqs,
      items: FULL_PAYLOAD.items,
      photos: FULL_PAYLOAD.photos,
    });

    expect(dbMock.auditLog.create).toHaveBeenCalledTimes(1);
    const audit = dbMock.auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      userId: 'user-1',
      action: 'business_profile_updated',
      resourceType: 'business_profile',
      resourceId: 'bp-new',
    });
    expect(audit.details).toMatchObject({
      businessName: 'Shree Traders',
      hasLogo: true,
      hasProfilePhoto: true,
      segments: 2,
      topics: 2,
      faqs: 1,
      items: 1,
      photos: 1,
    });
  });

  it('saves normalized public website settings and keeps items when omitted', async () => {
    const existingItems = [{ name: 'Existing Product', price: '₹999', photoUrl: 'https://cdn.example/p.jpg' }];
    dbMock.businessProfile.findFirst.mockResolvedValue(makeRow({ id: 'bp-existing', items: existingItems }));
    const { items: _omitted, ...payloadWithoutItems } = FULL_PAYLOAD;

    const res = await request(app)
      .put('/api/settings/business-profile')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({
        ...payloadWithoutItems,
        publicProfile: {
          slug: 'Shree Traders!!',
          theme: 'Emerald-Gold',
          layout: 'Showcase',
          tagline: 'Trusted since 2005',
          whatsapp: '+91 98765 43210',
          whatsappLink: 'https://chat.whatsapp.com/abc',
          social: { facebook: 'https://facebook.com/shreetraders', instagram: '' },
          payment: { upiId: 'shree@upi', bankName: 'HDFC Bank' },
          licenses: { gstin: '23ABCDE1234F1Z5', fssai: '12345678901234', otherLicenses: [{ name: 'Shop Act', number: 'SA-1' }] },
        },
      });

    expect(res.status).toBe(200);
    const updateArg = dbMock.businessProfile.update.mock.calls[0][0];
    expect(updateArg.data.items).toEqual(existingItems);
    expect(updateArg.data.publicProfile).toMatchObject({
      slug: 'shree-traders',
      theme: 'emerald-gold',
      layout: 'showcase',
      tagline: 'Trusted since 2005',
      whatsappLink: 'https://chat.whatsapp.com/abc',
      social: { facebook: 'https://facebook.com/shreetraders', instagram: '' },
      payment: { upiId: 'shree@upi', bankName: 'HDFC Bank' },
      licenses: { gstin: '23ABCDE1234F1Z5', fssai: '12345678901234' },
    });
    expect(updateArg.data.publicProfile.licenses.otherLicenses).toHaveLength(1);
    expect(res.body.publicSlug).toBe('shree-traders');
    expect(res.body.profile.publicProfile.theme).toBe('emerald-gold');
    expect(res.body.profile.publicProfile.layout).toBe('showcase');
    // The old payload without publicProfile must still save cleanly.
    dbMock.businessProfile.update.mockClear();
  });

  it('falls back to the classic layout for unknown values and keeps classic when layout is omitted', async () => {
    dbMock.businessProfile.findFirst.mockResolvedValue(makeRow({ id: 'bp-existing' }));

    const unknown = await request(app)
      .put('/api/settings/business-profile')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({ ...FULL_PAYLOAD, publicProfile: { slug: 'shree-traders', theme: 'royal-indigo', layout: 'neon-grid' } });
    expect(unknown.status).toBe(200);
    expect(dbMock.businessProfile.update.mock.calls[0][0].data.publicProfile.layout).toBe('classic');
    expect(unknown.body.profile.publicProfile.layout).toBe('classic');

    // Older payloads that do not send layout at all still save as classic.
    dbMock.businessProfile.update.mockClear();
    const omitted = await request(app)
      .put('/api/settings/business-profile')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({ ...FULL_PAYLOAD, publicProfile: { slug: 'shree-traders', theme: 'royal-indigo' } });
    expect(omitted.status).toBe(200);
    expect(dbMock.businessProfile.update.mock.calls[0][0].data.publicProfile.layout).toBe('classic');
  });

  it('updates the existing row by id and preserves location when address is blank', async () => {
    dbMock.businessProfile.findFirst.mockResolvedValue(makeRow({ id: 'bp-existing', location: 'Indore' }));

    const res = await request(app)
      .put('/api/settings/business-profile')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({ ...FULL_PAYLOAD, address: '', businessSegments: ['retail_trader'], faqs: [], items: [], photos: [] });

    expect(res.status).toBe(200);
    expect(dbMock.businessProfile.create).not.toHaveBeenCalled();
    expect(dbMock.businessProfile.update).toHaveBeenCalledTimes(1);
    const updateArg = dbMock.businessProfile.update.mock.calls[0][0];
    expect(updateArg.where).toEqual({ id: 'bp-existing' });
    expect(updateArg.data.location).toBe('Indore');
    expect(updateArg.data.address).toBeNull();
    expect(updateArg.data.businessSegments).toEqual(['retail_trader']);
    expect(updateArg.data.faqs).toEqual([]);
  });
});

describe('Product Master endpoints', () => {
  it('lists and saves own products for any signed-in user and keeps other profile fields intact', async () => {
    dbMock.businessProfile.findFirst.mockResolvedValue(makeRow());

    const listed = await request(app)
      .get('/api/settings/business-profile/products')
      .set('Authorization', `Bearer ${tokenFor('MARKETER')}`);
    expect(listed.status).toBe(200);
    expect(listed.body.items).toHaveLength(1);
    expect(listed.body.items[0]).toMatchObject({ name: 'Shree Masala 500g', price: '₹120' });
    expect(dbMock.businessProfile.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-1' } })
    );

    // Any signed-in user (not only the owner) can save their own products.
    const savedByAdmin = await request(app)
      .put('/api/settings/business-profile/products')
      .set('Authorization', `Bearer ${tokenFor('ADMIN')}`)
      .send({ items: [{ name: 'Admin Item' }] });
    expect(savedByAdmin.status).toBe(200);
    expect(savedByAdmin.body.items[0]).toMatchObject({ name: 'Admin Item' });
    expect(dbMock.businessProfile.update).toHaveBeenCalledTimes(1);
    dbMock.businessProfile.update.mockClear();
    dbMock.auditLog.create.mockClear();

    const invalid = await request(app)
      .put('/api/settings/business-profile/products')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({ items: [{ name: '' }] });
    expect(invalid.status).toBe(400);

    const saved = await request(app)
      .put('/api/settings/business-profile/products')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({
        items: [
          { name: 'MargERP 9+', category: 'Software', details: 'GST billing', price: '₹8,999', photoUrl: 'https://cdn.example/m.jpg' },
        ],
      });
    expect(saved.status).toBe(200);
    expect(saved.body.items[0]).toMatchObject({ name: 'MargERP 9+', category: 'Software', price: '₹8,999' });
    const updateArg = dbMock.businessProfile.update.mock.calls[0][0];
    expect(updateArg.data).toEqual({
      items: [{ name: 'MargERP 9+', category: 'Software', details: 'GST billing', price: '₹8,999', photoUrl: 'https://cdn.example/m.jpg' }],
    });
    const audit = dbMock.auditLog.create.mock.calls.find((c: any) => c[0].data.action === 'product_master_updated');
    expect(audit[0].data.details).toEqual({
      items: 1,
      added: ['MargERP 9+'],
      updated: [],
      removed: ['Shree Masala 500g'],
    });
  });

  it('creates a separate Product Master row (owned by that user) when a new user saves products', async () => {
    dbMock.businessProfile.findFirst.mockResolvedValue(null);
    const saved = await request(app)
      .put('/api/settings/business-profile/products')
      .set('Authorization', `Bearer ${tokenFor('MARKETER', 'komal-1')}`)
      .send({ items: [{ name: 'Komal Product', category: 'Grocery' }] });
    expect(saved.status).toBe(200);
    expect(dbMock.businessProfile.update).not.toHaveBeenCalled();
    expect(dbMock.businessProfile.create).toHaveBeenCalledTimes(1);
    const data = dbMock.businessProfile.create.mock.calls[0][0].data;
    expect(data.userId).toBe('komal-1');
    expect(data.items).toEqual([{ name: 'Komal Product', category: 'Grocery' }]);
  });

  it('saves MRP, multiple photos and a product URL while keeping photoUrl as the primary photo', async () => {
    dbMock.businessProfile.findFirst.mockResolvedValue(makeRow({
      items: [
        {
          name: 'MargERP 9+',
          category: 'Billing Software',
          mrp: '₹18,000',
          price: '₹8,999',
          photos: ['https://cdn.example/main.jpg', 'https://cdn.example/side.jpg'],
          productUrl: 'https://example.com/margerp',
        },
      ],
    }));

    const saved = await request(app)
      .put('/api/settings/business-profile/products')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({
        items: [
          {
            name: 'MargERP 9+',
            category: 'Billing Software',
            details: 'GST billing',
            mrp: '₹18,000',
            price: '₹8,999',
            photoUrl: 'https://cdn.example/main.jpg',
            photos: ['https://cdn.example/main.jpg', 'https://cdn.example/side.jpg'],
            productUrl: 'https://example.com/margerp',
          },
        ],
      });

    expect(saved.status).toBe(200);
    const updateArg = dbMock.businessProfile.update.mock.calls[0][0];
    expect(updateArg.data.items).toEqual([
      {
        name: 'MargERP 9+',
        category: 'Billing Software',
        details: 'GST billing',
        price: '₹8,999',
        mrp: '₹18,000',
        photoUrl: 'https://cdn.example/main.jpg',
        photos: ['https://cdn.example/main.jpg', 'https://cdn.example/side.jpg'],
        productUrl: 'https://example.com/margerp',
      },
    ]);
    expect(saved.body.items[0]).toMatchObject({
      mrp: '₹18,000',
      photoUrl: 'https://cdn.example/main.jpg',
      photos: ['https://cdn.example/main.jpg', 'https://cdn.example/side.jpg'],
      productUrl: 'https://example.com/margerp',
    });
  });

  it('exposes MRP, photos and productUrl on the public business endpoint', async () => {
    dbMock.businessProfile.findFirst.mockResolvedValue(
      makeRow({
        items: [
          {
            name: 'MargERP 9+',
            mrp: '₹18,000',
            price: '₹8,999',
            photoUrl: 'https://cdn.example/main.jpg',
            photos: ['https://cdn.example/main.jpg', 'https://cdn.example/side.jpg'],
            productUrl: 'https://example.com/margerp',
          },
        ],
        publicProfile: { slug: 'shree-traders', theme: 'royal-indigo', layout: 'sidebar' },
      })
    );

    const res = await request(app).get('/api/public/business-profile/shree-traders');
    expect(res.body.business.publicProfile.layout).toBe('sidebar');
    expect(res.status).toBe(200);
    expect(res.body.business.items[0]).toMatchObject({
      name: 'MargERP 9+',
      mrp: '₹18,000',
      price: '₹8,999',
      photoUrl: 'https://cdn.example/main.jpg',
      photos: ['https://cdn.example/main.jpg', 'https://cdn.example/side.jpg'],
      productUrl: 'https://example.com/margerp',
    });
  });
});

describe('Public business profile endpoint', () => {
  it('serves public-safe business data without authentication and only for the right slug', async () => {
    dbMock.businessProfile.findFirst.mockResolvedValue(
      makeRow({
        publicProfile: {
          slug: 'shree-traders-indore',
          theme: 'royal-indigo',
          social: { facebook: 'https://facebook.com/shreetraders' },
          payment: { upiId: 'shree@upi' },
          licenses: { gstin: '23ABCDE1234F1Z5' },
          testimonials: [
            { name: 'Amit Jain', role: 'Retailer', text: 'Great service and fast delivery.', rating: 5 },
          ],
        },
      })
    );

    const res = await request(app).get('/api/public/business-profile/shree-traders-indore');
    expect(res.status).toBe(200);
    expect(res.body.slug).toBe('shree-traders-indore');
    expect(res.body.business).toMatchObject({
      businessName: 'Shree Traders',
      address: '12 MG Road, Indore, MP 452001',
      logoUrl: FULL_PAYLOAD.logoUrl,
    });
    expect(res.body.business.items).toHaveLength(1);
    expect(res.body.business.publicProfile.payment.upiId).toBe('shree@upi');
    expect(res.body.business.publicProfile.licenses.gstin).toBe('23ABCDE1234F1Z5');
    expect(res.body.business.publicProfile.testimonials).toEqual([
      { name: 'Amit Jain', role: 'Retailer', text: 'Great service and fast delivery.', rating: 5 },
    ]);
    // Stored rows without a layout still expose the classic default.
    expect(res.body.business.publicProfile.layout).toBe('classic');
    // Internal AI-only fields are not part of the public projection.
    expect(res.body.business.brandVoice).toBeUndefined();
    expect(res.body.business.ctaText).toBe('Call now for dealership enquiry');

    const wrongSlug = await request(app).get('/api/public/business-profile/not-the-business');
    expect(wrongSlug.status).toBe(404);
  });

  it('returns 404 when no business profile is saved yet', async () => {
    dbMock.businessProfile.findFirst.mockResolvedValue(null);
    const res = await request(app).get('/api/public/business-profile/anything');
    expect(res.status).toBe(404);
  });
});

describe('Business profile assets', () => {
  it('lets any signed-in user upload their own assets (createdBy = signed-in user)', async () => {
    const res = await request(app)
      .post('/api/settings/business-profile/assets')
      .set('Authorization', `Bearer ${tokenFor('MARKETER', 'komal-1')}`)
      .field('kind', 'logo')
      .attach('file', PNG_BYTES, { filename: 'logo.png', contentType: 'image/png' });

    expect(res.status).toBe(201);
    expect(dbMock.businessAsset.create).toHaveBeenCalledTimes(1);
    const createArg = dbMock.businessAsset.create.mock.calls[0][0].data;
    expect(createArg.createdBy).toBe('komal-1');
    expect(createArg.kind).toBe('logo');
  });

  it('stores owner-uploaded images and serves them publicly with safe headers', async () => {
    const uploaded = await request(app)
      .post('/api/settings/business-profile/assets')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .field('kind', 'logo')
      .attach('file', PNG_BYTES, { filename: 'logo.png', contentType: 'image/png' });

    expect(uploaded.status).toBe(201);
    expect(uploaded.body.asset).toMatchObject({
      kind: 'logo',
      fileName: 'logo.png',
      mimeType: 'image/png',
      size: PNG_BYTES.length,
    });
    expect(uploaded.body.url).toContain(`/api/settings/business-profile/assets/${uploaded.body.asset.id}`);

    const createArg = dbMock.businessAsset.create.mock.calls[0][0].data;
    expect(createArg.kind).toBe('logo');
    expect(createArg.createdBy).toBe('user-1');
    expect(Buffer.isBuffer(createArg.data)).toBe(true);
    expect(createArg.data.equals(PNG_BYTES)).toBe(true);

    dbMock.businessAsset.findUnique.mockResolvedValue({
      id: uploaded.body.asset.id,
      kind: 'logo',
      mimeType: 'image/png',
      size: PNG_BYTES.length,
      data: PNG_BYTES,
    });

    const fetched = await request(app).get(
      `/api/settings/business-profile/assets/${uploaded.body.asset.id}`
    );
    expect(fetched.status).toBe(200);
    expect(fetched.headers['content-type']).toMatch(/image\/png/);
    expect(fetched.headers['x-content-type-options']).toBe('nosniff');
    expect(fetched.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(Buffer.from(fetched.body).equals(PNG_BYTES)).toBe(true);
  });

  it('rejects unsupported file types', async () => {
    const res = await request(app)
      .post('/api/settings/business-profile/assets')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .field('kind', 'photo')
      .attach('file', Buffer.from('<svg></svg>'), { filename: 'x.svg', contentType: 'image/svg+xml' });

    expect(res.status).toBe(415);
    expect(dbMock.businessAsset.create).not.toHaveBeenCalled();
  });

  it('returns 404 for invalid or missing public asset ids', async () => {
    const invalid = await request(app).get('/api/settings/business-profile/assets/not-a-uuid');
    expect(invalid.status).toBe(404);

    dbMock.businessAsset.findUnique.mockResolvedValue(null);
    const missing = await request(app).get(
      '/api/settings/business-profile/assets/11111111-1111-4111-8111-111111111111'
    );
    expect(missing.status).toBe(404);
  });

  it('lets users delete only their own assets (OWNER may clean up legacy unowned rows)', async () => {
    const id = '22222222-2222-4222-8222-222222222222';
    dbMock.businessAsset.findUnique.mockResolvedValue({ id, kind: 'photo' });

    // Legacy unowned asset: non-owner cannot delete it, OWNER can.
    const blocked = await request(app)
      .delete(`/api/settings/business-profile/assets/${id}`)
      .set('Authorization', `Bearer ${tokenFor('ADMIN')}`);
    expect(blocked.status).toBe(403);
    expect(dbMock.businessAsset.delete).not.toHaveBeenCalled();

    const allowed = await request(app)
      .delete(`/api/settings/business-profile/assets/${id}`)
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`);
    expect(allowed.status).toBe(200);
    expect(dbMock.businessAsset.delete).toHaveBeenCalledWith({ where: { id } });
    expect(dbMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'business_profile_asset_deleted', resourceId: id }),
      })
    );

    // Own asset: another user is blocked, the uploader can delete it.
    dbMock.businessAsset.delete.mockClear();
    dbMock.businessAsset.findUnique.mockResolvedValue({ id, kind: 'photo', createdBy: 'komal-1' });
    const notMine = await request(app)
      .delete(`/api/settings/business-profile/assets/${id}`)
      .set('Authorization', `Bearer ${tokenFor('MARKETER', 'other-user')}`);
    expect(notMine.status).toBe(403);
    const mine = await request(app)
      .delete(`/api/settings/business-profile/assets/${id}`)
      .set('Authorization', `Bearer ${tokenFor('MARKETER', 'komal-1')}`);
    expect(mine.status).toBe(200);
    expect(dbMock.businessAsset.delete).toHaveBeenCalledWith({ where: { id } });
  });
});
