'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { api } from '@/lib/api';

type SocialPlatform = 'facebook' | 'instagram';

interface ContentItem {
  id: string;
  title: string;
  status: string;
  format: string;
  scheduledFor?: string | null;
}

interface SocialAccountRow {
  id: string;
  platform: string;
  accountName?: string | null;
  accountId?: string | null;
  isActive: boolean;
}

const PLATFORMS: Array<{ key: SocialPlatform; label: string }> = [
  { key: 'facebook', label: 'Facebook Page' },
  { key: 'instagram', label: 'Instagram' },
];

export default function PublishPanel({ onPublished }: { onPublished?: () => void }) {
  const [accounts, setAccounts] = useState<SocialAccountRow[]>([]);
  const [contentAll, setContentAll] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [contentId, setContentId] = useState('');
  const [platform, setPlatform] = useState<SocialPlatform>('facebook');
  const [accountId, setAccountId] = useState('');
  const [publishing, setPublishing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [accountsRes, contentRes] = await Promise.all([
        api
          .get<{ accounts?: SocialAccountRow[] }>('/api/social/accounts')
          .catch(() => ({ accounts: [] as SocialAccountRow[] })),
        api
          .get<{ items?: ContentItem[] }>('/api/content/items')
          .catch(() => ({ items: [] as ContentItem[] })),
      ]);
      setAccounts((accountsRes.accounts || []).filter((a) => a.isActive));
      setContentAll(contentRes.items || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const approvedContent = useMemo(
    () => contentAll.filter((c) => String(c.status).toUpperCase() === 'APPROVED'),
    [contentAll]
  );
  const eligibleAccounts = useMemo(
    () => accounts.filter((a) => a.platform === platform && a.isActive),
    [accounts, platform]
  );

  useEffect(() => {
    if (!eligibleAccounts.some((a) => a.id === accountId)) {
      setAccountId(eligibleAccounts[0]?.id || '');
    }
  }, [eligibleAccounts, accountId]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!contentId || !accountId) {
      setError('Select approved content and one of your connected accounts first.');
      return;
    }
    setPublishing(true);
    try {
      const response = await api.post<any>('/api/social/publish', {
        content_item_id: contentId,
        platform,
        social_account_id: accountId,
      });
      if (response.success) {
        setNotice(
          response.externalUrl ? `Published successfully — ${response.externalUrl}` : 'Published successfully.'
        );
        setContentId('');
        onPublished?.();
      } else {
        setError(response.error || 'Publish failed');
        onPublished?.();
      }
    } catch (err: any) {
      setError(err.message || 'Publish failed');
      onPublished?.();
    } finally {
      setPublishing(false);
    }
  };

  return (
    <section className="mb-2" data-publish-panel>
      <div className="card card-pad">
        <div className="mb-5 flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-100 bg-gradient-to-br from-brand-50 to-violet-50 text-brand-600">
            <Send className="h-5 w-5" />
          </div>
          <div>
            <h2 className="section-title">Publish Approved Content</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Only owner-approved content is published, and only to your connected Facebook / Instagram account.
              Connect or reconnect accounts on the{' '}
              <Link href="/social" className="font-semibold text-brand-700 hover:underline">
                Social page
              </Link>
              .
            </p>
          </div>
        </div>

        {notice && (
          <div role="status" className="alert-success mb-4">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="alert-error mb-4">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handlePublish} className="space-y-5">
          <div>
            <label htmlFor="publish-content" className="label">
              Approved Content *
            </label>
            <select
              id="publish-content"
              className="input"
              value={contentId}
              onChange={(e) => setContentId(e.target.value)}
              disabled={loading}
            >
              <option value="">{loading ? 'Loading approved content...' : 'Select approved content...'}</option>
              {approvedContent.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({String(c.format || '').replace(/_/g, ' ')})
                  {c.scheduledFor ? ` · scheduled ${new Date(c.scheduledFor).toLocaleString('en-IN')}` : ''}
                </option>
              ))}
            </select>
            {!loading && approvedContent.length === 0 && (
              <p className="mt-1.5 text-xs text-amber-700">
                No approved content yet. Create a post, send it for approval, and get it approved by the owner.{' '}
                <Link href="/content/items/create" className="font-semibold underline">
                  Create new content
                </Link>
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <label htmlFor="publish-platform" className="label">
                Platform *
              </label>
              <select
                id="publish-platform"
                className="input"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as SocialPlatform)}
              >
                {PLATFORMS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="publish-account" className="label">
                Your Social Account *
              </label>
              <select
                id="publish-account"
                className="input"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                disabled={eligibleAccounts.length === 0}
              >
                <option value="">Select {platform} account...</option>
                {eligibleAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.accountName} ({a.accountId})
                  </option>
                ))}
              </select>
              {!loading && eligibleAccounts.length === 0 && (
                <p className="mt-1.5 text-xs text-amber-700">
                  You have no connected active {platform} account.{' '}
                  <Link href="/social" className="font-semibold underline">
                    Connect one on Social
                  </Link>
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-brand-200 bg-brand-50/70 p-4 text-xs leading-relaxed text-brand-900">
            <p className="mb-1 flex items-center gap-1.5 text-sm font-bold">
              <ShieldCheck className="h-4 w-4" /> Publishing safety gate
            </p>
            <p>
              Publishing here is immediate and only works when the content is APPROVED and the owner approval matches
              the exact message, URL, media and platforms.
            </p>
            <p className="mt-1.5">
              For scheduled posting, open the content item, set <strong>Scheduled for</strong>, and send it for
              approval. Approved scheduled posts auto-publish at the due time; rejected, expired or edited content is
              never auto-published.
            </p>
          </div>

          <div className="pt-1">
            <button
              type="submit"
              disabled={publishing || !contentId || !accountId}
              data-publish-submit
              className="btn-primary w-full py-3"
            >
              {publishing ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" /> Publishing...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" /> Publish Now (Approved Content)
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
