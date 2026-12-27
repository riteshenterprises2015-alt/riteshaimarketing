'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Sparkles,
  Play,
  Image as ImageIcon,
  FileText,
  Hash,
  Copy,
  CheckCircle,
  Bot,
  RefreshCw,
  AlertCircle,
  Film,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useQueryParams } from '@/lib/useQueryParams';
import { SEGMENTS } from '@/lib/content-options';
import MediaStudio from './MediaStudio';
import GeminiConnectionCard, { GeminiSummary } from './GeminiConnectionCard';

interface AiStatus {
  provider: string;
  model?: string;
  mock: boolean;
  configured: boolean;
  message?: string;
  gemini?: GeminiSummary;
}

const PROVIDER_LABELS: Record<string, string> = {
  gemini: 'Google Gemini',
  nemotron: 'NVIDIA Nemotron',
  mock: 'Mock',
};

const CONTENT_TYPES = [
  { value: 'all', label: 'Complete Package', icon: Sparkles },
  { value: 'hook', label: 'Viral Hooks', icon: Play },
  { value: 'script', label: 'Video Script', icon: Play },
  { value: 'image_prompt', label: 'Image Prompt', icon: ImageIcon },
  { value: 'caption', label: 'Caption', icon: FileText },
  { value: 'hashtags', label: 'Hashtags', icon: Hash },
  { value: 'youtube', label: 'YouTube Title + Desc', icon: Play },
  { value: 'facebook', label: 'Facebook Post', icon: FileText },
  { value: 'instagram', label: 'Instagram Post', icon: FileText },
  { value: 'linkedin', label: 'LinkedIn Post', icon: FileText },
  { value: 'variation', label: 'Content Variations', icon: RefreshCw },
];

const TONES = ['professional', 'engaging', 'friendly', 'urgent', 'trustworthy'];
const PLATFORMS = ['instagram', 'facebook', 'linkedin', 'youtube'];

interface ContentItemOption {
  id: string;
  title: string;
}

