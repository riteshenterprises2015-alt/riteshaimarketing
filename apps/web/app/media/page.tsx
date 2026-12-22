'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Image as ImageIcon,
  Play,
  RefreshCw,
  Download,
  Trash2,
  AlertCircle,
  CheckCircle,
  FileText,
  Music,
} from 'lucide-react';
import { api } from '@/lib/api';
import { isAdminOrOwner } from '@/lib/auth';

const KIND_ICONS: Record<string, any> = {
  IMAGE: ImageIcon,
  VIDEO: Play,
  THUMBNAIL: ImageIcon,
  VOICEOVER: Music,
  SUBTITLE: FileText,
};

const KIND_LABELS: Record<string, string> = {
  IMAGE: 'Image',
  VIDEO: 'Video',
  THUMBNAIL: 'Thumbnail',
  VOICEOVER: 'Voiceover',
  SUBTITLE: 'Subtitle',
};

interface MediaItem {
  id: string;
  mediaType: string;
  provider: string;
  fileUrl?: string | null;
  filePath?: string | null;
  fileSize?: number | null;
  mimeType?: string | null;
  durationSeconds?: number | null;
  status: string;
  errorMessage?: string | null;
  createdAt: string;
  contentItem?: { id: string; title: string } | null;
}

export default function MediaLibraryPage() {
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [canDelete, setCanDelete] = useState(false);

  useEffect(() => {
    setCanDelete(isAdminOrOwner());
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.get<{ media: MediaItem[] }>('/api/media/library');
      setMedia(data.media || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load media library');
      setMedia([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const regenerate = async (id: string) => {
    setError('');
    setNotice('');
    setBusyId(id);
    try {
      const res = await api.post<any>(`/api/media/${id}/regenerate`);
      setNotice(res.message || 'Media regenerated.');
      await load();
    } catch (err: any) {
      setError(err.message || 'Regeneration failed');
      await load().catch(() => undefined);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this media file?')) return;
    setError('');
    setNotice('');
    setBusyId(id);
    try {
      await api.delete(`/api/media/${id}`);
      setMedia((prev) => prev.filter((m) => m.id !== id));
      setNotice('Media deleted.');
    } catch (err: any) {
      setError(err.message || 'Delete failed');
    } finally {
      setBusyId(null);
    }
  };

  const formatSize = (bytes?: number | null): string => {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const statusColor = (status: string) => {
    switch (String(status).toUpperCase()) {
      case 'READY': return 'bg-green-100 text-green-700 border-green-200';
      case 'PROCESSING': return 'bg-blue-100 text-blue-700 border-blue-200';
      case 'QUEUED': return 'bg-slate-100 text-slate-700 border-slate-200';
      case 'FAILED': return 'bg-red-100 text-red-700 border-red-200';
      default: return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Media Library</h1>
            <p className="text-slate-600 mt-1">
              Generated images, videos, thumbnails, voiceovers and subtitles stored by the backend.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={load}
              className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4" /> Refresh
            </button>
            <Link
              href="/content/items"
              className="flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md transition"
            >
              <ImageIcon className="w-4 h-4" /> Content Items
            </Link>
          </div>
        </div>

        {notice && (
          <div className="mb-4 p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
          </div>
        )}

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-5 py-3 font-medium text-slate-500">File</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Type</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Provider</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Content Item</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Size / Duration</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Status</th>
                  <th className="px-5 py-3 font-medium text-slate-500 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading && (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-slate-500">Loading media...</td>
                  </tr>
                )}
                {!loading && media.map((item) => {
                  const Icon = KIND_ICONS[item.mediaType] || ImageIcon;
                  const isVideo = item.mediaType === 'VIDEO';
                  const isAudio = item.mediaType === 'VOICEOVER';
                  const isReady = String(item.status).toUpperCase() === 'READY';
                  const fileName = (item.filePath || item.fileUrl || '').split('/').pop() || item.id;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50 transition align-top">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-14 h-11 bg-slate-100 rounded overflow-hidden flex items-center justify-center border border-slate-200 shrink-0">
                            {isReady && item.mediaType === 'IMAGE' && item.fileUrl ? (
                              <img src={item.fileUrl} alt={fileName} className="w-14 h-11 object-cover" />
                            ) : (
                              <Icon className="w-6 h-6 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 truncate max-w-[220px]">{fileName}</div>
                            <div className="text-xs text-slate-500">{item.mimeType || '—'}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        <div className="flex items-center gap-2">
                          <Icon className="w-4 h-4" />
                          <span className="text-xs">{KIND_LABELS[item.mediaType] || item.mediaType}</span>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600">
                        {item.provider || '—'}
                        {String(item.provider).toLowerCase() === 'mock' && (
                          <span className="ml-1 text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">MOCK</span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        {item.contentItem?.id ? (
                          <Link href={`/content/items/${item.contentItem.id}`} className="text-sm text-slate-900 hover:text-blue-600">
                            {item.contentItem.title || 'Untitled'}
                          </Link>
                        ) : (
                          <span className="text-sm text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600">
                        {isAudio || isVideo ? `${item.durationSeconds || 0}s` : formatSize(item.fileSize)}
                      </td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium border ${statusColor(item.status)}`}>
                          {isReady ? <CheckCircle className="w-3 h-3 mr-1" /> : String(item.status).toUpperCase() === 'FAILED' ? <AlertCircle className="w-3 h-3 mr-1" /> : <RefreshCw className="w-3 h-3 animate-spin mr-1" />}
                          {String(item.status).toUpperCase()}
                        </span>
                        {item.errorMessage && !isReady && (
                          <div className="text-xs text-red-600 mt-1 max-w-[220px]">{item.errorMessage}</div>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-3">
                          {isReady && item.fileUrl && (
                            <a href={item.fileUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800" title="Open file">
                              <Download className="w-4 h-4" />
                            </a>
                          )}
                          <button
                            onClick={() => regenerate(item.id)}
                            disabled={busyId === item.id}
                            className="text-slate-500 hover:text-blue-600 disabled:opacity-50"
                            title="Regenerate"
                          >
                            <RefreshCw className={`w-4 h-4 ${busyId === item.id ? 'animate-spin' : ''}`} />
                          </button>
                          {canDelete && (
                            <button
                              onClick={() => handleDelete(item.id)}
                              disabled={busyId === item.id}
                              className="text-slate-500 hover:text-red-600 disabled:opacity-50"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && media.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-slate-500">
                      No media generated yet. Media appears here after a generation job stores a real file.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-6 p-4 bg-white rounded-lg border border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">Real-file rule</h3>
          <p className="text-sm text-slate-600">
            Every entry shows the actual backend record. Failed generations display an error and can be retried.
          </p>
        </div>
      </div>
    </div>
  );
}
