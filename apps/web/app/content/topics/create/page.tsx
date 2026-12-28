'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, AlertCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { CATEGORIES, SEGMENTS } from '@/lib/content-options';

export default function CreateTopicPage() {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('customer_problem');
  const [description, setDescription] = useState('');
  const [businessSegment, setBusinessSegment] = useState('fmcg');
  const [keywords, setKeywords] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Topic title is required.');
      return;
    }
    setLoading(true);
    try {
      const keywordList = keywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);

      await api.post('/api/content/topics', {
        title: title.trim(),
        category,
        description: description.trim() || undefined,
        business_segment: businessSegment || undefined,
        keywords: keywordList,
        is_active: true,
      });

      router.push('/content/topics');
    } catch (err: any) {
      setError(err.message || 'Failed to create topic');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-page">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <Link href="/content/topics" className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-brand-700">
          <ArrowLeft className="w-4 h-4" /> Back to Topics
        </Link>

        <div className="card p-6 sm:p-8">
          <span className="eyebrow">Content planning</span>
          <h1 className="page-title mb-1 mt-1">Add New Topic</h1>
          <p className="mb-6 text-sm text-slate-500">
            Topics group content for a segment (e.g. FMCG distribution, Medical/pharma retail).
          </p>

          {error && (
            <div className="alert-error mb-5">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="topic-title" className="block text-sm font-medium text-slate-700 mb-2">
                Topic Title *
              </label>
              <input
                id="topic-title"
                type="text"
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                placeholder="e.g. MargERP FMCG distribution software"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="topic-category" className="block text-sm font-medium text-slate-700 mb-2">
                  Category *
                </label>
                <select
                  id="topic-category"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="topic-segment" className="block text-sm font-medium text-slate-700 mb-2">
                  Business Segment *
                </label>
                <select
                  id="topic-segment"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                  value={businessSegment}
                  onChange={(e) => setBusinessSegment(e.target.value)}
                >
                  {SEGMENTS.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="topic-description" className="block text-sm font-medium text-slate-700 mb-2">
                Description
              </label>
              <textarea
                id="topic-description"
                rows={3}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                placeholder="What customer problem or product angle does this topic cover?"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="topic-keywords" className="block text-sm font-medium text-slate-700 mb-2">
                Keywords (comma-separated)
              </label>
              <input
                id="topic-keywords"
                type="text"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                placeholder="e.g. MargERP, FMCG billing, scheme management, expiry tracking"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
              />
              <p className="text-xs text-slate-500 mt-1">
                Keywords se is topic ka content search aur organize karna aasan hota hai.
              </p>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Link href="/content/topics" className="btn-ghost">
                Cancel
              </Link>
              <button type="submit" disabled={loading} className="btn-primary">
                {loading ? 'Creating...' : 'Create Topic'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
