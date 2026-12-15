-- CreateEnum
CREATE TYPE "media_kind" AS ENUM ('VIDEO', 'IMAGE', 'DOCUMENT');

-- CreateEnum
CREATE TYPE "media_status" AS ENUM ('PENDING', 'ANALYZING', 'PROCESSING', 'AVAILABLE', 'FAILED', 'QUARANTINED');

-- CreateEnum
CREATE TYPE "processing_job_status" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED');

-- AlterEnum
ALTER TYPE "security_event_type" ADD VALUE 'MALWARE_DETECTED';

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID,
    "kind" "media_kind" NOT NULL,
    "status" "media_status" NOT NULL DEFAULT 'PENDING',
    "title" VARCHAR(160) NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "declared_type" VARCHAR(100) NOT NULL,
    "detected_type" VARCHAR(100),
    "size_bytes" BIGINT NOT NULL,
    "sha256" CHAR(64),
    "quarantine_key" VARCHAR(200) NOT NULL,
    "object_key" VARCHAR(200),
    "thumbnail_key" VARCHAR(200),
    "duration_seconds" INTEGER,
    "width" INTEGER,
    "height" INTEGER,
    "failure_reason" VARCHAR(200),
    "upload_expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_renditions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "height" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "bitrate_kbps" INTEGER NOT NULL,
    "playlist_key" VARCHAR(200) NOT NULL,

    CONSTRAINT "video_renditions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_chapters" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "start_seconds" INTEGER NOT NULL,
    "title" VARCHAR(120) NOT NULL,

    CONSTRAINT "video_chapters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_subtitles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "lang" VARCHAR(10) NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "object_key" VARCHAR(200) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "video_subtitles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processing_jobs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "asset_id" UUID NOT NULL,
    "job_key" VARCHAR(120) NOT NULL,
    "kind" VARCHAR(30) NOT NULL,
    "status" "processing_job_status" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "processing_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_quarantine_key_key" ON "media_assets"("quarantine_key");

-- CreateIndex
CREATE INDEX "media_assets_owner_id_created_at_idx" ON "media_assets"("owner_id", "created_at");

-- CreateIndex
CREATE INDEX "media_assets_status_idx" ON "media_assets"("status");

-- CreateIndex
CREATE UNIQUE INDEX "video_renditions_asset_id_height_key" ON "video_renditions"("asset_id", "height");

-- CreateIndex
CREATE UNIQUE INDEX "video_chapters_asset_id_position_key" ON "video_chapters"("asset_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "video_subtitles_asset_id_lang_key" ON "video_subtitles"("asset_id", "lang");

-- CreateIndex
CREATE UNIQUE INDEX "processing_jobs_job_key_key" ON "processing_jobs"("job_key");

-- CreateIndex
CREATE INDEX "processing_jobs_asset_id_idx" ON "processing_jobs"("asset_id");

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_renditions" ADD CONSTRAINT "video_renditions_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "media_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_chapters" ADD CONSTRAINT "video_chapters_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "media_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_subtitles" ADD CONSTRAINT "video_subtitles_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "media_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processing_jobs" ADD CONSTRAINT "processing_jobs_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "media_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Contraintes de cohérence (SR-FILE, défense en profondeur ; les limites fines sont appliquées par l'API).
ALTER TABLE "media_assets"
  ADD CONSTRAINT "media_assets_size_positive" CHECK ("size_bytes" > 0),
  ADD CONSTRAINT "media_assets_sha256_hex" CHECK ("sha256" IS NULL OR "sha256" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "media_assets_quarantine_key" CHECK ("quarantine_key" ~ '^quarantine/[0-9a-f-]{36}$'),
  ADD CONSTRAINT "media_assets_object_key" CHECK ("object_key" IS NULL OR "object_key" ~ '^media/[0-9a-f-]{36}(/[A-Za-z0-9._-]+)*$'),
  ADD CONSTRAINT "media_assets_dimensions" CHECK (
    ("duration_seconds" IS NULL OR "duration_seconds" >= 0)
    AND ("width" IS NULL OR "width" > 0) AND ("height" IS NULL OR "height" > 0)),
  ADD CONSTRAINT "media_assets_available_has_object" CHECK ("status" <> 'AVAILABLE' OR "object_key" IS NOT NULL);
ALTER TABLE "video_renditions"
  ADD CONSTRAINT "video_renditions_positive" CHECK ("height" > 0 AND "width" > 0 AND "bitrate_kbps" > 0);
ALTER TABLE "video_chapters"
  ADD CONSTRAINT "video_chapters_start" CHECK ("start_seconds" >= 0 AND "position" >= 0);
ALTER TABLE "video_subtitles"
  ADD CONSTRAINT "video_subtitles_lang" CHECK ("lang" ~ '^[a-z]{2,3}(-[A-Z]{2})?$');
ALTER TABLE "processing_jobs"
  ADD CONSTRAINT "processing_jobs_attempts" CHECK ("attempts" >= 0);