export default function AIGeneratorPage() {
  const router = useRouter();
  const query = useQueryParams();
  const queryItemId = query?.get('contentItemId') || query?.get('content_item_id') || '';

  const [mode, setModeState] = useState<'text' | 'media'>('text');
  const tabParam = (query?.get('tab') || '').toLowerCase();

  useEffect(() => {
    if (tabParam === 'media' || tabParam === 'image-video' || tabParam === 'video' || tabParam === 'image') {
      setModeState('media');
    } else {
      setModeState('text');
    }
  }, [tabParam]);

  const switchMode = (next: 'text' | 'media') => {
    setModeState(next);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (next === 'media') params.set('tab', 'media');
      else params.delete('tab');
      const qs = params.toString();
      window.history.replaceState(null, '', `/content/generate${qs ? `?${qs}` : ''}`);
    }
  };

  const [contentType, setContentType] = useState('all');
  const [topic, setTopic] = useState('');
  const [customerProblem, setCustomerProblem] = useState('');
  const [productFeature, setProductFeature] = useState('');
  const [businessSegment, setBusinessSegment] = useState('fmcg');
  const [marketingOffer, setMarketingOffer] = useState('');
  const [cta, setCta] = useState('Call now for a free demo');
  const [brandVoice, setBrandVoice] = useState('professional, trustworthy, helpful');
  const [platform, setPlatform] = useState('instagram');
  const [tone, setTone] = useState('engaging');
  const [language, setLanguage] = useState('English');
  const [numVariations, setNumVariations] = useState(3);

  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [applying, setApplying] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [geminiRefreshTick, setGeminiRefreshTick] = useState(0);
  const [items, setItems] = useState<ContentItemOption[]>([]);
  const [targetItemId, setTargetItemId] = useState('');

  const refreshAiStatus = useCallback(() => {
    api.get<AiStatus>('/api/ai/status')
      .then((status) => setAiStatus(status))
      .catch(() => setAiStatus({ provider: 'unknown', mock: true, configured: false }));
    setGeminiRefreshTick((n) => n + 1);
  }, []);

  useEffect(() => {
    refreshAiStatus();
    api.get<{ items: ContentItemOption[] }>('/api/content/items?limit=300')
      .then((data) => setItems((data.items || []).map((i) => ({ id: i.id, title: i.title }))))
      .catch(() => setItems([]));
  }, [refreshAiStatus]);

  useEffect(() => {
    if (queryItemId) setTargetItemId(queryItemId);
  }, [queryItemId]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    setResult(null);
    try {
      const response = await api.post('/api/ai/generate', {
        content_type: contentType,
        topic: topic || undefined,
        customer_problem: customerProblem || undefined,
        product_feature: productFeature || undefined,
        business_segment: businessSegment || undefined,
        marketing_offer: marketingOffer || undefined,
        cta: cta || undefined,
        brand_voice: brandVoice || undefined,
        platform: platform || undefined,
        tone: tone || undefined,
        language: language || undefined,
        num_variations: contentType === 'variation' ? numVariations : undefined,
      });
      setResult(response);
    } catch (err: any) {
      setError(err.message || 'Generation failed');
    } finally {
      setLoading(false);
    }
  };

  const buildApplyPayload = (contentItemId: string) => {
    const payload: any = { content_item_id: contentItemId };
    if (!result) return payload;
    const text = typeof result.result === 'string' ? result.result : JSON.stringify(result.result, null, 2);
    if (cta) payload.cta = cta;

    switch (contentType) {
      case 'hook':
        payload.hook = text;
        break;
      case 'script':
        payload.script = text;
        break;
      case 'image_prompt':
        payload.image_prompt = text;
        break;
      case 'caption':
        payload.caption = text;
        payload.instagram_caption = text;
        break;
      case 'hashtags':
        payload.hashtags = text.split(/\s+/).map((h: string) => h.trim()).filter((h: string) => h.startsWith('#'));
        break;
      case 'youtube': {
        const titleMatch = text.match(/TITLE:\s*([^\n]+)/i);
        const descMatch = text.match(/DESCRIPTION:\s*([\s\S]+)/i);
        payload.youtube_title = titleMatch ? titleMatch[1].trim() : text.split('\n')[0].slice(0, 120);
        payload.youtube_description = descMatch ? descMatch[1].trim() : text;
        break;
      }
      case 'facebook':
        payload.facebook_caption = text;
        payload.caption = text;
        break;
      case 'instagram':
        payload.instagram_caption = text;
        payload.caption = text;
        break;
      case 'linkedin':
        payload.linkedin_post = text;
        break;
      case 'variation':
        payload.caption = text;
        break;
      case 'all':
      default: {
        const firstLine = text.split('\n').map((l: string) => l.trim()).find((l: string) => l.length > 0) || '';
        const tags = Array.from(new Set((text.match(/#[A-Za-z0-9_]+/g) || []))).slice(0, 20);
        payload.hook = firstLine.replace(/^#+\s*/, '').slice(0, 300) || undefined;
        payload.caption = text;
        payload.script = text;
        payload.facebook_caption = text;
        payload.instagram_caption = text;
        payload.linkedin_post = text;
        if (tags.length) payload.hashtags = tags;
        break;
      }
    }
    return payload;
  };

  const handleApplyToContent = async () => {
    if (!targetItemId) {
      setError('Select a content item to save this generated content into.');
      return;
    }
    setError('');
    setNotice('');
    setApplying(true);
    try {
      const res = await api.post<any>('/api/ai/apply-to-content', buildApplyPayload(targetItemId));
      setNotice(res.message || 'Saved as a new version. Redirecting...');
      router.push(`/content/items/${targetItemId}`);
    } catch (err: any) {
      setError(err.message || 'Failed to apply generated content');
      setApplying(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setNotice('Copied to clipboard.');
  };

  const bannerTone =
    !aiStatus || aiStatus.mock
      ? 'bg-amber-50 border-amber-200 text-amber-900'
      : aiStatus.provider === 'gemini'
        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
        : 'bg-blue-50 border-blue-200 text-blue-900';

  const statusBanner = (
    <div className={`p-3 rounded-lg border flex items-start gap-3 ${bannerTone}`}>
      <Bot className="w-5 h-5 mt-0.5 shrink-0" />
      <div>
        <p className="text-sm font-medium">
          {aiStatus === null
            ? 'Checking AI provider...'
            : aiStatus.mock
              ? 'MOCK AI mode'
              : `Real AI: ${PROVIDER_LABELS[aiStatus.provider] || aiStatus.provider}${
                  aiStatus.model ? ` (${aiStatus.model})` : ''
                }`}
        </p>
        <p className="text-xs opacity-80">
          {aiStatus?.message ||
            (aiStatus?.mock
              ? 'Paste a Google Gemini API key below (or set NEMOTRON_API_KEY and MOCK_AI=false on the server) for real generation.'
              : 'Connected to the configured AI provider.')}
        </p>
      </div>
    </div>
  );

  const modeTabs = (
    <div
      role="tablist"
      aria-label="Generator mode"
      className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm"
    >
      <button
        type="button"
        id="tab-text-generator"
        role="tab"
        aria-selected={mode === 'text'}
        onClick={() => switchMode('text')}
        className={`px-3 py-1.5 rounded-md text-sm font-medium inline-flex items-center gap-1.5 transition ${
          mode === 'text' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <FileText className="w-4 h-4" /> Text Generator
      </button>
      <button
        type="button"
        id="tab-media-studio"
        role="tab"
        aria-selected={mode === 'media'}
        onClick={() => switchMode('media')}
        className={`px-3 py-1.5 rounded-md text-sm font-medium inline-flex items-center gap-1.5 transition ${
          mode === 'media' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <Film className="w-4 h-4" /> Image &amp; Video
      </button>
    </div>
  );

  // ---------- Image & Video Studio view ----------
  if (mode === 'media') {
    return (
      <div className="min-h-screen bg-slate-50 py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-3 flex-wrap mb-5">
            <Link
              href="/content"
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-4 h-4" /> Content
            </Link>
            {modeTabs}
          </div>
          {queryItemId && (
            <div className="mb-5 p-3 rounded-lg border border-blue-200 bg-blue-50 text-blue-900 text-sm">
              Studio output content item <span className="font-mono text-xs">{queryItemId}</span> ke saath attach hoga
              (READY hone par). Purani approval clear ho jayegi — phir WhatsApp approval bhejein.
            </div>
          )}
          <GeminiConnectionCard onChanged={refreshAiStatus} className="mb-6" />
          <MediaStudio initialItemId={queryItemId} refreshSignal={geminiRefreshTick} />
        </div>
      </div>
    );
  }

  // ---------- Form view ----------
  if (!result) {
    return (
      <div className="min-h-screen bg-slate-50 py-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-3 flex-wrap mb-5">
            <Link href="/content" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900">
              <ArrowLeft className="w-4 h-4" /> Content
            </Link>
            {modeTabs}
          </div>

          {statusBanner}

          <GeminiConnectionCard onChanged={refreshAiStatus} className="my-5" />

          {queryItemId && (
            <div className="mb-5 p-3 rounded-lg border border-blue-200 bg-blue-50 text-blue-900 text-sm">
              Generating for content item <span className="font-mono text-xs">{queryItemId}</span>. After generating, click
              &ldquo;Apply to Content&rdquo; to save it as the next version.
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
            <div className="p-6 border-b border-slate-200">
              <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-blue-600" /> AI Content Generator
              </h1>
              <p className="text-slate-600 text-sm mt-1">
                Generate hooks, scripts, captions, hashtags and platform posts for MargERP FMCG &amp; Medical marketing.
              </p>
            </div>

            <div className="p-6">
              {error && (
                <div className="mb-5 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
                </div>
              )}
              <form onSubmit={handleGenerate} className="space-y-6">
                <div>
                  <span className="block text-sm font-medium text-slate-700 mb-2">What to generate</span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    {CONTENT_TYPES.map((t) => (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => setContentType(t.value)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition text-left ${
                          contentType === t.value
                            ? 'bg-blue-100 border-blue-300 text-blue-800'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'
                        }`}
                      >
                        <t.icon className="w-4 h-4 shrink-0" />
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="ai-topic" className="block text-sm font-medium text-slate-700 mb-2">
                    Business Topic <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="ai-topic"
                    type="text"
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                    placeholder="e.g. MargERP FMCG distribution software — expiry tracking & scheme management"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor="ai-problem" className="block text-sm font-medium text-slate-700 mb-2">Customer Problem</label>
                    <textarea
                      id="ai-problem"
                      rows={2}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                      placeholder="e.g. Expired stock losses and slow-moving near-expiry batches"
                      value={customerProblem}
                      onChange={(e) => setCustomerProblem(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="ai-feature" className="block text-sm font-medium text-slate-700 mb-2">Product Feature</label>
                    <textarea
                      id="ai-feature"
                      rows={2}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                      placeholder="e.g. Batch-wise expiry tracking, FEFO and near-expiry alerts"
                      value={productFeature}
                      onChange={(e) => setProductFeature(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  <div>
                    <label htmlFor="ai-segment" className="block text-sm font-medium text-slate-700 mb-2">Business Segment</label>
                    <select
                      id="ai-segment"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                      value={businessSegment}
                      onChange={(e) => setBusinessSegment(e.target.value)}
                    >
                      {SEGMENTS.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ai-offer" className="block text-sm font-medium text-slate-700 mb-2">Marketing Offer</label>
                    <input
                      id="ai-offer"
                      type="text"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                      placeholder="e.g. Free demo + onboarding support"
                      value={marketingOffer}
                      onChange={(e) => setMarketingOffer(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="ai-cta" className="block text-sm font-medium text-slate-700 mb-2">CTA</label>
                    <input
                      id="ai-cta"
                      type="text"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                      placeholder="Call now for free demo"
                      value={cta}
                      onChange={(e) => setCta(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  <div>
                    <label htmlFor="ai-voice" className="block text-sm font-medium text-slate-700 mb-2">Brand Voice</label>
                    <input
                      id="ai-voice"
                      type="text"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                      placeholder="professional, trustworthy, helpful"
                      value={brandVoice}
                      onChange={(e) => setBrandVoice(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="ai-tone" className="block text-sm font-medium text-slate-700 mb-2">Tone</label>
                    <select
                      id="ai-tone"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                      value={tone}
                      onChange={(e) => setTone(e.target.value)}
                    >
                      {TONES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ai-language" className="block text-sm font-medium text-slate-700 mb-2">Language</label>
                    <input
                      id="ai-language"
                      type="text"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                      placeholder="English / Hindi / Hinglish"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                    />
                  </div>
                </div>

                {contentType === 'variation' && (
                  <div className="max-w-xs">
                    <label htmlFor="ai-variations" className="block text-sm font-medium text-slate-700 mb-2">Number of Variations</label>
                    <input
                      id="ai-variations"
                      type="number"
                      min={1}
                      max={10}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                      value={numVariations}
                      onChange={(e) => setNumVariations(Number(e.target.value))}
                    />
                  </div>
                )}

                {['caption', 'all', 'facebook', 'instagram', 'linkedin'].includes(contentType) && (
                  <div className="max-w-xs">
                    <label htmlFor="ai-platform" className="block text-sm font-medium text-slate-700 mb-2">Target Platform</label>
                    <select
                      id="ai-platform"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                      value={platform}
                      onChange={(e) => setPlatform(e.target.value)}
                    >
                      {PLATFORMS.map((p) => (
                        <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex justify-center py-3 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md shadow-sm disabled:opacity-50 transition items-center gap-2"
                  >
                    {loading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" /> Generating...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" /> Generate Content
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Result view ----------
  const resultText = typeof result.result === 'string' ? result.result : JSON.stringify(result.result, null, 2);

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
          <button
            onClick={() => { setResult(null); setNotice(''); setError(''); }}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" /> Generate another
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            {modeTabs}
            <Link href="/content/items" className="text-xs text-slate-500 hover:text-blue-600">Content Items</Link>
          </div>
        </div>

        {notice && (
          <div className="mb-4 p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm">{notice}</div>
        )}
        {error && (
          <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
          </div>
        )}

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden mb-6">
          <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-lg font-bold text-slate-900 capitalize">Generated: {contentType.replace(/_/g, ' ')}</h2>
              <p className="text-sm text-slate-500">
                {result.mock ? 'Simulated output (MOCK AI)' : `Model: ${result.model}`}
              </p>
            </div>
            <span className={`px-2 py-1 rounded-full text-xs font-medium border ${result.mock ? 'bg-amber-100 text-amber-800 border-amber-200' : 'bg-green-100 text-green-800 border-green-200'}`}>
              {result.mock ? 'MOCK AI' : 'REAL AI'}
            </span>
          </div>

          <div className="p-6">
            <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">{resultText}</div>
            <div className="mt-6 flex items-center gap-3 text-xs text-slate-500">
              <span>Generated: {result.generatedAt ? new Date(result.generatedAt).toLocaleString('en-IN') : '—'}</span>
              <button onClick={() => copyToClipboard(resultText)} className="flex items-center gap-1 hover:text-blue-600">
                <Copy className="w-3 h-3" /> Copy
              </button>
            </div>
          </div>
        </div>

        {/* Apply to content */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2 mb-1">
            <CheckCircle className="w-4 h-4 text-green-600" /> Save as a version of an existing content item
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            This creates the next version and moves the content item to <strong>Pending Approval</strong>. Nothing is published automatically.
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              aria-label="Target content item"
              className="flex-1 px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              value={targetItemId}
              onChange={(e) => setTargetItemId(e.target.value)}
            >
              <option value="">Select content item...</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>{i.title}</option>
              ))}
              {targetItemId && !items.some((i) => i.id === targetItemId) && (
                <option value={targetItemId}>Selected content item ({targetItemId.slice(0, 8)}...)</option>
              )}
            </select>
            <button
              onClick={handleApplyToContent}
              disabled={applying || !targetItemId}
              className="px-5 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-md disabled:opacity-50 transition flex items-center justify-center gap-2"
            >
              {applying ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
              {applying ? 'Saving...' : 'Apply to Content'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
