import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { inlineToPlain } from '@itcamp/content';
import { LessonAssistant } from '@/components/ai/lesson-assistant';
import { BlockRenderer } from '@/components/content/block-renderer';
import { BookmarkButton } from '@/components/learning/bookmark-button';
import { LessonTracker } from '@/components/learning/lesson-tracker';
import { NotesPanel } from '@/components/learning/notes-panel';
import { Link } from '@/i18n/navigation';
import type { CatalogLesson } from '@/lib/catalog-types';
import type { CourseProgress } from '@/lib/learning';
import { requireUser, resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Lecture d'une leçon publiée : compte connecté requis, contenu servi depuis l'instantané publié. Pour un inscrit :
 * suivi de progression, reprise vidéo, notes privées ; pour un cours fermé non accessible : message explicite.
 */
export default async function LessonPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string; lesson: string }>;
}) {
  const locale = await resolveLocale(params);
  const { slug, lesson } = await params;
  if (!SLUG.test(slug) || !SLUG.test(lesson)) notFound();
  await requireUser(locale);
  const [result, t, tLearning] = await Promise.all([
    serverApiJson<CatalogLesson>(`/catalog/courses/${slug}/lessons/${lesson}`),
    getTranslations('Catalog'),
    getTranslations('Learning'),
  ]);
  if (!result.ok) {
    if (result.status === 403) {
      return (
        <main id="main" className="mx-auto max-w-3xl space-y-4 px-4 py-12 sm:px-6">
          <h1 className="text-2xl font-bold">{tLearning('restrictedTitle')}</h1>
          <p>{tLearning('invitationOnly')}</p>
          <Link href={`/catalog/${slug}`} className="text-primary underline">
            {tLearning('backToCourse')}
          </Link>
        </main>
      );
    }
    if (result.status === 404) notFound();
    throw new Error('catalog_unavailable');
  }
  const data = result.data;
  const progress = data.enrolled
    ? await serverApiJson<CourseProgress>(`/learning/courses/${slug}/progress`)
    : null;
  const entry = progress?.ok ? (progress.data.lessons[data.slug] ?? null) : null;
  const sections = data.content.flatMap((b) =>
    b.type === 'heading' ? [{ id: b.id, title: inlineToPlain(b.text) }] : [],
  );
  return (
    <main id="main" className="mx-auto max-w-3xl space-y-8 px-4 py-12 sm:px-6">
      <nav aria-label={t('breadcrumb')} className="text-sm text-muted">
        <ol className="flex flex-wrap gap-2">
          <li>
            <Link href="/catalog" className="underline">
              {t('title')}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href={`/catalog/${data.course.slug}`} className="underline">
              {data.course.title}
            </Link>
          </li>
        </ol>
      </nav>
      <header className="space-y-2">
        <p className="text-sm text-muted">{data.moduleTitle}</p>
        <h1 className="text-3xl font-bold tracking-tight">{data.title}</h1>
        <BookmarkButton courseSlug={data.course.slug} lessonSlug={data.slug} />
      </header>
      <LessonTracker
        courseSlug={data.course.slug}
        lessonSlug={data.slug}
        enrolled={data.enrolled}
        initial={entry}
        footer={
          <>
            {data.enrolled ? null : (
              <p className="rounded-md border border-border bg-surface p-3 text-sm">
                {tLearning('enrollToTrack')}{' '}
                <Link href={`/catalog/${data.course.slug}`} className="text-primary underline">
                  {tLearning('backToCourse')}
                </Link>
              </p>
            )}
            <LessonAssistant courseSlug={data.course.slug} lessonSlug={data.slug} />
            <NotesPanel courseSlug={data.course.slug} lessonSlug={data.slug} sections={sections} />
          </>
        }
      >
        <article>
          <BlockRenderer blocks={data.content} />
        </article>
      </LessonTracker>
      <nav
        aria-label={t('lessonNav')}
        className="flex justify-between gap-4 border-t border-border pt-6"
      >
        {data.previous ? (
          <Link
            href={`/catalog/${data.course.slug}/${data.previous.slug}`}
            className="text-primary underline"
            rel="prev"
          >
            ← {data.previous.title}
          </Link>
        ) : (
          <span />
        )}
        {data.next ? (
          <Link
            href={`/catalog/${data.course.slug}/${data.next.slug}`}
            className="text-primary underline"
            rel="next"
          >
            {data.next.title} →
          </Link>
        ) : null}
      </nav>
    </main>
  );
}
