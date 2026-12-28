'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Film,
  Image as ImageIcon,
  Link2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { api, resolveMediaUrl } from '@/lib/api';
import { isVideoMedia } from './ContentMedia';

export const MAX_MEDIA_UPLOAD_MB = 4;

/** A media source chosen in the modal, ready for the parent to upload/attach/save. */
export interface DraftMediaPick {
  id: string;
  kind: 'library' | 'upload' | 'url';
  mediaId?: string;
  file?: File;
  fileUrl?: string;
  mediaType: 'IMAGE' | 'VIDEO';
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

type ModalTab = 'library' | 'computer' | 'link';

interface MediaAttachModalProps {
  open: boolean;
  onClose: () => void;
  /** Parent uploads/attaches/saves the chosen picks. Throw to keep the modal open with an error. */
  onConfirm: (picks: DraftMediaPick[]) => Promise<void> | void;
  /** Media ids already attached to this content item — shown as attached and not selectable. */
  alreadyAttachedIds?: string[];
  /** Allow choosing several media items at once (default true). */
  multiple?: boolean;
}

export function detectMediaTypeFromUrl(url: string, requested: 'auto' | 'image' | 'video' = 'auto'): 'IMAGE' | 'VIDEO' {
  if (requested === 'image') return 'IMAGE';
  if (requested === 'video') return 'VIDEO';
  const trimmed = String(url || '').trim();
  const knownVideoPage = /(?:youtube\.com\/(?:shorts|watch|embed|live)|youtu\.be\/|vimeo\.com\/)/i.test(trimmed);
  return /\.(mp4|mov|webm|m4v|ogv)(\?|#|$)/i.test(trimmed) ||
    /(?:video|reel|stream)/i.test(trimmed) ||
    knownVideoPage
    ? 'VIDEO'
    : 'IMAGE';
}

function isLibraryVideo(m: LibraryMedia): boolean {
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

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function newPickId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function LocalFileThumb({ file }: { file: File }) {
  const [src, setSrc] = useState('');
  const isVideo = file.type.startsWith('video/');
  useEffect(() => {
    if (isVideo) {
      setSrc('');
      return;
    }
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file, isVideo]);
  if (isVideo) return <Film className="h-7 w-7 text-slate-400" />;
  if (!src) return <ImageIcon className="h-7 w-7 text-slate-300" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={file.name} className="h-full w-full object-cover" />;
}

export default function MediaAttachModal({
  open,
  onClose,
  onConfirm,
  alreadyAttachedIds = [],
  multiple = true,
}: MediaAttachModalProps) {
  const [tab, setTab] = useState<ModalTab>('library');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [library, setLibrary] = useState<LibraryMedia[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [files, setFiles] = useState<File[]>([]);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkType, setLinkType] = useState<'auto' | 'image' | 'video'>('auto');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const attachedSet = useMemo(() => new Set(alreadyAttachedIds.filter(Boolean)), [alreadyAttachedIds]);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadLibrary = useCallback(async () => {
    setLibraryLoading(true);
    setLibraryError('');
    try {
      const res = await api.get<{ media: LibraryMedia[] }>('/api/media/library');
      if (!mountedRef.current) return;
      setLibrary(Array.isArray(res.media) ? res.media : []);
    } catch (e: any) {
      if (!mountedRef.current) return;
      setLibraryError(e?.message || 'Could not load the Media Library.');
    } finally {
      if (mountedRef.current) setLibraryLoading(false);
    }
  }, []);

  // Reset state every time the modal opens and refresh the library.
  useEffect(() => {
    if (!open) return;
    setTab('library');
    setError('');
    setBusy(false);
    setSelectedIds(new Set());
    setFiles([]);
    setLinkUrl('');
    setLinkType('auto');
    setFileInputKey((k) => k + 1);
    void loadLibrary();
  }, [open, loadLibrary]);

  // Close on Escape when idle.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const toggleLibrary = (m: LibraryMedia) => {
    const ready = String(m.status || '').toUpperCase() === 'READY' && !!m.fileUrl;
    if (!ready || attachedSet.has(m.id) || busy) return;
    setError('');
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(m.id)) {
        next.delete(m.id);
      } else {
        if (!multiple) next.clear();
        next.add(m.id);
      }
      return next;
    });
  };

  const addFiles = (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    setError('');
    const accepted: File[] = [];
    const rejected: string[] = [];
    for (const file of Array.from(incoming)) {
      if (!/^(image|video)\//.test(file.type)) {
        rejected.push(`${file.name} (only image or video files)`);
        continue;
      }
      if (file.size > MAX_MEDIA_UPLOAD_MB * 1024 * 1024) {
        rejected.push(`${file.name} (larger than ${MAX_MEDIA_UPLOAD_MB} MB)`);
        continue;
      }
      accepted.push(file);
    }
    if (accepted.length > 0) {
      setFiles((prev) => {
        const existing = new Set(prev.map((f) => `${f.name}:${f.size}:${f.lastModified}`));
        const next = [...prev];
        for (const file of accepted) {
          const key = `${file.name}:${file.size}:${file.lastModified}`;
          if (existing.has(key)) continue;
          if (!multiple && next.length >= 1) break;
          existing.add(key);
          next.push(file);
        }
        return next;
      });
    }
    if (rejected.length > 0) {
      setError(`Skipped: ${rejected.join(', ')}.`);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const selectedCount = tab === 'library' ? selectedIds.size : tab === 'computer' ? files.length : linkUrl.trim() ? 1 : 0;

  const handleConfirm = async () => {
    setError('');
    if (busy) return;
    let picks: DraftMediaPick[] = [];

    if (tab === 'library') {
      const chosen = library.filter(
        (m) =>
          selectedIds.has(m.id) &&
          String(m.status || '').toUpperCase() === 'READY' &&
          !!m.fileUrl &&
          !attachedSet.has(m.id)
      );
      picks = chosen.map((m) => ({
        id: newPickId('lib'),
        kind: 'library',
        mediaId: m.id,
        fileUrl: m.fileUrl || '',
        mediaType: isLibraryVideo(m) ? 'VIDEO' : 'IMAGE',
        label: m.originalName || m.fileUrl?.split('/').pop() || `Media ${m.id.slice(0, 8)}`,
      }));
      if (picks.length === 0) {
        setError('Select at least one ready media item from the library.');
        return;
      }
    } else if (tab === 'computer') {
      if (files.length === 0) {
        setError('Choose at least one image or video file from your computer.');
        return;
      }
      picks = files.map((file) => ({
        id: newPickId('upload'),
        kind: 'upload',
        file,
        mediaType: file.type.startsWith('video/') ? 'VIDEO' : 'IMAGE',
        label: file.name,
      }));
    } else {
      const trimmed = linkUrl.trim();
      if (!trimmed) {
        setError('Paste an image or video link first.');
        return;
      }
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          setError('Media link must start with http:// or https://');
          return;
        }
      } catch {
        setError('Enter a valid image or video URL (starting with http:// or https://).');
        return;
      }
      const mediaType = detectMediaTypeFromUrl(trimmed, linkType);
      picks = [
        {
          id: newPickId('url'),
          kind: 'url',
          fileUrl: trimmed,
          mediaType,
          label: trimmed.split('/').pop()?.split('?')[0] || trimmed,
        },
      ];
    }

    setBusy(true);
    try {
      await onConfirm(picks);
      onClose();
    } catch (e: any) {
      if (mountedRef.current) setError(e?.message || 'Could not attach the selected media.');
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const tabs: Array<{ key: ModalTab; label: string; hint: string; icon: typeof ImageIcon }> = [
    { key: 'library', label: 'Media Library', hint: 'Pick from already uploaded media', icon: ImageIcon },
    { key: 'computer', label: 'Upload from Computer', hint: `New file (max ${MAX_MEDIA_UPLOAD_MB} MB each)`, icon: Upload },
    { key: 'link', label: 'Direct Link', hint: 'Image or video URL', icon: Link2 },
  ];

  const confirmLabel = (() => {
    if (busy) return 'Attaching...';
    if (tab === 'library') return selectedIds.size > 0 ? `Add selected (${selectedIds.size})` : 'Add selected';
    if (tab === 'computer') return files.length > 0 ? `Upload & attach (${files.length})` : 'Upload & attach';
    return 'Attach link';
  })();

  const panelTitleId = 'media-attach-modal-title';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      data-media-attach-modal
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={panelTitleId}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id={panelTitleId} className="text-base font-semibold text-slate-900">
              Attach Media
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Choose from your library, upload from your computer, or paste a direct link.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-5" role="tablist" aria-label="Media source">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {tabs.map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  id={`media-attach-tab-${t.key}`}
                  aria-selected={active}
                  data-media-modal-tab={t.key}
                  disabled={busy}
                  onClick={() => {
                    setTab(t.key);
                    setError('');
                  }}
                  className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${
                    active
                      ? 'border-brand-300 bg-white text-brand-900 ring-1 ring-brand-300'
                      : 'border-slate-200 bg-white/70 text-slate-600 hover:border-brand-200 hover:bg-white'
                  }`}
                >
                  <t.icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-brand-600' : 'text-slate-400'}`} />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold">{t.label}</span>
                    <span className="block text-[11px] text-slate-500">{t.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {error && (
            <div
              role="alert"
              className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="break-words">{error}</span>
            </div>
          )}

          {tab === 'library' && (
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">
                  {selectedIds.size > 0
                    ? `${selectedIds.size} selected — click another card to add or remove it.`
                    : 'Click media cards to select one or more items.'}
                </p>
                <button
                  type="button"
                  onClick={() => void loadLibrary()}
                  disabled={libraryLoading || busy}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${libraryLoading ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>

              {libraryError && (
                <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="flex-1">{libraryError}</span>
                  <button type="button" onClick={() => void loadLibrary()} className="font-semibold hover:underline">
                    Retry
                  </button>
                </div>
              )}

              {libraryLoading && library.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
                  <RefreshCw className="h-4 w-4 animate-spin" /> Loading Media Library...
                </div>
              ) : library.length === 0 && !libraryError ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-8 text-center text-xs text-slate-500">
                  The Media Library is empty.{' '}
                  <button
                    type="button"
                    onClick={() => setTab('computer')}
                    className="font-semibold text-brand-600 hover:underline"
                  >
                    Upload from your computer
                  </button>
                  .
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4" data-media-library-grid>
                  {library.map((m) => {
                    const ready = String(m.status || '').toUpperCase() === 'READY' && !!m.fileUrl;
                    const video = isLibraryVideo(m);
                    const attached = attachedSet.has(m.id);
                    const selected = selectedIds.has(m.id) && !attached;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        data-library-media={m.id}
                        data-selected={selected ? 'true' : 'false'}
                        aria-pressed={selected}
                        disabled={!ready || attached || busy}
                        onClick={() => toggleLibrary(m)}
                        className={`group flex flex-col overflow-hidden rounded-xl border bg-white text-left transition ${
                          selected
                            ? 'border-brand-500 ring-2 ring-brand-300'
                            : attached
                              ? 'border-slate-200 opacity-70'
                              : 'border-slate-200 hover:border-brand-300'
                        } ${!ready || attached || busy ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                      >
                        <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden bg-slate-100">
                          {ready && !video ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={resolveMediaUrl(m.fileUrl || '')}
                              alt={m.originalName || 'Media Library item'}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : video ? (
                            <Film className="h-8 w-8 text-slate-400" />
                          ) : (
                            <ImageIcon className="h-8 w-8 text-slate-300" />
                          )}
                          {video && ready && (
                            <span className="absolute bottom-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              VIDEO
                            </span>
                          )}
                          {!ready && (
                            <span className="absolute right-1.5 top-1.5 rounded border border-amber-200 bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                              {m.status || 'UNKNOWN'}
                            </span>
                          )}
                          {attached && (
                            <span className="absolute left-1.5 top-1.5 rounded bg-slate-900/85 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              Attached
                            </span>
                          )}
                          {selected && (
                            <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-white shadow">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <div className="space-y-0.5 p-2">
                          <p className="truncate text-[11px] font-medium text-slate-700" title={m.originalName || m.fileUrl || m.id}>
                            {m.originalName || (video ? 'Video' : 'Image')}
                          </p>
                          <p className="truncate text-[10px] text-slate-500">
                            {m.provider || 'upload'}
                            {m.createdAt ? ` · ${timeAgo(m.createdAt)}` : ''}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'computer' && (
            <div className="space-y-3">
              <div
                className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-5 text-center"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!busy) addFiles(e.dataTransfer?.files || null);
                }}
              >
                <Upload className="mx-auto h-6 w-6 text-slate-400" />
                <p className="mt-2 text-sm font-medium text-slate-800">Drag and drop files here, or</p>
                <input
                  ref={fileInputRef}
                  key={fileInputKey}
                  id="upload-media-file"
                  type="file"
                  multiple={multiple}
                  accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm"
                  disabled={busy}
                  onChange={(e) => addFiles(e.target.files)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" /> Choose files
                </button>
                <p className="mt-2 text-[11px] text-slate-500">
                  JPG, PNG, WebP, GIF, MP4, MOV or WebM · max {MAX_MEDIA_UPLOAD_MB} MB per file. You can select several
                  images at once.
                </p>
              </div>

              {files.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-700">
                      Ready to upload ({files.length})
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setFiles([]);
                        setFileInputKey((k) => k + 1);
                      }}
                      className="text-xs text-slate-500 hover:text-red-600 disabled:opacity-40"
                    >
                      Clear all
                    </button>
                  </div>
                  <ul className="space-y-2">
                    {files.map((file, idx) => (
                      <li
                        key={`${file.name}-${file.size}-${idx}`}
                        className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5"
                      >
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                          <LocalFileThumb file={file} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-slate-800" title={file.name}>
                            {file.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatSize(file.size)} · {file.type || 'unknown type'}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${file.name}`}
                          disabled={busy}
                          onClick={() => removeFile(idx)}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {tab === 'link' && (
            <div className="space-y-3">
              <div>
                <label htmlFor="attach-media-url" className="mb-1.5 block text-xs font-medium text-slate-600">
                  Image or video URL
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="attach-media-url"
                    type="url"
                    value={linkUrl}
                    disabled={busy}
                    onChange={(e) => {
                      setLinkUrl(e.target.value);
                      setError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleConfirm();
                      }
                    }}
                    placeholder="https://example.com/image.jpg or https://example.com/video.mp4"
                    className="input min-w-0 flex-1"
                  />
                  <select
                    id="attach-media-type"
                    aria-label="Media type"
                    value={linkType}
                    disabled={busy}
                    onChange={(e) => setLinkType(e.target.value as 'auto' | 'image' | 'video')}
                    className="input w-full sm:w-36"
                  >
                    <option value="auto">Auto-detect</option>
                    <option value="image">Image</option>
                    <option value="video">Video</option>
                  </select>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                  Use a direct file link. For videos without a file extension (CDN links), choose the type{' '}
                  <strong>Video</strong> so the preview renders a video player. Direct links are saved on the content
                  item&apos;s media URL and a new link replaces the previous link.
                </p>
              </div>
              {linkUrl.trim() && /^https?:\/\//i.test(linkUrl.trim()) && (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs text-slate-600">
                  {detectMediaTypeFromUrl(linkUrl, linkType) === 'VIDEO' ? (
                    <Film className="h-4 w-4 shrink-0 text-slate-500" />
                  ) : (
                    <ImageIcon className="h-4 w-4 shrink-0 text-slate-500" />
                  )}
                  <span className="truncate">Will be attached as {detectMediaTypeFromUrl(linkUrl, linkType) === 'VIDEO' ? 'a video' : 'an image'}.</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5">
          <p className="text-[11px] text-slate-500">
            {tab === 'library' && !multiple ? 'Single selection' : 'You can add more media again later.'}
          </p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} disabled={busy} className="btn-ghost btn-sm">
              Cancel
            </button>
            <button
              type="button"
              id="media-attach-confirm"
              onClick={() => void handleConfirm()}
              disabled={busy || selectedCount === 0}
              className="btn-primary btn-sm"
            >
              {busy ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" /> {confirmLabel}
                </>
              ) : (
                confirmLabel
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
