'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Camera,
  CheckCircle2,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Lock,
  Mail,
  MapPin,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Tags,
  Trash2,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import { api, apiUpload, resolveMediaUrl } from '@/lib/api';
import { SEGMENTS } from '@/lib/content-options';

interface FaqItem {
  question: string;
  answer: string;
}

interface BusinessItem {
  name: string;
  details: string;
  price: string;
  photoUrl: string;
}

interface ProfileForm {
  businessName: string;
  businessType: string;
  businessCategory: string;
  address: string;
  mobile: string;
  email: string;
  website: string;
  brandVoice: string;
  ctaText: string;
  ctaPhone: string;
  ctaWebsite: string;
  logoUrl: string;
  profilePhotoUrl: string;
  about: string;
  businessSegments: string[];
  topics: string[];
  faqs: FaqItem[];
  items: BusinessItem[];
  photos: string[];
}

const EMPTY_FORM: ProfileForm = {
  businessName: '',
  businessType: '',
  businessCategory: '',
  address: '',
  mobile: '',
  email: '',
  website: '',
  brandVoice: '',
  ctaText: '',
  ctaPhone: '',
  ctaWebsite: '',
  logoUrl: '',
  profilePhotoUrl: '',
  about: '',
  businessSegments: [],
  topics: [],
  faqs: [],
  items: [],
  photos: [],
};

const MAX_IMAGE_MB = 4;

function normalizeLoaded(profile: any): ProfileForm {
  return {
    businessName: profile?.businessName || '',
    businessType: profile?.businessType || '',
    businessCategory: profile?.businessCategory || '',
    address: profile?.address || profile?.location || '',
    mobile: profile?.mobile || '',
    email: profile?.email || '',
    website: profile?.website || '',
    brandVoice: profile?.brandVoice || '',
    ctaText: profile?.ctaText || '',
    ctaPhone: profile?.ctaPhone || '',
    ctaWebsite: profile?.ctaWebsite || '',
    logoUrl: profile?.logoUrl || '',
    profilePhotoUrl: profile?.profilePhotoUrl || '',
    about: profile?.about || '',
    businessSegments: Array.isArray(profile?.businessSegments) ? profile.businessSegments : [],
    topics: Array.isArray(profile?.topics) ? profile.topics : [],
    faqs: Array.isArray(profile?.faqs)
      ? profile.faqs.map((f: any) => ({ question: f.question || '', answer: f.answer || '' }))
      : [],
    items: Array.isArray(profile?.items)
      ? profile.items.map((i: any) => ({
          name: i.name || '',
          details: i.details || '',
          price: i.price || '',
          photoUrl: i.photoUrl || '',
        }))
      : [],
    photos: Array.isArray(profile?.photos) ? profile.photos : [],
  };
}

function smallInput(extra = '') {
  return `w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition ${extra}`;
}

