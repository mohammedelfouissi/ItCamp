import { COURSE_LEVELS } from '@itcamp/content';
import { getTranslations } from 'next-intl/server';
import { CourseCard } from '@/components/catalog/course-card';
import { Link } from '@/i18n/navigation';
import type { CatalogCourseCard, Taxonomy } from '@/lib/catalog-types';
import { resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);
const PAGE_SIZE = 24;

export default async function CatalogPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: SearchParams;
}) {
  await resolveLocale(params);
  const sp = await searchParams;
  const t = await getTranslations('Catalog');
  const q = one(sp.q)?.slice(0, 100) ?? '';
  const level = COURSE_LEVELS.find((l) => l === one(sp.level));
  const domain = SLUG.test(one(sp.domain) ?? '') ? one(sp.domain) : undefined;
  const category = SLUG.test(one(sp.category) ?? '') ? one(sp.category) : undefined;
  const page = Math.max(1, Math.min(400, Number(one(sp.page)) || 1));

  const query = new URLSearchParams({
    limit: String(PAGE_SIZE),
    offset: String((page - 1) * PAGE_SIZE),
  });
  if (q) query.set('q', q);
  if (level) query.set('level', level);
  if (domain) query.set('domain', domain);
  if (category) query.set('category', category);

  const [courses, taxonomy] = await Promise.all([
    serverApiJson<{ items: CatalogCourseCard[]; total: number }>(
      `/catalog/courses?${query.toString()}`,
    ),
    serverApiJson<Taxonomy>('/catalog/taxonomy'),
  ]);
  const domains = taxonomy.ok ? taxonomy.data.domains : [];
  const categories = taxonomy.ok ? taxonomy.data.categories : [];
  const pages = courses.ok ? Math.ceil(courses.data.total / PAGE_SIZE) : 0;
  const pageHref = (n: number) => {
    const next = new URLSearchParams(query);
    next.delete('limit');
    next.delete('offset');
    next.set('page', String(n));
    return `/catalog?${next.toString()}`;
  };
  const select = 'mt-1 block w-full rounded-md border border-border bg-surface px-3 py-2 text-sm';

  return (
    <main id="main" className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted">{t('intro')}</p>
      </div>

      <form
        role="search"
        aria-label={t('filters')}
        className="grid gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <label className="text-sm font-medium lg:col-span-2">
          {t('search')}
          <input type="search" name="q" defaultValue={q} maxLength={100} className={select} />
        </label>
        <label className="text-sm font-medium">
          {t('level')}
          <select name="level" defaultValue={level ?? ''} className={select}>
            <option value="">{t('any')}</option>
            {COURSE_LEVELS.map((l) => (
              <option key={l} value={l}>
                {t(`levels.${l}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          {t('domain')}
          <select name="domain" defaultValue={domain ?? ''} className={select}>
            <option value="">{t('any')}</option>
            {domains.map((d) => (
              <option key={d.id} value={d.slug}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          {t('category')}
          <select name="category" defaultValue={category ?? ''} className={select}>
            <option value="">{t('any')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-5">
          <button
            type="submit"
            className="rounded-md bg-button px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-button-hover"
          >
            {t('apply')}
          </button>
          <Link
            href="/catalog"
            className="rounded-md border border-border px-4 py-2 text-sm hover:bg-border"
          >
            {t('reset')}
          </Link>
          <Link href="/paths" className="ms-auto self-center text-sm text-primary underline">
            {t('seePaths')}
          </Link>
        </div>
      </form>

      {!courses.ok ? (
        <p role="alert" className="rounded-md border border-error p-3 text-error-text">
          {t('unavailable')}
        </p>
      ) : courses.data.items.length === 0 ? (
        <p role="status" className="text-muted">
          {t('empty')}
        </p>
      ) : (
        <>
          <p role="status" className="text-sm text-muted">
            {t('count', { count: courses.data.total })}
          </p>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {courses.data.items.map((course) => (
              <li key={course.slug}>
                <CourseCard course={course} />
              </li>
            ))}
          </ul>
          {pages > 1 ? (
            <nav aria-label={t('pagination')} className="flex items-center justify-center gap-3">
              {page > 1 ? (
                <Link
                  href={pageHref(page - 1)}
                  className="rounded-md border border-border px-3 py-1.5 text-sm"
                >
                  {t('previous')}
                </Link>
              ) : null}
              <span className="text-sm text-muted">{t('page', { page, pages })}</span>
              {page < pages ? (
                <Link
                  href={pageHref(page + 1)}
                  className="rounded-md border border-border px-3 py-1.5 text-sm"
                >
                  {t('next')}
                </Link>
              ) : null}
            </nav>
          ) : null}
        </>
      )}
    </main>
  );
}
