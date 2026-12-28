'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Plus,
  Activity,
  ChevronRight,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { CATEGORIES, categoryLabel } from '@/lib/content-options';

interface Topic {
  id: string;
  title: string;
  category: string;
  description?: string;
  businessSegment?: string;
  keywords?: string[];
  isActive: boolean;
  createdAt: string;
  createdByUser?: { fullName?: string; email?: string };
  _count?: { contentItems?: number };
}

const CATEGORY_COLORS: Record<string, string> = {
  customer_problem: 'bg-red-100 text-red-700 border-red-200',
  product_feature: 'bg-blue-100 text-blue-700 border-blue-200',
  offer: 'bg-green-100 text-green-700 border-green-200',
  general_businessman_topic: 'bg-purple-100 text-purple-700 border-purple-200',
};

export default function TopicsPage() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Edit topic modal state
  const [editing, setEditing] = useState<Topic | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('customer_problem');
  const [editDescription, setEditDescription] = useState('');
  const [editKeywords, setEditKeywords] = useState('');
  const [editError, setEditError] = useState('');
  const [saving, setSaving] = useState(false);

  const openEdit = useCallback((topic: Topic) => {
    setEditing(topic);
    setEditTitle(topic.title || '');
    setEditCategory(topic.category || 'customer_problem');
    setEditDescription(topic.description || '');
    setEditKeywords((topic.keywords || []).join(', '));
    setEditError('');
  }, []);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const data = await api.get<{ topics: Topic[] }>('/api/content/topics');
      setTopics(data.topics || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load topics');
      setTopics([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Support /content/topics?edit=<id> deep links from the Content hub topic cards.
  useEffect(() => {
    if (topics.length === 0) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const editId = params.get('edit');
      if (!editId) return;
      const target = topics.find((t) => t.id === editId);
      if (target) {
        openEdit(target);
        window.history.replaceState({}, '', '/content/topics');
      }
    } catch {
      /* ignore malformed URL */
    }
  }, [topics, openEdit]);

  const closeEdit = () => {
    if (saving) return;
    setEditing(null);
    setEditError('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditError('');
    if (!editTitle.trim()) {
      setEditError('Topic title is required.');
      return;
    }
    setSaving(true);
    try {
      const keywordList = editKeywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      await api.patch(`/api/content/topics/${editing.id}`, {
        title: editTitle.trim(),
        category: editCategory,
        description: editDescription.trim(),
        keywords: keywordList,
        is_active: editing.isActive,
      });
      setNotice(`Topic "${editTitle.trim()}" updated.`);
      setEditing(null);
      await load();
    } catch (err: any) {
      setEditError(err.message || 'Failed to update topic');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (topic: Topic) => {
    setError('');
    setNotice('');
    const ok = window.confirm(
      `Delete topic "${topic.title}"? Content items in this topic are kept and moved to Standalone content.`
    );
    if (!ok) return;
    setDeletingId(topic.id);
    try {
      const res = await api.delete<{ unlinkedContent?: number }>(`/api/content/topics/${topic.id}`);
      const moved = Number(res?.unlinkedContent || 0);
      setNotice(
        moved > 0
          ? `Topic "${topic.title}" deleted. ${moved} content ${moved === 1 ? 'item was' : 'items were'} moved to Standalone content.`
          : `Topic "${topic.title}" deleted.`
      );
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to delete topic');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="app-page">
      <div className="container-app">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-1 flex items-center gap-2 text-sm text-slate-500">
              <Link href="/content" className="hover:text-brand-700">Content</Link>
              <span>/</span>
              <span className="text-slate-700">Topics</span>
            </div>
            <span className="eyebrow">Ideas</span>
            <h1 className="page-title mt-1">Content Topics</h1>
            <p className="page-subtitle">
              Business topics and customer problems — organize multiple posts under each topic.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={load}
              className="btn-secondary btn-sm"
            >
              <RefreshCw className="w-4 h-4" /> Refresh
            </button>
            <Link href="/content/topics/create" className="btn-primary btn-sm">
              <Plus className="w-4 h-4" /> Add Topic
            </Link>
          </div>
        </div>

        {notice && (
          <div role="status" className="alert-success mb-6">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="mb-6 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-5 py-3 font-medium text-slate-500">Title</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Category</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Keywords</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Status</th>
                  <th className="px-5 py-3 font-medium text-slate-500 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading && (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-slate-500">Loading topics...</td>
                  </tr>
                )}
                {!loading && topics.map((topic) => (
                  <tr key={topic.id} data-topic-row={topic.id} className="hover:bg-slate-50 transition align-top">
                    <td className="px-5 py-4 max-w-[340px]">
                      <div className="font-medium text-slate-900">{topic.title}</div>
                      {topic.description && (
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">{topic.description}</p>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium border whitespace-nowrap ${CATEGORY_COLORS[topic.category] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                        {categoryLabel(topic.category)}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-slate-600 text-xs max-w-[240px]">
                      {(topic.keywords || []).join(', ') || '—'}
                    </td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-medium border ${
                        topic.isActive
                          ? 'bg-green-50 text-green-700 border-green-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}>
                        <Activity className="w-3 h-3" />
                        {topic.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Link
                          href={`/content/items?topicId=${topic.id}`}
                          className="text-blue-600 hover:text-blue-800 text-sm font-medium whitespace-nowrap inline-flex items-center gap-0.5"
                        >
                          View content <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                        <Link
                          href={`/content/items/create?topicId=${topic.id}`}
                          className="text-slate-600 hover:text-slate-900 text-sm font-medium whitespace-nowrap"
                        >
                          Add content
                        </Link>
                        <button
                          type="button"
                          onClick={() => openEdit(topic)}
                          data-topic-edit={topic.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(topic)}
                          disabled={deletingId === topic.id}
                          data-topic-delete={topic.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                        >
                          {deletingId === topic.id ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && topics.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-slate-500">
                      No topics yet. Add a new topic.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Edit topic modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit topic"
          data-topic-edit-modal
        >
          <div className="card w-full max-w-lg p-5 sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <span className="eyebrow">Content planning</span>
                <h2 className="mt-0.5 font-display text-lg font-bold text-slate-900">Edit Topic</h2>
              </div>
              <button
                type="button"
                onClick={closeEdit}
                aria-label="Close edit topic"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editError && (
              <div role="alert" className="alert-error mb-4">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label htmlFor="edit-topic-title" className="label">
                  Topic Title *
                </label>
                <input
                  id="edit-topic-title"
                  type="text"
                  required
                  className="input"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="edit-topic-category" className="label">
                  Category *
                </label>
                <select
                  id="edit-topic-category"
                  className="input"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="edit-topic-description" className="label">
                  Description
                </label>
                <textarea
                  id="edit-topic-description"
                  rows={3}
                  className="input"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="edit-topic-keywords" className="label">
                  Keywords (comma-separated)
                </label>
                <input
                  id="edit-topic-keywords"
                  type="text"
                  className="input"
                  value={editKeywords}
                  onChange={(e) => setEditKeywords(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={closeEdit} disabled={saving} className="btn-secondary btn-sm">
                  Cancel
                </button>
                <button type="submit" disabled={saving} data-topic-edit-save className="btn-primary btn-sm">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
