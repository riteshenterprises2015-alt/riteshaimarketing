'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { api, apiUpload, resolveMediaUrl } from '@/lib/api';
import { COMING_SOON } from '@/lib/feature-flags';
import { isVideoMedia } from './ContentMedia';

export interface PendingMediaPick {
  kind: 'library' | 'ai' | 'upload';
  mediaId?: string;
  file?: File;
  fileUrl?: string;
  label: string;
}

interface LibraryMedia {
  id: string;
  mediaType: string;
  provider?: string | null;
  status: string;
  fileUrl?: string | null;
  mimeType?: string | null;
  originalName?: string | null;
  createdAt?: string | null;
  contentItem?: { id: string; title?: string | null } | null;
}

interface StudioModel {
  id: string;
  label: string;
  kind: 'image' | 'video';
  provider?: 'fal' | 'gemini';
  description?: string;
  aspectRatios?: string[];
  defaultAspectRatio?: string;
}

interface ModelsResponse {
  configured?: boolean;
  models?: StudioModel[];
  messages?: { fal?: string; gemini?: string };
  message?: string;
  providers?: {
    fal?: { configured?: boolean; message?: string };
    gemini?: { configured?: boolean; message?: string };
  };
}

interface JobMedia {
  id: string;
  mediaType?: string;
  provider?: string;
  status: string;
  fileUrl?: string | null;
  errorMessage?: string | null;
  metadata?: { modelLabel?: string; model?: string } | null;
}

interface MediaSourcePickerProps {
  /**
   * Existing content item id. When set, choosing Library / Computer / AI media
   * attaches/uploads/generates it directly onto that item. When omitted (new
   * content page), the selection is returned via onPicked and the parent
   * attaches it after the draft is created.
   */
  contentItemId?: string;
  onPicked: (message: string, pick?: PendingMediaPick) => Promise<void> | void;
  onError?: (message: string) => void;
  /** Highlight currently selected pending media (new content page). */
  activePick?: PendingMediaPick | null;
  className?: string;
}

type SourceTab = 'library' | 'computer' | 'ai';

const MAX_UPLOAD_MB = 4;
const POLL_INTERVAL_MS = 4000;
const POLL_TIMEOUT_MS = 6 * 60 * 1000;

function thumbSrc(m: LibraryMedia): string {
  return resolveMediaUrl(m.fileUrl || '');
}

function isVideo(m: LibraryMedia): boolean {
  // Reuse the shared detector so YouTube/Vimeo links are treated as video even
  // when an older row was stored with mediaType=IMAGE (avoids broken <img>).
  return isVideoMedia({
    id: m.id,
    mediaType: m.mediaType,
    mimeType: m.mimeType,
    fileUrl: m.fileUrl,
    provider: m.provider,
  });
}

function timeAgo(value?: string | null): string {
  if (!value) return '';
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return '';
  const diff = Date.now() - t;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(value).toLocaleDateString('en-IN');
}

