-- CreateEnum
CREATE TYPE "QuestionType" AS ENUM ('SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER', 'OPEN', 'FILL_BLANKS', 'MATCHING', 'ORDERING', 'NUMERIC', 'CODE', 'CASE_STUDY');

-- CreateEnum
CREATE TYPE "QuestionDifficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD');

-- CreateEnum
CREATE TYPE "RevealPolicy" AS ENUM ('AFTER_SUBMIT', 'AFTER_PASS_OR_LAST_ATTEMPT', 'NEVER');

-- CreateEnum
CREATE TYPE "AttemptStatus" AS ENUM ('IN_PROGRESS', 'PENDING_REVIEW', 'GRADED');

-- CreateEnum
CREATE TYPE "AssignmentKind" AS ENUM ('GUIDED_EXERCISE', 'EXERCISE', 'LAB', 'MODULE_PROJECT', 'PATH_PROJECT');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('SUBMITTED', 'CHANGES_REQUESTED', 'ACCEPTED');

-- CreateEnum
CREATE TYPE "ReviewDecision" AS ENUM ('ACCEPTED', 'CHANGES_REQUESTED');

-- CreateEnum
CREATE TYPE "CardState" AS ENUM ('NEW', 'LEARNING', 'REVIEW', 'RELEARNING');

-- CreateTable
CREATE TABLE "questions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "course_id" UUID NOT NULL,
    "type" "QuestionType" NOT NULL,
    "difficulty" "QuestionDifficulty" NOT NULL DEFAULT 'MEDIUM',
    "prompt" VARCHAR(5000) NOT NULL,
    "explanation" VARCHAR(5000) NOT NULL DEFAULT '',
    "points" INTEGER NOT NULL DEFAULT 1,
    "spec" JSONB NOT NULL,
    "lesson_id" UUID,
    "created_by_id" UUID,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quizzes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "course_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(5000) NOT NULL DEFAULT '',
    "time_limit_minutes" INTEGER,
    "max_attempts" INTEGER,
    "shuffle_questions" BOOLEAN NOT NULL DEFAULT false,
    "shuffle_options" BOOLEAN NOT NULL DEFAULT false,
    "pass_percent" INTEGER NOT NULL DEFAULT 70,
    "reveal_policy" "RevealPolicy" NOT NULL DEFAULT 'AFTER_SUBMIT',
    "required_for_certificate" BOOLEAN NOT NULL DEFAULT false,
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quizzes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_questions" (
    "quiz_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "quiz_questions_pkey" PRIMARY KEY ("quiz_id","question_id")
);

-- CreateTable
CREATE TABLE "quiz_attempts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "quiz_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "status" "AttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "snapshot" JSONB NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadline_at" TIMESTAMPTZ(3),
    "submitted_at" TIMESTAMPTZ(3),
    "graded_at" TIMESTAMPTZ(3),
    "score" DOUBLE PRECISION,
    "max_score" DOUBLE PRECISION NOT NULL,
    "percent" DOUBLE PRECISION,
    "passed" BOOLEAN,

    CONSTRAINT "quiz_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_responses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "attempt_id" UUID NOT NULL,
    "item_key" VARCHAR(40) NOT NULL,
    "answer" JSONB,
    "auto_fraction" DOUBLE PRECISION,
    "points" DOUBLE PRECISION,
    "feedback" VARCHAR(5000),
    "graded_by_id" UUID,
    "graded_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quiz_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "course_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "instructions" VARCHAR(20000) NOT NULL,
    "kind" "AssignmentKind" NOT NULL DEFAULT 'EXERCISE',
    "allow_file" BOOLEAN NOT NULL DEFAULT true,
    "allow_link" BOOLEAN NOT NULL DEFAULT true,
    "rubric" JSONB NOT NULL,
    "pass_percent" INTEGER NOT NULL DEFAULT 50,
    "due_at" TIMESTAMPTZ(3),
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submissions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignment_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "github_url" VARCHAR(300),
    "media_id" UUID,
    "comment" VARCHAR(2000) NOT NULL DEFAULT '',
    "status" "SubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "submission_id" UUID NOT NULL,
    "reviewer_id" UUID,
    "decision" "ReviewDecision" NOT NULL,
    "scores" JSONB NOT NULL,
    "total" INTEGER NOT NULL,
    "max_total" INTEGER NOT NULL,
    "feedback" VARCHAR(10000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flashcard_decks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "course_id" UUID,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(500) NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "flashcard_decks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flashcards" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "deck_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "front" VARCHAR(2000) NOT NULL,
    "back" VARCHAR(5000) NOT NULL,
    "state" "CardState" NOT NULL DEFAULT 'NEW',
    "due" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stability" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "difficulty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "elapsed_days" INTEGER NOT NULL DEFAULT 0,
    "scheduled_days" INTEGER NOT NULL DEFAULT 0,
    "learning_steps" INTEGER NOT NULL DEFAULT 0,
    "reps" INTEGER NOT NULL DEFAULT 0,
    "lapses" INTEGER NOT NULL DEFAULT 0,
    "last_review" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "flashcards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flashcard_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "card_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "state" "CardState" NOT NULL,
    "scheduled_days" INTEGER NOT NULL,
    "stability" DOUBLE PRECISION NOT NULL,
    "difficulty" DOUBLE PRECISION NOT NULL,
    "reviewed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "flashcard_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certificate_settings" (
    "course_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "certificate_settings_pkey" PRIMARY KEY ("course_id")
);

