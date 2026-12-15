import { Injectable, type OnModuleInit } from '@nestjs/common';
import argon2 from 'argon2';
import { COMMON_PASSWORDS } from './common-passwords';

/**
 * Paramètres Argon2id (SR-AUTH-1) : 19 MiB, 2 itérations, parallélisme 1 — minimum recommandé par
 * l'OWASP Password Storage Cheat Sheet. À réévaluer sur le matériel de production (cible ≈ 250 ms).
 */
export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export type PasswordPolicyViolation = 'too_short' | 'too_long' | 'too_common' | 'contains_email';

/** Politique NIST SP 800-63B : longueur, mots de passe courants, pas de règles de composition. */
export function checkPasswordPolicy(
  password: string,
  email?: string,
): PasswordPolicyViolation | null {
  const length = [...password].length;
  if (length < PASSWORD_MIN_LENGTH) return 'too_short';
  if (length > PASSWORD_MAX_LENGTH) return 'too_long';
  const normalized = password.toLowerCase();
  if (COMMON_PASSWORDS.has(normalized)) return 'too_common';
  if (/^(.)\1+$/.test(normalized)) return 'too_common';
  const localPart = email?.split('@')[0]?.toLowerCase();
  if (localPart && localPart.length >= 4 && normalized.includes(localPart)) return 'contains_email';
  return null;
}

export const PASSWORD_POLICY_MESSAGES: Record<PasswordPolicyViolation, string> = {
  too_short: `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`,
  too_long: `Le mot de passe ne peut pas dépasser ${PASSWORD_MAX_LENGTH} caractères.`,
  too_common: 'Ce mot de passe est trop courant. Choisissez-en un autre.',
  contains_email: 'Le mot de passe ne doit pas contenir votre adresse email.',
};

@Injectable()
export class PasswordService implements OnModuleInit {
  /** Hash factice vérifié quand le compte n'existe pas, pour un temps de réponse uniforme (SR-AUTH-7). */
  private dummyHash = '';

  async onModuleInit(): Promise<void> {
    this.dummyHash = await argon2.hash('itcamp-timing-equalizer', ARGON2_OPTIONS);
  }

  hash(password: string): Promise<string> {
    return argon2.hash(password, ARGON2_OPTIONS);
  }

  async verify(hash: string | null | undefined, password: string): Promise<boolean> {
    if (!hash) {
      await argon2.verify(this.dummyHash, password).catch(() => false);
      return false;
    }
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  needsRehash(hash: string): boolean {
    return argon2.needsRehash(hash, ARGON2_OPTIONS);
  }
}
