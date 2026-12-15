import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

/** Jeton opaque aléatoire (256 bits par défaut), encodé en base64url. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Octets adossés à un ArrayBuffer (type attendu par Prisma pour les colonnes Bytes). */
export type Bytes = Buffer<ArrayBuffer>;

/** Empreinte SHA-256 : seule forme sous laquelle les jetons sont stockés. */
export function sha256(value: string | Uint8Array): Bytes {
  return createHash('sha256').update(value).digest();
}

export function hmacSha256(key: string, value: string): string {
  return createHmac('sha256', key).update(value).digest('base64url');
}

/** Comparaison en temps constant de deux chaînes (CSRF, codes). */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

const IV_LENGTH = 12;
const TAG_LENGTH = 16;

/** Chiffrement AES-256-GCM. Format : iv (12) | tag (16) | ciphertext. */
export function encryptSecret(plaintext: string, key: Uint8Array): Bytes {
  if (key.length !== 32) throw new Error('La clé AES-256 doit faire 32 octets');
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_LENGTH });
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

export function decryptSecret(bytes: Uint8Array, key: Uint8Array): string {
  const payload = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (payload.length <= IV_LENGTH + TAG_LENGTH) throw new Error('Charge chiffrée invalide');
  const iv = payload.subarray(0, IV_LENGTH);
  const tag = payload.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_LENGTH });
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(payload.subarray(IV_LENGTH + TAG_LENGTH)),
    decipher.final(),
  ]).toString('utf8');
}