-- CreateTable
CREATE TABLE "certificates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "public_code" VARCHAR(32) NOT NULL,
    "user_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "holder_name" VARCHAR(120) NOT NULL,
    "course_title" VARCHAR(160) NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certificate_revocations" (
    "certificate_id" UUID NOT NULL,
    "revoked_by_id" UUID,
    "reason" VARCHAR(500) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "certificate_revocations_pkey" PRIMARY KEY ("certificate_id")
);

-- CreateIndex
CREATE INDEX "questions_course_id_created_at_idx" ON "questions"("course_id", "created_at");

-- CreateIndex
CREATE INDEX "quizzes_course_id_idx" ON "quizzes"("course_id");

-- CreateIndex
CREATE INDEX "quiz_questions_question_id_idx" ON "quiz_questions"("question_id");

-- CreateIndex
CREATE INDEX "quiz_attempts_user_id_started_at_idx" ON "quiz_attempts"("user_id", "started_at" DESC);

-- CreateIndex
CREATE INDEX "quiz_attempts_quiz_id_status_idx" ON "quiz_attempts"("quiz_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_attempts_quiz_id_user_id_number_key" ON "quiz_attempts"("quiz_id", "user_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_responses_attempt_id_item_key_key" ON "quiz_responses"("attempt_id", "item_key");

-- CreateIndex
CREATE INDEX "assignments_course_id_idx" ON "assignments"("course_id");

-- CreateIndex
CREATE INDEX "submissions_assignment_id_status_idx" ON "submissions"("assignment_id", "status");

-- CreateIndex
CREATE INDEX "submissions_user_id_submitted_at_idx" ON "submissions"("user_id", "submitted_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "submissions_assignment_id_user_id_number_key" ON "submissions"("assignment_id", "user_id", "number");

-- CreateIndex
CREATE INDEX "submission_reviews_submission_id_created_at_idx" ON "submission_reviews"("submission_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "flashcard_decks_owner_id_name_key" ON "flashcard_decks"("owner_id", "name");

-- CreateIndex
CREATE INDEX "flashcards_owner_id_due_idx" ON "flashcards"("owner_id", "due");

-- CreateIndex
CREATE INDEX "flashcards_deck_id_due_idx" ON "flashcards"("deck_id", "due");

-- CreateIndex
CREATE INDEX "flashcard_reviews_user_id_reviewed_at_idx" ON "flashcard_reviews"("user_id", "reviewed_at" DESC);

-- CreateIndex
CREATE INDEX "flashcard_reviews_card_id_idx" ON "flashcard_reviews"("card_id");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_public_code_key" ON "certificates"("public_code");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_user_id_course_id_key" ON "certificates"("user_id", "course_id");

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_responses" ADD CONSTRAINT "quiz_responses_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "quiz_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_responses" ADD CONSTRAINT "quiz_responses_graded_by_id_fkey" FOREIGN KEY ("graded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_reviews" ADD CONSTRAINT "submission_reviews_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_reviews" ADD CONSTRAINT "submission_reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flashcard_decks" ADD CONSTRAINT "flashcard_decks_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flashcard_decks" ADD CONSTRAINT "flashcard_decks_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_deck_id_fkey" FOREIGN KEY ("deck_id") REFERENCES "flashcard_decks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flashcard_reviews" ADD CONSTRAINT "flashcard_reviews_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "flashcards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flashcard_reviews" ADD CONSTRAINT "flashcard_reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificate_settings" ADD CONSTRAINT "certificate_settings_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificate_settings" ADD CONSTRAINT "certificate_settings_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificate_revocations" ADD CONSTRAINT "certificate_revocations_certificate_id_fkey" FOREIGN KEY ("certificate_id") REFERENCES "certificates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificate_revocations" ADD CONSTRAINT "certificate_revocations_revoked_by_id_fkey" FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------------------------
-- Contraintes et règles manuelles (Phase 6, ADR-0012)
-- ---------------------------------------------------------------------------------------------------------------

ALTER TABLE "questions"
  ADD CONSTRAINT "questions_points_range" CHECK (points BETWEEN 1 AND 100),
  ADD CONSTRAINT "questions_prompt_not_blank" CHECK (length(btrim(prompt)) > 0),
  ADD CONSTRAINT "questions_spec_type" CHECK (spec ->> 'type' = type::text);

ALTER TABLE "quizzes"
  ADD CONSTRAINT "quizzes_title_not_blank" CHECK (length(btrim(title)) > 0),
  ADD CONSTRAINT "quizzes_time_limit_range" CHECK (time_limit_minutes IS NULL OR time_limit_minutes BETWEEN 1 AND 600),
  ADD CONSTRAINT "quizzes_max_attempts_range" CHECK (max_attempts IS NULL OR max_attempts BETWEEN 1 AND 100),
  ADD CONSTRAINT "quizzes_pass_percent_range" CHECK (pass_percent BETWEEN 0 AND 100);

ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_position_range" CHECK (position BETWEEN 0 AND 199);

ALTER TABLE "quiz_attempts"
  ADD CONSTRAINT "quiz_attempts_number_positive" CHECK (number >= 1),
  ADD CONSTRAINT "quiz_attempts_scores" CHECK (
    max_score >= 0
    AND (score IS NULL OR (score >= 0 AND score <= max_score + 0.001))
    AND (percent IS NULL OR percent BETWEEN 0 AND 100)
  ),
  ADD CONSTRAINT "quiz_attempts_status_consistency" CHECK (
    (status = 'IN_PROGRESS' AND submitted_at IS NULL AND score IS NULL AND passed IS NULL)
    OR (status = 'PENDING_REVIEW' AND submitted_at IS NOT NULL AND passed IS NULL)
    OR (status = 'GRADED' AND submitted_at IS NOT NULL AND graded_at IS NOT NULL AND score IS NOT NULL
        AND percent IS NOT NULL AND passed IS NOT NULL)
  );

-- Une seule tentative en cours par apprenant et par quiz (pas de tentatives parallèles pour contourner le temps).
CREATE UNIQUE INDEX "quiz_attempts_one_in_progress" ON "quiz_attempts" (quiz_id, user_id) WHERE status = 'IN_PROGRESS';

ALTER TABLE "quiz_responses" ADD CONSTRAINT "quiz_responses_scores" CHECK (
  (auto_fraction IS NULL OR auto_fraction BETWEEN 0 AND 1) AND (points IS NULL OR points >= 0)
);

ALTER TABLE "assignments"
  ADD CONSTRAINT "assignments_title_not_blank" CHECK (length(btrim(title)) > 0),
  ADD CONSTRAINT "assignments_some_channel" CHECK (allow_file OR allow_link),
  ADD CONSTRAINT "assignments_pass_percent_range" CHECK (pass_percent BETWEEN 0 AND 100),
  ADD CONSTRAINT "assignments_rubric_array" CHECK (jsonb_typeof(rubric) = 'array');

ALTER TABLE "submissions"
  ADD CONSTRAINT "submissions_number_positive" CHECK (number >= 1),
  ADD CONSTRAINT "submissions_has_content" CHECK (github_url IS NOT NULL OR media_id IS NOT NULL),
  ADD CONSTRAINT "submissions_github_https" CHECK (github_url IS NULL OR github_url LIKE 'https://github.com/%');

ALTER TABLE "submission_reviews"
  ADD CONSTRAINT "submission_reviews_total_range" CHECK (total >= 0 AND total <= max_total AND max_total > 0),
  ADD CONSTRAINT "submission_reviews_feedback_not_blank" CHECK (length(btrim(feedback)) > 0);

-- Historique des corrections : jamais modifié, sauf la mise à NULL du correcteur si son compte est supprimé.
CREATE TRIGGER "submission_reviews_append_only" BEFORE UPDATE ON "submission_reviews"
  FOR EACH ROW EXECUTE FUNCTION itcamp_append_only('reviewer_id');

ALTER TABLE "flashcard_decks" ADD CONSTRAINT "flashcard_decks_name_not_blank" CHECK (length(btrim(name)) > 0);

ALTER TABLE "flashcards"
  ADD CONSTRAINT "flashcards_text_not_blank" CHECK (length(btrim(front)) > 0 AND length(btrim(back)) > 0),
  ADD CONSTRAINT "flashcards_fsrs_ranges" CHECK (
    stability >= 0 AND difficulty >= 0 AND difficulty <= 10 AND reps >= 0 AND lapses >= 0
    AND elapsed_days >= 0 AND scheduled_days >= 0 AND learning_steps >= 0
  );

ALTER TABLE "flashcard_reviews" ADD CONSTRAINT "flashcard_reviews_rating_range" CHECK (rating BETWEEN 1 AND 4);

ALTER TABLE "certificates"
  ADD CONSTRAINT "certificates_public_code_format" CHECK (public_code ~ '^[A-Z2-7]{26}$'),
  ADD CONSTRAINT "certificates_holder_not_blank" CHECK (length(btrim(holder_name)) >= 2);

ALTER TABLE "certificate_revocations"
  ADD CONSTRAINT "certificate_revocations_reason_not_blank" CHECK (length(btrim(reason)) > 0);

-- Une révocation est définitive (même exception pour le compte de l'auteur de la révocation).
CREATE TRIGGER "certificate_revocations_append_only" BEFORE UPDATE ON "certificate_revocations"
  FOR EACH ROW EXECUTE FUNCTION itcamp_append_only('revoked_by_id');
