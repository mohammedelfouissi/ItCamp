-- Recherche sémantique (ADR-0013) : extension fournie par l'image pgvector/pgvector.
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateEnum
CREATE TYPE "AiMessageRole" AS ENUM ('USER', 'ASSISTANT');

-- CreateEnum
CREATE TYPE "AiMode" AS ENUM ('ASK', 'SUMMARY', 'EXERCISES', 'EXPLAIN_ERROR', 'REVISION_PLAN');

-- CreateEnum
CREATE TYPE "AiDraftKind" AS ENUM ('QUESTION', 'FLASHCARD');

-- CreateEnum
CREATE TYPE "AiDraftStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AiOperation" AS ENUM ('CHAT', 'GENERATE', 'EMBED');

-- CreateEnum
CREATE TYPE "AiUsageStatus" AS ENUM ('RESERVED', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "ai_chunks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "publication_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "heading" VARCHAR(200),
    "block_id" VARCHAR(40),
    "text" TEXT NOT NULL,
    "content_hash" CHAR(64) NOT NULL,
    "embedding" vector,
    "embedding_model" VARCHAR(120),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_conversations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "course_slug" VARCHAR(80),
    "lesson_slug" VARCHAR(80),
    "course_title" VARCHAR(160),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conversation_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "role" "AiMessageRole" NOT NULL,
    "mode" "AiMode" NOT NULL,
    "content" TEXT NOT NULL,
    "sources" JSONB NOT NULL DEFAULT '[]',
    "sufficient" BOOLEAN NOT NULL DEFAULT true,
    "partial" BOOLEAN NOT NULL DEFAULT false,
    "model" VARCHAR(120),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_drafts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "lesson_title" VARCHAR(160) NOT NULL,
    "kind" "AiDraftKind" NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "AiDraftStatus" NOT NULL DEFAULT 'PENDING',
    "model" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),

    CONSTRAINT "ai_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "operation" "AiOperation" NOT NULL,
    "status" "AiUsageStatus" NOT NULL DEFAULT 'RESERVED',
    "provider" VARCHAR(40) NOT NULL,
    "model" VARCHAR(120) NOT NULL,
    "tokens" INTEGER NOT NULL,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "duration_ms" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_chunks_course_id_idx" ON "ai_chunks"("course_id");

-- CreateIndex
CREATE UNIQUE INDEX "ai_chunks_publication_id_lesson_id_position_key" ON "ai_chunks"("publication_id", "lesson_id", "position");

-- CreateIndex
CREATE INDEX "ai_conversations_user_id_updated_at_idx" ON "ai_conversations"("user_id", "updated_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "ai_messages_conversation_id_position_key" ON "ai_messages"("conversation_id", "position");

-- CreateIndex
CREATE INDEX "ai_drafts_owner_id_kind_status_created_at_idx" ON "ai_drafts"("owner_id", "kind", "status", "created_at");

-- CreateIndex
CREATE INDEX "ai_drafts_course_id_idx" ON "ai_drafts"("course_id");

-- CreateIndex
CREATE INDEX "ai_usage_records_user_id_created_at_idx" ON "ai_usage_records"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_usage_records_created_at_idx" ON "ai_usage_records"("created_at");

-- AddForeignKey
ALTER TABLE "ai_chunks" ADD CONSTRAINT "ai_chunks_publication_id_fkey" FOREIGN KEY ("publication_id") REFERENCES "course_publications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_drafts" ADD CONSTRAINT "ai_drafts_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_drafts" ADD CONSTRAINT "ai_drafts_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_records" ADD CONSTRAINT "ai_usage_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- --- Contraintes et index non exprimables dans le schéma Prisma ------------------------------------------------

ALTER TABLE "ai_chunks"
  ADD CONSTRAINT "ai_chunks_position_positive" CHECK (position >= 0),
  ADD CONSTRAINT "ai_chunks_text_bounds" CHECK (length(btrim(text)) > 0 AND length(text) <= 8000),
  ADD CONSTRAINT "ai_chunks_hash_format" CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "ai_chunks_embedding" CHECK (
    (embedding IS NULL) = (embedding_model IS NULL)
    AND (embedding IS NULL OR vector_dims(embedding) = 768)
  );

-- Index d'expression (la colonne est de type `vector` sans dimension) : recherche par distance cosinus.
CREATE INDEX "ai_chunks_embedding_hnsw_idx" ON "ai_chunks"
  USING hnsw ((embedding::vector(768)) vector_cosine_ops);

ALTER TABLE "ai_conversations"
  ADD CONSTRAINT "ai_conversations_title_not_blank" CHECK (length(btrim(title)) > 0),
  ADD CONSTRAINT "ai_conversations_scope" CHECK (lesson_slug IS NULL OR course_slug IS NOT NULL);

ALTER TABLE "ai_messages"
  ADD CONSTRAINT "ai_messages_position_positive" CHECK (position >= 0),
  ADD CONSTRAINT "ai_messages_content_length" CHECK (length(content) <= 12000),
  ADD CONSTRAINT "ai_messages_sources_array" CHECK (jsonb_typeof(sources) = 'array');

ALTER TABLE "ai_drafts"
  ADD CONSTRAINT "ai_drafts_payload_object" CHECK (jsonb_typeof(payload) = 'object'),
  ADD CONSTRAINT "ai_drafts_decision" CHECK ((status = 'PENDING') = (decided_at IS NULL));

ALTER TABLE "ai_usage_records"
  ADD CONSTRAINT "ai_usage_records_tokens_positive" CHECK (
    tokens >= 0 AND input_tokens >= 0 AND output_tokens >= 0 AND (duration_ms IS NULL OR duration_ms >= 0)
  );