export default function MediaSourcePicker({
  contentItemId,
  onPicked,
  onError,
  activePick,
  className = '',
}: MediaSourcePickerProps) {
  const [tab, setTab] = useState<SourceTab>('library');
  const [busy, setBusy] = useState<string | null>(null);
  const [localError, setLocalError] = useState('');
  const [okMsg, setOkMsg] = useState('');

  // ---------- Library ----------
  const [library, setLibrary] = useState<LibraryMedia[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState('');
  const [libraryLoaded, setLibraryLoaded] = useState(false);

  // ---------- Computer upload ----------
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaInputKey, setMediaInputKey] = useState(0);

  // ---------- AI generate ----------
  const [models, setModels] = useState<StudioModel[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState('');
  const [modelsInfo, setModelsInfo] = useState<ModelsResponse | null>(null);
  const [modelId, setModelId] = useState('');
  const [aspectRatio, setAspectRatio] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiProgress, setAiProgress] = useState('');
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fail = useCallback(
    (message: string) => {
      setLocalError(message);
      setOkMsg('');
      onError?.(message);
    },
    [onError]
  );

  const succeed = (message: string) => {
    setLocalError('');
    setOkMsg(message);
  };

  // ---------- Load library ----------
  const loadLibrary = useCallback(async () => {
    setLibraryLoading(true);
    setLibraryError('');
    try {
      const res = await api.get<{ media: LibraryMedia[] }>('/api/media/library');
      if (!mountedRef.current) return;
      setLibrary(Array.isArray(res.media) ? res.media : []);
      setLibraryLoaded(true);
    } catch (e: any) {
      if (!mountedRef.current) return;
      setLibraryError(e?.message || 'Media Library load nahi hui.');
    } finally {
      if (mountedRef.current) setLibraryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'library' && !libraryLoaded && !libraryLoading) {
      void loadLibrary();
    }
  }, [tab, libraryLoaded, libraryLoading, loadLibrary]);

  // ---------- Load AI models ----------
  const loadModels = useCallback(async () => {
    setModelsLoading(true);
    setModelsError('');
    try {
      const res = await api.get<ModelsResponse>('/api/media/ai/models');
      if (!mountedRef.current) return;
      setModelsInfo(res);
      const imageModels = (res.models || []).filter((m) => m.kind === 'image');
      setModels(imageModels);
      setModelId((prev) => {
        if (prev && imageModels.some((m) => m.id === prev)) return prev;
        // Prefer a configured provider's model, else first available.
        const configured = imageModels.find((m) =>
          m.provider === 'gemini' ? res.providers?.gemini?.configured : res.providers?.fal?.configured
        );
        return (configured || imageModels[0])?.id || '';
      });
    } catch (e: any) {
      if (!mountedRef.current) return;
      setModelsError(e?.message || 'AI image models load nahi hue.');
    } finally {
      if (mountedRef.current) setModelsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'ai' && models.length === 0 && !modelsLoading && !modelsInfo) {
      void loadModels();
    }
  }, [tab, models.length, modelsLoading, modelsInfo, loadModels]);

  const selectedModel = models.find((m) => m.id === modelId) || null;
  const selectedProvider: 'fal' | 'gemini' = selectedModel?.provider === 'gemini' ? 'gemini' : 'fal';
  const providerConfigured = selectedModel
    ? selectedProvider === 'gemini'
      ? !!modelsInfo?.providers?.gemini?.configured
      : !!modelsInfo?.providers?.fal?.configured
    : false;
  const providerMessage =
    selectedModel && modelsInfo
      ? selectedProvider === 'gemini'
        ? modelsInfo.providers?.gemini?.message || modelsInfo.messages?.gemini || ''
        : modelsInfo.providers?.fal?.message || modelsInfo.messages?.fal || ''
      : '';

  useEffect(() => {
    if (!selectedModel) return;
    const ratios = selectedModel.aspectRatios || [];
    if (ratios.length > 0) {
      setAspectRatio((prev) =>
        prev && ratios.includes(prev) ? prev : selectedModel.defaultAspectRatio || ratios[0] || ''
      );
    } else {
      setAspectRatio('');
    }
  }, [selectedModel]);

  // ---------- Actions ----------
  const attachFromLibrary = async (m: LibraryMedia) => {
    if (busy) return;
    if (String(m.status).toUpperCase() !== 'READY' || !m.fileUrl) {
      fail('Ye media abhi READY nahi hai, isliye attach nahi ho sakti.');
      return;
    }
    setLocalError('');
    setOkMsg('');
    setBusy(`library:${m.id}`);
    try {
      if (contentItemId) {
        const res = await api.post<{ message?: string }>(`/api/media/${m.id}/attach`, {
          content_item_id: contentItemId,
        });
        const message =
          res.message ||
          'Media attached to the content item. Earlier approval was cleared — send for WhatsApp approval again before publishing.';
        succeed(message);
        await onPicked(message);
      } else {
        const label = m.originalName || m.fileUrl?.split('/').pop() || `Media ${m.id.slice(0, 8)}`;
        const message = `Media Library se select kiya: ${label}. Draft save karte hi attach ho jayega.`;
        succeed(message);
        await onPicked(message, {
          kind: 'library',
          mediaId: m.id,
          fileUrl: m.fileUrl,
          label,
        });
      }
    } catch (e: any) {
      fail(e?.message || 'Media attach nahi ho payi.');
    } finally {
      if (mountedRef.current) setBusy(null);
    }
  };

  const uploadFromComputer = async () => {
    if (busy) return;
    if (!mediaFile) {
      fail('Pehle image ya video file choose karein.');
      return;
    }
    if (mediaFile.size > MAX_UPLOAD_MB * 1024 * 1024) {
      fail(
        `File is too large. Maximum upload size is ${MAX_UPLOAD_MB} MB (Vercel limit). For larger videos attach a direct video URL instead.`
      );
      return;
    }
    if (!/^(image|video)\//.test(mediaFile.type)) {
      fail('Only image (JPG/PNG/WebP/GIF) or video (MP4/MOV/WebM) files can be uploaded.');
      return;
    }
    setLocalError('');
    setOkMsg('');
    if (!contentItemId) {
      const file = mediaFile;
      const message = `${file.name} select kiya. Draft save karte hi upload ho jayega.`;
      succeed(message);
      setMediaFile(null);
      setMediaInputKey((k) => k + 1);
      await onPicked(message, {
        kind: 'upload',
        file,
        label: file.name,
      });
      return;
    }
    setBusy('upload');
    try {
      const fd = new FormData();
      fd.append('content_item_id', contentItemId);
      fd.append('file', mediaFile);
      const res = await apiUpload<{ message?: string }>('/api/media/upload', fd);
      const message =
        res.message ||
        'Media uploaded and attached. Earlier approval was cleared — send for fresh WhatsApp approval before publishing.';
      setMediaFile(null);
      setMediaInputKey((k) => k + 1);
      succeed(message);
      await onPicked(message);
    } catch (e: any) {
      fail(e?.message || 'Media upload failed');
    } finally {
      if (mountedRef.current) setBusy(null);
    }
  };

  const generateWithAi = async () => {
    if (busy) return;
    const prompt = aiPrompt.trim();
    if (!selectedModel) {
      fail('AI image model select karein.');
      return;
    }
    if (prompt.length < 3) {
      fail('Image ke liye prompt likhein (kam se kam 3 characters).');
      return;
    }
    if (!providerConfigured) {
      fail(
        providerMessage ||
          (selectedProvider === 'gemini'
            ? 'Google Gemini API key save nahi hai. Owner Social → Setup & Keys → Google Gemini API Connection me key save karein.'
            : 'fal.ai API key save nahi hai. Owner Settings → AI Image & Video me key save karein.')
      );
      return;
    }
    setLocalError('');
    setOkMsg('');
    setAiProgress('Generating image...');
    setBusy('ai');
    try {
      const body: any = { model: selectedModel.id, prompt };
      if (aspectRatio) body.aspect_ratio = aspectRatio;
      // For an existing item, link immediately so the finished image is attached.
      // For a new draft, generate library-only and attach after draft creation.
      if (contentItemId) body.content_item_id = contentItemId;
      const res = await api.post<{ media?: JobMedia; job?: JobMedia; message?: string }>(
        '/api/media/ai/generate',
        body
      );
      let media: JobMedia | undefined = res.media || res.job;
      if (!media) throw new Error(res.message || 'AI generation returned no media.');
      let finished: JobMedia = media;

      const startedAt = Date.now();
      while (
        ['QUEUED', 'PROCESSING', 'IN_QUEUE', 'IN_PROGRESS'].includes(String(finished.status || '').toUpperCase())
      ) {
        if (!mountedRef.current) return;
        if (Date.now() - startedAt > POLL_TIMEOUT_MS) {
          throw new Error(
            'Image generation abhi bhi chal raha hai. Thodi der baad Media Library me check karein.'
          );
        }
        setAiProgress(
          `Generating with ${selectedModel.label}... (Media Library me READY hote hi dikhega)`
        );
        await new Promise((resolve) => window.setTimeout(resolve, POLL_INTERVAL_MS));
        if (!mountedRef.current) return;
        const currentId = finished.id;
        const pollRes = await api.get<{ media: JobMedia }>(`/api/media/ai/jobs/${currentId}`);
        finished = pollRes.media;
      }
      const finalMedia = finished;

      if (String(finalMedia.status || '').toUpperCase() === 'FAILED') {
        throw new Error(finalMedia.errorMessage || 'AI image generation failed.');
      }
      if (String(finalMedia.status || '').toUpperCase() !== 'READY' || !finalMedia.fileUrl) {
        throw new Error(`Unexpected media status: ${finalMedia.status || 'unknown'}`);
      }

      const label = selectedModel.label;
      setAiProgress('');
      if (contentItemId) {
        const message = `${label} image generated and attached to this content item. Earlier approval was cleared — send for fresh WhatsApp approval before publishing.`;
        succeed(message);
        await onPicked(message);
      } else {
        const message = `${label} image generate ho gayi. Draft save karte hi attach ho jayegi.`;
        succeed(message);
        await onPicked(message, {
          kind: 'ai',
          mediaId: finalMedia.id,
          fileUrl: finalMedia.fileUrl,
          label: `${label} AI image`,
        });
      }
      // Keep the prompt so the user can tweak/regenerate if desired.
      setLibraryLoaded(false);
    } catch (e: any) {
      setAiProgress('');
      fail(e?.message || 'AI image generation failed.');
    } finally {
      if (mountedRef.current) setBusy(null);
    }
  };

  const tabs: { key: SourceTab; label: string; icon: any; hint: string; disabled?: boolean }[] = [
    { key: 'library', label: 'Media Library se', icon: ImageIcon, hint: 'Pehle se uploaded / AI generated media' },
    { key: 'computer', label: 'Computer se upload', icon: Upload, hint: `Nayi file (max ${MAX_UPLOAD_MB} MB)` },
    {
      key: 'ai',
      label: 'AI se generate',
      icon: Sparkles,
      hint: COMING_SOON.aiGenerator ? 'Coming Soon' : 'Prompt likhkar image banayein',
      disabled: COMING_SOON.aiGenerator,
    },
  ];

  return (
    <div className={`rounded-lg border border-slate-200 bg-white ${className}`} data-media-source-picker>
      <div className="p-3 border-b border-slate-200 bg-slate-50/60 rounded-t-lg">
        <p className="text-sm font-medium text-slate-800 mb-2">Image / Video kahan se lena hai?</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="tablist" aria-label="Media source">
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`media-source-tab-${t.key}`}
                aria-selected={active}
                aria-disabled={t.disabled ? true : undefined}
                disabled={t.disabled}
                data-media-source-tab={t.key}
                title={t.disabled ? 'AI image/video generation abhi Coming Soon hai' : undefined}
                onClick={() => {
                  if (t.disabled) return;
                  setTab(t.key);
                  setLocalError('');
                  setOkMsg('');
                }}
                className={`flex items-start gap-2 px-3 py-2 rounded-lg border text-left transition ${
                  t.disabled
                    ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed opacity-75'
                    : active
                      ? 'bg-blue-50 border-blue-300 text-blue-900 ring-1 ring-blue-200'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'
                }`}
              >
                <t.icon className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold flex items-center gap-1.5 flex-wrap">
                    {t.label}
                    {t.disabled && (
                      <span className="px-1.5 py-0 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-semibold uppercase">
                        Soon
                      </span>
                    )}
                  </span>
                  <span className="block text-[11px] text-slate-500">{t.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-3 sm:p-4">
        {localError && (
          <div className="mb-3 p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span className="break-words">{localError}</span>
          </div>
        )}
        {okMsg && (
          <div className="mb-3 p-2.5 rounded-md bg-green-50 border border-green-200 text-green-800 text-xs flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> <span className="break-words">{okMsg}</span>
          </div>
        )}

        {/* ---------- Library ---------- */}
        {tab === 'library' && (
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-xs text-slate-500">
                Media Library me pehle se maujood images/videos —&nbsp;
                {contentItemId ? 'attach karne ke liye Choose dabayein.' : 'draft ke liye choose karein.'}
              </p>
              <button
                type="button"
                id="media-library-refresh"
                onClick={() => void loadLibrary()}
                disabled={libraryLoading}
                className="px-2.5 py-1 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 disabled:opacity-50 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${libraryLoading ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>

            {libraryError && (
              <p className="text-xs text-red-700 mb-2 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" /> {libraryError}
              </p>
            )}

            {libraryLoading && library.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin" /> Loading Media Library...
              </div>
            ) : library.length === 0 && !libraryError ? (
              <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                Media Library khali hai.&nbsp;
                <button
                  type="button"
                  onClick={() => setTab('computer')}
                  className="text-blue-600 font-medium hover:underline"
                >
                  Computer se upload karein
                </button>
                {COMING_SOON.aiGenerator ? (
                  <>{' '}AI se generate karna Coming Soon hai.</>
                ) : (
                  <>
                    {' '}
                    ya{' '}
                    <button type="button" onClick={() => setTab('ai')} className="text-blue-600 font-medium hover:underline">
                      AI se generate karein
                    </button>
                    .
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3" data-media-library-grid>
                {library.map((m) => {
                  const ready = String(m.status || '').toUpperCase() === 'READY' && !!m.fileUrl;
                  const video = isVideo(m);
                  const active = activePick?.kind === 'library' && activePick.mediaId === m.id;
                  const selected = contentItemId && m.contentItem?.id === contentItemId;
                  return (
                    <div
                      key={m.id}
                      data-library-media={m.id}
                      className={`rounded-lg border overflow-hidden bg-white flex flex-col ${
                        active ? 'border-blue-400 ring-2 ring-blue-200' : 'border-slate-200'
                      }`}
                    >
                      <div className="aspect-square bg-slate-100 relative flex items-center justify-center overflow-hidden">
                        {ready && !video ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumbSrc(m)}
                            alt={m.originalName || 'Media Library item'}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                        ) : video ? (
                          <Film className="w-8 h-8 text-slate-400" />
                        ) : (
                          <ImageIcon className="w-8 h-8 text-slate-300" />
                        )}
                        {video && ready && (
                          <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-medium">
                            VIDEO
                          </span>
                        )}
                        {!ready && (
                          <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 text-amber-800 text-[10px] font-medium">
                            {m.status || 'UNKNOWN'}
                          </span>
                        )}
                      </div>
                      <div className="p-2 space-y-1 flex-1 flex flex-col">
                        <p className="text-[11px] text-slate-700 font-medium truncate" title={m.originalName || m.fileUrl || m.id}>
                          {m.originalName || (video ? 'Video' : 'Image')}
                        </p>
                        <p className="text-[10px] text-slate-500 truncate">
                          {m.provider || 'upload'}
                          {m.createdAt ? ` · ${timeAgo(m.createdAt)}` : ''}
                        </p>
                        {m.contentItem?.title && !selected && (
                          <p className="text-[10px] text-amber-700 truncate" title={`Attached to: ${m.contentItem.title}`}>
                            On: {m.contentItem.title}
                          </p>
                        )}
                        {selected && (
                          <p className="text-[10px] text-emerald-700">On this content item</p>
                        )}
                        <button
                          type="button"
                          disabled={!ready || busy !== null}
                          onClick={() => void attachFromLibrary(m)}
                          className="mt-auto w-full px-2 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium disabled:opacity-40 inline-flex items-center justify-center gap-1"
                        >
                          {busy === `library:${m.id}` ? (
                            <>
                              <RefreshCw className="w-3 h-3 animate-spin" />{' '}
                              {contentItemId ? 'Attaching...' : 'Selecting...'}
                            </>
                          ) : active ? (
                            'Selected'
                          ) : (
                            'Choose'
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ---------- Computer upload ---------- */}
        {tab === 'computer' && (
          <div className="space-y-3">
            <div>
              <label htmlFor="upload-media-file" className="block text-xs font-medium text-slate-600 mb-1">
                Upload from computer (image or video, max {MAX_UPLOAD_MB} MB)
              </label>
              <input
                key={mediaInputKey}
                id="upload-media-file"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm"
                onChange={(e) => {
                  setLocalError('');
                  setOkMsg('');
                  setMediaFile(e.target.files?.[0] || null);
                }}
                className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
              />
              {mediaFile && (
                <p className="text-xs text-slate-600 mt-1">
                  {mediaFile.name} ({Math.round(mediaFile.size / 1024)} KB · {mediaFile.type || 'unknown type'})
                </p>
              )}
            </div>
            <button
              type="button"
              id="upload-media-btn"
              onClick={() => void uploadFromComputer()}
              disabled={!mediaFile || busy !== null}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              {busy === 'upload' ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Uploading...
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />{' '}
                  {contentItemId ? 'Upload & attach' : 'Use this file'}
                </>
              )}
            </button>
            <p className="text-[11px] text-slate-500">
              Upload hone ke baad file Media Library me bhi save rehti hai. Large videos (above {MAX_UPLOAD_MB} MB) ke
              liye direct video URL option neeche use karein.
            </p>
          </div>
        )}

        {/* ---------- AI generate ---------- */}
        {tab === 'ai' && (
          <div className="space-y-3">
            {modelsLoading && models.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin" /> Loading AI image models...
              </div>
            ) : modelsError ? (
              <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-start justify-between gap-2">
                <span className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {modelsError}
                </span>
                <button type="button" onClick={() => void loadModels()} className="underline shrink-0">
                  Retry
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className={selectedModel && (selectedModel.aspectRatios || []).length > 0 ? 'sm:col-span-2' : 'sm:col-span-3'}>
                    <label htmlFor="ai-image-model" className="block text-xs font-medium text-slate-600 mb-1">
                      AI image model
                    </label>
                    <select
                      id="ai-image-model"
                      value={modelId}
                      onChange={(e) => setModelId(e.target.value)}
                      disabled={busy !== null || models.length === 0}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-sm text-slate-900 disabled:bg-slate-100"
                    >
                      {models.length === 0 && <option value="">No image models available</option>}
                      {models.map((m) => {
                        const prov = m.provider === 'gemini' ? 'gemini' : 'fal';
                        const cfg = prov === 'gemini' ? modelsInfo?.providers?.gemini?.configured : modelsInfo?.providers?.fal?.configured;
                        return (
                          <option key={m.id} value={m.id}>
                            {m.label} ({prov === 'gemini' ? 'Google Gemini' : 'fal.ai'}){cfg ? '' : ' — not configured'}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  {selectedModel && (selectedModel.aspectRatios || []).length > 0 && (
                    <div>
                      <label htmlFor="ai-image-aspect" className="block text-xs font-medium text-slate-600 mb-1">
                        Aspect ratio
                      </label>
                      <select
                        id="ai-image-aspect"
                        value={aspectRatio}
                        onChange={(e) => setAspectRatio(e.target.value)}
                        disabled={busy !== null}
                        className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-sm text-slate-900 disabled:bg-slate-100"
                      >
                        {(selectedModel.aspectRatios || []).map((ar) => (
                          <option key={ar} value={ar}>
                            {ar}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {selectedModel && !providerConfigured && (
                  <div className="p-2.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="break-words">
                        {providerMessage ||
                          (selectedProvider === 'gemini'
                            ? 'Google Gemini API key save nahi hai.'
                            : 'fal.ai API key save nahi hai.')}
                      </p>
                      <Link
                        href={
                          selectedProvider === 'gemini'
                            ? '/social?tab=setup#gemini-connection-card'
                            : '/settings#fal-delivery-card'
                        }
                        className="underline font-medium"
                      >
                        {selectedProvider === 'gemini'
                          ? 'Open Social → Setup & Keys → Google Gemini API Connection'
                          : 'Open Settings → AI Image & Video'}
                      </Link>
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="ai-image-prompt" className="block text-xs font-medium text-slate-600 mb-1">
                    Image prompt <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    id="ai-image-prompt"
                    rows={3}
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="e.g. MargERP GST billing software dashboard on a laptop in a modern Indian retail shop, bright professional lighting, festival offer banner style"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-sm text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Jitna clear prompt, utna better image. AI image Media Library me save hoti hai aur content item se
                    approve hone ke baad hi publish hoti hai.
                  </p>
                </div>

                {aiProgress && (
                  <p className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-md p-2 flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" /> {aiProgress}
                  </p>
                )}

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    id="ai-image-generate-btn"
                    onClick={() => void generateWithAi()}
                    disabled={busy !== null || !selectedModel || aiPrompt.trim().length < 3 || !providerConfigured}
                    className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-md disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    {busy === 'ai' ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Generating...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />{' '}
                        {selectedProvider === 'gemini' ? 'Generate image with Google Gemini' : 'Generate image'}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void loadModels();
                      setLibraryLoaded(false);
                    }}
                    disabled={busy !== null}
                    className="px-3 py-2 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Refresh models
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
