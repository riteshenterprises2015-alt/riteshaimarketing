'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { api, apiUpload, resolveMediaUrl } from '@/lib/api';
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

interface MediaSourcePickerProps {
  /**
   * Existing content item id. When set, choosing Library / Computer media
   * attaches/uploads it directly onto that item. When omitted (new content
   * page), the selection is returned via onPicked and the parent attaches it
   * after the draft is created.
   */
  contentItemId?: string;
  onPicked: (message: string, pick?: PendingMediaPick) => Promise<void> | void;
  onError?: (message: string) => void;
  /** Highlight currently selected pending media (new content page). */
  activePick?: PendingMediaPick | null;
  className?: string;
}

type SourceTab = 'library' | 'computer';

const MAX_UPLOAD_MB = 4;

function thumbSrc(m: LibraryMedia): string {
  return resolveMediaUrl(m.fileUrl || '');
}

function isVideo(m: LibraryMedia): boolean {
  // Reuse the shared detector so external video links are treated as video even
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

  const tabs: { key: SourceTab; label: string; icon: any; hint: string }[] = [
    { key: 'library', label: 'Media Library se', icon: ImageIcon, hint: 'Pehle se uploaded media' },
    { key: 'computer', label: 'Computer se upload', icon: Upload, hint: `Nayi file (max ${MAX_UPLOAD_MB} MB)` },
  ];

  return (
    <div className={`rounded-xl border border-slate-200 bg-white ${className}`} data-media-source-picker>
      <div className="rounded-t-xl border-b border-slate-200 bg-slate-50/70 p-3">
        <p className="mb-2 text-sm font-semibold text-slate-800">Image / Video kahan se lena hai?</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="tablist" aria-label="Media source">
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`media-source-tab-${t.key}`}
                aria-selected={active}
                data-media-source-tab={t.key}
                onClick={() => {
                  setTab(t.key);
                  setLocalError('');
                  setOkMsg('');
                }}
                className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                  active
                    ? 'border-brand-300 bg-brand-50 text-brand-900 ring-1 ring-brand-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300'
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

      <div className="p-3 sm:p-4">
        {localError && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span className="break-words">{localError}</span>
          </div>
        )}
        {okMsg && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> <span className="break-words">{okMsg}</span>
          </div>
        )}

        {/* ---------- Library ---------- */}
        {tab === 'library' && (
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                Media Library me pehle se maujood images/videos —&nbsp;
                {contentItemId ? 'attach karne ke liye Choose dabayein.' : 'draft ke liye choose karein.'}
              </p>
              <button
                type="button"
                id="media-library-refresh"
                onClick={() => void loadLibrary()}
                disabled={libraryLoading}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${libraryLoading ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>

            {libraryError && (
              <p className="mb-2 flex items-center gap-1 text-xs text-red-700">
                <AlertCircle className="h-3.5 w-3.5" /> {libraryError}
              </p>
            )}

            {libraryLoading && library.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-8 text-center text-xs text-slate-500">
                <RefreshCw className="h-4 w-4 animate-spin" /> Loading Media Library...
              </div>
            ) : library.length === 0 && !libraryError ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
                Media Library khali hai.&nbsp;
                <button
                  type="button"
                  onClick={() => setTab('computer')}
                  className="font-semibold text-brand-600 hover:underline"
                >
                  Computer se upload karein
                </button>
                .
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4" data-media-library-grid>
                {library.map((m) => {
                  const ready = String(m.status || '').toUpperCase() === 'READY' && !!m.fileUrl;
                  const video = isVideo(m);
                  const active = activePick?.kind === 'library' && activePick.mediaId === m.id;
                  const selected = contentItemId && m.contentItem?.id === contentItemId;
                  return (
                    <div
                      key={m.id}
                      data-library-media={m.id}
                      className={`flex flex-col overflow-hidden rounded-xl border bg-white ${
                        active ? 'border-brand-400 ring-2 ring-brand-200' : 'border-slate-200'
                      }`}
                    >
                      <div className="relative flex aspect-square items-center justify-center overflow-hidden bg-slate-100">
                        {ready && !video ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumbSrc(m)}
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
                          <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
                            VIDEO
                          </span>
                        )}
                        {!ready && (
                          <span className="absolute right-1 top-1 rounded border border-amber-200 bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                            {m.status || 'UNKNOWN'}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-1 flex-col space-y-1 p-2">
                        <p
                          className="truncate text-[11px] font-medium text-slate-700"
                          title={m.originalName || m.fileUrl || m.id}
                        >
                          {m.originalName || (video ? 'Video' : 'Image')}
                        </p>
                        <p className="truncate text-[10px] text-slate-500">
                          {m.provider || 'upload'}
                          {m.createdAt ? ` · ${timeAgo(m.createdAt)}` : ''}
                        </p>
                        {m.contentItem?.title && !selected && (
                          <p className="truncate text-[10px] text-amber-700" title={`Attached to: ${m.contentItem.title}`}>
                            On: {m.contentItem.title}
                          </p>
                        )}
                        {selected && <p className="text-[10px] text-emerald-700">On this content item</p>}
                        <button
                          type="button"
                          disabled={!ready || busy !== null}
                          onClick={() => void attachFromLibrary(m)}
                          className="mt-auto inline-flex w-full items-center justify-center gap-1 rounded-lg bg-slate-900 px-2 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-40"
                        >
                          {busy === `library:${m.id}` ? (
                            <>
                              <RefreshCw className="h-3 w-3 animate-spin" />{' '}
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
              <label htmlFor="upload-media-file" className="mb-1 block text-xs font-medium text-slate-600">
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
                className="w-full text-xs text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-brand-700 hover:file:bg-brand-100"
              />
              {mediaFile && (
                <p className="mt-1 text-xs text-slate-600">
                  {mediaFile.name} ({Math.round(mediaFile.size / 1024)} KB · {mediaFile.type || 'unknown type'})
                </p>
              )}
            </div>
            <button
              type="button"
              id="upload-media-btn"
              onClick={() => void uploadFromComputer()}
              disabled={!mediaFile || busy !== null}
              className="btn-dark btn-sm inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {busy === 'upload' ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Uploading...
                </>
              ) : (
                <>
                  <Upload className="h-3.5 w-3.5" /> {contentItemId ? 'Upload & attach' : 'Use this file'}
                </>
              )}
            </button>
            <p className="text-[11px] text-slate-500">
              Upload hone ke baad file Media Library me bhi save rehti hai. Large videos (above {MAX_UPLOAD_MB} MB) ke
              liye direct video URL option neeche use karein.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
