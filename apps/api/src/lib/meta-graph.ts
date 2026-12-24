import { env } from '../config';

/**
 * Single source of truth for the Meta Graph API version.
 * Older versions (e.g. v18.0) get retired by Meta; bump META_GRAPH_API_VERSION
 * in the API environment (or this default) when that happens.
 */
export const META_GRAPH_VERSION = env.META_GRAPH_API_VERSION || 'v26.0';

export const META_GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;

export function metaGraphUrl(path: string): string {
  return `${META_GRAPH_BASE}/${path.replace(/^\/+/, '')}`;
}
