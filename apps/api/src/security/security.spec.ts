import { randomBytes } from 'node:crypto';
import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { computeAuditHash } from '../audit/audit.service';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { generateRecoveryCode, hashRecoveryCode } from '../auth/mfa.service';
import { decryptSecret, encryptSecret, safeEqual, sha256 } from './crypto';
import { checkPasswordPolicy } from './password.service';

describe('politique de mot de passe (NIST SP 800-63B)', () => {
  it('accepte une phrase de passe longue sans règle de composition', () => {
    expect(checkPasswordPolicy('une phrase de passe tranquille')).toBeNull();
  });

  it('refuse trop court, trop long, courant, répétitif ou contenant l adresse', () => {
    expect(checkPasswordPolicy('Court-1')).toBe('too_short');
    expect(checkPasswordPolicy('a'.repeat(129) + 'b')).toBe('too_long');
    expect(checkPasswordPolicy('password1234')).toBe('too_common');
    expect(checkPasswordPolicy('zzzzzzzzzzzzzz')).toBe('too_common');
    // nosemgrep: ajinabraham.njsscan.generic.hardcoded_secrets.node_secret -- mot de passe de test fictif
    expect(checkPasswordPolicy('mohammed-2026-secret', 'mohammed@example.com')).toBe(
      'contains_email',
    );
  });

  it('compte les caractères Unicode et non les unités UTF-16', () => {
    expect(checkPasswordPolicy('🔐'.repeat(11))).toBe('too_short');
    expect(checkPasswordPolicy('🔐🔑'.repeat(6))).toBeNull();
  });
});

describe('primitives cryptographiques', () => {
  const key = randomBytes(32);

  it('chiffre et déchiffre un secret avec AES-256-GCM (IV aléatoire)', () => {
    const a = encryptSecret('JBSWY3DPEHPK3PXP', key);
    const b = encryptSecret('JBSWY3DPEHPK3PXP', key);
    expect(Buffer.compare(a, b)).not.toBe(0);
    expect(decryptSecret(a, key)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('détecte toute altération du chiffré ou une mauvaise clé', () => {
    const payload = encryptSecret('secret', key);
    const tampered = Buffer.from(payload);
    tampered[tampered.length - 1] = (tampered[tampered.length - 1] ?? 0) ^ 1;
    expect(() => decryptSecret(tampered, key)).toThrow();
    expect(() => decryptSecret(payload, randomBytes(32))).toThrow();
    expect(() => encryptSecret('x', randomBytes(16))).toThrow();
  });

  it('compare en temps constant sans lever sur des longueurs différentes', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('codes de récupération MFA', () => {
  it('ont le format attendu (80 bits, base32) et sont uniques', () => {
    const codes = new Set(Array.from({ length: 200 }, generateRecoveryCode));
    expect(codes.size).toBe(200);
    for (const code of codes) expect(code).toMatch(/^[A-Z2-7]{5}-[A-Z2-7]{5}-[A-Z2-7]{6}$/);
  });

  it('sont hachés indépendamment de la casse et des espaces', () => {
    const code = generateRecoveryCode();
    expect(hashRecoveryCode(` ${code.toLowerCase()} `)).toEqual(hashRecoveryCode(code));
    expect(hashRecoveryCode(code)).not.toEqual(sha256(code));
  });
});

describe('chaînage du journal d audit', () => {
  const fields = {
    actorId: '0b6d7f3e-5a1c-4e2b-9f8d-1c2b3a4d5e6f',
    action: 'role.assigned',
    targetType: 'user',
    targetId: '1c2b3a4d-5a1c-4e2b-9f8d-0b6d7f3e5e6f',
    metadata: { role: 'instructor', b: 1, a: true },
    ip: '127.0.0.1',
    requestId: null,
    createdAt: '2026-12-14T00:00:00.000Z',
  };

  it('ne dépend pas de l ordre des clés de métadonnées', () => {
    const reordered = { ...fields, metadata: { a: true, b: 1, role: 'instructor' } };
    expect(computeAuditHash(null, reordered)).toEqual(computeAuditHash(null, fields));
  });

  it('change si une entrée ou le hash précédent change', () => {
    const base = computeAuditHash(null, fields);
    expect(computeAuditHash(null, { ...fields, action: 'role.revoked' })).not.toEqual(base);
    expect(computeAuditHash(sha256('autre'), fields)).not.toEqual(base);
  });
});

describe('PermissionsGuard', () => {
  function contextFor(required: string[] | undefined, permissions: string[] | null) {
    const reflector = new Reflector();
    reflector.getAllAndOverride = (() => required) as Reflector['getAllAndOverride'];
    const request = permissions ? { auth: { permissions: new Set(permissions) } } : {};
    const context = {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { guard: new PermissionsGuard(reflector), context };
  }

  it('laisse passer une route sans permission déclarée', () => {
    const { guard, context } = contextFor(undefined, ['profile:read']);
    expect(guard.canActivate(context)).toBe(true);
  });

  it('exige toutes les permissions déclarées', () => {
    const ok = contextFor(['user:read', 'audit:read'], ['user:read', 'audit:read']);
    expect(ok.guard.canActivate(ok.context)).toBe(true);
    const partial = contextFor(['user:read', 'audit:read'], ['user:read']);
    expect(() => partial.guard.canActivate(partial.context)).toThrow(ForbiddenException);
  });

  it('refuse si aucun contexte d authentification n est présent', () => {
    const { guard, context } = contextFor(['user:read'], null);
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});
