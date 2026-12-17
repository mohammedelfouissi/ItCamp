import { Readable } from 'node:stream';
import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';

/**
 * Accès au stockage objet S3 (ADR-0010). Deux buckets privés : quarantaine (téléversements non analysés) et
 * médias (fichiers sains et rendus). Aucun accès anonyme : lectures et écritures du navigateur passent par des
 * URLs présignées de courte durée, signées avec le point d'accès public.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly internal: S3Client;
  private readonly signer: S3Client;
  private ready: Promise<void> | undefined;
  readonly quarantineBucket: string;
  readonly mediaBucket: string;
  readonly presignSeconds: number;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    const base: S3ClientConfig = {
      region: config.S3_REGION,
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.S3_ACCESS_KEY_ID,
        secretAccessKey: config.S3_SECRET_ACCESS_KEY,
      },
      // Pas de somme de contrôle ajoutée d'office : elle rendrait les URLs présignées inutilisables par le navigateur.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    };
    this.internal = new S3Client({ ...base, endpoint: config.S3_ENDPOINT });
    this.signer = new S3Client({
      ...base,
      endpoint: config.S3_PUBLIC_ENDPOINT ?? config.S3_ENDPOINT,
    });
    this.quarantineBucket = config.S3_BUCKET_QUARANTINE;
    this.mediaBucket = config.S3_BUCKET_MEDIA;
    this.presignSeconds = config.S3_PRESIGN_SECONDS;
  }

  /** Crée les buckets et leur règle CORS (origine du site uniquement) ; idempotent, mémorisé après succès. */
  ensureBuckets(): Promise<void> {
    this.ready ??= this.createBuckets().catch((error: unknown) => {
      this.ready = undefined;
      throw error;
    });
    return this.ready;
  }

  private async createBuckets(): Promise<void> {
    const origin = new URL(this.config.WEB_BASE_URL).origin;
    for (const [bucket, methods] of [
      [this.quarantineBucket, ['PUT']],
      [this.mediaBucket, ['GET', 'HEAD']],
    ] as const) {
      try {
        await this.internal.send(new HeadBucketCommand({ Bucket: bucket }));
      } catch {
        await this.internal.send(new CreateBucketCommand({ Bucket: bucket }));
        this.logger.log(`Bucket ${bucket} créé`);
      }
      await this.internal.send(
        new PutBucketCorsCommand({
          Bucket: bucket,
          CORSConfiguration: {
            CORSRules: [
              {
                AllowedOrigins: [origin],
                AllowedMethods: [...methods],
                AllowedHeaders: ['content-type', 'range'],
                ExposeHeaders: ['etag', 'content-length', 'content-range'],
                MaxAgeSeconds: 600,
              },
            ],
          },
        }),
      );
    }
  }

  /** URL de téléversement liée à une clé, un type et une taille exacts (toute variation invalide la signature). */
  async presignUpload(key: string, contentType: string, size: number): Promise<string> {
    await this.ensureBuckets();
    return getSignedUrl(
      this.signer,
      new PutObjectCommand({
        Bucket: this.quarantineBucket,
        Key: key,
        ContentType: contentType,
        ContentLength: size,
      }),
      {
        expiresIn: this.presignSeconds,
        signableHeaders: new Set(['content-type', 'content-length']),
      },
    );
  }

  async presignDownload(
    key: string,
    options: { filename?: string; contentType?: string } = {},
  ): Promise<string> {
    return getSignedUrl(
      this.signer,
      new GetObjectCommand({
        Bucket: this.mediaBucket,
        Key: key,
        ...(options.contentType ? { ResponseContentType: options.contentType } : {}),
        ...(options.filename
          ? {
              ResponseContentDisposition: `attachment; filename="${options.filename.replace(/[^\w.-]/g, '_')}"`,
            }
          : {}),
      }),
      { expiresIn: this.presignSeconds },
    );
  }

  async headQuarantine(key: string): Promise<{ size: number } | null> {
    try {
      const head = await this.internal.send(
        new HeadObjectCommand({ Bucket: this.quarantineBucket, Key: key }),
      );
      return { size: Number(head.ContentLength ?? 0) };
    } catch (error) {
      if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404)
        return null;
      throw error;
    }
  }

  async readQuarantine(key: string): Promise<Readable> {
    return this.read(this.quarantineBucket, key);
  }

  async readMedia(key: string): Promise<Readable> {
    return this.read(this.mediaBucket, key);
  }

  async readMediaText(key: string, maxBytes = 2 * 1024 * 1024): Promise<string> {
    const stream = await this.readMedia(key);
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of stream) {
      total += (chunk as Buffer).length;
      if (total > maxBytes) throw new Error('objet trop volumineux');
      chunks.push(chunk as Buffer);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  private async read(bucket: string, key: string): Promise<Readable> {
    const out = await this.internal.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!(out.Body instanceof Readable)) throw new Error('flux S3 inattendu');
    return out.Body;
  }

  async putMedia(key: string, body: Buffer | Readable, contentType: string, length?: number) {
    await this.internal.send(
      new PutObjectCommand({
        Bucket: this.mediaBucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ...(length !== undefined ? { ContentLength: length } : {}),
      }),
    );
  }

  async deleteQuarantine(key: string): Promise<void> {
    await this.deleteKeys(this.quarantineBucket, [key]);
  }

  /** Supprime tous les objets d'un préfixe du bucket des médias (suppression d'un média). */
  async deleteMediaPrefix(prefix: string): Promise<void> {
    let token: string | undefined;
    do {
      const page = await this.internal.send(
        new ListObjectsV2Command({
          Bucket: this.mediaBucket,
          Prefix: `${prefix}/`,
          ContinuationToken: token,
        }),
      );
      const keys = (page.Contents ?? []).flatMap((o) => (o.Key ? [o.Key] : []));
      await this.deleteKeys(this.mediaBucket, keys);
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
  }

  private async deleteKeys(bucket: string, keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    await this.internal.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
      }),
    );
  }
}
