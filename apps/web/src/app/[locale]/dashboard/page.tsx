import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { Dashboard } from '@/lib/learning';
import { requireUser, resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

/** Tableau de bord apprenant « Reprendre » (FR-LRN-1) : chiffres réels issus des inscriptions de l'utilisateur. */
export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireUser(locale);
  const [result, t, tAssessment] = await Promise.all([
    serverApiJson<Dashboard>('/learning/dashboard'),
    getTranslations('Learning'),
    getTranslations('Assessment'),
  ]);
  if (!result.ok) throw new Error('dashboard_unavailable');
  const { items, stats } = result.data;
  const inProgress = items.filter((i) => i.status === 'ACTIVE');
  const done = items.filter((i) => i.status === 'COMPLETED');
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });

  const card = (item: Dashboard['items'][number]) => (
    <li key={item.course.slug} className="space-y-3 rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">
          <Link href={`/catalog/${item.course.slug}`} className="text-primary underline">
            {item.course.title}
          </Link>
        </h3>
        <span className="text-xs text-muted">
          {t('lastActivity', { date: dates.format(new Date(item.lastActivityAt)) })}
        </span>
      </div>
      <progress
        value={item.percent}
        max={100}
        className="h-2 w-full"
        aria-label={t('progressOf', { title: item.course.title })}
      />
      <p className="text-sm text-muted">
        {t('lessonsDone', { done: item.completedLessons, total: item.totalLessons })} ·{' '}
        {t('percentDone', { percent: item.percent })}
      </p>
      {item.resume ? (
        <Link
          href={`/catalog/${item.course.slug}/${item.resume.slug}`}
          className="inline-flex min-h-10 items-center rounded-md bg-button px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-button-hover"
        >
          {t('resumeLesson', { title: item.resume.title })}
        </Link>
      ) : null}
    </li>
  );

  return (
    <main id="main" className="mx-auto max-w-5xl space-y-8 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('dashboardTitle')}</h1>
      <dl className="grid gap-4 sm:grid-cols-3">
        {(
          [
            ['statActive', stats.active],
            ['statCompleted', stats.completed],
            ['statLessons', stats.completedLessons],
          ] as const
        ).map(([key, value]) => (
          <div key={key} className="rounded-lg border border-border bg-surface p-4">
            <dt className="text-sm text-muted">{t(key)}</dt>
            <dd className="text-2xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      <nav aria-label={t('shortcuts')} className="flex flex-wrap gap-3 text-sm">
        <Link href="/notes" className="text-primary underline">
          {t('myNotes')}
        </Link>
        <Link href="/favorites" className="text-primary underline">
          {t('myFavorites')}
        </Link>
        <Link href="/paths" className="text-primary underline">
          {t('browsePaths')}
        </Link>
        <Link href="/flashcards" className="text-primary underline">
          {tAssessment('flashcards')}
        </Link>
        <Link href="/certificates" className="text-primary underline">
          {tAssessment('myCertificates')}
        </Link>
      </nav>
      <section aria-labelledby="in-progress" className="space-y-3">
        <h2 id="in-progress" className="text-xl font-semibold">
          {t('inProgress')}
        </h2>
        {inProgress.length === 0 ? (
          <p className="text-muted">
            {t('noCourses')}{' '}
            <Link href="/catalog" className="text-primary underline">
              {t('browseCatalog')}
            </Link>
          </p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">{inProgress.map(card)}</ul>
        )}
      </section>
      {done.length > 0 ? (
        <section aria-labelledby="done" className="space-y-3">
          <h2 id="done" className="text-xl font-semibold">
            {t('completedCourses')}
          </h2>
          <ul className="grid gap-4 md:grid-cols-2">{done.map(card)}</ul>
        </section>
      ) : null}
    </main>
  );
}
