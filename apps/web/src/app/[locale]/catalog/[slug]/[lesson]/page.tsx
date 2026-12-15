import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { BlockRenderer } from '@/components/content/block-renderer';
import { Link } from '@/i18n/navigation';
import type { CatalogLesson } from '@/lib/catalog-types';
import { requireUser, resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Lecture d'une leçon publiée : compte connecté requis, contenu servi depuis l'instantané publié. */
export default async function LessonPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string; lesson: string }>;
}) {
  const locale = await resolveLocale(params);
  const { slug, lesson } = await params;
  if (!SLUG.test(slug) || !SLUG.test(lesson)) notFound();
  await requireUser(locale);
  const [result, t] = await Promise.all([
    serverApiJson<CatalogLesson>(`/catalog/courses/${slug}/lessons/${lesson}`),
    getTranslations('Catalog'),
  ]);
  if (!result.ok) {
    if (result.status === 404 || result.status === 403) notFound();
    throw new Error('catalog_unavailable');
  }
  const data = result.data;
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
      <header className="space-y-1">
        <p className="text-sm text-muted">{data.moduleTitle}</p>
        <h1 className="text-3xl font-bold tracking-tight">{data.title}</h1>
      </header>
      <article>
        <BlockRenderer blocks={data.content} />
      </article>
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