export default function BusinessProfileCard({ isOwner }: { isOwner: boolean }) {
  const [form, setForm] = useState<ProfileForm>(EMPTY_FORM);
  const [saved, setSaved] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [newSegment, setNewSegment] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [dirty, setDirty] = useState(false);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const itemPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [itemPhotoTarget, setItemPhotoTarget] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.get<{ profile: any; saved: boolean; updatedAt: string | null }>(
        '/api/settings/business-profile'
      );
      setForm(normalizeLoaded(res.profile));
      setSaved(!!res.saved);
      setUpdatedAt(res.updatedAt || null);
      setDirty(false);
    } catch (e: any) {
      setLoadError(e?.message || 'Business profile load nahi hua.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const patch = (changes: Partial<ProfileForm>) => {
    setForm((prev) => ({ ...prev, ...changes }));
    setDirty(true);
    setOk('');
  };

  const uploadAsset = async (file: File, kind: 'logo' | 'profile_photo' | 'item' | 'photo'): Promise<string> => {
    if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type)) {
      throw new Error('Sirf JPG, PNG, WebP ya GIF image upload kar sakte hain.');
    }
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
      throw new Error(`Image too large (max ${MAX_IMAGE_MB} MB).`);
    }
    const fd = new FormData();
    fd.append('file', file);
    fd.append('kind', kind);
    const res = await apiUpload<{ url: string }>('/api/settings/business-profile/assets', fd);
    if (!res?.url) throw new Error('Upload response me URL nahi mila.');
    return res.url;
  };

  const handleSingleUpload = async (
    file: File | undefined | null,
    kind: 'logo' | 'profile_photo',
    field: 'logoUrl' | 'profilePhotoUrl',
    input: HTMLInputElement | null
  ) => {
    setErr('');
    setOk('');
    if (!file) return;
    setUploading(kind);
    try {
      const url = await uploadAsset(file, kind);
      patch({ [field]: url } as Partial<ProfileForm>);
      setOk(`${kind === 'logo' ? 'Logo' : 'Profile photo'} uploaded. Save dabana na bhoolein.`);
    } catch (e: any) {
      setErr(e?.message || 'Upload failed');
    } finally {
      setUploading(null);
      if (input) input.value = '';
    }
  };

  const handleGalleryUpload = async (files: FileList | null) => {
    setErr('');
    setOk('');
    if (!files || files.length === 0) return;
    setUploading('gallery');
    const urls: string[] = [];
    try {
      for (const file of Array.from(files)) {
        if (form.photos.length + urls.length >= 60) {
          setErr('Maximum 60 gallery photos.');
          break;
        }
        try {
          urls.push(await uploadAsset(file, 'photo'));
        } catch (e: any) {
          setErr(`${file.name}: ${e?.message || 'upload failed'}`);
        }
      }
      if (urls.length) {
        patch({ photos: [...form.photos, ...urls] });
        setOk(`${urls.length} photo(s) uploaded. Save dabana na bhoolein.`);
      }
    } finally {
      setUploading(null);
      if (galleryInputRef.current) galleryInputRef.current.value = '';
    }
  };

  const handleItemPhotoUpload = async (file: File | undefined | null) => {
    setErr('');
    setOk('');
    if (!file || itemPhotoTarget === null) return;
    const idx = itemPhotoTarget;
    setItemPhotoTarget(null);
    setUploading(`item-${idx}`);
    try {
      const url = await uploadAsset(file, 'item');
      setForm((prev) => {
        const items = prev.items.slice();
        if (!items[idx]) return prev;
        items[idx] = { ...items[idx], photoUrl: url };
        return { ...prev, items };
      });
      setDirty(true);
      setOk('Item photo uploaded. Save dabana na bhoolein.');
    } catch (e: any) {
      setErr(e?.message || 'Upload failed');
    } finally {
      setUploading(null);
      if (itemPhotoInputRef.current) itemPhotoInputRef.current.value = '';
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr('');
    setOk('');
    if (!isOwner) {
      setErr('Sirf owner business profile save kar sakta hai.');
      return;
    }
    if (!form.businessName.trim()) {
      setErr('Business name zaroori hai.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        businessName: form.businessName.trim(),
        businessType: form.businessType.trim(),
        businessCategory: form.businessCategory.trim(),
        address: form.address.trim(),
        mobile: form.mobile.trim(),
        email: form.email.trim(),
        website: form.website.trim(),
        brandVoice: form.brandVoice.trim(),
        ctaText: form.ctaText.trim(),
        ctaPhone: form.ctaPhone.trim(),
        ctaWebsite: form.ctaWebsite.trim(),
        logoUrl: form.logoUrl.trim(),
        profilePhotoUrl: form.profilePhotoUrl.trim(),
        about: form.about.trim(),
        businessSegments: form.businessSegments.map((s) => s.trim()).filter(Boolean),
        topics: form.topics.map((s) => s.trim()).filter(Boolean),
        faqs: form.faqs
          .map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }))
          .filter((f) => f.question && f.answer),
        items: form.items
          .map((i) => ({
            name: i.name.trim(),
            details: i.details.trim(),
            price: i.price.trim(),
            photoUrl: i.photoUrl.trim(),
          }))
          .filter((i) => i.name),
        photos: form.photos,
      };
      const res = await api.put<{ message: string; profile: any; saved: boolean; updatedAt: string }>(
        '/api/settings/business-profile',
        payload
      );
      setForm(normalizeLoaded(res.profile));
      setSaved(true);
      setUpdatedAt(res.updatedAt || null);
      setDirty(false);
      setOk(res.message || 'Business profile saved. AI Generator ab in details ko use karega.');
    } catch (e: any) {
      setErr(e?.message || 'Could not save business profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div id="business-profile" className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500 flex items-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin" /> Loading business profile...
      </div>
    );
  }

  if (loadError) {
    return (
      <div id="business-profile" className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 mb-2">
          <Building2 className="w-4 h-4 text-slate-500" /> Business Profile (AI Knowledge Base)
        </h2>
        <p className="text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4" /> {loadError}
        </p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-3 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Retry
        </button>
      </div>
    );
  }

  const readOnly = !isOwner;
  const segmentSuggestions = SEGMENTS.map((s) => s.value).filter((v) => !form.businessSegments.includes(v));

  return (
    <div id="business-profile" className="bg-white rounded-xl border border-slate-200 shadow-sm scroll-mt-24">
      <form onSubmit={handleSave}>
        {/* Header */}
        <div className="p-6 border-b border-slate-200">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600" /> Business Profile &amp; AI Knowledge Base
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Ye saari details (business info, contact, logo/photo, items, segments, topics aur FAQs) AI Generator
                har generation me automatically use karta hai. Yahan save karein — prompt me dobara likhne ki zaroorat
                nahi.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {readOnly && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" /> VIEW ONLY
                </span>
              )}
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-medium border inline-flex items-center gap-1 ${
                  saved
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {saved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                {saved ? 'Saved · AI me active' : 'Built-in default (not saved yet)'}
              </span>
            </div>
          </div>
          {updatedAt && (
            <p className="text-xs text-slate-500 mt-2">
              Last updated: {new Date(updatedAt).toLocaleString('en-IN')}
            </p>
          )}
        </div>

        <div className="p-6 space-y-8">
          {err && (
            <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{err}</span>
            </div>
          )}
          {ok && (
            <div role="status" className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> <span>{ok}</span>
            </div>
          )}

          <fieldset disabled={readOnly || saving} className="space-y-8">
            {/* 1. Basic info */}
            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-slate-500" /> Business Information
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="bp-business-name" className="block text-xs font-medium text-slate-600 mb-1">
                    Business name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="bp-business-name"
                    type="text"
                    required
                    value={form.businessName}
                    onChange={(e) => patch({ businessName: e.target.value })}
                    placeholder="e.g. Ritesh Enterprises"
                    className={smallInput()}
                  />
                </div>
                <div>
                  <label htmlFor="bp-business-category" className="block text-xs font-medium text-slate-600 mb-1">
                    Business category
                  </label>
                  <input
                    id="bp-business-category"
                    type="text"
                    value={form.businessCategory}
                    onChange={(e) => patch({ businessCategory: e.target.value })}
                    placeholder="e.g. MargERP accounting & inventory software partner"
                    className={smallInput()}
                  />
                </div>
                <div>
                  <label htmlFor="bp-business-type" className="block text-xs font-medium text-slate-600 mb-1">
                    Business type
                  </label>
                  <input
                    id="bp-business-type"
                    type="text"
                    value={form.businessType}
                    onChange={(e) => patch({ businessType: e.target.value })}
                    placeholder="e.g. Software sales & service"
                    className={smallInput()}
                  />
                </div>
                <div>
                  <label htmlFor="bp-mobile" className="block text-xs font-medium text-slate-600 mb-1">
                    <Phone className="w-3 h-3 inline mr-1" /> Mobile no.
                  </label>
                  <input
                    id="bp-mobile"
                    type="text"
                    value={form.mobile}
                    onChange={(e) => patch({ mobile: e.target.value })}
                    placeholder="e.g. +91 96049 19747"
                    className={smallInput()}
                  />
                </div>
                <div>
                  <label htmlFor="bp-email" className="block text-xs font-medium text-slate-600 mb-1">
                    <Mail className="w-3 h-3 inline mr-1" /> Email ID
                  </label>
                  <input
                    id="bp-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => patch({ email: e.target.value })}
                    placeholder="e.g. info@riteshenterprises.in"
                    className={smallInput()}
                  />
                </div>
                <div>
                  <label htmlFor="bp-website" className="block text-xs font-medium text-slate-600 mb-1">
                    <Globe className="w-3 h-3 inline mr-1" /> Website
                  </label>
                  <input
                    id="bp-website"
                    type="text"
                    value={form.website}
                    onChange={(e) => patch({ website: e.target.value })}
                    placeholder="e.g. https://www.riteshenterprises.in"
                    className={smallInput()}
                  />
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="bp-address" className="block text-xs font-medium text-slate-600 mb-1">
                    <MapPin className="w-3 h-3 inline mr-1" /> Address
                  </label>
                  <textarea
                    id="bp-address"
                    rows={2}
                    value={form.address}
                    onChange={(e) => patch({ address: e.target.value })}
                    placeholder="Full business address (city, state, pincode)"
                    className={smallInput()}
                  />
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="bp-about" className="block text-xs font-medium text-slate-600 mb-1">
                    About business
                  </label>
                  <textarea
                    id="bp-about"
                    rows={3}
                    value={form.about}
                    onChange={(e) => patch({ about: e.target.value })}
                    placeholder="Business kya karta hai, kis ko serve karta hai, kya special hai..."
                    className={smallInput()}
                  />
                </div>
              </div>
            </section>

            {/* 2. Brand voice & CTA */}
            <section className="space-y-4 border-t border-slate-100 pt-6">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-slate-500" /> Brand Voice &amp; Call-to-Action
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="bp-brand-voice" className="block text-xs font-medium text-slate-600 mb-1">
                    Brand voice
                  </label>
                  <input
                    id="bp-brand-voice"
                    type="text"
                    value={form.brandVoice}
                    onChange={(e) => patch({ brandVoice: e.target.value })}
                    placeholder="e.g. professional, trustworthy, helpful"
                    className={smallInput()}
                  />
                </div>
                <div>
                  <label htmlFor="bp-cta-text" className="block text-xs font-medium text-slate-600 mb-1">
                    Default CTA text
                  </label>
                  <input
                    id="bp-cta-text"
                    type="text"
                    value={form.ctaText}
                    onChange={(e) => patch({ ctaText: e.target.value })}
                    placeholder="e.g. Call now for a free demo"
                    className={smallInput()}
                  />
                </div>
                <div>
                  <label htmlFor="bp-cta-phone" className="block text-xs font-medium text-slate-600 mb-1">
                    CTA phone
                  </label>
                  <input
                    id="bp-cta-phone"
                    type="text"
                    value={form.ctaPhone}
                    onChange={(e) => patch({ ctaPhone: e.target.value })}
                    placeholder="e.g. +91 96049 19747"
                    className={smallInput()}
                  />
                </div>
                <div>
                  <label htmlFor="bp-cta-website" className="block text-xs font-medium text-slate-600 mb-1">
                    CTA website
                  </label>
                  <input
                    id="bp-cta-website"
                    type="text"
                    value={form.ctaWebsite}
                    onChange={(e) => patch({ ctaWebsite: e.target.value })}
                    placeholder="e.g. https://www.riteshenterprises.in"
                    className={smallInput()}
                  />
                </div>
              </div>
            </section>

            {/* 3. Logo + profile photo */}
            <section className="space-y-4 border-t border-slate-100 pt-6">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Camera className="w-4 h-4 text-slate-500" /> Logo &amp; Profile Photo
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(
                  [
                    {
                      key: 'logo' as const,
                      field: 'logoUrl' as const,
                      label: 'Business logo',
                      value: form.logoUrl,
                      inputRef: logoInputRef,
                    },
                    {
                      key: 'profile_photo' as const,
                      field: 'profilePhotoUrl' as const,
                      label: 'Profile photo / owner photo',
                      value: form.profilePhotoUrl,
                      inputRef: photoInputRef,
                    },
                  ]
                ).map((slot) => (
                  <div key={slot.key} className="rounded-lg border border-slate-200 p-3 bg-slate-50/50">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-medium text-slate-700">{slot.label}</span>
                      {slot.value && !readOnly && (
                        <button
                          type="button"
                          onClick={() => patch({ [slot.field]: '' } as Partial<ProfileForm>)}
                          className="text-[11px] text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="w-16 h-16 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                        {slot.value ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={resolveMediaUrl(slot.value)}
                            alt={slot.label}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <ImageIcon className="w-6 h-6 text-slate-300" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <input
                          ref={slot.inputRef}
                          id={`bp-${slot.key}-input`}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) =>
                            void handleSingleUpload(e.target.files?.[0], slot.key, slot.field, slot.inputRef.current)
                          }
                        />
                        <button
                          type="button"
                          disabled={readOnly || uploading !== null || saving}
                          onClick={() => slot.inputRef.current?.click()}
                          className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          {uploading === slot.key ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          {uploading === slot.key ? 'Uploading...' : slot.value ? 'Replace image' : 'Upload image'}
                        </button>
                        <p className="text-[11px] text-slate-500 mt-1">JPG/PNG/WebP/GIF · max {MAX_IMAGE_MB} MB</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 4. Business segments */}
            <section className="space-y-3 border-t border-slate-100 pt-6">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Tags className="w-4 h-4 text-slate-500" /> Business Segments
              </h3>
              <p className="text-xs text-slate-500">
                Aap kis segment ke customers ko serve karte hain (e.g. FMCG, Medical, Retail Trader, Wholesaler).
              </p>
              <div className="flex flex-wrap gap-2">
                {form.businessSegments.map((seg) => (
                  <span
                    key={seg}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-xs font-medium text-blue-800"
                  >
                    {seg}
                    {!readOnly && (
                      <button
                        type="button"
                        aria-label={`Remove segment ${seg}`}
                        onClick={() => patch({ businessSegments: form.businessSegments.filter((s) => s !== seg) })}
                        className="hover:text-red-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
                {form.businessSegments.length === 0 && (
                  <span className="text-xs text-slate-400">No segments added yet.</span>
                )}
              </div>
              {!readOnly && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {segmentSuggestions.map((seg) => (
                      <button
                        key={seg}
                        type="button"
                        onClick={() => patch({ businessSegments: [...form.businessSegments, seg] })}
                        className="px-2 py-1 rounded-md border border-dashed border-slate-300 text-[11px] text-slate-600 hover:border-blue-400 hover:text-blue-700 inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" /> {seg}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2 max-w-md">
                    <input
                      id="bp-new-segment"
                      type="text"
                      value={newSegment}
                      onChange={(e) => setNewSegment(e.target.value)}
                      placeholder="Custom segment add karein..."
                      className={smallInput()}
                    />
                    <button
                      type="button"
                      disabled={!newSegment.trim()}
                      onClick={() => {
                        const value = newSegment.trim();
                        if (!value) return;
                        if (!form.businessSegments.includes(value)) {
                          patch({ businessSegments: [...form.businessSegments, value] });
                        }
                        setNewSegment('');
                      }}
                      className="px-3 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap"
                    >
                      Add
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* 5. Topics */}
            <section className="space-y-3 border-t border-slate-100 pt-6">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-slate-500" /> Topics (AI content ke liye)
              </h3>
              <p className="text-xs text-slate-500">
                Topics jinpar content banana hai — products, features, offers, seasons, problems. AI inhe dhyan me rakhta
                hai.
              </p>
              <div className="flex flex-wrap gap-2">
                {form.topics.map((topic, idx) => (
                  <span
                    key={`${topic}-${idx}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs text-slate-800"
                  >
                    {topic}
                    {!readOnly && (
                      <button
                        type="button"
                        aria-label={`Remove topic ${topic}`}
                        onClick={() => patch({ topics: form.topics.filter((_, i) => i !== idx) })}
                        className="hover:text-red-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
                {form.topics.length === 0 && <span className="text-xs text-slate-400">No topics added yet.</span>}
              </div>
              {!readOnly && (
                <div className="flex gap-2 max-w-lg">
                  <input
                    id="bp-new-topic"
                    type="text"
                    value={newTopic}
                    onChange={(e) => setNewTopic(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const value = newTopic.trim();
                        if (value) {
                          patch({ topics: [...form.topics, value] });
                          setNewTopic('');
                        }
                      }
                    }}
                    placeholder="e.g. GST billing software, expiry tracking, free demo"
                    className={smallInput()}
                  />
                  <button
                    type="button"
                    disabled={!newTopic.trim()}
                    onClick={() => {
                      const value = newTopic.trim();
                      if (!value) return;
                      patch({ topics: [...form.topics, value] });
                      setNewTopic('');
                    }}
                    className="px-3 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add topic
                  </button>
                </div>
              )}
            </section>

            {/* 6. FAQs */}
            <section className="space-y-3 border-t border-slate-100 pt-6">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <HelpCircle className="w-4 h-4 text-slate-500" /> FAQs (AI answers ke liye)
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Customers ke common sawal aur unke sahi jawab. AI inhi facts ko use karega jab FAQ ya business sawal
                    wala content banega.
                  </p>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => patch({ faqs: [...form.faqs, { question: '', answer: '' }] })}
                    className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add FAQ
                  </button>
                )}
              </div>
              {form.faqs.length === 0 ? (
                <p className="text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg p-4 text-center">
                  No FAQs added yet. Example: Q: &ldquo;Kya aap GST billing software dete hain?&rdquo; A: &ldquo;Haan,
                  MargERP GST billing software with training &amp; support.&rdquo;
                </p>
              ) : (
                <div className="space-y-3">
                  {form.faqs.map((faq, idx) => (
                    <div key={idx} className="rounded-lg border border-slate-200 p-3 bg-slate-50/40 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase text-slate-500">FAQ {idx + 1}</span>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => patch({ faqs: form.faqs.filter((_, i) => i !== idx) })}
                            className="text-xs text-red-600 hover:underline inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Remove
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        aria-label={`FAQ ${idx + 1} question`}
                        value={faq.question}
                        onChange={(e) => {
                          const faqs = form.faqs.slice();
                          faqs[idx] = { ...faqs[idx], question: e.target.value };
                          patch({ faqs });
                        }}
                        placeholder="Question (customer kya poochta hai?)"
                        className={smallInput()}
                      />
                      <textarea
                        rows={2}
                        aria-label={`FAQ ${idx + 1} answer`}
                        value={faq.answer}
                        onChange={(e) => {
                          const faqs = form.faqs.slice();
                          faqs[idx] = { ...faqs[idx], answer: e.target.value };
                          patch({ faqs });
                        }}
                        placeholder="Answer (AI isi ko source of truth maanega)"
                        className={smallInput()}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 7. Items */}
            <section className="space-y-3 border-t border-slate-100 pt-6">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Package className="w-4 h-4 text-slate-500" /> Items / Products / Services
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Har item ki details, price aur photo add karein — AI inhi items ka use karke content banayega.
                  </p>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() =>
                      patch({ items: [...form.items, { name: '', details: '', price: '', photoUrl: '' }] })
                    }
                    className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add item
                  </button>
                )}
              </div>
              {form.items.length === 0 ? (
                <p className="text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg p-4 text-center">
                  No items added yet. Example: &ldquo;MargERP 9+ GST Billing Software&rdquo; — details, price, photo.
                </p>
              ) : (
                <div className="space-y-3">
                  {form.items.map((item, idx) => (
                    <div key={idx} className="rounded-lg border border-slate-200 p-3 bg-slate-50/40 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase text-slate-500">Item {idx + 1}</span>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => patch({ items: form.items.filter((_, i) => i !== idx) })}
                            className="text-xs text-red-600 hover:underline inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Remove
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          aria-label={`Item ${idx + 1} name`}
                          value={item.name}
                          onChange={(e) => {
                            const items = form.items.slice();
                            items[idx] = { ...items[idx], name: e.target.value };
                            patch({ items });
                          }}
                          placeholder="Item / product name"
                          className={smallInput('sm:col-span-2')}
                        />
                        <input
                          type="text"
                          aria-label={`Item ${idx + 1} price`}
                          value={item.price}
                          onChange={(e) => {
                            const items = form.items.slice();
                            items[idx] = { ...items[idx], price: e.target.value };
                            patch({ items });
                          }}
                          placeholder="Price (e.g. ₹8,999 / year)"
                          className={smallInput()}
                        />
                      </div>
                      <textarea
                        rows={2}
                        aria-label={`Item ${idx + 1} details`}
                        value={item.details}
                        onChange={(e) => {
                          const items = form.items.slice();
                          items[idx] = { ...items[idx], details: e.target.value };
                          patch({ items });
                        }}
                        placeholder="Details / features / offer"
                        className={smallInput()}
                      />
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="w-14 h-14 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                          {item.photoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={resolveMediaUrl(item.photoUrl)}
                              alt={item.name || `Item ${idx + 1}`}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <ImageIcon className="w-5 h-5 text-slate-300" />
                          )}
                        </div>
                        {!readOnly && (
                          <>
                            <input
                              ref={itemPhotoInputRef}
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/gif"
                              className="hidden"
                              onChange={(e) => void handleItemPhotoUpload(e.target.files?.[0])}
                            />
                            <button
                              type="button"
                              disabled={uploading !== null || saving}
                              onClick={() => {
                                setItemPhotoTarget(idx);
                                window.setTimeout(() => itemPhotoInputRef.current?.click(), 0);
                              }}
                              className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50"
                            >
                              {uploading === `item-${idx}` ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Upload className="w-3.5 h-3.5" />
                              )}
                              {item.photoUrl ? 'Replace photo' : 'Upload photo'}
                            </button>
                            {item.photoUrl && (
                              <button
                                type="button"
                                onClick={() => {
                                  const items = form.items.slice();
                                  items[idx] = { ...items[idx], photoUrl: '' };
                                  patch({ items });
                                }}
                                className="text-xs text-red-600 hover:underline"
                              >
                                Remove photo
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 8. Photo gallery */}
            <section className="space-y-3 border-t border-slate-100 pt-6">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-slate-500" /> Business Photos (gallery)
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Shop, office, team, product ya godown ki photos — AI inhe business context ke liye janta rahega.
                  </p>
                </div>
                {!readOnly && (
                  <>
                    <input
                      ref={galleryInputRef}
                      id="bp-gallery-input"
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => void handleGalleryUpload(e.target.files)}
                    />
                    <button
                      type="button"
                      disabled={uploading !== null || saving}
                      onClick={() => galleryInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {uploading === 'gallery' ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      {uploading === 'gallery' ? 'Uploading...' : 'Upload photos'}
                    </button>
                  </>
                )}
              </div>
              {form.photos.length === 0 ? (
                <p className="text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg p-4 text-center">
                  No business photos yet.
                </p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
                  {form.photos.map((url, idx) => (
                    <div key={`${url}-${idx}`} className="relative group aspect-square rounded-lg border border-slate-200 bg-white overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={resolveMediaUrl(url)}
                        alt={`Business photo ${idx + 1}`}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                      {!readOnly && (
                        <button
                          type="button"
                          aria-label={`Remove photo ${idx + 1}`}
                          onClick={() => patch({ photos: form.photos.filter((_, i) => i !== idx) })}
                          className="absolute top-1 right-1 p-1 rounded-md bg-white/90 border border-slate-200 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </fieldset>
        </div>

        {/* Footer save bar */}
        <div className="p-4 sm:px-6 border-t border-slate-200 bg-slate-50 rounded-b-xl flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <UserIcon className="w-3.5 h-3.5" />
            {readOnly
              ? 'Business profile owner manage karta hai. Save karte hi AI Generator ise use karna shuru kar deta hai.'
              : 'Save karte hi AI Generator ye details, items, topics, FAQs aur photos automatically use karega.'}
          </p>
          {!readOnly && (
            <button
              id="bp-save-btn"
              type="submit"
              disabled={saving || uploading !== null}
              className="px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? 'Saving...' : dirty ? 'Save business profile' : 'Save changes'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
