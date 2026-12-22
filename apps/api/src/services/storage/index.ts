/**
 * Object Storage Service
 * Supports AWS S3, Cloudflare R2, and MinIO (local dev).
 * All media files stored here with signed URLs for private access.
 */

import { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../../config';
import { logger } from '../../lib/logger';

let s3: S3Client | null = null;

function getS3Client(): S3Client | null {
  if (s3) return s3;
  if (!env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
    logger.warn('S3 credentials not configured — media storage disabled');
    return null;
  }
  s3 = new S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT || undefined,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    },
    forcePathStyle: !!env.S3_ENDPOINT, // required for MinIO
  });
  return s3;
}

export interface StorageUploadResult {
  key: string;
  url: string;          // public or signed URL
  bucket: string;
  size: number;
  mimeType: string;
}

export interface StorageFileInfo {
  key: string;
  url: string;
  size: number;
  mimeType: string;
  lastModified: Date;
}

/**
 * Upload a buffer to object storage.
 */
export async function uploadFile(
  buffer: Buffer,
  key: string,
  mimeType: string
): Promise<StorageUploadResult> {
  const client = getS3Client();
  if (!client) {
    // Fallback: return a local path for dev without S3
    const localUrl = `/storage/local/${key}`;
    logger.warn({ key, mimeType, size: buffer.length }, 'S3 not configured — using local fallback');
    return { key, url: localUrl, bucket: 'local', size: buffer.length, mimeType };
  }

  const bucket = env.S3_BUCKET || 'riteshe-marketing-media';

  await client.send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: buffer,
    ContentType: mimeType,
  }));

  const url = env.S3_ENDPOINT
    ? `${env.S3_ENDPOINT}/${bucket}/${key}`
    : `https://${bucket}.s3.${env.S3_REGION}.amazonaws.com/${key}`;

  logger.info({ key, bucket, size: buffer.length, mimeType }, 'File uploaded to storage');

  return { key, url, bucket, size: buffer.length, mimeType };
}

/**
 * Get a signed URL for private file access (expires in 1 hour).
 */
export async function getSignedFileUrl(key: string, expiresInSeconds = 3600): Promise<string> {
  const client = getS3Client();
  if (!client) {
    return `/storage/local/${key}`;
  }

  const bucket = env.S3_BUCKET || 'riteshe-marketing-media';
  const command = new GetObjectCommand({ Bucket: bucket, Key: key });
  return getSignedUrl(client, command, { expiresIn: expiresInSeconds } as any);
}

/**
 * Delete a file from storage.
 */
export async function deleteFile(key: string): Promise<void> {
  const client = getS3Client();
  if (!client) return;

  const bucket = env.S3_BUCKET || 'riteshe-marketing-media';
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  logger.info({ key, bucket }, 'File deleted from storage');
}

/**
 * Generate a unique storage key for media.
 */
export function mediaKey(contentItemId: string, mediaType: string, extension: string): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `media/${contentItemId}/${mediaType}/${timestamp}-${random}.${extension}`;
}
