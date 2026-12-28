// Helpers that mirror what the API publishers actually send, so the dashboard
// can show an accurate "how it will look when live" preview for every platform.

export type PreviewPlatform =
  | 'facebook'
  | 'instagram'
  | 'youtube'
  | 'linkedin'
  | 'google_ads'
  | 'meta_ads';

export const SOCIAL_PREVIEW_PLATFORMS: PreviewPlatform[] = ['facebook', 'instagram'];

export const ALL_PREVIEW_PLATFORMS: PreviewPlatform[] = [
  'facebook',
  'instagram',
  'youtube',
  'linkedin',
  'google_ads',
  'meta_ads',
];

export const PLATFORM_LABELS: Record<string, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  google_ads: 'Google Ads',
  meta_ads: 'Meta Ads',
};

export interface PreviewMedia {
  id: string;
  mediaType: string;
  status?: string;
  fileUrl?: string | null;
  provider?: string | null;
  filePath?: string | null;
  mimeType?: string | null;
  isUploaded?: boolean | null;
  originalName?: string | null;
  createdAt?: string | null;
  contentVersionId?: string | null;
}

export interface PreviewVersion {
  id: string;
  versionNumber: number;
  hook?: string | null;
  script?: string | null;
  imagePrompt?: string | null;
  caption?: string | null;
  hashtags?: string[] | null;
  cta?: string | null;
  youtubeTitle?: string | null;
  youtubeDescription?: string | null;
  facebookCaption?: string | null;
  instagramCaption?: string | null;
  linkedinPost?: string | null;
  createdAt?: string | null;
}

export interface PreviewApproval {
  id: string;
  contentVersionId?: string | null;
  decision: string;
  whatsappTo?: string | null;
  expiresAt: string;
  decidedAt?: string | null;
  modificationNotes?: string | null;
  createdAt?: string | null;
  previewCaption?: string | null;
  previewMediaUrl?: string | null;
  previewMediaType?: string | null;
  previewTargetUrl?: string | null;
  previewPlatforms?: string[] | null;
}

export interface PreviewAccount {
  id: string;
  platform: string;
  accountName: string;
  accountId?: string | null;
  pageId?: string | null;
  profilePictureUrl?: string | null;
  instagramAccountUsername?: string | null;
  isVerified?: boolean | null;
  source?: 'creator' | 'owner' | 'current_user' | string;
  canAutoPublish?: boolean;
  canManualPublish?: boolean;
}

export interface PreviewPublished {
  id: string;
  platform: string;
  status: string;
  contentVersionId?: string | null;
  externalPostId?: string | null;
  externalUrl?: string | null;
  publishedAt?: string | null;
  scheduledFor?: string | null;
  errorMessage?: string | null;
  createdAt?: string | null;
  socialAccount?: {
    id?: string;
    accountName?: string | null;
    accountId?: string | null;
    pageId?: string | null;
    profilePictureUrl?: string | null;
    instagramAccountUsername?: string | null;
  } | null;
}

export interface PreviewItem {
  id: string;
  title: string;
  format: string;
  status: string;
  targetPlatforms: string[];
  businessSegment?: string | null;
  priority?: number;
  targetUrl?: string | null;
  scheduledFor?: string | null;
  publishedAt?: string | null;
  approvedVersionId?: string | null;
  approvalExpiresAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  versions: PreviewVersion[];
  approvals: PreviewApproval[];
  media: PreviewMedia[];
  publishedContent?: PreviewPublished[];
  previewAccounts?: PreviewAccount[];
  topic?: { id: string; title: string } | null;
  creator?: { id: string; fullName: string; email?: string; role?: string } | null;
}

export interface PlatformStatus {
  key:
    | 'live'
    | 'failed'
    | 'pending'
    | 'approved_scheduled'
    | 'approved_due'
    | 'approved'
    | 'changes_requested'
    | 'rejected'
    | 'scheduled_draft'
    | 'draft'
    | 'no_version'
    | 'ads_preview';
  label: string;
  tone: 'green' | 'blue' | 'amber' | 'red' | 'orange' | 'slate' | 'violet';
  detail?: string;
  liveUrl?: string | null;
  liveAt?: string | null;
  versionNumber?: number | null;
  earlierLiveUrl?: string | null;
  earlierLiveVersion?: number | null;
  earlierLiveAt?: string | null;
}

