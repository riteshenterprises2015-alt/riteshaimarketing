'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  ArrowLeft,
  Sparkles,
  FileText,
  Copy,
  Bot,
  RefreshCw,
  AlertCircle,
  Film,
  Paperclip,
  X,
  Settings as SettingsIcon,
  Info,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useQueryParams } from '@/lib/useQueryParams';
import { COMING_SOON } from '@/lib/feature-flags';
import { ComingSoonBadge } from '@/components/ComingSoonCard';
import type { GeminiSummary } from './GeminiConnectionCard';

function StudioSkeleton() {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 animate-pulse" aria-busy="true">
      <span className="sr-only">Loading Image &amp; Video Studio...</span>
      <div className="h-5 w-56 bg-slate-200 rounded" />
      <div className="h-3 w-80 max-w-full bg-slate-100 rounded mt-3" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-5">
        <div className="h-48 bg-slate-100 rounded-lg" />
        <div className="h-48 bg-slate-100 rounded-lg" />
      </div>
    </div>
  );
}

// The media studio is only needed in the Image & Video tab; keep it out of
// the initial bundle for the default text generator.
const MediaStudio = dynamic(() => import('./MediaStudio'), {
  ssr: false,
  loading: () => <StudioSkeleton />,
});

interface AiStatus {
  provider: string;
  model?: string;
  mock: boolean;
  configured: boolean;
  message?: string;
  gemini?: GeminiSummary;
}

interface BusinessProfileSummary {
  businessName: string;
  businessCategory: string;
  mobile: string;
  email: string;
  topics: string[];
  faqs: { question: string; answer: string }[];
  items: { name: string }[];
}

interface AttachedDoc {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  text?: string;
  dataBase64?: string;
  note: string;
}

const PROVIDER_LABELS: Record<string, string> = {
  gemini: 'Google Gemini',
  nemotron: 'NVIDIA Nemotron',
  mock: 'Mock',
};

const MAX_DOCS = 8;
const MAX_TEXT_CHARS = 100_000;
const MAX_BINARY_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_BASE64 = 6_500_000;

