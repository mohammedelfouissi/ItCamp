import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { generateSecret, generateURI, verify } from 'otplib';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';
import { type Bytes, decryptSecret, encryptSecret, sha256 } from '../security/crypto';

const ISSUER = 'ItCamp';
const RECOVERY_CODE_COUNT = 10;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Code de récupération : 80 bits aléatoires en base32, format XXXXX-XXXXX-XXXXXX. */
export function generateRecoveryCode(): string {
  const bytes = randomBytes(10);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return `${out.slice(0, 5)}-${out.slice(5, 10)}-${out.slice(10)}`;
}

export function hashRecoveryCode(code: string): Bytes {
  return sha256(`recovery:${code.trim().toUpperCase()}`);
}

/** MFA TOTP (RFC 6238) : secret chiffré au repos, protection contre le rejeu, codes de récupération hachés. */
@Injectable()
export class MfaService {
  private readonly key: Buffer;

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    private readonly prisma: PrismaService,
  ) {
    this.key = Buffer.from(config.MFA_ENCRYPTION_KEY, 'base64');
  }

  /** Démarre (ou recommence) une configuration : le secret reste inactif tant qu'un code n'est pas validé. */
  async beginSetup(userId: string, email: string): Promise<{ secret: string; otpauthUri: string }> {
    const existing = await this.prisma.client.mfaCredential.findUnique({ where: { userId } });
    if (existing?.enabledAt) {
      throw new ConflictException({
        message: 'La MFA est déjà activée.',
        code: 'mfa_already_enabled',
      });
    }
    const secret = generateSecret({ length: 20 });
    const secretEncrypted = encryptSecret(secret, this.key);
    await this.prisma.client.mfaCredential.upsert({
      where: { userId },
      create: { userId, secretEncrypted },
      update: { secretEncrypted, lastUsedStep: null },
    });
    return { secret, otpauthUri: generateURI({ issuer: ISSUER, label: email, secret }) };
  }

  /** Active la MFA si le code est valide ; renvoie les codes de récupération (affichés une seule fois). */
  async enable(userId: string, code: string): Promise<string[]> {
    const credential = await this.prisma.client.mfaCredential.findUnique({ where: { userId } });
    if (!credential || credential.enabledAt) {
      throw new BadRequestException({
        message: 'Aucune configuration MFA en attente.',
        code: 'mfa_not_pending',
      });
    }
    const step = await this.check(credential.secretEncrypted, code, credential.lastUsedStep);
    if (step === null)
      throw new BadRequestException({ message: 'Code invalide.', code: 'mfa_invalid_code' });
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, generateRecoveryCode);
    await this.prisma.client.$transaction([
      this.prisma.client.mfaCredential.update({
        where: { userId },
        data: { enabledAt: new Date(), lastUsedStep: step },
      }),
      this.prisma.client.recoveryCode.deleteMany({ where: { userId } }),
      this.prisma.client.recoveryCode.createMany({
        data: codes.map((c) => ({ userId, codeHash: hashRecoveryCode(c) })),
      }),
    ]);
    return codes;
  }

  /** Vérifie un code TOTP d'une MFA active ; un code déjà utilisé (même pas de temps) est refusé. */
  async verifyTotp(userId: string, code: string): Promise<boolean> {
    const credential = await this.prisma.client.mfaCredential.findUnique({ where: { userId } });
    if (!credential?.enabledAt) return false;
    const step = await this.check(credential.secretEncrypted, code, credential.lastUsedStep);
    if (step === null) return false;
    // Mise à jour conditionnelle : deux requêtes concurrentes avec le même code ne passent pas toutes les deux.
    const updated = await this.prisma.client.mfaCredential.updateMany({
      where: {
        userId,
        OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }],
      },
      data: { lastUsedStep: step },
    });
    return updated.count === 1;
  }

  /** Consomme un code de récupération (usage unique, mise à jour atomique). */
  async consumeRecoveryCode(userId: string, code: string): Promise<boolean> {
    const updated = await this.prisma.client.recoveryCode.updateMany({
      where: { userId, codeHash: hashRecoveryCode(code), usedAt: null },
      data: { usedAt: new Date() },
    });
    return updated.count === 1;
  }

  async regenerateRecoveryCodes(userId: string): Promise<string[]> {
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, generateRecoveryCode);
    await this.prisma.client.$transaction([
      this.prisma.client.recoveryCode.deleteMany({ where: { userId } }),
      this.prisma.client.recoveryCode.createMany({
        data: codes.map((c) => ({ userId, codeHash: hashRecoveryCode(c) })),
      }),
    ]);
    return codes;
  }

  async disable(userId: string): Promise<void> {
    await this.prisma.client.$transaction([
      this.prisma.client.recoveryCode.deleteMany({ where: { userId } }),
      this.prisma.client.mfaCredential.deleteMany({ where: { userId } }),
    ]);
  }

  private async check(
    secretEncrypted: Uint8Array,
    token: string,
    lastUsedStep: bigint | null,
  ): Promise<bigint | null> {
    const secret = decryptSecret(secretEncrypted, this.key);
    // Un pas (30 s) dans le passé pour le délai de saisie (RFC 6238 §5.2) ; 5 s d'avance pour un téléphone dont
    // l'horloge précède à peine celle du serveur, sinon son code est refusé à chaque changement de pas.
    const result = await verify({
      secret,
      token,
      epochTolerance: [30, 5],
      ...(lastUsedStep !== null ? { afterTimeStep: Number(lastUsedStep) } : {}),
    });
    // Le type d'union d'otplib couvre aussi HOTP ; en TOTP, timeStep est toujours présent.
    return result.valid && 'timeStep' in result ? BigInt(result.timeStep) : null;
  }
}