export function normalizePlatformList(value: any): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(value.map((v) => String(v || '').trim().toLowerCase()).filter(Boolean))
  );
}

/** Platforms that are live for preview and publishing in the UI. */
export const LIVE_PREVIEW_PLATFORMS: PreviewPlatform[] = ['facebook', 'instagram'];

export function orderedPlatforms(item: { targetPlatforms?: any }): PreviewPlatform[] {
  const normalized = normalizePlatformList(item?.targetPlatforms);
  // Retired platforms (YouTube / LinkedIn / Ads) stay in saved payloads untouched
  // but are no longer shown as active preview/publish targets in the UI.
  return LIVE_PREVIEW_PLATFORMS.filter((p) => normalized.includes(p));
}

export function latestVersionOf(item: { versions?: PreviewVersion[] } | null | undefined): PreviewVersion | null {
  const versions = item?.versions || [];
  if (versions.length === 0) return null;
  // API returns versions in ascending versionNumber order; pick the highest number.
  const numbered = versions.filter((v) => typeof v.versionNumber === 'number');
  if (numbered.length === 0) return versions[versions.length - 1];
  return numbered.reduce((best, v) => (v.versionNumber > best.versionNumber ? v : best), numbered[0]);
}

/** Mirror of the publishers' withTargetUrl(): append the target URL when missing. */
export function withTargetUrl(text: string | null | undefined, targetUrl?: string | null): string {
  const base = String(text || '').trim();
  const url = String(targetUrl || '').trim();
  if (!url) return base;
  if (base.includes(url)) return base;
  return base ? `${base}\n\n${url}` : url;
}

export interface PlatformText {
  /** Text that will actually be posted (caption + target URL where the publisher appends it). */
  text: string;
  /** Raw caption override used for inline editing. */
  overrideField?: 'facebook_caption' | 'instagram_caption' | 'linkedin_post' | 'youtube_title' | 'youtube_description' | 'caption';
  title: string;
  description: string;
  isVideoTitle: boolean;
}

export function getPlatformText(
  platform: string,
  version: PreviewVersion | null,
  item: { title?: string | null; targetUrl?: string | null }
): PlatformText {
  const base = version?.caption || '';
  const targetUrl = item?.targetUrl || null;
  switch (platform) {
    case 'facebook':
      return {
        overrideField: 'facebook_caption',
        text: withTargetUrl(version?.facebookCaption || base, targetUrl),
        title: '',
        description: '',
        isVideoTitle: false,
      };
    case 'instagram':
      return {
        overrideField: 'instagram_caption',
        text: withTargetUrl(version?.instagramCaption || base, targetUrl),
        title: '',
        description: '',
        isVideoTitle: false,
      };
    case 'linkedin':
      return {
        overrideField: 'linkedin_post',
        text: withTargetUrl(version?.linkedinPost || base, targetUrl),
        title: '',
        description: '',
        isVideoTitle: false,
      };
    case 'youtube': {
      const title = version?.youtubeTitle || base || 'Untitled';
      return {
        overrideField: 'youtube_title',
        text: withTargetUrl(version?.youtubeDescription || base, targetUrl),
        title,
        description: withTargetUrl(version?.youtubeDescription || base, targetUrl),
        isVideoTitle: true,
      };
    }
    case 'google_ads':
    case 'meta_ads':
    default:
      return {
        overrideField: 'caption',
        text: withTargetUrl(base, targetUrl),
        title: version?.youtubeTitle || item?.title || 'Untitled',
        description: withTargetUrl(version?.youtubeDescription || base, targetUrl),
        isVideoTitle: false,
      };
  }
}

export function isReadyPreviewMedia(media: PreviewMedia | null | undefined): boolean {
  if (!media) return false;
  const type = String(media.mediaType || '').toUpperCase();
  if (type !== 'IMAGE' && type !== 'VIDEO') return false;
  const status = String(media.status || 'READY').toUpperCase();
  return status === 'READY';
}

/**
 * All READY image/video media for the preview, ordered so media attached to the
 * latest version comes first (multi-image / carousel posts).
 */
