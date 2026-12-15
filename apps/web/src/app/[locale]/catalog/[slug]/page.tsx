import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { formatDuration } from '@/components/catalog/course-card';
import { InlineText } from '@/components/content/inline-text';
import { Link } from '@/i18n/navigation';
import type { CatalogCourse } from '@/lib/catalog-types';
import { resolveLocale } from '@/lib/page-helpers';
import { getSession, serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export default async function CoursePage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  await resolveLocale(params);
  const { slug } = await params;
  if (!SLUG.test(slug)) notFound();
  const [result, session, t] = await Promise.all([
    serverApiJson<CatalogCourse>(`/catalog/courses/${slug}`),
    getSession(),
    getTranslations('Catalog'),
  ]);
  if (!result.ok) {
    if (result.status === 404) notFound();
    throw new Error('catalog_unavailable');
  }
  const { course, modules } = result.data;
  const firstLesson = modules.flatMap((m) => m.lessons)[0];
  const signedIn = session.status === 'authenticated';

  return (
    <main id="main" className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6">
      <nav aria-label={t('breadcrumb')} className="text-sm text-muted">
        <Link href="/catalog" className="underline">
          {t('title')}
        </Link>
      </nav>
      <header className="space-y-3">
        {course.domain ? (
          <p className="text-sm font-medium uppercase tracking-wide text-accent-text">
            {course.domain.name}
          </p>
        ) : null}
        <h1 className="text-3xl font-bold tracking-tight">{course.title}</h1>
        {course.subtitle ? <p className="text-lg text-muted">{course.subtitle}</p> : null}
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
          <div className="flex gap-1">
            <dt>{t('level')} :</dt>
            <dd>{t(`levels.${course.level}`)}</dd>
          </div>
          {course.estimatedMinutes > 0 ? (
            <div className="flex gap-1">
              <dt>{t('duration')} :</dt>
              <dd>{formatDuration(course.estimatedMinutes, t)}</dd>
            </div>
          ) : null}
          {course.author ? (
            <div className="flex gap-1">
              <dt>{t('author')} :</dt>
              <dd>{course.author.displayName}</dd>
            </div>
          ) : null}
        </dl>
        {course.tags.length > 0 ? (
          <ul aria-label={t('tags')} className="flex flex-wrap gap-2">
            {course.tags.map((tag) => (
              <li key={tag.slug} className="rounded-full border border-border px-2 py-0.5 text-xs">
                {tag.name}
              </li>
            ))}
          </ul>
        ) : null}
        {firstLesson ? (
          <Link
            href={signedIn ? `/catalog/${course.slug}/${firstLesson.slug}` : '/login'}
            className="inline-block rounded-md bg-button px-4 py-2 font-semibold text-primary-foreground hover:bg-button-hover"
          >
            {signedIn ? t('start') : t('loginToStart')}
          </Link>
        ) : null}
      </header>

      {course.description ? (
        <section aria-labelledby="about" className="space-y-2">
          <h2 id="about" className="text-xl font-semibold">
            {t('about')}
          </h2>
          {course.description.split(/\n{2,}/).map((p, i) => (
            <p key={i} className="whitespace-pre-line">
              <InlineText text={p} />
            </p>
          ))}
        </section>
      ) : null}

      <div className="grid gap-6 md:grid-cols-2">
        {course.objectives.length > 0 ? (
          <section aria-labelledby="objectives" className="space-y-2">
            <h2 id="objectives" className="text-xl font-semibold">
              {t('objectives')}
            </h2>
            <ul className="list-disc space-y-1 ps-6">
              {course.objectives.map((o, i) => (
                <li key={i}>{o}</li>
              ))}
            </ul>
          </section>
        ) : null}
        {course.prerequisites.length > 0 ? (
          <section aria-labelledby="prerequisites" className="space-y-2">
            <h2 id="prerequisites" className="text-xl font-semibold">
              {t('prerequisites')}
            </h2>
            <ul className="list-disc space-y-1 ps-6">
              {course.prerequisites.map((o, i) => (
                <li key={i}>{o}</li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      <section aria-labelledby="outline" className="space-y-4">
        <h2 id="outline" className="text-xl font-semibold">
          {t('outline')}
        </h2>
        <ol className="space-y-4">
          {modules.map((mod, index) => (
            <li key={mod.id} className="rounded-lg border border-border bg-surface p-4">
              <h3 className="font-semibold">
                {t('moduleN', { n: index + 1 })} — {mod.title}
              </h3>
              {mod.summary ? <p className="text-sm text-muted">{mod.summary}</p> : null}
              <ol className="mt-2 space-y-1">
                {mod.lessons.map((lesson) => (
                  <li key={lesson.slug} className="flex justify-between gap-4 text-sm">
                    {signedIn ? (
                      <Link
                        href={`/catalog/${course.slug}/${lesson.slug}`}
                        className="text-primary underline"
                      >
                        {lesson.title}
                      </Link>
                    ) : (
                      <span>{lesson.title}</span>
                    )}
                    {lesson.estimatedMinutes > 0 ? (
                      <span className="shrink-0 text-muted">
                        {t('minutes', { m: lesson.estimatedMinutes })}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
