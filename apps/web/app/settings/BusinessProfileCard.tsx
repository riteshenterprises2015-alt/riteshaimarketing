'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Banknote,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  FileBadge,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  Mail,
  MapPin,
  MessageSquareQuote,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Share2,
  ShoppingCart,
  Sparkles,
  Store,
  Tags,
  Trash2,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import { api, apiUpload, resolveMediaUrl } from '@/lib/api';
import { SEGMENTS } from '@/lib/content-options';
import {
  EMPTY_PUBLIC_PROFILE,
  effectivePublicSlug,
  normalizePublicProfile,
  publicBusinessPath,
  publicCatalogPath,
  publicCatalogPaymentPath,
  publicCatalogProductPath,
  slugifyBusinessSlug,
  type BusinessPublicProfile,
  type BusinessTestimonial,
} from '@/lib/business-profile';
import {
  CATALOG_SEGMENT_PRESETS,
  CATALOG_THEMES,
  CATALOG_THEME_GROUPS,
  catalogThemeCssVars,
  getCatalogTheme,
  recommendCatalogTheme,
  type CatalogTheme,
} from '@/lib/catalog-themes';
import {
  BUSINESS_LAYOUTS,
  BUSINESS_THEMES,
  THEME_CATEGORIES,
  getBusinessLayout,
  getBusinessTheme,
  type BusinessLayoutId,
  type BusinessTheme,
  type ThemeCategory,
} from '@/lib/business-themes';

interface FaqItem {
  question: string;
  answer: string;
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
  photos: string[];
  publicProfile: BusinessPublicProfile;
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
  photos: [],
  publicProfile: EMPTY_PUBLIC_PROFILE,
};

const MAX_IMAGE_MB = 4;
const MAX_PHOTOS = 60;

type ProfileTab =
  | 'business'
  | 'images'
  | 'content'
  | 'licences'
  | 'payment'
  | 'social'
  | 'testimonials'
  | 'design';

const PROFILE_TABS: Array<{ id: ProfileTab; label: string; icon: any }> = [
  { id: 'business', label: 'Business Info', icon: Building2 },
  { id: 'images', label: 'Business Images', icon: Camera },
  { id: 'content', label: 'Segments, Topics & FAQs', icon: Tags },
  { id: 'licences', label: 'Licences', icon: FileBadge },
  { id: 'payment', label: 'Payment', icon: Banknote },
  { id: 'social', label: 'Social & Contact', icon: Share2 },
  { id: 'testimonials', label: 'Testimonials', icon: MessageSquareQuote },
  { id: 'design', label: 'Public Page Design', icon: LayoutGrid },
];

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
    photos: Array.isArray(profile?.photos) ? profile.photos : [],
    publicProfile: normalizePublicProfile(profile?.publicProfile),
  };
}

const FIELD_BASE =
  'w-full border border-slate-300 bg-white text-slate-900 text-sm placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500/60 focus:border-brand-500 outline-none transition disabled:bg-slate-50 disabled:text-slate-500 disabled:cursor-not-allowed';

function smallInput(extra = '') {
  return `h-10 px-3 rounded-lg ${FIELD_BASE} ${extra}`;
}

function smallTextarea(extra = '') {
  return `px-3 py-2 rounded-lg min-h-[84px] ${FIELD_BASE} ${extra}`;
}

function sectionCardClass() {
  return 'rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4';
}

function sectionTitle(icon: React.ReactNode, title: string, subtitle?: string) {
  return (
    <div>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
          {icon}
        </span>
        {title}
      </h3>
      {subtitle ? <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{subtitle}</p> : null}
    </div>
  );
}

function FieldLabel({ htmlFor, children, required }: { htmlFor?: string; children: React.ReactNode; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-semibold text-slate-700">
      {children}
      {required ? <span className="ml-0.5 text-red-500">*</span> : null}
    </label>
  );
}

/**
 * Small CSS wireframe that shows how each layout arranges the public page.
 * Uses the selected theme colours so owners preview both choices together.
 */
function LayoutPreview({ layout, theme }: { layout: BusinessLayoutId; theme: BusinessTheme }) {
  const bg = theme.vars['--bp-bg'];
  const surface = theme.vars['--bp-surface'];
  const hero = theme.vars['--bp-hero'];
  const primary = theme.vars['--bp-primary'];
  const line = theme.vars['--bp-line'];
  const bar = (w: string, color = line) => (
    <span className="block h-1.5 rounded-full" style={{ width: w, backgroundColor: color }} />
  );

  if (layout === 'sidebar') {
    return (
      <div className="flex h-20 overflow-hidden rounded-md" style={{ backgroundColor: bg }}>
        <div className="flex w-1/3 flex-col gap-1.5 p-1.5" style={{ background: hero }}>
          {bar('60%', 'rgba(255,255,255,0.7)')}
          {bar('90%', 'rgba(255,255,255,0.35)')}
          {bar('75%', 'rgba(255,255,255,0.35)')}
          <span className="mt-auto h-2.5 w-full rounded-sm bg-white/25" />
        </div>
        <div className="flex flex-1 flex-col gap-1.5 p-1.5">
          <span className="h-2 w-1/2 rounded-full" style={{ backgroundColor: primary }} />
          <div className="grid grid-cols-2 gap-1.5">
            <span className="h-7 rounded" style={{ backgroundColor: surface, border: `1px solid ${line}` }} />
            <span className="h-7 rounded" style={{ backgroundColor: surface, border: `1px solid ${line}` }} />
          </div>
        </div>
      </div>
    );
  }

  if (layout === 'compact') {
    return (
      <div className="flex h-20 flex-col items-center gap-1.5 overflow-hidden rounded-md p-1.5" style={{ backgroundColor: bg }}>
        <div className="flex w-4/5 flex-col gap-1 rounded p-1.5" style={{ background: hero }}>
          {bar('45%', 'rgba(255,255,255,0.75)')}
          {bar('70%', 'rgba(255,255,255,0.35)')}
        </div>
        <span className="h-6 w-4/5 rounded" style={{ backgroundColor: surface, border: `1px solid ${line}` }} />
      </div>
    );
  }

  if (layout === 'editorial') {
    return (
      <div className="flex h-20 flex-col overflow-hidden rounded-md" style={{ backgroundColor: bg }}>
        <div className="flex items-center gap-1.5 border-b px-1.5 py-1.5" style={{ background: surface, borderColor: line }}>
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: primary }} />
          {bar('30%')}
        </div>
        <div className="grid flex-1 grid-cols-2 gap-1.5 p-1.5">
          <div className="flex flex-col gap-1.5">
            <span className="h-2 w-5/6" style={{ backgroundColor: theme.vars['--bp-text'] }} />
            <span className="h-1.5 w-2/3" style={{ backgroundColor: primary }} />
            {bar('80%')}
          </div>
          <span className="rounded-sm" style={{ backgroundColor: theme.vars['--bp-soft'], border: `1px solid ${line}` }} />
        </div>
      </div>
    );
  }

  if (layout === 'spotlight') {
    return (
      <div className="flex h-20 flex-col items-center gap-1.5 overflow-hidden rounded-md p-1.5" style={{ background: hero }}>
        <span className="h-4 w-4 rounded-full bg-white/30" />
        {bar('55%', 'rgba(255,255,255,0.85)')}
        {bar('40%', 'rgba(255,255,255,0.4)')}
        <div className="mt-auto flex w-full -translate-y-0 gap-1 rounded-md p-1" style={{ backgroundColor: surface }}>
          <span className="h-3 flex-1 rounded-sm" style={{ backgroundColor: bg }} />
          <span className="h-3 flex-1 rounded-sm" style={{ backgroundColor: bg }} />
          <span className="h-3 flex-1 rounded-sm" style={{ backgroundColor: bg }} />
        </div>
      </div>
    );
  }

  if (layout === 'showcase') {
    return (
      <div className="flex h-20 flex-col overflow-hidden rounded-md" style={{ backgroundColor: bg }}>
        <div className="grid grid-cols-3 gap-1.5 p-1.5" style={{ background: hero }}>
          <div className="col-span-2 flex flex-col gap-1.5">
            {bar('65%', 'rgba(255,255,255,0.85)')}
            {bar('45%', 'rgba(255,255,255,0.4)')}
          </div>
          <span className="rounded bg-white/20" />
        </div>
        <div className="grid flex-1 grid-cols-4 gap-1.5 p-1.5">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="rounded-sm" style={{ backgroundColor: surface, border: `1px solid ${line}` }} />
          ))}
        </div>
      </div>
    );
  }

  // Classic
  return (
    <div className="flex h-20 flex-col overflow-hidden rounded-md" style={{ backgroundColor: bg }}>
      <div className="flex items-center gap-1.5 p-1.5" style={{ background: hero }}>
        <span className="h-4 w-4 rounded-md bg-white/30" />
        <div className="flex flex-1 flex-col gap-1">
          {bar('50%', 'rgba(255,255,255,0.85)')}
          {bar('35%', 'rgba(255,255,255,0.4)')}
        </div>
      </div>
      <div className="flex gap-1 px-1.5 py-1">
        <span className="h-2 w-1/4 rounded-full" style={{ backgroundColor: primary }} />
        <span className="h-2 w-1/4 rounded-full" style={{ backgroundColor: line }} />
        <span className="h-2 w-1/4 rounded-full" style={{ backgroundColor: line }} />
      </div>
      <div className="grid flex-1 grid-cols-3 gap-1 px-1.5 pb-1.5">
        <span className="col-span-2 rounded-sm" style={{ backgroundColor: surface, border: `1px solid ${line}` }} />
        <span className="rounded-sm" style={{ backgroundColor: surface, border: `1px solid ${line}` }} />
      </div>
    </div>
  );
}