export function getPreviewMediaList(item: { media?: PreviewMedia[]; versions?: PreviewVersion[] } | null | undefined): PreviewMedia[] {
  const candidates = (item?.media || []).filter(isReadyPreviewMedia);
  if (candidates.length === 0) return [];
  const latest = latestVersionOf(item);
  if (!latest) return candidates;
  const preferred = candidates.filter((m) => m.contentVersionId === latest.id);
  const others = candidates.filter((m) => m.contentVersionId !== latest.id);
  return [...preferred, ...others];
}

/**
 * Primary READY image/video for single-media previews: prefer media attached
 * to the latest version, otherwise the first READY image/video on the item.
 */
export function getPrimaryMedia(item: { media?: PreviewMedia[]; versions?: PreviewVersion[] } | null | undefined): PreviewMedia | null {
  return getPreviewMediaList(item)[0] || null;
}

export function publishedUrlFor(pub: PreviewPublished | null | undefined): string | null {
  if (!pub) return null;
  if (pub.externalUrl && /^https?:\/\//i.test(pub.externalUrl)) return pub.externalUrl;
  const id = pub.externalPostId;
  if (!id) return null;
  switch (String(pub.platform || '').toLowerCase()) {
    case 'facebook':
      return `https://www.facebook.com/${id}`;
    case 'instagram':
      return `https://www.instagram.com/p/${id}`;
    case 'youtube':
      return `https://www.youtube.com/watch?v=${id}`;
    case 'linkedin':
      return id.startsWith('urn:') || id.startsWith('https://')
        ? id
        : `https://www.linkedin.com/feed/update/${id}`;
    default:
      return null;
  }
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

export function toLocalDateKey(value: Date | string): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toLocalDatetimeInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function accountForPlatform(item: { previewAccounts?: PreviewAccount[] } | null | undefined, platform: string): PreviewAccount | null {
  const accounts = item?.previewAccounts || [];
  return accounts.find((a) => String(a.platform).toLowerCase() === platform) || null;
}

/**
 * Per-platform publish state derived from the same data the dashboard shows:
 * published rows, approval rows, item status and schedule.
 */
export function previewStatusFor(
  item: PreviewItem,
  platform: string,
  now: Date = new Date()
): PlatformStatus {
  const version = latestVersionOf(item);
  const isAds = platform === 'google_ads' || platform === 'meta_ads';
  const allPublished = Array.isArray(item.publishedContent) ? item.publishedContent : [];
  const platformPublished = allPublished.filter(
    (p) => String(p.platform || '').toLowerCase() === platform
  );

  if (isAds) {
    return {
      key: 'ads_preview',
      tone: 'violet',
      label: 'Ad preview',
      detail: 'Ads are launched from the Ads section — this is how the creative will look.',
      versionNumber: version?.versionNumber ?? null,
    };
  }

  if (!version) {
    return {
      key: 'no_version',
      tone: 'slate',
      label: 'No content yet',
      detail: 'Add a caption / message first, then send it for approval.',
    };
  }

  const forVersion = platformPublished.filter((p) => p.contentVersionId === version.id);
  const live = forVersion.find((p) => String(p.status || '').toUpperCase() === 'PUBLISHED');
  const failed = forVersion.find((p) => String(p.status || '').toUpperCase() === 'FAILED');
  const earlier = platformPublished.find(
    (p) => String(p.status || '').toUpperCase() === 'PUBLISHED' && p.contentVersionId !== version.id
  );
  const earlierLive = earlier
    ? {
        earlierLiveUrl: publishedUrlFor(earlier),
        earlierLiveVersion:
          (item.versions || []).find((v) => v.id === earlier.contentVersionId)?.versionNumber ?? null,
        earlierLiveAt: earlier.publishedAt || earlier.createdAt || null,
      }
    : {};

  if (live) {
    return {
      key: 'live',
      tone: 'green',
      label: 'LIVE',
      detail: `Published ${formatDateTime(live.publishedAt || live.createdAt)}`,
      liveUrl: publishedUrlFor(live),
      liveAt: live.publishedAt || live.createdAt || null,
      versionNumber: version.versionNumber,
      ...earlierLive,
    };
  }

  if (failed) {
    return {
      key: 'failed',
      tone: 'red',
      label: 'Publish failed',
      detail:
        failed.errorMessage ||
        'The platform rejected this post. Fix the issue and retry from Schedule → History.',
      versionNumber: version.versionNumber,
      ...earlierLive,
    };
  }

  const approvals = (item.approvals || []).filter(
    (a) => !a.contentVersionId || a.contentVersionId === version.id
  );
  const pending = approvals.find(
    (a) =>
      String(a.decision || '').toUpperCase() === 'PENDING' &&
      new Date(a.expiresAt).getTime() > now.getTime()
  );
  const approvedRow = approvals.find(
    (a) =>
      String(a.decision || '').toUpperCase() === 'APPROVED' &&
      new Date(a.expiresAt).getTime() > now.getTime()
  );
  const itemStatus = String(item.status || 'DRAFT').toUpperCase();
  const scheduleMs = item.scheduledFor ? new Date(item.scheduledFor).getTime() : null;
  const approvalStillValid =
    itemStatus === 'APPROVED' &&
    item.approvedVersionId === version.id &&
    !!approvedRow &&
    (!item.approvalExpiresAt || new Date(item.approvalExpiresAt).getTime() > now.getTime());

  if (approvalStillValid) {
    if (scheduleMs && scheduleMs > now.getTime()) {
      return {
        key: 'approved_scheduled',
        tone: 'green',
        label: 'Approved · scheduled',
        detail: `Will publish ${formatDateTime(item.scheduledFor)} after the scheduled approval check.`,
        versionNumber: version.versionNumber,
        ...earlierLive,
      };
    }
    return {
      key: scheduleMs ? 'approved_due' : 'approved',
      tone: 'green',
      label: scheduleMs ? 'Approved · due now' : 'Approved · ready to publish',
      detail: scheduleMs
        ? 'Scheduled time has passed — the next scheduled run publishes it to connected accounts (or publish manually from Schedule → Publish).'
        : 'Publish it from Schedule → Publish using your own connected account.',
      versionNumber: version.versionNumber,
      ...earlierLive,
    };
  }

  if (pending) {
    return {
      key: 'pending',
      tone: 'amber',
      label: 'Waiting for owner approval',
      detail: `Approval request sent to the owner. Expires ${formatDateTime(pending.expiresAt)}.`,
      versionNumber: version.versionNumber,
      ...earlierLive,
    };
  }

  const modification = approvals.find(
    (a) => String(a.decision || '').toUpperCase() === 'MODIFICATION_REQUESTED'
  );
  if (itemStatus === 'MODIFICATION_REQUESTED' || modification) {
    return {
      key: 'changes_requested',
      tone: 'orange',
      label: 'Changes requested',
      detail: modification?.modificationNotes
        ? `Owner note: ${modification.modificationNotes}`
        : 'Owner asked for changes. Edit below, then send it for approval again.',
      versionNumber: version.versionNumber,
      ...earlierLive,
    };
  }

  if (itemStatus === 'REJECTED') {
    return {
      key: 'rejected',
      tone: 'red',
      label: 'Rejected by owner',
      detail: 'Not approved for publishing. Edit the content and send a fresh approval request.',
      versionNumber: version.versionNumber,
      ...earlierLive,
    };
  }

  if (itemStatus === 'PENDING_APPROVAL') {
    return {
      key: 'pending',
      tone: 'amber',
      label: 'Fresh approval needed',
      detail: 'The earlier approval request is no longer pending. Send it for approval again.',
      versionNumber: version.versionNumber,
      ...earlierLive,
    };
  }

  if (scheduleMs && scheduleMs > now.getTime()) {
    return {
      key: 'scheduled_draft',
      tone: 'blue',
      label: `Scheduled · ${formatDateTime(item.scheduledFor)}`,
      detail: 'Draft — not approved yet. Send it for approval before the scheduled publish.',
      versionNumber: version.versionNumber,
      ...earlierLive,
    };
  }

  return {
    key: 'draft',
    tone: 'slate',
    label: 'Draft · approval needed',
    detail: scheduleMs
      ? 'Scheduled time has passed and the content is not approved. Reschedule it and send for approval.'
      : 'Not live yet. Send it for approval before publishing.',
    versionNumber: version.versionNumber,
    ...earlierLive,
  };
}

export const TONE_CLASSES: Record<PlatformStatus['tone'], string> = {
  green: 'bg-green-50 text-green-700 border-green-200',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  red: 'bg-red-50 text-red-700 border-red-200',
  orange: 'bg-orange-50 text-orange-700 border-orange-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  violet: 'bg-violet-50 text-violet-700 border-violet-200',
};
