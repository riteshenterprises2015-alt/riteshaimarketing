'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Link2,
  RefreshCw,
  Sparkles,
  Video,
} from 'lucide-react';
import { api, resolveMediaUrl } from '@/lib/api';

interface StudioModel {
  id: string;
  label: string;
  kind: 'image' | 'video';
  endpointId?: string;
  /** Provided by the API for Gemini models; fal.ai models omit it. */
  provider?: 'fal' | 'gemini';
  description: string;
  aspectRatios: string[];
  defaultAspectRatio?: string;
  resolutions: string[];
  defaultResolution?: string;
}

type ProviderKey = 'fal' | 'gemini';
type ConfigSource = 'database' | 'environment' | 'none';

interface ProviderStatus {
  configured: boolean;
  source: ConfigSource;
  updatedAt?: string | null;
  message?: string;
  textModel?: string;
  imageModel?: string;
}

interface ModelsResponse {
  configured: boolean;
  source: ConfigSource;
  updatedAt?: string | null;
  models: StudioModel[];
  message?: string;
  providers?: Partial<Record<ProviderKey, ProviderStatus>>;
}

function modelProvider(m: Pick<StudioModel, 'provider'> | null | undefined): ProviderKey {
  return m?.provider === 'gemini' ? 'gemini' : 'fal';
}

interface JobMetadata {
  model?: string;
  modelLabel?: string;
  endpointId?: string;
  kind?: 'image' | 'video';
  prompt?: string;
  aspectRatio?: string | null;
  resolution?: string | null;
  providerStatus?: string;
  queuePosition?: number | null;
  falUrl?: string;
  completedAt?: string;
  providerNote?: string;
}

interface MediaJob {
  id: string;
  contentItemId?: string | null;
  mediaType: string;
  provider: string;
  status: string;
  fileUrl?: string | null;
  errorMessage?: string | null;
  width?: number | null;
  height?: number | null;
  durationSeconds?: number | null;
  mimeType?: string | null;
  createdAt: string;
  metadata?: JobMetadata | null;
  contentItem?: { id: string; title: string; status?: string } | null;
}

interface ContentItemOption {
  id: string;
  title: string;
}

function jobTitle(job: MediaJob): string {
  if (job.metadata?.modelLabel) return job.metadata.modelLabel;
  switch (job.metadata?.model) {
    case 'wan-2.2':
      return 'Wan 2.2';
    case 'ltx-video':
      return 'LTX Video';
    case 'nano-banana':
      return 'Nano Banana';
    case 'nano-banana-pro':
      return 'Nano Banana Pro';
    case 'nano-banana-2':
      return 'Nano Banana 2';
    case 'gemini-nano-banana-3':
      return 'Nano Banana 3 (Gemini)';
    case 'gemini-nano-banana-2.1':
      return 'Nano Banana 2.1 (Gemini)';
    case 'gemini-3.1-flash-image':
      return 'Nano Banana 2 (Gemini)';
    case 'gemini-3.1-flash-lite-image':
      return 'Nano Banana 2 Lite (Gemini)';
    case 'gemini-3-pro-image':
      return 'Nano Banana Pro (Gemini)';
    case 'gemini-2.5-flash-image':
      return 'Nano Banana 2.5 (Gemini)';
    default:
      return job.mediaType === 'VIDEO' ? 'AI Video' : 'AI Image';
  }
}

function StatusPill({ status }: { status: string }) {
  const s = String(status || '').toUpperCase();
  if (s === 'READY') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border bg-green-50 text-green-700 border-green-200">
        <CheckCircle2 className="w-3 h-3" /> Ready
      </span>
    );
  }
  if (s === 'FAILED') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border bg-red-50 text-red-700 border-red-200">
        <AlertCircle className="w-3 h-3" /> Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border bg-blue-50 text-blue-700 border-blue-200">
      <RefreshCw className="w-3 h-3 animate-spin" /> {s === 'PROCESSING' ? 'Generating' : 'Queued'}
    </span>
  );
}

