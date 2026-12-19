import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { StatusBadge } from '@/components/studio/course-editor';
import { NewCourseForm } from '@/components/studio/new-course-form';
import { TableScroll } from '@/components/ui/table-scroll';
import { Link } from '@/i18n/navigation';
import type { AuthoringCourseRow } from '@/lib/catalog-types';
import { requireUser, resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

const STUDIO_PERMISSIONS = ['course:create', 'course:review', 'course:publish'];

/** Atelier : cours de l'auteur ; relecteurs et publieurs voient aussi les cours des autres. */
export default async function StudioPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const { user } = await requireUser(locale);
  if (!STUDIO_PERMISSIONS.some((p) => user.permissions.includes(p))) notFound();
  const canCreate = user.permissions.includes('course:create');
  const seeAll =
    user.permissions.includes('course:review') || user.permissions.includes('course:publish');
  const [result, t] = await Promise.all([
    serverApiJson<{ items: AuthoringCourseRow[] }>(
      `/authoring/courses?scope=${seeAll ? 'all' : 'mine'}`,
    ),
    getTranslations('Studio'),
  ]);
  if (!result.ok) throw new Error('studio_unavailable');
  const review = result.data.items.filter((c) => c.status === 'IN_REVIEW' && !c.isOwner);

  return (
    <main id="main" className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
        {user.permissions.includes('media:upload') ? (
          <Link href="/studio/media" className="text-sm text-primary underline">
            {t('mediaLibrary')}
          </Link>
        ) : null}
        {user.permissions.includes('category:manage') ? (
          <Link href="/admin/catalog" className="text-sm text-primary underline">
            {t('manageCatalog')}
          </Link>
        ) : null}
      </div>
      {canCreate ? (
        <section
          aria-labelledby="new-course"
          className="space-y-3 rounded-lg border border-border bg-surface p-6"
        >
          <h2 id="new-course" className="text-xl font-semibold">
            {t('newCourse')}
          </h2>
          <NewCourseForm />
        </section>
      ) : null}
      {seeAll && review.length > 0 ? (
        <p
          role="status"
          className="rounded-md border border-warning bg-surface p-3 text-sm text-warning-text"
        >
          {t('pendingReview', { count: review.length })}
        </p>
      ) : null}
      <section aria-labelledby="courses-title" className="space-y-3">
        <h2 id="courses-title" className="text-xl font-semibold">
          {seeAll ? t('allCourses') : t('myCourses')}
        </h2>
        {result.data.items.length === 0 ? (
          <p className="text-muted">{t('noCourses')}</p>
        ) : (
          <TableScroll
            label={seeAll ? t('allCourses') : t('myCourses')}
            className="rounded-lg border border-border"
          >
            <table className="w-full text-sm">
              <thead className="bg-surface text-start">
                <tr>
                  <th scope="col" className="px-3 py-2 text-start">
                    {t('fields.title')}
                  </th>
                  <th scope="col" className="px-3 py-2 text-start">
                    {t('statusLabel')}
                  </th>
                  <th scope="col" className="px-3 py-2 text-start">
                    {t('fields.visibility')}
                  </th>
                  <th scope="col" className="px-3 py-2 text-start">
                    {t('lessons')}
                  </th>
                  <th scope="col" className="px-3 py-2 text-start">
                    {t('owner')}
                  </th>
                  <th scope="col" className="px-3 py-2 text-start">
                    {t('updated')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.data.items.map((c) => (
                  <tr key={c.id} className="border-t border-border">
                    <td className="px-3 py-2">
                      <Link
                        href={`/studio/courses/${c.id}`}
                        className="font-medium text-primary underline"
                      >
                        {c.title}
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-3 py-2">{t(`visibility.${c.visibility}`)}</td>
                    <td className="px-3 py-2">{c.lessonCount}</td>
                    <td className="px-3 py-2">{c.isOwner ? t('me') : (c.ownerName ?? '—')}</td>
                    <td className="px-3 py-2">{new Date(c.updatedAt).toLocaleString(locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </section>
    </main>
  );
}