/**
 * Small storefront wireframe for the catalog theme picker: header, search bar
 * and a product grid rendered with the theme's CSS variables.
 */
function CatalogThemePreview({ theme }: { theme: CatalogTheme }) {
  const style = { ...catalogThemeCssVars(theme), minHeight: 0 } as React.CSSProperties;
  return (
    <div className="cat-root overflow-hidden rounded-lg border border-slate-200" style={style}>
      <div className="cat-header flex items-center justify-between gap-1 px-2 py-1.5">
        <span className="flex items-center gap-1">
          <span className="h-3 w-3 rounded-md bg-white/25" />
          <span className="h-1.5 w-10 rounded bg-white/75" />
        </span>
        <span className="h-3 w-8 rounded bg-white/25" />
      </div>
      <div className="px-2 py-1.5" style={{ backgroundColor: 'var(--cat-soft)' }}>
        <span className="block h-1.5 w-20 rounded" style={{ backgroundColor: 'var(--cat-text)', opacity: 0.7 }} />
        <span
          className="mt-1 block h-3 w-full rounded border"
          style={{ backgroundColor: 'var(--cat-surface)', borderColor: 'var(--cat-line)' }}
        />
      </div>
      <div className={`grid gap-1 p-2 ${theme.style === 'list' ? 'grid-cols-1' : 'grid-cols-3'}`}>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="cat-card overflow-hidden p-1"
            style={{ backgroundColor: 'var(--cat-surface)', borderColor: 'var(--cat-line)' }}
          >
            <div className="h-5 rounded" style={{ backgroundColor: 'var(--cat-soft)' }} />
            <span
              className="mt-1 block h-1.5 w-3/4 rounded"
              style={{ backgroundColor: 'var(--cat-text)', opacity: 0.55 }}
            />
            <span className="mt-1 block h-1.5 w-1/2 rounded" style={{ backgroundColor: 'var(--cat-price)' }} />
            <span className="mt-1 block h-2.5 w-full rounded" style={{ backgroundColor: 'var(--cat-accent)' }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function BusinessProfileCard() {
  const [form, setForm] = useState<ProfileForm>(EMPTY_FORM);
  const [saved, setSaved] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [serverSlug, setServerSlug] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [newSegment, setNewSegment] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [dirty, setDirty] = useState(false);
  const [themeCategory, setThemeCategory] = useState<ThemeCategory>('All');
  const [themeSearch, setThemeSearch] = useState('');
  const [catalogGroup, setCatalogGroup] = useState('All');
  const [copied, setCopied] = useState(false);
  const [copiedCatalog, setCopiedCatalog] = useState('');
  const [origin, setOrigin] = useState('');
  const [tab, setTab] = useState<ProfileTab>('business');

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') setOrigin(window.location.origin);
  }, []);

  const load = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.get<{
        profile: any;
        saved: boolean;
        updatedAt: string | null;
        publicSlug?: string;
      }>('/api/settings/business-profile');
      setForm(normalizeLoaded(res.profile));
      setSaved(!!res.saved);
      setUpdatedAt(res.updatedAt || null);
      setServerSlug(res.publicSlug || '');
      setDirty(false);
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load the business profile.');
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

  const patchPublic = (changes: Partial<BusinessPublicProfile>) => {
    setForm((prev) => ({ ...prev, publicProfile: { ...prev.publicProfile, ...changes } }));
    setDirty(true);
    setOk('');
  };

  const patchCatalog = (changes: Partial<BusinessPublicProfile['catalog']>) => {
    setForm((prev) => ({
      ...prev,
      publicProfile: {
        ...prev.publicProfile,
        catalog: { ...prev.publicProfile.catalog, ...changes },
      },
    }));
    setDirty(true);
    setOk('');
  };

  const patchSocial = (key: keyof BusinessPublicProfile['social'], value: string) => {
    setForm((prev) => ({
      ...prev,
      publicProfile: { ...prev.publicProfile, social: { ...prev.publicProfile.social, [key]: value } },
    }));
    setDirty(true);
    setOk('');
  };

  const patchPayment = (key: keyof BusinessPublicProfile['payment'], value: string) => {
    setForm((prev) => ({
      ...prev,
      publicProfile: { ...prev.publicProfile, payment: { ...prev.publicProfile.payment, [key]: value } },
    }));
    setDirty(true);
    setOk('');
  };

  const patchLicenses = (key: keyof Omit<BusinessPublicProfile['licenses'], 'otherLicenses'>, value: string) => {
    setForm((prev) => ({
      ...prev,
      publicProfile: { ...prev.publicProfile, licenses: { ...prev.publicProfile.licenses, [key]: value } },
    }));
    setDirty(true);
    setOk('');
  };

  const patchTestimonial = (idx: number, changes: Partial<BusinessTestimonial>) => {
    const testimonials = form.publicProfile.testimonials.map((t, i) => (i === idx ? { ...t, ...changes } : t));
    patchPublic({ testimonials });
  };

  const uploadAsset = async (file: File, kind: 'logo' | 'profile_photo' | 'item' | 'photo'): Promise<string> => {
    if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type)) {
      throw new Error('Only JPG, PNG, WebP or GIF images can be uploaded.');
    }
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
      throw new Error(`Image is too large (max ${MAX_IMAGE_MB} MB).`);
    }
    const fd = new FormData();
    fd.append('file', file);
    fd.append('kind', kind);
    const res = await apiUpload<{ url: string }>('/api/settings/business-profile/assets', fd);
    if (!res?.url) throw new Error('Upload response did not include a file URL.');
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
      setOk(`${kind === 'logo' ? 'Logo' : 'Profile photo'} uploaded. Click Save to keep it.`);
    } catch (e: any) {
      setErr(e?.message || 'Upload failed.');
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
        if (form.photos.length + urls.length >= MAX_PHOTOS) {
          setErr(`Maximum ${MAX_PHOTOS} gallery photos.`);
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
        setOk(`${urls.length} photo(s) uploaded. Click Save to keep them.`);
      }
    } finally {
      setUploading(null);
      if (galleryInputRef.current) galleryInputRef.current.value = '';
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr('');
    setOk('');
    if (!form.businessName.trim()) {
      setErr('Business name is required.');
      setTab('business');
      return;
    }
    const incompleteTestimonial = form.publicProfile.testimonials.find(
      (t) => (t.name.trim() || t.text.trim()) && (!t.name.trim() || !t.text.trim())
    );
    if (incompleteTestimonial) {
      setErr('Each testimonial needs both a customer name and review text (or remove the empty one).');
      setTab('testimonials');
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
        photos: form.photos,
        publicProfile: {
          ...form.publicProfile,
          slug: slugifyBusinessSlug(form.publicProfile.slug),
          theme: form.publicProfile.theme,
          tagline: form.publicProfile.tagline.trim(),
          whatsapp: form.publicProfile.whatsapp.trim(),
          whatsappLink: form.publicProfile.whatsappLink.trim(),
          hours: form.publicProfile.hours.trim(),
          mapUrl: form.publicProfile.mapUrl.trim(),
          social: Object.fromEntries(
            Object.entries(form.publicProfile.social).map(([k, v]) => [k, String(v || '').trim()])
          ),
          payment: Object.fromEntries(
            Object.entries(form.publicProfile.payment).map(([k, v]) => [k, String(v || '').trim()])
          ),
          licenses: {
            ...form.publicProfile.licenses,
            otherLicenses: form.publicProfile.licenses.otherLicenses
              .map((l) => ({ name: l.name.trim(), number: l.number.trim() }))
              .filter((l) => l.name || l.number),
          },
          testimonials: form.publicProfile.testimonials
            .map((t) => ({
              ...t,
              name: t.name.trim(),
              role: t.role.trim(),
              text: t.text.trim(),
              photoUrl: t.photoUrl.trim(),
            }))
            .filter((t) => t.name && t.text),
        },
      };
      const res = await api.put<{
        message: string;
        profile: any;
        saved: boolean;
        updatedAt: string;
        publicSlug?: string;
      }>('/api/settings/business-profile', payload);
      setForm(normalizeLoaded(res.profile));
      setSaved(true);
      setUpdatedAt(res.updatedAt || null);
      if (res.publicSlug) setServerSlug(res.publicSlug);
      setDirty(false);
      setOk(res.message || 'Business profile saved.');
    } catch (e: any) {
      setErr(e?.message || 'Could not save the business profile.');
    } finally {
      setSaving(false);
    }
  };

  const effectiveSlug = useMemo(
    () => effectivePublicSlug('', form.publicProfile.slug, form.businessName) || serverSlug || 'business',
    [form.publicProfile.slug, form.businessName, serverSlug]
  );
  const publicPath = publicBusinessPath(effectiveSlug);
  const publicUrl = `${origin}${publicPath}`;

  const copyPublicLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setErr('Could not copy the link. Copy it manually from the field above.');
    }
  };

  const catalogSettings = form.publicProfile.catalog;
  const selectedCatalogTheme = getCatalogTheme(catalogSettings.theme);
  const catalogPath = publicCatalogPath(effectiveSlug);
  const catalogUrl = `${origin}${catalogPath}`;
  const catalogPreviewUrl = `${catalogUrl}?theme=${encodeURIComponent(selectedCatalogTheme.id)}`;
  const catalogProductPreviewUrl = `${origin}${publicCatalogProductPath(effectiveSlug, 0)}?theme=${encodeURIComponent(
    selectedCatalogTheme.id
  )}`;
  const catalogPaymentUrl = `${origin}${publicCatalogPaymentPath(effectiveSlug)}`;

  const recommendedCatalogTheme = useMemo(
    () =>
      recommendCatalogTheme(
        [form.businessType, form.businessCategory, ...form.businessSegments].filter(Boolean).join(' ')
      ),
    [form.businessType, form.businessCategory, form.businessSegments]
  );

  const catalogThemesShown = useMemo(() => {
    const groups =
      catalogGroup === 'All'
        ? CATALOG_THEME_GROUPS
        : CATALOG_THEME_GROUPS.filter((group) => group.name === catalogGroup);
    return groups.flatMap((group) => group.themes);
  }, [catalogGroup]);

  const copyCatalogLink = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCatalog(label);
      window.setTimeout(() => setCopiedCatalog(''), 2000);
    } catch {
      setErr('Could not copy the link. Copy it manually from the field.');
    }
  };

  const catalogToggles: Array<{
    key: 'showTypeLinks' | 'showPaymentLink' | 'showProfileLink' | 'acceptOrders';
    label: string;
    help: string;
    icon: React.ReactNode;
  }> = [
    {
      key: 'showTypeLinks',
      label: 'Ecommerce type links',
      help: 'Show "Shop by type" chips (category links) at the top of the storefront.',
      icon: <Tags className="w-4 h-4 text-slate-500" />,
    },
    {
      key: 'showPaymentLink',
      label: 'Payment link & details',
      help: 'Show UPI and bank payment details on the catalog and the payment link in navigation.',
      icon: <Banknote className="w-4 h-4 text-slate-500" />,
    },
    {
      key: 'showProfileLink',
      label: 'Business profile link',
      help: 'Link the catalog header and footer back to your main business profile page.',
      icon: <Globe className="w-4 h-4 text-slate-500" />,
    },
    {
      key: 'acceptOrders',
      label: 'Accept online orders',
      help: 'Let visitors add products to the cart and place orders with their name and mobile number.',
      icon: <ShoppingCart className="w-4 h-4 text-slate-500" />,
    },
  ];

  const filteredThemes = useMemo(() => {
    const query = themeSearch.trim().toLowerCase();
    return BUSINESS_THEMES.filter((theme) => {
      if (themeCategory !== 'All' && theme.category !== themeCategory) return false;
      if (query && !theme.name.toLowerCase().includes(query) && !theme.id.includes(query)) return false;
      return true;
    });
  }, [themeCategory, themeSearch]);

  if (loading) {
    return (
      <div
        id="business-profile"
        className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500 flex items-center gap-2"
      >
        <RefreshCw className="w-4 h-4 animate-spin" /> Loading business profile...
      </div>
    );
  }

  if (loadError) {
    return (
      <div id="business-profile" className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 mb-2">
          <Building2 className="w-4 h-4 text-slate-500" /> Business Profile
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

  const segmentSuggestions = SEGMENTS.map((s) => s.value).filter((v) => !form.businessSegments.includes(v));
  const selectedTheme = getBusinessTheme(form.publicProfile.theme);
  const selectedLayout = getBusinessLayout(form.publicProfile.layout);

  return (
    <div id="business-profile" className="bg-white rounded-xl border border-slate-200 shadow-sm scroll-mt-24">
      <form onSubmit={handleSave} noValidate>
        {/* Header */}
        <div className="p-6 border-b border-slate-200">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-brand-600" /> Business Profile
              </h2>
              <p className="text-sm text-slate-600 mt-1 max-w-3xl">
                These details power the AI content generator, the Product Master catalog and your public single-page
                business website. Use the tabs below to edit each section. Products live in the dedicated{' '}
                <Link href="/products" className="text-brand-700 font-medium hover:underline inline-flex items-center gap-0.5">
                  Product Master <ExternalLink className="w-3 h-3" />
                </Link>{' '}
                tab.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-medium border inline-flex items-center gap-1 ${
                  saved
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {saved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                {saved ? 'Saved' : 'Built-in default (not saved yet)'}
              </span>
            </div>
          </div>
          {updatedAt && (
            <p className="text-xs text-slate-500 mt-2">Last updated: {new Date(updatedAt).toLocaleString('en-IN')}</p>
          )}
        </div>

        {/* Section tabs */}
        <div className="border-b border-slate-200 bg-white px-4 pt-4 sm:px-6">
          <div
            role="tablist"
            aria-label="Business profile sections"
            className="flex gap-1 overflow-x-auto pb-px"
          >
            {PROFILE_TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-bp-tab={t.id}
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-t-lg border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-brand-600 bg-brand-50/60 text-brand-700'
                      : 'border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" /> {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-slate-50/60 p-4 sm:p-6 space-y-5">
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

          <fieldset disabled={saving} className="space-y-5 min-w-0">
            <div className={tab === 'business' ? 'space-y-5' : 'hidden'} data-bp-tab-panel="business">
            {/* 1. Basic info */}
            <section className={sectionCardClass()} data-bp-section="business-info">
              {sectionTitle(<Building2 className="w-4 h-4" />, 'Business Information')}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-4">
                <div>
                  <FieldLabel htmlFor="bp-business-name" required>
                    Business name
                  </FieldLabel>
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
                  <FieldLabel htmlFor="bp-business-category">Business category</FieldLabel>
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
                  <FieldLabel htmlFor="bp-business-type">Business type</FieldLabel>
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
                  <FieldLabel htmlFor="bp-mobile">
                    <Phone className="w-3 h-3 inline mr-1 -mt-0.5" /> Mobile number
                  </FieldLabel>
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
                  <FieldLabel htmlFor="bp-email">
                    <Mail className="w-3 h-3 inline mr-1 -mt-0.5" /> Email address
                  </FieldLabel>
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
                  <FieldLabel htmlFor="bp-website">
                    <Globe className="w-3 h-3 inline mr-1 -mt-0.5" /> Website
                  </FieldLabel>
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
                  <FieldLabel htmlFor="bp-address">
                    <MapPin className="w-3 h-3 inline mr-1 -mt-0.5" /> Address
                  </FieldLabel>
                  <textarea
                    id="bp-address"
                    rows={2}
                    value={form.address}
                    onChange={(e) => patch({ address: e.target.value })}
                    placeholder="Full business address (street, city, state, pincode)"
                    className={smallTextarea()}
                  />
                </div>
                <div className="md:col-span-2">
                  <FieldLabel htmlFor="bp-about">About business</FieldLabel>
                  <textarea
                    id="bp-about"
                    rows={3}
                    value={form.about}
                    onChange={(e) => patch({ about: e.target.value })}
                    placeholder="What does the business do, who does it serve, and what makes it different?"
                    className={smallTextarea()}
                  />
                </div>
              </div>
            </section>

            {/* 2. Brand voice & CTA */}
            <section className={sectionCardClass()} data-bp-section="brand-voice">
              {sectionTitle(<Sparkles className="w-4 h-4" />, 'Brand Voice & Call-to-Action')}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-4">
                <div>
                  <FieldLabel htmlFor="bp-brand-voice">Brand voice</FieldLabel>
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
                  <FieldLabel htmlFor="bp-cta-text">Default CTA text</FieldLabel>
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
                  <FieldLabel htmlFor="bp-cta-phone">CTA phone</FieldLabel>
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
                  <FieldLabel htmlFor="bp-cta-website">CTA website</FieldLabel>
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

            </div>

            <div className={tab === 'images' ? 'space-y-5' : 'hidden'} data-bp-tab-panel="images">
            {/* 3. Logo + profile photo */}
            <section className={sectionCardClass()} data-bp-section="media">
              {sectionTitle(<Camera className="w-4 h-4" />, 'Logo & Profile Photo')}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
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
                ].map((slot) => (
                  <div key={slot.key} className="rounded-lg border border-slate-200 p-3 bg-slate-50/50">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-medium text-slate-700">{slot.label}</span>
                      {slot.value && (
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
                          disabled={uploading !== null || saving}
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
                        <p className="text-[11px] text-slate-500 mt-1">JPG / PNG / WebP / GIF · max {MAX_IMAGE_MB} MB</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 7. Photo gallery */}
            <section className={sectionCardClass()} data-bp-section="gallery">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                      <ImageIcon className="w-4 h-4" />
                    </span>
                    Business Photos (gallery)
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Photos of your shop, office, team, products or warehouse — displayed in the gallery on your public
                    business page.
                  </p>
                </div>
                {(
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
                    <div
                      key={`${url}-${idx}`}
                      className="relative group aspect-square rounded-lg border border-slate-200 bg-white overflow-hidden"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={resolveMediaUrl(url)}
                        alt={`Business photo ${idx + 1}`}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                      {(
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

            </div>

            <div className={tab === 'content' ? 'space-y-5' : 'hidden'} data-bp-tab-panel="content">
            {/* 4. Business segments */}
            <section className={sectionCardClass()} data-bp-section="segments">
              {sectionTitle(
                <Tags className="w-4 h-4" />,
                'Business Segments',
                'Which customer segments does the business serve (e.g. FMCG, Medical, Retail Trader, Wholesaler)?'
              )}
              <div className="flex flex-wrap gap-2">
                {form.businessSegments.map((seg) => (
                  <span
                    key={seg}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-brand-50 border border-brand-200 text-xs font-medium text-brand-800"
                  >
                    {seg}
                    {(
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
              {(
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {segmentSuggestions.map((seg) => (
                      <button
                        key={seg}
                        type="button"
                        onClick={() => patch({ businessSegments: [...form.businessSegments, seg] })}
                        className="px-2 py-1 rounded-md border border-dashed border-slate-300 text-[11px] text-slate-600 hover:border-brand-400 hover:text-brand-700 inline-flex items-center gap-1"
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
                      placeholder="Add a custom segment..."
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
                      className="h-10 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap"
                    >
                      Add
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* 5. Topics */}
            <section className={sectionCardClass()} data-bp-section="topics">
              {sectionTitle(
                <Sparkles className="w-4 h-4" />,
                'Topics (for content planning)',
                'Topics to create content around — products, features, offers, seasons and customer problems.'
              )}
              <div className="flex flex-wrap gap-2">
                {form.topics.map((topic, idx) => (
                  <span
                    key={`${topic}-${idx}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs text-slate-800"
                  >
                    {topic}
                    {(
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
              {(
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
                    className="h-10 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add topic
                  </button>
                </div>
              )}
            </section>

            {/* 6. FAQs */}
            <section className={sectionCardClass()} data-bp-section="faqs">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                      <HelpCircle className="w-4 h-4" />
                    </span>
                    FAQs (customer answers)
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Common customer questions and accurate answers — shown on your public business page and used by
                    the AI team for reference.
                  </p>
                </div>
                {(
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
                  No FAQs added yet. Example: Q: &ldquo;Do you provide GST billing software?&rdquo; A: &ldquo;Yes,
                  MargERP GST billing software with training &amp; support.&rdquo;
                </p>
              ) : (
                <div className="space-y-3">
                  {form.faqs.map((faq, idx) => (
                    <div key={idx} className="rounded-lg border border-slate-200 p-3 bg-slate-50/40 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase text-slate-500">FAQ {idx + 1}</span>
                        {(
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
                        placeholder="Question (what do customers ask?)"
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
                        placeholder="Answer"
                        className={smallTextarea()}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            </div>

            {/* 8. Public business page */}
            <section className={tab === 'design' ? 'space-y-5' : 'hidden'} data-bp-tab-panel="design" data-bp-section="public-page">
              <div className="rounded-xl border border-brand-100 bg-gradient-to-br from-brand-50 via-white to-amber-50 p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      <Globe className="w-4 h-4 text-brand-600" /> Public Business Page
                    </h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed max-w-2xl">
                      Your shareable single-page business website — business info, location, social links, Product
                      Master catalog, payment details and licences, all in one place. Pick a layout for structure and
                      a theme for colours.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      data-bp-selected-layout
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border bg-white border-slate-200 text-slate-700"
                    >
                      <LayoutGrid className="w-3 h-3" /> {selectedLayout.name}
                    </span>
                    <span
                      data-bp-selected-theme
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border"
                      style={{
                        backgroundColor: selectedTheme.vars['--bp-soft'],
                        borderColor: selectedTheme.vars['--bp-line'],
                        color: selectedTheme.vars['--bp-text'],
                      }}
                    >
                      <Palette className="w-3 h-3" /> {selectedTheme.name}
                    </span>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div>
                    <FieldLabel htmlFor="bp-public-slug">Page link (slug)</FieldLabel>
                    <div className="flex h-10 rounded-lg border border-slate-300 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-brand-500 focus-within:border-brand-500">
                      <span className="hidden sm:flex items-center px-3 text-xs text-slate-500 bg-slate-50 border-r border-slate-200 whitespace-nowrap">
                        /business/
                      </span>
                      <input
                        id="bp-public-slug"
                        type="text"
                        value={form.publicProfile.slug}
                        onChange={(e) => patchPublic({ slug: slugifyBusinessSlug(e.target.value) })}
                        placeholder={slugifyBusinessSlug(form.businessName) || 'your-business-name'}
                        className="flex-1 min-w-0 px-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none bg-white"
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      Leave empty to auto-generate from the business name. Current page:{' '}
                      <span className="font-medium text-slate-700">{publicPath}</span>
                    </p>
                  </div>
                  <div>
                    <FieldLabel>Shareable link</FieldLabel>
                    <div className="flex gap-2">
                      <input
                        readOnly
                        value={publicUrl}
                        aria-label="Public business page URL"
                        className={smallInput('flex-1 min-w-0 bg-white text-xs')}
                      />
                      <button
                        type="button"
                        onClick={() => void copyPublicLink()}
                        className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 shrink-0 transition-colors"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                      <Link
                        href={publicPath}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-10 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open
                      </Link>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      {dirty ? 'Save the profile first so the public link shows your latest details.' : 'Anyone with this link can view your business page.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Online catalog storefront design */}
              <div
                className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4"
                data-bp-section="catalog-design"
                data-catalog-design
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      <Store className="w-4 h-4 text-slate-500" /> Online Catalog Storefront
                      <span className="text-[11px] font-medium text-slate-500">({CATALOG_THEMES.length} designs)</span>
                    </h4>
                    <p className="text-xs text-slate-500 mt-1 max-w-2xl">
                      Your ecommerce-style catalog with a page for every product, search by name, company, category or
                      rate, cart and online ordering. Pick a design for your business segment — each design changes
                      colours, header, card style and layout.
                    </p>
                  </div>
                  <span
                    data-catalog-selected-theme
                    data-catalog-selected-theme-id={selectedCatalogTheme.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border"
                    style={{
                      backgroundColor: selectedCatalogTheme.vars.soft,
                      borderColor: selectedCatalogTheme.vars.line,
                      color: selectedCatalogTheme.vars.text,
                    }}
                  >
                    <Palette className="w-3 h-3" /> {selectedCatalogTheme.name}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div>
                    <FieldLabel htmlFor="bp-catalog-heading">Catalog heading (optional)</FieldLabel>
                    <input
                      id="bp-catalog-heading"
                      type="text"
                      value={catalogSettings.heading}
                      onChange={(e) => patchCatalog({ heading: e.target.value })}
                      placeholder={`${form.businessName.trim() || 'Your business'} Online Catalog`}
                      maxLength={120}
                      data-catalog-heading
                      className={smallInput()}
                    />
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      Shown as the big title on your catalog storefront. Leave empty to use the default.
                    </p>
                  </div>
                  <div>
                    <FieldLabel>Catalog links</FieldLabel>
                    <div className="flex gap-2">
                      <input
                        readOnly
                        value={catalogUrl}
                        aria-label="Catalog storefront URL"
                        data-catalog-url
                        className={smallInput('flex-1 min-w-0 bg-white text-xs')}
                      />
                      <button
                        type="button"
                        onClick={() => void copyCatalogLink('catalog', catalogUrl)}
                        className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 shrink-0 transition-colors"
                      >
                        {copiedCatalog === 'catalog' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedCatalog === 'catalog' ? 'Copied' : 'Copy'}
                      </button>
                      <Link
                        href={`${catalogPath}?theme=${encodeURIComponent(selectedCatalogTheme.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-catalog-open-storefront
                        className="h-10 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Preview
                      </Link>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      Share this ecommerce-style link with customers. It includes a page for every product.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-catalog-toggles>
                  {catalogToggles.map((toggle) => {
                    const enabled = Boolean(catalogSettings[toggle.key]);
                    return (
                      <label
                        key={toggle.key}
                        className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                          enabled ? 'border-indigo-200 bg-indigo-50/40' : 'border-slate-200 bg-white'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) => patchCatalog({ [toggle.key]: e.target.checked })}
                          data-catalog-toggle={toggle.key}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                            {toggle.icon} {toggle.label}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">{toggle.help}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>

                {/* Recommended + segment presets */}
                <div className="rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/70 via-white to-amber-50/60 p-3.5 space-y-3" data-catalog-recommended>
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> Recommended for your business type
                      </p>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Based on{' '}
                        <span className="font-medium text-slate-800">
                          {[form.businessType, form.businessCategory, ...form.businessSegments]
                            .filter(Boolean)
                            .slice(0, 3)
                            .join(', ') || 'your business profile'}
                        </span>
                        : <span className="font-semibold text-slate-900">{recommendedCatalogTheme.name}</span> —{' '}
                        {recommendedCatalogTheme.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => patchCatalog({ theme: recommendedCatalogTheme.id })}
                      data-catalog-apply-recommended
                      className={`h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                        catalogSettings.theme === recommendedCatalogTheme.id
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                      }`}
                    >
                      {catalogSettings.theme === recommendedCatalogTheme.id ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> Applied
                        </>
                      ) : (
                        <>Apply {recommendedCatalogTheme.name}</>
                      )}
                    </button>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                      Segment-wise designs
                    </p>
                    <div className="flex flex-wrap gap-1.5" data-catalog-segment-presets>
                      {CATALOG_SEGMENT_PRESETS.map((preset) => {
                        const theme = getCatalogTheme(preset.themeId);
                        const active = catalogSettings.theme === preset.themeId;
                        return (
                          <button
                            key={preset.segment}
                            type="button"
                            title={`${theme.name} — ${preset.note}`}
                            data-catalog-segment-preset={preset.segment}
                            data-catalog-theme-target={preset.themeId}
                            onClick={() => patchCatalog({ theme: preset.themeId })}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              active
                                ? 'border-indigo-500 bg-indigo-600 text-white'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:bg-indigo-50/60'
                            }`}
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-full border"
                              style={{ backgroundColor: theme.vars.accent, borderColor: theme.vars.line }}
                            />
                            {preset.segment}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Catalog theme picker with live previews */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5" data-catalog-groups>
                    {['All', ...CATALOG_THEME_GROUPS.map((group) => group.name)].map((group) => {
                      const active = catalogGroup === group;
                      return (
                        <button
                          key={group}
                          type="button"
                          onClick={() => setCatalogGroup(group)}
                          data-catalog-group={group}
                          aria-pressed={active}
                          className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-colors ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          {group}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[520px] overflow-y-auto pr-1" data-catalog-theme-grid>
                    {catalogThemesShown.map((theme) => {
                      const active = catalogSettings.theme === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          data-catalog-theme={theme.id}
                          onClick={() => patchCatalog({ theme: theme.id })}
                          aria-pressed={active}
                          className={`text-left rounded-xl border p-2.5 transition-all ${
                            active
                              ? 'border-indigo-500 ring-2 ring-indigo-500/30 bg-indigo-50/40'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm'
                          }`}
                        >
                          <CatalogThemePreview theme={theme} />
                          <div className="mt-2 flex items-center justify-between gap-1">
                            <span className="text-xs font-semibold text-slate-800 truncate">{theme.name}</span>
                            {active ? (
                              <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            ) : (
                              <span className="text-[10px] font-medium text-slate-400 shrink-0 capitalize">
                                {theme.style}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[10px] font-medium text-slate-500">
                            {theme.segment} · {theme.group}
                          </p>
                          <p className="mt-0.5 text-[10px] leading-relaxed text-slate-400">{theme.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Other catalog links */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5" data-catalog-links>
                  <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-slate-500" /> Catalog page links
                  </p>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                    {[
                      {
                        key: 'product',
                        label: 'Product page preview (first product)',
                        value: catalogProductPreviewUrl,
                        help: 'Every product gets its own page with photos, details, quantity and Add to Cart.',
                      },
                      {
                        key: 'payment',
                        label: 'Payment link',
                        value: catalogPaymentUrl,
                        help: 'Opens the payment details section of the catalog (when payment link is enabled).',
                      },
                      {
                        key: 'profile',
                        label: 'Business profile link',
                        value: `${origin}${publicPath}`,
                        help: 'Your single-page business profile website.',
                      },
                    ].map((row) => (
                      <div key={row.key} className={row.key === 'profile' ? 'lg:col-span-2' : ''}>
                        <p className="text-[11px] font-semibold text-slate-700 mb-1">{row.label}</p>
                        <div className="flex gap-2">
                          <input
                            readOnly
                            value={row.value}
                            aria-label={row.label}
                            data-catalog-link={row.key}
                            className={smallInput('flex-1 min-w-0 bg-white text-xs')}
                          />
                          <button
                            type="button"
                            onClick={() => void copyCatalogLink(row.key, row.value)}
                            className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 shrink-0 transition-colors"
                          >
                            {copiedCatalog === row.key ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {copiedCatalog === row.key ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1">{row.help}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
                    <Eye className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    Preview links open the selected design before you save. Save the profile to publish it for everyone.
                  </p>
                </div>
              </div>

              {/* Layout picker */}
              <div
                className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4"
                data-bp-layout-picker
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      <LayoutGrid className="w-4 h-4 text-slate-500" /> Page Design
                      <span className="text-[11px] font-medium text-slate-500">({BUSINESS_LAYOUTS.length} layouts)</span>
                    </h4>
                    <p className="text-xs text-slate-500 mt-1">
                      Each design changes the structure of your public page — hero, tabs, product cards and sections —
                      and works with every colour theme.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {BUSINESS_LAYOUTS.map((layout) => {
                    const active = form.publicProfile.layout === layout.id;
                    return (
                      <button
                        key={layout.id}
                        type="button"
                        data-bp-layout={layout.id}
                        onClick={() => patchPublic({ layout: layout.id })}
                        aria-pressed={active}
                        className={`rounded-xl border p-3 text-left transition-all ${
                          active
                            ? 'border-brand-500 ring-2 ring-brand-500/30 bg-brand-50/40'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm'
                        }`}
                      >
                        <LayoutPreview layout={layout.id} theme={selectedTheme} />
                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900">{layout.name}</span>
                          {active && <Check className="w-4 h-4 shrink-0 text-brand-600" />}
                        </div>
                        <p className="mt-0.5 text-[11px] font-medium text-brand-700">{layout.tagline}</p>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{layout.description}</p>
                        <p className="mt-1.5 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          Best for: {layout.bestFor}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Theme picker */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      <Palette className="w-4 h-4 text-slate-500" /> Colour Theme
                      <span className="text-[11px] font-medium text-slate-500">({BUSINESS_THEMES.length} themes)</span>
                    </h4>
                    <p className="text-xs text-slate-500 mt-1">
                      Pick colours for your public page. The selected page design stays the same while colours, chips
                      and buttons adapt.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      value={themeSearch}
                      onChange={(e) => setThemeSearch(e.target.value)}
                      placeholder="Search themes..."
                      aria-label="Search themes"
                      className={smallInput('w-44')}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {THEME_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setThemeCategory(cat)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        themeCategory === cat
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {filteredThemes.map((theme) => {
                    const active = form.publicProfile.theme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => patchPublic({ theme: theme.id })}
                        aria-pressed={active}
                        className={`text-left rounded-lg border p-2.5 transition-all ${
                          active
                            ? 'border-brand-500 ring-2 ring-brand-500/30 bg-brand-50/40'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm'
                        }`}
                      >
                        <div
                          className="h-12 rounded-md flex items-end p-1.5 gap-1 relative overflow-hidden"
                          style={{ background: theme.vars['--bp-hero'] }}
                        >
                          <span
                            className="h-5 flex-1 rounded-sm"
                            style={{ backgroundColor: theme.vars['--bp-surface'] }}
                          />
                          <span
                            className="h-7 w-7 rounded-full border-2"
                            style={{
                              backgroundColor: theme.vars['--bp-chip-bg'],
                              borderColor: theme.vars['--bp-accent'],
                            }}
                          />
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-slate-800 truncate">{theme.name}</span>
                          {active && <Check className="w-3.5 h-3.5 text-brand-600 shrink-0" />}
                        </div>
                        <span className="text-[10px] text-slate-500">{theme.category}</span>
                      </button>
                    );
                  })}
                  {filteredThemes.length === 0 && (
                    <p className="col-span-full text-xs text-slate-400 text-center py-6">
                      No themes match your search.
                    </p>
                  )}
                </div>
              </div>

            </section>
            <div className={tab === 'licences' ? 'space-y-5' : 'hidden'} data-bp-tab-panel="licences" data-bp-section="licences">
              {/* Licences */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      <FileBadge className="w-4 h-4 text-slate-500" /> Licences & Registrations
                    </h4>
                    <p className="text-xs text-slate-500 mt-1">
                      Shown on the public page to build customer trust. Leave any field empty if not applicable.
                    </p>
                  </div>
                  {(
                    <button
                      type="button"
                      onClick={() =>
                        patch({
                          publicProfile: {
                            ...form.publicProfile,
                            licenses: {
                              ...form.publicProfile.licenses,
                              otherLicenses: [...form.publicProfile.licenses.otherLicenses, { name: '', number: '' }],
                            },
                          },
                        })
                      }
                      className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add licence
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-4">
                  {(
                    [
                      ['gstin', 'GSTIN'],
                      ['pan', 'PAN'],
                      ['fssai', 'FSSAI licence number'],
                      ['foodLicense', 'Food licence'],
                      ['drugLicense', 'Drug licence'],
                      ['tradeLicense', 'Trade licence'],
                      ['msme', 'MSME / Udyam registration'],
                      ['shopEstablishment', 'Shop & Establishment registration'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <FieldLabel htmlFor={`bp-lic-${key}`}>{label}</FieldLabel>
                      <input
                        id={`bp-lic-${key}`}
                        type="text"
                        value={form.publicProfile.licenses[key]}
                        onChange={(e) => patchLicenses(key, e.target.value)}
                        placeholder={label}
                        className={smallInput()}
                      />
                    </div>
                  ))}
                </div>
                {form.publicProfile.licenses.otherLicenses.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-600">Other licences</p>
                    {form.publicProfile.licenses.otherLicenses.map((lic, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-center">
                        <input
                          type="text"
                          aria-label={`Other licence ${idx + 1} name`}
                          value={lic.name}
                          onChange={(e) => {
                            const otherLicenses = form.publicProfile.licenses.otherLicenses.slice();
                            otherLicenses[idx] = { ...otherLicenses[idx], name: e.target.value };
                            patch({
                              publicProfile: {
                                ...form.publicProfile,
                                licenses: { ...form.publicProfile.licenses, otherLicenses },
                              },
                            });
                          }}
                          placeholder="Licence name"
                          className={smallInput()}
                        />
                        <input
                          type="text"
                          aria-label={`Other licence ${idx + 1} number`}
                          value={lic.number}
                          onChange={(e) => {
                            const otherLicenses = form.publicProfile.licenses.otherLicenses.slice();
                            otherLicenses[idx] = { ...otherLicenses[idx], number: e.target.value };
                            patch({
                              publicProfile: {
                                ...form.publicProfile,
                                licenses: { ...form.publicProfile.licenses, otherLicenses },
                              },
                            });
                          }}
                          placeholder="Licence number"
                          className={smallInput()}
                        />
                        {(
                          <button
                            type="button"
                            aria-label={`Remove other licence ${idx + 1}`}
                            onClick={() =>
                              patch({
                                publicProfile: {
                                  ...form.publicProfile,
                                  licenses: {
                                    ...form.publicProfile.licenses,
                                    otherLicenses: form.publicProfile.licenses.otherLicenses.filter(
                                      (_, i) => i !== idx
                                    ),
                                  },
                                },
                              })
                            }
                            className="h-10 px-2.5 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 inline-flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className={tab === 'payment' ? 'space-y-5' : 'hidden'} data-bp-tab-panel="payment" data-bp-section="payment">
              {/* Payment details */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
                <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Banknote className="w-4 h-4 text-slate-500" /> Payment & UPI Details
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-4">
                  <div>
                    <FieldLabel htmlFor="bp-pay-upi">UPI ID</FieldLabel>
                    <input
                      id="bp-pay-upi"
                      type="text"
                      value={form.publicProfile.payment.upiId}
                      onChange={(e) => patchPayment('upiId', e.target.value)}
                      placeholder="e.g. business@upi"
                      className={smallInput()}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-pay-upi-name">UPI account name</FieldLabel>
                    <input
                      id="bp-pay-upi-name"
                      type="text"
                      value={form.publicProfile.payment.upiName}
                      onChange={(e) => patchPayment('upiName', e.target.value)}
                      placeholder="e.g. Ritesh Enterprises"
                      className={smallInput()}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-pay-bank">Bank name</FieldLabel>
                    <input
                      id="bp-pay-bank"
                      type="text"
                      value={form.publicProfile.payment.bankName}
                      onChange={(e) => patchPayment('bankName', e.target.value)}
                      placeholder="e.g. State Bank of India"
                      className={smallInput()}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-pay-holder">Account holder name</FieldLabel>
                    <input
                      id="bp-pay-holder"
                      type="text"
                      value={form.publicProfile.payment.accountHolder}
                      onChange={(e) => patchPayment('accountHolder', e.target.value)}
                      placeholder="Name on bank account"
                      className={smallInput()}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-pay-account">Account number</FieldLabel>
                    <input
                      id="bp-pay-account"
                      type="text"
                      value={form.publicProfile.payment.accountNumber}
                      onChange={(e) => patchPayment('accountNumber', e.target.value)}
                      placeholder="Bank account number"
                      className={smallInput()}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-pay-ifsc">IFSC code</FieldLabel>
                    <input
                      id="bp-pay-ifsc"
                      type="text"
                      value={form.publicProfile.payment.ifsc}
                      onChange={(e) => patchPayment('ifsc', e.target.value)}
                      placeholder="e.g. SBIN0001234"
                      className={smallInput()}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-pay-branch">Branch</FieldLabel>
                    <input
                      id="bp-pay-branch"
                      type="text"
                      value={form.publicProfile.payment.branch}
                      onChange={(e) => patchPayment('branch', e.target.value)}
                      placeholder="e.g. Main Branch, Indore"
                      className={smallInput()}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-pay-note">Payment note</FieldLabel>
                    <input
                      id="bp-pay-note"
                      type="text"
                      value={form.publicProfile.payment.note}
                      onChange={(e) => patchPayment('note', e.target.value)}
                      placeholder="e.g. Share payment screenshot after transfer"
                      className={smallInput()}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-pay-gpay">Google Pay number / UPI</FieldLabel>
                    <input
                      id="bp-pay-gpay"
                      type="text"
                      value={form.publicProfile.payment.googlePay}
                      onChange={(e) => patchPayment('googlePay', e.target.value)}
                      placeholder="Optional"
                      className={smallInput()}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-pay-phonepe">PhonePe number / UPI</FieldLabel>
                    <input
                      id="bp-pay-phonepe"
                      type="text"
                      value={form.publicProfile.payment.phonePe}
                      onChange={(e) => patchPayment('phonePe', e.target.value)}
                      placeholder="Optional"
                      className={smallInput()}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-pay-paytm">Paytm number / UPI</FieldLabel>
                    <input
                      id="bp-pay-paytm"
                      type="text"
                      value={form.publicProfile.payment.paytm}
                      onChange={(e) => patchPayment('paytm', e.target.value)}
                      placeholder="Optional"
                      className={smallInput()}
                    />
                  </div>
                </div>
              </div>

            </div>

            <div className={tab === 'social' ? 'space-y-5' : 'hidden'} data-bp-tab-panel="social" data-bp-section="social">
              {/* Social links */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
                <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-slate-500" /> Social Accounts
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-4">
                  {(
                    [
                      ['facebook', 'Facebook'],
                      ['instagram', 'Instagram'],
                      ['youtube', 'YouTube'],
                      ['linkedin', 'LinkedIn'],
                      ['twitter', 'X / Twitter'],
                      ['website', 'Other website'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <FieldLabel htmlFor={`bp-social-${key}`}>{label}</FieldLabel>
                      <input
                        id={`bp-social-${key}`}
                        type="text"
                        value={form.publicProfile.social[key]}
                        onChange={(e) => patchSocial(key, e.target.value)}
                        placeholder={`https://...`}
                        className={smallInput()}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Public page content */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
                <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-slate-500" /> Public Page Content
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-4">
                  <div className="md:col-span-2">
                    <FieldLabel htmlFor="bp-public-tagline">Tagline / headline</FieldLabel>
                    <input
                      id="bp-public-tagline"
                      type="text"
                      value={form.publicProfile.tagline}
                      onChange={(e) => patchPublic({ tagline: e.target.value })}
                      placeholder="e.g. Trusted software & billing solutions for growing businesses"
                      className={smallInput()}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-public-whatsapp">
                      <Phone className="w-3 h-3 inline mr-1 -mt-0.5" /> Public contact number (WhatsApp)
                    </FieldLabel>
                    <input
                      id="bp-public-whatsapp"
                      type="text"
                      value={form.publicProfile.whatsapp}
                      onChange={(e) => patchPublic({ whatsapp: e.target.value })}
                      placeholder="e.g. +91 96049 19747"
                      className={smallInput()}
                    />
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      Customers can tap the contact button on your public page to chat directly.
                    </p>
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-public-whatsapp-link">
                      <UsersIcon className="w-3 h-3 inline mr-1 -mt-0.5" /> Community / group invite link
                    </FieldLabel>
                    <input
                      id="bp-public-whatsapp-link"
                      type="text"
                      value={form.publicProfile.whatsappLink}
                      onChange={(e) => patchPublic({ whatsappLink: e.target.value })}
                      placeholder="e.g. https://chat.whatsapp.com/..."
                      className={smallInput()}
                    />
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      Optional link for a group or channel — shown as a Join button.
                    </p>
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-public-hours">
                      <Clock className="w-3 h-3 inline mr-1 -mt-0.5" /> Business hours
                    </FieldLabel>
                    <input
                      id="bp-public-hours"
                      type="text"
                      value={form.publicProfile.hours}
                      onChange={(e) => patchPublic({ hours: e.target.value })}
                      placeholder="e.g. Mon–Sat: 10:00 AM – 8:00 PM"
                      className={smallInput()}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="bp-public-map">
                      <MapPin className="w-3 h-3 inline mr-1 -mt-0.5" /> Google Maps link
                    </FieldLabel>
                    <input
                      id="bp-public-map"
                      type="text"
                      value={form.publicProfile.mapUrl}
                      onChange={(e) => patchPublic({ mapUrl: e.target.value })}
                      placeholder="Paste a Google Maps share link (optional)"
                      className={smallInput()}
                    />
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      Leave empty to open Google Maps with your address from Business Information.
                    </p>
                  </div>
                </div>
              </div>

            </div>

            <div className={tab === 'testimonials' ? 'space-y-5' : 'hidden'} data-bp-tab-panel="testimonials" data-bp-section="testimonials">
              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      <MessageSquareQuote className="w-4 h-4 text-slate-500" /> Customer Testimonials
                    </h4>
                    <p className="text-xs text-slate-500 mt-1">
                      Show reviews and feedback from your customers on the public business page. Up to 30 testimonials.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={form.publicProfile.testimonials.length >= 30}
                    onClick={() =>
                      patchPublic({
                        testimonials: [
                          ...form.publicProfile.testimonials,
                          { name: '', role: '', text: '', rating: 0, photoUrl: '' },
                        ],
                      })
                    }
                    className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add testimonial
                  </button>
                </div>
                {form.publicProfile.testimonials.length === 0 ? (
                  <p className="text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg p-4 text-center">
                    No testimonials yet. Add customer reviews with a name, rating and short feedback.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {form.publicProfile.testimonials.map((t, idx) => (
                      <div key={idx} className="rounded-lg border border-slate-200 p-3 bg-slate-50/40 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase text-slate-500">Testimonial {idx + 1}</span>
                          <button
                            type="button"
                            onClick={() =>
                              patchPublic({
                                testimonials: form.publicProfile.testimonials.filter((_, i) => i !== idx),
                              })
                            }
                            className="text-xs text-red-600 hover:underline inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Remove
                          </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <FieldLabel htmlFor={'bp-testimonial-name-' + idx}>Customer name</FieldLabel>
                            <input
                              id={'bp-testimonial-name-' + idx}
                              type="text"
                              value={t.name}
                              onChange={(e) => patchTestimonial(idx, { name: e.target.value })}
                              placeholder="e.g. Rajesh Sharma"
                              className={smallInput()}
                            />
                          </div>
                          <div>
                            <FieldLabel htmlFor={'bp-testimonial-role-' + idx}>Role / business (optional)</FieldLabel>
                            <input
                              id={'bp-testimonial-role-' + idx}
                              type="text"
                              value={t.role}
                              onChange={(e) => patchTestimonial(idx, { role: e.target.value })}
                              placeholder="e.g. Retail shop owner, Indore"
                              className={smallInput()}
                            />
                          </div>
                          <div className="md:col-span-2">
                            <FieldLabel htmlFor={'bp-testimonial-text-' + idx}>Review</FieldLabel>
                            <textarea
                              id={'bp-testimonial-text-' + idx}
                              rows={2}
                              value={t.text}
                              onChange={(e) => patchTestimonial(idx, { text: e.target.value })}
                              placeholder="What did the customer say about your products or service?"
                              className={smallTextarea()}
                            />
                          </div>
                          <div>
                            <FieldLabel htmlFor={'bp-testimonial-rating-' + idx}>Rating</FieldLabel>
                            <select
                              id={'bp-testimonial-rating-' + idx}
                              value={String(t.rating)}
                              onChange={(e) => patchTestimonial(idx, { rating: Number(e.target.value) || 0 })}
                              className={smallInput()}
                            >
                              <option value="0">No rating</option>
                              <option value="5">5 stars - Excellent</option>
                              <option value="4">4 stars - Very good</option>
                              <option value="3">3 stars - Good</option>
                              <option value="2">2 stars - Fair</option>
                              <option value="1">1 star - Poor</option>
                            </select>
                          </div>
                          <div>
                            <FieldLabel htmlFor={'bp-testimonial-photo-' + idx}>Photo URL (optional)</FieldLabel>
                            <input
                              id={'bp-testimonial-photo-' + idx}
                              type="text"
                              value={t.photoUrl}
                              onChange={(e) => patchTestimonial(idx, { photoUrl: e.target.value })}
                              placeholder="https://..."
                              className={smallInput()}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

          </fieldset>
        </div>

        {/* Footer save bar */}
        <div className="sticky bottom-0 z-20 p-4 sm:px-6 border-t border-slate-200 bg-white/95 backdrop-blur rounded-b-xl shadow-[0_-8px_24px_-18px_rgba(15,23,42,0.35)] flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <UserIcon className="w-3.5 h-3.5" />
            Saving updates the business profile, public page settings and AI generation context. Products are managed in
            Product Master.
          </p>
          <button
            id="bp-save-btn"
            type="submit"
            disabled={saving || uploading !== null}
            className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
          >
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Saving...' : dirty ? 'Save business profile' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}

function UsersIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}
