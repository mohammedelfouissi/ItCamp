import { randomBytes } from 'node:crypto';
import { generate, generateSecret } from 'otplib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../config/env.schema';
import type { PrismaService } from '../database/prisma.service';
import { encryptSecret } from '../security/crypto';
import { MfaService } from './mfa.service';

describe('codes TOTP : horloges et rejeu', () => {
  const key = randomBytes(32);
  const secret = generateSecret({ length: 20 });
  // Début d'un pas de 30 secondes.
  const STEP = 1_800_000_000;
  let service: MfaService;

  beforeEach(() => {
    vi.useFakeTimers();
    const row = {
      secretEncrypted: encryptSecret(secret, key),
      enabledAt: new Date(0),
      lastUsedStep: null as bigint | null,
    };
    const mfaCredential = {
      findUnique: () => Promise.resolve({ ...row }),
      updateMany: ({ data }: { data: { lastUsedStep: bigint } }) => {
        if (row.lastUsedStep !== null && row.lastUsedStep >= data.lastUsedStep)
          return Promise.resolve({ count: 0 });
        row.lastUsedStep = data.lastUsedStep;
        return Promise.resolve({ count: 1 });
      },
    };
    service = new MfaService(
      { MFA_ENCRYPTION_KEY: key.toString('base64') } as AppConfig,
      { client: { mfaCredential } } as unknown as PrismaService,
    );
  });
  afterEach(() => vi.useRealTimers());

  /** Code affiché par un téléphone à `phone`, vérifié par un serveur à `server` (secondes). */
  const attempt = async (phone: number, server: number) => {
    vi.setSystemTime(server * 1000);
    return service.verifyTotp('u', await generate({ secret, epoch: phone }));
  };

  it('accepte un téléphone en avance de moins de 5 s, même au changement de pas', async () => {
    expect(await attempt(STEP, STEP - 1)).toBe(true);
  });

  it('accepte le code du pas précédent, saisi un peu tard', async () => {
    expect(await attempt(STEP - 1, STEP + 10)).toBe(true);
  });

  it('refuse un code nettement futur ou périmé', async () => {
    expect(await attempt(STEP, STEP - 15)).toBe(false);
    expect(await attempt(STEP - 1, STEP + 45)).toBe(false);
  });

  it('refuse le même code une seconde fois', async () => {
    expect(await attempt(STEP, STEP - 1)).toBe(true);
    expect(await attempt(STEP, STEP + 2)).toBe(false);
  });
});
