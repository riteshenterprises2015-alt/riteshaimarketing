import crypto from 'crypto';

const env = (process as any).env || {};

const ENCRYPTION_KEY_HEX = env.ENCRYPTION_KEY || '';
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const SALT_LENGTH = 16;

function getKey(): Buffer {
  // Derive a 32-byte key from the ENCRYPTION_KEY using SHA-256
  return crypto.createHash('sha256').update(ENCRYPTION_KEY_HEX).digest();
}

/**
 * Encrypt a sensitive string (e.g. OAuth token) at rest.
 * Returns base64-encoded: salt + iv + ciphertext + authTag
 */
export function encrypt(text: string): string {
  const key = getKey();
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([salt, iv, authTag, ciphertext]).toString('base64');
}

/**
 * Decrypt a base64-encoded encrypted string back to plaintext.
 */
export function decrypt(encrypted: string): string {
  const key = getKey();
  const data = Buffer.from(encrypted, 'base64');
  const salt = data.subarray(0, SALT_LENGTH);
  const iv = data.subarray(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
  const authTag = data.subarray(SALT_LENGTH + IV_LENGTH, SALT_LENGTH + IV_LENGTH + TAG_LENGTH);
  const ciphertext = data.subarray(SALT_LENGTH + IV_LENGTH + TAG_LENGTH);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}
