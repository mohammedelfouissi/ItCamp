import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import type { PathDetail } from '@/lib/catalog-types';
import { resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export default async function PathPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  await resolveLocale(params);
  const { slug } = await params;
  if (!SLUG.test(slug)) notFound();
  const [result, t] = await Promise.all([
    serverApiJson<PathDetail>(`/catalog/paths/${slug}`),
    getTranslations('Catalog'),
  ]);
  if (!result.ok) {
    if (result.status === 404) notFound();
    throw new Error('catalog_unavailable');
  }
  const path = result.data;
  return (
    <main id="main" className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
      <nav aria-label={t('breadcrumb')} className="text-sm text-muted">
        <Link href="/paths" className="underline">
          {t('pathsTitle')}
        </Link>
      </nav>
      <h1 className="text-3xl font-bold tracking-tight">{path.title}</h1>
      {path.description ? (
        <p className="whitespace-pre-line text-muted">{path.description}</p>
      ) : null}
      <ol className="space-y-3">
        {path.courses.map((course, i) => (
          <li
            key={course.slug}
            className="flex gap-3 rounded-lg border border-border bg-surface p-4"
          >
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-button font-bold text-primary-foreground"
            >
              {i + 1}
            </span>
            <div>
              <h2 className="font-semibold">
                <Link href={`/catalog/${course.slug}`} className="text-primary underline">
                  {course.title}
                </Link>
              </h2>
              {course.subtitle ? <p className="text-sm text-muted">{course.subtitle}</p> : null}
              <p className="text-xs text-muted">{t(`levels.${course.level}`)}</p>
            </div>
          </li>
        ))}
      </ol>
    </main>
  );
}
