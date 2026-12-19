-- Extension trigramme (tolérance aux fautes de la recherche, ADR-0008), requise par un index ci-dessous.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "EnrollmentStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "EnrollmentSource" AS ENUM ('SELF', 'GRANTED');

-- CreateEnum
CREATE TYPE "LessonProgressStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "SearchDocumentKind" AS ENUM ('COURSE', 'LESSON');

-- AlterTable
ALTER TABLE "learning_path_courses" ADD COLUMN     "x" INTEGER,
ADD COLUMN     "y" INTEGER;

-- CreateTable
CREATE TABLE "roadmap_edges" (
    "path_id" UUID NOT NULL,
    "from_course_id" UUID NOT NULL,
    "to_course_id" UUID NOT NULL,

    CONSTRAINT "roadmap_edges_pkey" PRIMARY KEY ("path_id","from_course_id","to_course_id")
);

-- CreateTable
CREATE TABLE "enrollments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "status" "EnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "source" "EnrollmentSource" NOT NULL DEFAULT 'SELF',
    "granted_by_id" UUID,
    "enrolled_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),
    "last_activity_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_lesson_id" UUID,

    CONSTRAINT "enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_progress" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "enrollment_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "status" "LessonProgressStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "read_percent" INTEGER NOT NULL DEFAULT 0,
    "video_seconds" INTEGER NOT NULL DEFAULT 0,
    "completed_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "lesson_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "lesson_id" UUID,
    "block_id" VARCHAR(40),
    "video_seconds" INTEGER,
    "body" VARCHAR(5000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookmarks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "lesson_key" VARCHAR(36) NOT NULL DEFAULT '',
    "collection_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bookmarks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "search_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "publication_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "kind" "SearchDocumentKind" NOT NULL,
    "lesson_id" UUID,
    "slug" VARCHAR(80) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "body" TEXT NOT NULL,
    "language" VARCHAR(10) NOT NULL,
    "search" tsvector,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "search_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "roadmap_edges_path_id_to_course_id_idx" ON "roadmap_edges"("path_id", "to_course_id");

-- CreateIndex
CREATE INDEX "enrollments_user_id_last_activity_at_idx" ON "enrollments"("user_id", "last_activity_at" DESC);

-- CreateIndex
CREATE INDEX "enrollments_course_id_idx" ON "enrollments"("course_id");

-- CreateIndex
CREATE UNIQUE INDEX "enrollments_user_id_course_id_key" ON "enrollments"("user_id", "course_id");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_progress_enrollment_id_lesson_id_key" ON "lesson_progress"("enrollment_id", "lesson_id");

-- CreateIndex
CREATE INDEX "notes_user_id_course_id_created_at_idx" ON "notes"("user_id", "course_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "collections_user_id_name_key" ON "collections"("user_id", "name");

-- CreateIndex
CREATE INDEX "bookmarks_collection_id_idx" ON "bookmarks"("collection_id");

-- CreateIndex
CREATE UNIQUE INDEX "bookmarks_user_id_course_id_lesson_key_key" ON "bookmarks"("user_id", "course_id", "lesson_key");

-- CreateIndex
CREATE INDEX "search_documents_course_id_idx" ON "search_documents"("course_id");

-- CreateIndex
CREATE INDEX "search_documents_publication_id_idx" ON "search_documents"("publication_id");

-- CreateIndex
CREATE INDEX "search_documents_search_idx" ON "search_documents" USING GIN ("search");

-- CreateIndex
CREATE INDEX "search_documents_title_trgm_idx" ON "search_documents" USING GIN ("title" gin_trgm_ops);

-- AddForeignKey
ALTER TABLE "roadmap_edges" ADD CONSTRAINT "roadmap_edges_path_id_fkey" FOREIGN KEY ("path_id") REFERENCES "learning_paths"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roadmap_edges" ADD CONSTRAINT "roadmap_edges_path_id_from_course_id_fkey" FOREIGN KEY ("path_id", "from_course_id") REFERENCES "learning_path_courses"("path_id", "course_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roadmap_edges" ADD CONSTRAINT "roadmap_edges_path_id_to_course_id_fkey" FOREIGN KEY ("path_id", "to_course_id") REFERENCES "learning_path_courses"("path_id", "course_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_granted_by_id_fkey" FOREIGN KEY ("granted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collections" ADD CONSTRAINT "collections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "search_documents" ADD CONSTRAINT "search_documents_publication_id_fkey" FOREIGN KEY ("publication_id") REFERENCES "course_publications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------------------------
-- Ajouts manuels : contraintes métier et recherche plein texte (ADR-0008).
-- ---------------------------------------------------------------------------------------------------------------

ALTER TABLE "learning_path_courses"
  ADD CONSTRAINT "learning_path_courses_xy_check" CHECK (("x" IS NULL) = ("y" IS NULL));
ALTER TABLE "roadmap_edges"
  ADD CONSTRAINT "roadmap_edges_no_self_loop" CHECK ("from_course_id" <> "to_course_id");

ALTER TABLE "enrollments"
  ADD CONSTRAINT "enrollments_completed_check" CHECK (("status" = 'COMPLETED') = ("completed_at" IS NOT NULL)),
  ADD CONSTRAINT "enrollments_granted_check" CHECK ("source" = 'GRANTED' OR "granted_by_id" IS NULL);

ALTER TABLE "lesson_progress"
  ADD CONSTRAINT "lesson_progress_read_percent_check" CHECK ("read_percent" BETWEEN 0 AND 100),
  ADD CONSTRAINT "lesson_progress_video_seconds_check" CHECK ("video_seconds" BETWEEN 0 AND 86400),
  ADD CONSTRAINT "lesson_progress_completed_check" CHECK (("status" = 'COMPLETED') = ("completed_at" IS NOT NULL));

ALTER TABLE "notes"
  ADD CONSTRAINT "notes_body_check" CHECK (length(btrim("body")) > 0),
  ADD CONSTRAINT "notes_video_seconds_check" CHECK ("video_seconds" IS NULL OR "video_seconds" BETWEEN 0 AND 86400),
  ADD CONSTRAINT "notes_anchor_check" CHECK ("lesson_id" IS NOT NULL OR ("block_id" IS NULL AND "video_seconds" IS NULL));

ALTER TABLE "collections"
  ADD CONSTRAINT "collections_name_check" CHECK (length(btrim("name")) > 0);

ALTER TABLE "bookmarks"
  ADD CONSTRAINT "bookmarks_lesson_key_check"
  CHECK ("lesson_key" = '' OR "lesson_key" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');

-- Vecteur de recherche pondéré (titre A, contenu B), configuration linguistique selon la langue du cours,
-- calculé par trigger (colonne et index GIN déclarés dans le schéma Prisma : pas de dérive).
CREATE FUNCTION search_documents_vector() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  cfg regconfig := CASE NEW."language" WHEN 'fr' THEN 'french'::regconfig WHEN 'en' THEN 'english'::regconfig
                   ELSE 'simple'::regconfig END;
BEGIN
  NEW."search" := setweight(to_tsvector(cfg, NEW."title"), 'A') || setweight(to_tsvector(cfg, NEW."body"), 'B');
  RETURN NEW;
END $$;
CREATE TRIGGER "search_documents_vector" BEFORE INSERT OR UPDATE OF "title", "body", "language"
  ON "search_documents" FOR EACH ROW EXECUTE FUNCTION search_documents_vector();