function JobPreview({ job, className }: { job: MediaJob; className?: string }) {
  if (job.status !== 'READY' || !job.fileUrl) return null;
  const url = resolveMediaUrl(job.fileUrl);
  if (job.mediaType === 'VIDEO') {
    return (
      <video
        src={url}
        controls
        playsInline
        preload="metadata"
        className={className || 'w-full rounded-lg border border-slate-200 bg-black max-h-[420px]'}
      />
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" title="Open full image">
      <img
        src={url}
        alt={job.metadata?.prompt || 'AI generated image'}
        loading="lazy"
        decoding="async"
        className={className || 'w-full rounded-lg border border-slate-200 object-contain max-h-[420px] bg-slate-50'}
      />
    </a>
  );
}

export default function MediaStudio({
  initialItemId = '',
  refreshSignal = 0,
}: {
  initialItemId?: string;
  refreshSignal?: number;
}) {
  const [models, setModels] = useState<StudioModel[]>([]);
  const [providers, setProviders] = useState<Record<ProviderKey, ProviderStatus>>({
    fal: { configured: false, source: 'none' },
    gemini: { configured: false, source: 'none' },
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedModelId, setSelectedModelId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState('');
  const [resolution, setResolution] = useState('');
  const [itemId, setItemId] = useState(initialItemId);
  const [items, setItems] = useState<ContentItemOption[]>([]);
  const [jobs, setJobs] = useState<MediaJob[]>([]);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [pollError, setPollError] = useState('');

  const applyModels = useCallback((res: ModelsResponse, initial: boolean) => {
    const list = Array.isArray(res.models) ? res.models : [];
    const nextProviders: Record<ProviderKey, ProviderStatus> = {
      fal: res.providers?.fal || {
        configured: !!res.configured,
        source: res.source || 'none',
        updatedAt: res.updatedAt || null,
        message: res.message || '',
      },
      gemini: res.providers?.gemini || {
        configured: false,
        source: 'none',
        updatedAt: null,
        message: '',
      },
    };
    setModels(list);
    setProviders(nextProviders);
    if (initial) {
      const preferred = list.find((m) => nextProviders[modelProvider(m)].configured) || list[0];
      if (preferred) {
        setSelectedModelId(preferred.id);
        setAspectRatio(preferred.defaultAspectRatio || preferred.aspectRatios[0] || '');
        setResolution(preferred.defaultResolution || preferred.resolutions[0] || '');
      }
    } else {
      setSelectedModelId((current) => {
        if (current && list.some((m) => m.id === current)) return current;
        const preferred = list.find((m) => nextProviders[modelProvider(m)].configured) || list[0];
        return preferred?.id || '';
      });
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await api.get<ModelsResponse>('/api/media/ai/models');
        if (!mounted) return;
        applyModels(res, true);
      } catch (e: any) {
        if (mounted) setLoadError(e?.message || 'Could not load AI models');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    api
      .get<{ jobs: MediaJob[] }>('/api/media/ai/jobs')
      .then((res) => {
        if (!mounted) return;
        const list = res.jobs || [];
        setJobs(list);
        // Resume polling if the newest job is still running (e.g. after a refresh).
        const inFlight = list.find((j) => j.status === 'QUEUED' || j.status === 'PROCESSING');
        if (inFlight) setActiveJobId(inFlight.id);
      })
      .catch(() => undefined);
    api
      .get<{ items: ContentItemOption[] }>('/api/content/items?limit=300')
      .then((res) => {
        if (mounted) setItems((res.items || []).map((i) => ({ id: i.id, title: i.title })));
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [applyModels]);

  // Refresh provider status + models when the owner saves/removes a Gemini key above.
  const firstRefresh = useRef(true);
  useEffect(() => {
    if (firstRefresh.current) {
      firstRefresh.current = false;
      return;
    }
    let mounted = true;
    api
      .get<ModelsResponse>('/api/media/ai/models')
      .then((res) => {
        if (mounted) applyModels(res, false);
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [refreshSignal, applyModels]);

  useEffect(() => {
    if (initialItemId) setItemId(initialItemId);
  }, [initialItemId]);

  const selectedModel = models.find((m) => m.id === selectedModelId) || null;
  const selectedProvider: ProviderKey = selectedModel ? modelProvider(selectedModel) : 'fal';
  const selectedConfigured = !!selectedModel && !!providers[selectedProvider]?.configured;
  const activeJob = activeJobId ? jobs.find((j) => j.id === activeJobId) || null : null;
  const activeStatus = activeJob?.status;

  const jobProvider = (job: MediaJob | null | undefined): ProviderKey => {
    if (!job) return 'fal';
    const byModel = job.metadata?.model ? models.find((m) => m.id === job.metadata?.model) : undefined;
    if (byModel) return modelProvider(byModel);
    return job.provider === 'gemini' ? 'gemini' : 'fal';
  };

  // Keep aspect ratio / resolution valid when the selected model changes.
  useEffect(() => {
    const m = models.find((x) => x.id === selectedModelId);
    if (!m) return;
    if (m.aspectRatios.length > 0 && !m.aspectRatios.includes(aspectRatio)) {
      setAspectRatio(m.defaultAspectRatio || m.aspectRatios[0] || '');
    }
    if (m.resolutions.length > 0 && !m.resolutions.includes(resolution)) {
      setResolution(m.defaultResolution || m.resolutions[0] || '');
    }
  }, [selectedModelId, models, aspectRatio, resolution]);

  // Poll the active job until it becomes READY or FAILED (fal.ai jobs run async;
  // Gemini image jobs are normally already READY when POST /generate returns).
  useEffect(() => {
    if (!activeJobId) return;
    if (activeStatus === 'READY' || activeStatus === 'FAILED') return;
    let cancelled = false;
    let timer: number | undefined;
    let failures = 0;
    const tick = async () => {
      try {
        const res = await api.get<{ media: MediaJob }>(`/api/media/ai/jobs/${activeJobId}`);
        if (cancelled) return;
        failures = 0;
        setPollError('');
        const media = res.media;
        setJobs((prev) => [media, ...prev.filter((j) => j.id !== media.id)]);
        if (media.status === 'READY') {
          setNotice(`Generation complete — ${media.mediaType === 'VIDEO' ? 'video' : 'image'} is ready.`);
          return;
        }
        if (media.status === 'FAILED') {
          setNotice('');
          return;
        }
      } catch (e: any) {
        if (cancelled) return;
        failures += 1;
        setPollError(e?.message || 'Status check failed, retrying...');
      }
      if (!cancelled) timer = window.setTimeout(tick, failures > 0 ? 7000 : 4000);
    };
    timer = window.setTimeout(tick, 2500);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [activeJobId, activeStatus]);

  const selectModel = (m: StudioModel) => {
    setSelectedModelId(m.id);
    setAspectRatio(m.defaultAspectRatio || m.aspectRatios[0] || '');
    setResolution(m.defaultResolution || m.resolutions[0] || '');
  };

  const runGeneration = async (input: {
    modelId: string;
    prompt: string;
    aspectRatio?: string;
    resolution?: string;
    contentItemId?: string;
  }) => {
    const model = models.find((m) => m.id === input.modelId);
    if (!model) {
      setFormError('Pehle model select karein.');
      return;
    }
    const text = input.prompt.trim();
    if (text.length < 3) {
      setFormError('Prompt likhein (min 3 characters).');
      return;
    }
    const provider = modelProvider(model);
    if (!providers[provider]?.configured) {
      setFormError(
        provider === 'gemini'
          ? 'Google Gemini API key save nahi hai. Upar "Google Gemini API Connection" card me key paste karein (ya server GEMINI_API_KEY set karein).'
          : 'fal.ai API key save nahi hai. Owner Settings → AI Image & Video me key save karein.'
      );
      return;
    }
    setFormError('');
    setNotice('');
    setPollError('');
    setSubmitting(true);
    try {
      const body: Record<string, unknown> = { model: model.id, prompt: text };
      const ar = input.aspectRatio || '';
      const resVal = input.resolution || '';
      if (model.aspectRatios.length) {
        body.aspect_ratio =
          ar && model.aspectRatios.includes(ar)
            ? ar
            : model.defaultAspectRatio || model.aspectRatios[0];
      }
      if (model.resolutions.length) {
        body.resolution =
          resVal && model.resolutions.includes(resVal)
            ? resVal
            : model.defaultResolution || model.resolutions[0];
      }
      if (input.contentItemId) body.content_item_id = input.contentItemId;
      const res = await api.post<{ media: MediaJob; message?: string }>('/api/media/ai/generate', body);
      setJobs((prev) => [res.media, ...prev.filter((j) => j.id !== res.media.id)]);
      setActiveJobId(res.media.id);
      setNotice(res.message || 'Generation started.');
    } catch (e: any) {
      setFormError(e.message || 'Could not start generation');
      // A failed attempt may still have persisted a FAILED job row (e.g. Gemini error) — refresh the list.
      api
        .get<{ jobs: MediaJob[] }>('/api/media/ai/jobs')
        .then((r) => setJobs(r.jobs || []))
        .catch(() => undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedModel) {
      setFormError('Model select karein.');
      return;
    }
    void runGeneration({
      modelId: selectedModel.id,
      prompt,
      aspectRatio,
      resolution,
      contentItemId: itemId,
    });
  };

  const reuseJob = (job: MediaJob, immediate = false) => {
    const meta = job.metadata || {};
    const modelId =
      meta.model || models.find((m) => m.endpointId === meta.endpointId)?.id || selectedModelId;
    const model = models.find((m) => m.id === modelId);
    const nextPrompt = meta.prompt || '';
    const nextAspect = meta.aspectRatio || '';
    const nextResolution = meta.resolution || '';
    if (model) {
      setSelectedModelId(model.id);
      setAspectRatio(nextAspect || model.defaultAspectRatio || model.aspectRatios[0] || '');
      setResolution(nextResolution || model.defaultResolution || model.resolutions[0] || '');
    }
    setPrompt(nextPrompt);
    setItemId(job.contentItemId || '');
    if (immediate) {
      void runGeneration({
        modelId,
        prompt: nextPrompt,
        aspectRatio: nextAspect,
        resolution: nextResolution,
        contentItemId: job.contentItemId || '',
      });
    } else {
      setNotice('Prompt aur settings form me load ho gayi hain — check karke Generate dabayein.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const fieldCls =
    'w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500 outline-none transition';

  return (
    <div className="space-y-6">
      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-5 text-sm text-slate-500 flex items-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" /> Loading AI models...
        </div>
      ) : loadError ? (
        <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{loadError}</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(['gemini', 'fal'] as ProviderKey[]).map((key) => {
            const p = providers[key] || { configured: false, source: 'none' as ConfigSource, message: '' };
            const configured = !!p.configured;
            return (
              <div
                key={key}
                id={`media-provider-${key}`}
                data-configured={configured ? 'true' : 'false'}
                className={`p-3 rounded-lg border text-sm flex items-start gap-2 ${
                  configured
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                {configured ? (
                  <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="font-medium">
                    {key === 'gemini' ? 'Google Gemini image generation' : 'fal.ai image & video generation'}{' '}
                    {configured
                      ? `${key === 'gemini' ? 'configured' : 'ready'}${
                          p.source === 'database'
                            ? ' (saved key)'
                            : p.source === 'environment'
                              ? ' (server env key)'
                              : ''
                        }`
                      : 'not connected'}
                  </p>
                  <p className="text-xs opacity-90 mt-0.5 break-words">
                    {configured ? (
                      key === 'gemini' ? (
                        <>
                          Default image model: <span className="font-mono">{p.imageModel || 'gemini-3.1-flash-image'}</span>
                          . Same key also powers{' '}
                          {p.textModel ? (
                            <>
                              Gemini text (<span className="font-mono">{p.textModel}</span>)
                            </>
                          ) : (
                            'Gemini text'
                          )}
                          . Image generation tabhi work karti hai jab is key ke Google Cloud project me image quota/billing
                          active ho.{' '}
                          <Link href="/social?tab=setup#gemini-connection-card" className="underline font-medium">
                            Verify connection
                          </Link>{' '}
                          se live test karein.
                        </>
                      ) : (
                        'Wan 2.2, LTX Video aur Nano Banana (fal.ai) models available.'
                      )
                    ) : (
                      <>
                        {p.message ||
                          (key === 'gemini'
                            ? 'Owner Social → Setup & Keys me "Google Gemini API Connection" card me key paste karke save karein.'
                            : 'Owner Settings → AI Image & Video me fal.ai key save karein.')}{' '}
                        {key === 'gemini' ? (
                          <Link href="/social?tab=setup#gemini-connection-card" className="underline font-medium">
                            Open Gemini connection in Social → Setup &amp; Keys
                          </Link>
                        ) : (
                          <Link href="/settings" className="underline font-medium">
                            Open Settings →
                          </Link>
                        )}
                      </>
                    )}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Generation form */}
        <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200 shadow-sm">
          <div className="p-5 border-b border-slate-200">
            <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-600" /> AI Image &amp; Video Studio
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Google Gemini (Nano Banana image models) aur fal.ai (Wan 2.2 &amp; LTX Video, Nano Banana image) — dono
              providers ek hi Studio me. Output yahan preview hota hai; owner approval ke bina kuch publish nahi hota.
            </p>
          </div>
          <form onSubmit={handleSubmit} className="p-5 space-y-5">
            <div>
              <span className="block text-sm font-medium text-slate-700 mb-2">Model</span>
              {models.length === 0 ? (
                <p className="text-sm text-slate-500">No AI models available.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {models.map((m) => {
                    const active = m.id === selectedModelId;
                    const prov = modelProvider(m);
                    const provReady = !!providers[prov]?.configured;
                    return (
                      <button
                        key={m.id}
                        id={`model-${m.id}`}
                        type="button"
                        aria-pressed={active}
                        onClick={() => selectModel(m)}
                        className={`text-left rounded-lg border p-3 transition ${
                          active
                            ? 'border-purple-400 bg-purple-50 ring-1 ring-purple-300'
                            : provReady
                              ? 'border-slate-200 bg-white hover:border-purple-300'
                              : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          {m.kind === 'video' ? (
                            <Film className="w-4 h-4 text-purple-600 shrink-0" />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-blue-600 shrink-0" />
                          )}
                          <span className="text-sm font-semibold text-slate-900">{m.label}</span>
                          <span
                            className={`ml-auto text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                              m.kind === 'video'
                                ? 'bg-purple-100 text-purple-800'
                                : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {m.kind}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                              prov === 'gemini'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-orange-50 text-orange-700 border-orange-200'
                            }`}
                          >
                            {prov === 'gemini' ? 'Google Gemini' : 'fal.ai'}
                            {provReady ? '' : ' · not connected'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{m.description}</p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="studio-prompt" className="block text-sm font-medium text-slate-700 mb-1.5">
                Prompt <span className="text-red-500">*</span>
              </label>
              <textarea
                id="studio-prompt"
                rows={4}
                maxLength={4000}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  selectedModel?.kind === 'video'
                    ? 'e.g. Cinematic product shot of MargERP invoice app on a smartphone, warehouse shelves softly blurred behind, slow dolly-in...'
                    : 'e.g. Premium festive poster for MargERP FMCG software, Diwali lights, clean product UI mockup, space for a bold headline...'
                }
                className={fieldCls}
              />
              <p className="text-xs text-slate-500 mt-1">Detailed prompt = better output. {prompt.length}/4000</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {selectedModel && selectedModel.aspectRatios.length > 0 && (
                <div>
                  <label htmlFor="studio-aspect" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Aspect ratio
                  </label>
                  <select
                    id="studio-aspect"
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value)}
                    className={fieldCls}
                  >
                    {selectedModel.aspectRatios.map((ar) => (
                      <option key={ar} value={ar}>
                        {ar}
                        {ar === selectedModel.defaultAspectRatio ? ' (default)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {selectedModel && selectedModel.resolutions.length > 0 && (
                <div>
                  <label htmlFor="studio-resolution" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Resolution
                  </label>
                  <select
                    id="studio-resolution"
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value)}
                    className={fieldCls}
                  >
                    {selectedModel.resolutions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                        {r === selectedModel.defaultResolution ? ' (default)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            {selectedModel &&
              selectedModel.aspectRatios.length === 0 &&
              selectedModel.resolutions.length === 0 && (
                <p className="text-xs text-slate-500">
                  {selectedModel.label} apne default framing/resolution par generate karta hai (custom aspect ratio ya
                  resolution options nahi hain).
                </p>
              )}

            <div>
              <label htmlFor="studio-item" className="block text-sm font-medium text-slate-700 mb-1.5">
                Attach to content item <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <select
                id="studio-item"
                value={itemId}
                onChange={(e) => setItemId(e.target.value)}
                className={fieldCls}
              >
                <option value="">Don&apos;t attach — keep as standalone media</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title}
                  </option>
                ))}
                {itemId && !items.some((i) => i.id === itemId) && (
                  <option value={itemId}>Selected content item ({itemId.slice(0, 8)}...)</option>
                )}
              </select>
              <p className="text-xs text-slate-500 mt-1">
                Attach karne par: output READY hote hi item ke Media tab me dikhega aur item ki purani approval clear ho
                jayegi — phir WhatsApp approval dobara bhejein.
              </p>
            </div>

            {formError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                id="studio-generate-btn"
                type="submit"
                disabled={submitting || loading || !selectedConfigured || !selectedModel}
                className="px-5 py-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50"
              >
                {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {submitting
                  ? selectedProvider === 'gemini'
                    ? 'Generating with Gemini...'
                    : 'Submitting...'
                  : selectedModel?.kind === 'video'
                    ? 'Generate video'
                    : selectedProvider === 'gemini'
                      ? 'Generate image with Google Gemini'
                      : 'Generate image'}
              </button>
              {selectedModel && !selectedConfigured && (
                selectedProvider === 'gemini' ? (
                  <Link
                    href="/social?tab=setup#gemini-connection-card"
                    className="text-sm font-medium text-blue-600 hover:underline"
                  >
                    Save Gemini key in Social → Setup &amp; Keys
                  </Link>
                ) : (
                  <Link href="/settings" className="text-sm font-medium text-blue-600 hover:underline">
                    Save fal.ai key in Settings →
                  </Link>
                )
              )}
            </div>
            <p className="text-xs text-slate-500">
              Gemini image generation me 5–30 seconds lag sakte hain; fal.ai video generation me 1–3 minute — page open
              rakhein, status auto-refresh hota hai. Generation cost aapke Google AI Studio / fal.ai account ke hisaab se
              lagti hai.
            </p>
          </form>
        </div>

        {/* Current generation */}
        <div className="lg:col-span-2">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 lg:sticky lg:top-24 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Video className="w-4 h-4 text-slate-500" /> Current generation
            </h2>
            {notice && (
              <div
                role="status"
                className="p-2.5 rounded-md bg-blue-50 border border-blue-200 text-blue-900 text-xs flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{notice}</span>
              </div>
            )}
            {pollError && (
              <div className="p-2.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{pollError}</span>
              </div>
            )}
            {!activeJob ? (
              <div className="text-sm text-slate-500 py-6 text-center">
                <Video className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                Abhi koi active generation nahi hai. Left me model + prompt choose karke Generate dabayein.
              </div>
            ) : (
              <div className="space-y-3">
                {(activeJob.status === 'QUEUED' || activeJob.status === 'PROCESSING') && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-center">
                    <RefreshCw className="w-6 h-6 text-blue-600 animate-spin mx-auto mb-2" />
                    <p className="text-sm font-medium text-blue-900">
                      {activeJob.status === 'PROCESSING'
                        ? `${jobTitle(activeJob)} generating...`
                        : `${jobTitle(activeJob)} in queue...`}
                    </p>
                    <p className="text-xs text-blue-800/80 mt-1">
                      {typeof activeJob.metadata?.queuePosition === 'number' &&
                      activeJob.metadata.queuePosition > 0
                        ? `Queue position: ${activeJob.metadata.queuePosition} · `
                        : ''}
                      Auto-checking status every few seconds
                    </p>
                  </div>
                )}
                {activeJob.status === 'FAILED' && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                    <p className="text-sm font-medium text-red-800 flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4" /> Generation failed
                    </p>
                    <p className="text-xs text-red-700 mt-1 break-words">
                      {activeJob.errorMessage || 'The AI provider reported an error.'}
                    </p>
                    {activeJob.metadata?.providerNote && (
                      <p className="text-xs text-red-700/80 mt-1 break-words">{activeJob.metadata.providerNote}</p>
                    )}
                    <button
                      type="button"
                      onClick={() => reuseJob(activeJob, true)}
                      disabled={submitting || !providers[jobProvider(activeJob)]?.configured}
                      className="mt-3 px-3 py-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Try again
                    </button>
                  </div>
                )}
                <JobPreview job={activeJob} />
                <div className="text-xs text-slate-600 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800">{jobTitle(activeJob)}</span>
                    <StatusPill status={activeJob.status} />
                  </div>
                  {activeJob.metadata?.prompt && (
                    <p className="text-slate-500 break-words">&ldquo;{activeJob.metadata.prompt}&rdquo;</p>
                  )}
                  {activeJob.status === 'READY' && activeJob.fileUrl && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <a
                        href={resolveMediaUrl(activeJob.fileUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-blue-600 hover:underline inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open full file
                      </a>
                      {activeJob.contentItem && (
                        <>
                          <Link
                            href={`/content/items/${activeJob.contentItem.id}`}
                            className="text-xs font-medium text-blue-600 hover:underline inline-flex items-center gap-1"
                          >
                            <Link2 className="w-3.5 h-3.5" /> Open content item
                          </Link>
                          <span className="text-xs text-slate-500 w-full">
                            Attached to &ldquo;{activeJob.contentItem.title}&rdquo;. Media tab me dikhega — WhatsApp
                            approval bhejein.
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent generations */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-slate-900">Recent AI generations</h2>
          <p className="text-xs text-slate-500">
            Latest 30 generations (Google Gemini + fal.ai) — READY outputs yahan se open ya reuse kar sakte hain.
          </p>
        </div>
        {jobs.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            Abhi tak koi AI generation nahi hui. Pehla image ya video generate karein.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {jobs.map((job) => (
              <div key={job.id} className="border border-slate-200 rounded-lg p-3 flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  {job.mediaType === 'VIDEO' ? (
                    <Film className="w-4 h-4 text-purple-600 shrink-0" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-blue-600 shrink-0" />
                  )}
                  <span className="text-sm font-medium text-slate-900 truncate">{jobTitle(job)}</span>
                  <span className="ml-auto shrink-0">
                    <StatusPill status={job.status} />
                  </span>
                </div>
                {job.status === 'READY' && job.fileUrl ? (
                  <JobPreview
                    job={job}
                    className={
                      job.mediaType === 'VIDEO'
                        ? 'w-full rounded-md border border-slate-200 bg-black max-h-44'
                        : 'w-full rounded-md border border-slate-200 object-cover h-40 bg-slate-50'
                    }
                  />
                ) : (
                  <div className="h-24 rounded-md border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-xs text-slate-500 px-3 text-center">
                    {job.status === 'FAILED'
                      ? job.errorMessage || 'Generation failed'
                      : job.status === 'QUEUED'
                        ? 'In queue...'
                        : 'Generating...'}
                  </div>
                )}
                {job.metadata?.prompt && (
                  <p className="text-xs text-slate-600 line-clamp-2">&ldquo;{job.metadata.prompt}&rdquo;</p>
                )}
                <div className="flex flex-wrap gap-1.5 text-[10px] text-slate-500">
                  {job.metadata?.aspectRatio && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200">
                      {job.metadata.aspectRatio}
                    </span>
                  )}
                  {job.metadata?.resolution && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200">
                      {job.metadata.resolution}
                    </span>
                  )}
                  <span>{new Date(job.createdAt).toLocaleString('en-IN')}</span>
                </div>
                {job.contentItem && (
                  <Link
                    href={`/content/items/${job.contentItem.id}`}
                    className="text-xs font-medium text-blue-600 hover:underline inline-flex items-center gap-1"
                  >
                    <Link2 className="w-3.5 h-3.5" /> {job.contentItem.title}
                  </Link>
                )}
                <div className="flex items-center gap-2 pt-1 mt-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveJobId(job.id);
                      setNotice('');
                      setPollError('');
                    }}
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => reuseJob(job)}
                    disabled={!job.metadata?.prompt || submitting}
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Reuse prompt
                  </button>
                  {job.status === 'FAILED' && (
                    <button
                      type="button"
                      onClick={() => reuseJob(job, true)}
                      disabled={!job.metadata?.prompt || submitting || !providers[jobProvider(job)]?.configured}
                      className="ml-auto px-2.5 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
                    >
                      Retry
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
