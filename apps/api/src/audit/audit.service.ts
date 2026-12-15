import { Injectable } from '@nestjs/common';
import type { Prisma } from '@itcamp/database';
import { PrismaService } from '../database/prisma.service';
import { type Bytes, sha256 } from '../security/crypto';
import type { RequestContext } from '../common/request-context';

export interface AuditEntryInput {
  actorId: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, string | number | boolean | null>;
}

interface HashedFields {
  actorId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: unknown;
  ip: string | null;
  requestId: string | null;
  createdAt: string;
}

/** Sérialisation canonique (clés triées) : le hash ne dépend pas de l'ordre des propriétés. */
function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
}

export function computeAuditHash(prevHash: Uint8Array | null, fields: HashedFields): Bytes {
  return sha256(Buffer.concat([prevHash ?? Buffer.alloc(0), Buffer.from(canonical(fields))]));
}

const AUDIT_LOCK_KEY = 7_242_001; // verrou consultatif dédié à la chaîne d'audit

/**
 * Journal d'audit en ajout seul, chaîné par hash (SR-LOG, T07). La base refuse UPDATE/DELETE
 * (trigger) ; le chaînage permet en plus de détecter une altération faite hors application.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(
    entry: AuditEntryInput,
    ctx: RequestContext,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const write = async (client: Prisma.TransactionClient): Promise<void> => {
      await client.$executeRaw`SELECT pg_advisory_xact_lock(${AUDIT_LOCK_KEY})`;
      const last = await client.auditLog.findFirst({
        orderBy: { id: 'desc' },
        select: { hash: true },
      });
      const createdAt = new Date();
      const fields: HashedFields = {
        actorId: entry.actorId,
        action: entry.action,
        targetType: entry.targetType ?? null,
        targetId: entry.targetId ?? null,
        metadata: entry.metadata ?? null,
        ip: ctx.ip,
        requestId: ctx.requestId,
        createdAt: createdAt.toISOString(),
      };
      const prevHash: Bytes | null = last ? Buffer.from(last.hash) : null;
      await client.auditLog.create({
        data: {
          actorId: fields.actorId,
          action: fields.action,
          targetType: fields.targetType,
          targetId: fields.targetId,
          ...(entry.metadata ? { metadata: entry.metadata } : {}),
          ip: fields.ip,
          requestId: fields.requestId,
          createdAt,
          prevHash,
          hash: computeAuditHash(prevHash, fields),
        },
      });
    };
    if (tx) return write(tx);
    await this.prisma.client.$transaction(write);
  }

  /** Recalcule toute la chaîne ; renvoie l'identifiant de la première entrée incohérente. */
  async verifyChain(): Promise<{ valid: boolean; checked: number; brokenAtId?: string }> {
    let prev: Buffer | null = null;
    let checked = 0;
    let cursor: bigint | undefined;
    for (;;) {
      const batch = await this.prisma.client.auditLog.findMany({
        orderBy: { id: 'asc' },
        take: 500,
        ...(cursor !== undefined ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (batch.length === 0) break;
      for (const row of batch) {
        const expected = computeAuditHash(prev, {
          actorId: row.actorId,
          action: row.action,
          targetType: row.targetType,
          targetId: row.targetId,
          metadata: row.metadata ?? null,
          ip: row.ip,
          requestId: row.requestId,
          createdAt: row.createdAt.toISOString(),
        });
        const storedPrev = row.prevHash ? Buffer.from(row.prevHash) : null;
        const prevMatches =
          (storedPrev === null && prev === null) ||
          (storedPrev !== null && prev !== null && storedPrev.equals(prev));
        if (!prevMatches || !expected.equals(Buffer.from(row.hash))) {
          return { valid: false, checked, brokenAtId: row.id.toString() };
        }
        prev = Buffer.from(row.hash);
        checked += 1;
      }
      cursor = batch[batch.length - 1]?.id;
    }
    return { valid: true, checked };
  }
}