const TEXT_DOC_EXT_RE = /\.(txt|md|markdown|csv|tsv|json|log)$/i;
const BINARY_DOC_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function resolveDocMime(file: File): string {
  const raw = (file.type || '').toLowerCase();
  if (raw === 'image/jpg') return 'image/jpeg';
  if (raw) return raw;
  if (TEXT_DOC_EXT_RE.test(file.name)) return 'text/plain';
  const ext = file.name.toLowerCase().split('.').pop() || '';
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  return 'application/octet-stream';
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read text file'));
    reader.readAsText(file);
  });
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AIGeneratorPage() {
  const query = useQueryParams();
  const queryItemId = query?.get('contentItemId') || query?.get('content_item_id') || '';

  const [mode, setModeState] = useState<'text' | 'media'>('text');
  const tabParam = (query?.get('tab') || '').toLowerCase();

  useEffect(() => {
    if (COMING_SOON.aiGenerator) return;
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

  const [prompt, setPrompt] = useState('');
  const [documents, setDocuments] = useState<AttachedDoc[]>([]);
  const [readingDocs, setReadingDocs] = useState(false);
  const [docError, setDocError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [businessProfile, setBusinessProfile] = useState<BusinessProfileSummary | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);

  const refreshAiStatus = useCallback(() => {
    api
      .get<AiStatus>('/api/ai/status')
      .then((status) => setAiStatus(status))
      .catch(() => setAiStatus({ provider: 'unknown', mock: true, configured: false }));
  }, []);

  useEffect(() => {
    if (COMING_SOON.aiGenerator) return;
    refreshAiStatus();
    api
      .get<{ profile: BusinessProfileSummary; saved: boolean }>('/api/settings/business-profile')
      .then((data) => {
        setBusinessProfile(data.profile || null);
        setProfileSaved(!!data.saved);
      })
      .catch(() => {
        setBusinessProfile(null);
        setProfileSaved(false);
      });
  }, [refreshAiStatus]);

  if (COMING_SOON.aiGenerator) {
    return (
      <div className="min-h-screen bg-slate-50 py-8">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <Link
            href="/content"
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" /> Content
          </Link>
          <div className="mt-4 bg-white rounded-xl border border-slate-200 shadow-sm p-6 sm:p-8">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-6 h-6 text-blue-600" /> AI Generator
              </h1>
              <ComingSoonBadge />
            </div>
            <p className="text-slate-600 text-sm mt-3">
              Generating text, images, and video with AI is <strong>Coming Soon</strong>. The Google Gemini API
              connection will also go live soon.
            </p>

            <div className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
              <p className="text-sm font-semibold">Until then, creating content is easy — 3 simple steps:</p>
              <ol className="list-decimal pl-5 mt-2 space-y-1.5 text-sm">
                <li>
                  <strong>Write content:</strong> enter the title and post text, then save.
                </li>
                <li>
                  <strong>Add a photo / video (optional):</strong> choose from the Media Library or upload from your computer.
                </li>
                <li>
                  <strong>Publish after approval:</strong> send it for owner approval, then publish or schedule it from
                  Schedule → Publish.
                </li>
              </ol>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <Link
                href="/content/items/create"
                className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md inline-flex items-center gap-2"
              >
                <FileText className="w-4 h-4" /> Create New Content
              </Link>
              <Link
                href="/content/items"
                className="px-4 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium rounded-md"
              >
                Content Library
              </Link>
              <Link
                href="/content"
                className="px-4 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium rounded-md"
              >
                Content Home
              </Link>
            </div>

            <p className="text-xs text-slate-500 mt-4">
              Your saved Gemini API key and settings are safe — they will be used when the feature launches.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const handleFilesSelected = async (fileList: FileList | null) => {
    setDocError('');
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    if (documents.length + incoming.length > MAX_DOCS) {
      setDocError(`You can attach up to ${MAX_DOCS} documents at a time.`);
      return;
    }
    setReadingDocs(true);
    const next: AttachedDoc[] = [];
    let base64Total = documents.reduce((sum, d) => sum + (d.dataBase64 ? d.dataBase64.length : 0), 0);
    try {
      for (const file of incoming) {
        const mimeType = resolveDocMime(file);
        const isText = mimeType.startsWith('text/') || TEXT_DOC_EXT_RE.test(file.name);
        const id = `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        if (isText) {
          const raw = await readAsText(file);
          const text = raw.slice(0, MAX_TEXT_CHARS);
          next.push({
            id,
            name: file.name,
            mimeType: mimeType.startsWith('text/') ? mimeType : 'text/plain',
            size: file.size,
            text,
            note: text.length < raw.length ? 'text (truncated)' : 'text',
          });
        } else if (BINARY_DOC_TYPES[mimeType]) {
          if (file.size > MAX_BINARY_BYTES) {
            setDocError(`${file.name} is too large (max 4 MB per PDF/image).`);
            continue;
          }
          const dataBase64 = await readAsBase64(file);
          if (base64Total + dataBase64.length > MAX_TOTAL_BASE64) {
            setDocError(`${file.name} was skipped: total attachment size limit reached.`);
            continue;
          }
          base64Total += dataBase64.length;
          next.push({
            id,
            name: file.name,
            mimeType,
            size: file.size,
            dataBase64,
            note: 'file (read by Gemini)',
          });
        } else {
          setDocError(`${file.name}: unsupported file type. Supported: PDF, image (PNG/JPG/WebP/GIF), TXT, MD, CSV, JSON.`);
        }
      }
      if (next.length) setDocuments((prev) => [...prev, ...next]);
    } catch (e: any) {
      setDocError(e?.message || 'Could not read the selected file.');
    } finally {
      setReadingDocs(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeDocument = (id: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    setDocError('');
  };

  const runGenerate = async () => {
    setError('');
    setNotice('');
    const trimmed = prompt.trim();
    if (!trimmed) {
      setError('Enter a prompt — describe what you want to generate.');
      return;
    }
    setLoading(true);
    try {
      const response = await api.post('/api/ai/generate', {
        prompt: trimmed,
        documents: documents.map((d) => ({
          name: d.name,
          mime_type: d.mimeType,
          ...(d.text ? { text: d.text } : {}),
          ...(d.dataBase64 ? { data_base64: d.dataBase64 } : {}),
        })),
      });
      setResult(response);
    } catch (err: any) {
      setError(err.message || 'Generation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    await runGenerate();
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setNotice('Copied to clipboard. Paste it into your content and save.');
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
      <div className="min-w-0">
        <p className="text-sm font-medium">
          {aiStatus === null
            ? 'Checking AI provider...'
            : aiStatus.mock
              ? 'MOCK AI mode'
              : `Real AI: ${PROVIDER_LABELS[aiStatus.provider] || aiStatus.provider}${
                  aiStatus.model ? ` (${aiStatus.model})` : ''
                }`}
        </p>
        <p className="text-xs opacity-80 break-words">
          {aiStatus?.message ||
            (aiStatus?.mock
              ? 'Save a Google Gemini API key in Social → Setup & Keys (or set NEMOTRON_API_KEY + MOCK_AI=false on the server) for real generation.'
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
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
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
              Studio output will be attached to content item{' '}
              <span className="font-mono text-xs">{queryItemId}</span> (once READY). Any previous approval will be
              cleared — then send it for approval again.
            </div>
          )}
          <MediaStudio initialItemId={queryItemId} refreshSignal={refreshTick} />
        </div>
      </div>
    );
  }

  // ---------- Prompt form view ----------
  if (!result) {
    return (
      <div className="min-h-screen bg-slate-50 py-8">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-3 flex-wrap mb-5">
            <Link
              href="/content"
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-4 h-4" /> Content
            </Link>
            {modeTabs}
          </div>

          <div className="space-y-4">
            {statusBanner}

            {queryItemId && (
              <div className="p-3 rounded-lg border border-blue-200 bg-blue-50 text-blue-900 text-sm flex items-start gap-2">
                <Info className="w-4 h-4 mt-0.5 shrink-0" />
                <span>
                  The AI Generator does not save directly to content. Generate and copy here, then paste the result
                  into content item{' '}
                  <Link href={`/content/items/${queryItemId}`} className="font-medium underline">
                    {queryItemId.slice(0, 8)}…
                  </Link>
                  .
                </span>
              </div>
            )}

            <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
              <div className="p-6 border-b border-slate-200">
                <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-blue-600" /> AI Content Generator
                </h1>
                <p className="text-slate-600 text-sm mt-1">
                  Simple: enter a prompt, attach documents if needed, and click Generate. Business details, items,
                  topics, and FAQs are automatically used from the Business Profile in Settings.
                </p>
              </div>

              <div className="p-6">
                {error && (
                  <div className="mb-5 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleGenerate} className="space-y-5">
                  <div>
                    <label htmlFor="ai-prompt" className="block text-sm font-medium text-slate-700 mb-2">
                      What do you want to generate? <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      id="ai-prompt"
                      required
                      rows={6}
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition text-sm leading-relaxed"
                      placeholder="Example: Write a Facebook post and 5 viral hooks for MargERP FMCG distribution — highlight expiry tracking and scheme management, in Hinglish, CTA: call for a free demo."
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                    />
                    <p className="text-xs text-slate-500 mt-1">
                      Specify the language, platform, and format in the prompt itself — for example, &ldquo;Write an
                      Instagram caption in Hindi&rdquo; or &ldquo;Create a social post based on this PDF&rdquo;.
                    </p>
                  </div>

                  {/* Document attach */}
                  <div>
                    <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                      <span className="text-sm font-medium text-slate-700">Attach documents (optional)</span>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={readingDocs || documents.length >= MAX_DOCS}
                        className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {readingDocs ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Paperclip className="w-3.5 h-3.5" />
                        )}
                        {readingDocs ? 'Reading...' : 'Choose files'}
                      </button>
                      <input
                        ref={fileInputRef}
                        id="ai-documents-input"
                        type="file"
                        multiple
                        accept=".txt,.md,.markdown,.csv,.tsv,.json,.log,.pdf,image/png,image/jpeg,image/webp,image/gif,application/pdf"
                        className="hidden"
                        onChange={(e) => void handleFilesSelected(e.target.files)}
                      />
                    </div>
                    <p className="text-xs text-slate-500">
                      PDF, photo (PNG/JPG/WebP/GIF), or text file (TXT/MD/CSV/JSON) — max {MAX_DOCS} files, PDF/image max
                      4 MB each. PDFs/photos are read by Gemini; text files are added directly to the prompt.
                    </p>
                    {docError && (
                      <p className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md p-2">
                        {docError}
                      </p>
                    )}
                    {documents.length > 0 && (
                      <ul className="mt-3 space-y-2">
                        {documents.map((doc) => (
                          <li
                            key={doc.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                              <span className="truncate font-medium text-slate-800">{doc.name}</span>
                              <span className="text-xs text-slate-500 shrink-0">
                                {formatBytes(doc.size)} · {doc.note}
                              </span>
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove ${doc.name}`}
                              onClick={() => removeDocument(doc.id)}
                              className="p-1 rounded hover:bg-slate-200 text-slate-500"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="pt-1">
                    <button
                      type="submit"
                      disabled={loading || readingDocs || !prompt.trim()}
                      className="w-full flex justify-center py-3 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md shadow-sm disabled:opacity-50 transition items-center gap-2"
                    >
                      {loading ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" /> Generating...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" /> Generate
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>

            {/* Business profile used by AI */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <SettingsIcon className="w-4 h-4 text-slate-500" /> AI will use this business profile
                  </h2>
                  {businessProfile ? (
                    <div className="text-xs text-slate-600 mt-1.5 space-y-0.5">
                      <p>
                        <span className="font-medium text-slate-800">{businessProfile.businessName}</span>
                        {businessProfile.businessCategory ? ` · ${businessProfile.businessCategory}` : ''}
                        {businessProfile.mobile ? ` · ${businessProfile.mobile}` : ''}
                        {businessProfile.email ? ` · ${businessProfile.email}` : ''}
                      </p>
                      <p>
                        {businessProfile.items?.length || 0} items · {businessProfile.topics?.length || 0} topics ·{' '}
                        {businessProfile.faqs?.length || 0} FAQs ·{' '}
                        {profileSaved ? 'saved profile' : 'built-in default (not saved yet)'}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 mt-1">Could not load business profile status.</p>
                  )}
                </div>
                <Link
                  href="/settings#business-profile"
                  className="text-xs font-medium text-blue-600 hover:underline shrink-0"
                >
                  Edit in Settings
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Result view ----------
  const resultText = typeof result.result === 'string' ? result.result : JSON.stringify(result.result, null, 2);
  const docCount = documents.length;

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
          <button
            onClick={() => {
              setResult(null);
              setNotice('');
              setError('');
            }}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" /> New prompt
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            {modeTabs}
            <Link href="/content/items" className="text-xs text-slate-500 hover:text-blue-600">
              Content Items
            </Link>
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

        <div className="mb-4 p-3 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs flex items-start gap-2">
          <Info className="w-4 h-4 mt-0.5 shrink-0 text-slate-500" />
          <span>
            This output has not been saved to Content. Copy it and paste it into your content item.{' '}
            {docCount > 0 && (
              <>
                {docCount} document{docCount === 1 ? ' was' : 's were'} attached — used with this request.
              </>
            )}
          </span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden mb-6">
          <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-slate-900">Generated Content</h2>
              <p className="text-sm text-slate-500 break-words">
                {result.mock
                  ? 'Simulated output (MOCK AI)'
                  : `${PROVIDER_LABELS[result.provider] || result.provider}${result.model ? ` · ${result.model}` : ''}`}
              </p>
            </div>
            <span
              className={`px-2 py-1 rounded-full text-xs font-medium border ${
                result.mock
                  ? 'bg-amber-100 text-amber-800 border-amber-200'
                  : 'bg-green-100 text-green-800 border-green-200'
              }`}
            >
              {result.mock ? 'MOCK AI' : 'REAL AI'}
            </span>
          </div>

          <div className="p-6">
            <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed break-words">{resultText}</div>
            <div className="mt-6 flex items-center gap-3 flex-wrap text-xs text-slate-500">
              <span>Generated: {result.generatedAt ? new Date(result.generatedAt).toLocaleString('en-IN') : '—'}</span>
              <button onClick={() => copyToClipboard(resultText)} className="flex items-center gap-1 hover:text-blue-600">
                <Copy className="w-3 h-3" /> Copy
              </button>
              <button
                onClick={() => {
                  setResult(null);
                  setNotice('');
                  setError('');
                }}
                className="flex items-center gap-1 hover:text-blue-600"
              >
                <Sparkles className="w-3 h-3" /> Edit prompt
              </button>
              <button
                onClick={() => void runGenerate()}
                disabled={loading}
                className="flex items-center gap-1 hover:text-blue-600 disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Regenerate
              </button>
              <Link href="/content/items/create" className="flex items-center gap-1 hover:text-blue-600">
                <FileText className="w-3 h-3" /> New content item
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
