'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, AlertCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { useQueryParams } from '@/lib/useQueryParams';
import { CONTENT_FORMATS, PLATFORMS, SEGMENTS } from '@/lib/content-options';

interface TopicOption {
  id: string;
  title: string;
  businessSegment?: string;
  isActive: boolean;
}

export default function CreateContentPage() {
  const router = useRouter();
  const query = useQueryParams();
  const initialTopicId = query?.get('topicId') || '';

  const [topics, setTopics] = useState<TopicOption[]>([]);
  const [title, setTitle] = useState('');
  const [topicId, setTopicId] = useState('');
  const [format, setFormat] = useState('image_post');
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['facebook', 'instagram']);
  const [businessSegment, setBusinessSegment] = useState('fmcg');
  const [scheduledFor, setScheduledFor] = useState('');
  const [priority, setPriority] = useState(3);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    api
      .get<{ topics: TopicOption[] }>('/api/content/topics')
      .then((data) => {
        if (!mounted) return;
        const list = (data.topics || []).filter((t) => t.isActive !== false);
        setTopics(list);
        if (initialTopicId && list.some((t) => t.id === initialTopicId)) {
          setTopicId(initialTopicId);
          const seg = list.find((t) => t.id === initialTopicId)?.businessSegment;
          if (seg) setBusinessSegment(seg);
        }
      })
      .catch(() => {
        if (mounted) setTopics([]);
      });
    return () => { mounted = false; };
  }, [initialTopicId]);

  const togglePlatform = (platform: string) => {
    setSelectedPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    if (selectedPlatforms.length === 0) {
      setError('Select at least one target platform.');
      return;
    }
    setLoading(true);
    try {
      const payload: any = {
        title: title.trim(),
        format,
        target_platforms: selectedPlatforms,
        business_segment: businessSegment || undefined,
        priority: Number(priority),
      };
      if (topicId) payload.topic_id = topicId;
      if (scheduledFor) payload.scheduled_for = new Date(scheduledFor).toISOString();

      const res = await api.post<{ item: { id: string } }>('/api/content/items', payload);
      router.push(`/content/items/${res.item.id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to create content item');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <Link href="/content/items" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 mb-6">
          <ArrowLeft className="w-4 h-4" /> Back to Content Items
        </Link>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 sm:p-8">
          <h1 className="text-xl font-bold text-slate-900 mb-1">Create Content Item</h1>
          <p className="text-sm text-slate-500 mb-6">
            Create a draft, then add its text using the AI Generator (or a manual version) and send it for WhatsApp approval.
          </p>

          {error && (
            <div className="mb-5 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="content-title" className="block text-sm font-medium text-slate-700 mb-2">
                Title *
              </label>
              <input
                id="content-title"
                type="text"
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                placeholder="e.g. MargERP FMCG billing — Near-expiry alert image post"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="content-topic" className="block text-sm font-medium text-slate-700 mb-2">
                  Topic (optional)
                </label>
                <select
                  id="content-topic"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                  value={topicId}
                  onChange={(e) => {
                    setTopicId(e.target.value);
                    const t = topics.find((x) => x.id === e.target.value);
                    if (t?.businessSegment) setBusinessSegment(t.businessSegment);
                  }}
                >
                  <option value="">Standalone content (no topic)</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="content-segment" className="block text-sm font-medium text-slate-700 mb-2">
                  Business Segment
                </label>
                <select
                  id="content-segment"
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
              <span className="block text-sm font-medium text-slate-700 mb-2">Format *</span>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {CONTENT_FORMATS.map((fmt) => (
                  <button
                    key={fmt.value}
                    type="button"
                    onClick={() => setFormat(fmt.value)}
                    className={`px-3 py-2 rounded-lg border text-sm font-medium transition text-left ${
                      format === fmt.value
                        ? 'bg-blue-100 border-blue-300 text-blue-800'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'
                    }`}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-sm font-medium text-slate-700 mb-2">Target Platforms *</span>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {PLATFORMS.map((p) => {
                  const active = selectedPlatforms.includes(p.value);
                  return (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => togglePlatform(p.value)}
                      aria-pressed={active}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition ${
                        active
                          ? 'bg-blue-100 border-blue-300 text-blue-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'
                      }`}
                    >
                      <span className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] ${active ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300'}`}>
                        {active ? '✓' : ''}
                      </span>
                      {p.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Where this content is intended to be published. Select at least one platform.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="content-schedule" className="block text-sm font-medium text-slate-700 mb-2">
                  Schedule For (optional)
                </label>
                <input
                  id="content-schedule"
                  type="datetime-local"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="content-priority" className="block text-sm font-medium text-slate-700 mb-2">
                  Priority: <span className="font-semibold text-slate-900">{priority}</span>
                </label>
                <input
                  id="content-priority"
                  type="range"
                  min="0"
                  max="10"
                  step="1"
                  value={priority}
                  onChange={(e) => setPriority(Number(e.target.value))}
                  className="w-full accent-blue-600 mt-2"
                />
                <p className="text-xs text-slate-500 mt-1">Higher priority content appears first.</p>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Link href="/content/items" className="px-5 py-2 border border-slate-300 rounded-md text-sm font-medium text-slate-700 hover:bg-slate-50">
                Cancel
              </Link>
              <button
                type="submit"
                disabled={loading}
                className="px-6 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md disabled:opacity-50 transition"
              >
                {loading ? 'Creating...' : 'Create Content Item'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
