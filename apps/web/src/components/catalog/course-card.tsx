import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { CatalogCourseCard } from '@/lib/catalog-types';

export function formatDuration(
  minutes: number,
  t: (key: string, values: Record<string, number>) => string,
) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? t('hours', { h, m }) : t('minutes', { m });
}

export function CourseCard({ course }: { course: CatalogCourseCard }) {
  const t = useTranslations('Catalog');
  return (
    <article className="relative flex h-full flex-col gap-2 rounded-lg border border-border bg-surface p-4 focus-within:ring-2 focus-within:ring-ring hover:border-primary">
      {course.domain ? (
        <p className="text-xs font-medium uppercase tracking-wide text-accent-text">
          {course.domain.name}
        </p>
      ) : null}
      <h2 className="text-lg font-semibold">
        <Link
          href={`/catalog/${course.slug}`}
          className="after:absolute after:inset-0 focus:outline-none"
        >
          {course.title}
        </Link>
      </h2>
      {course.subtitle ? <p className="text-sm text-muted">{course.subtitle}</p> : null}
      <dl className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-2 text-xs text-muted">
        <div className="flex gap-1">
          <dt className="sr-only">{t('level')}</dt>
          <dd>{t(`levels.${course.level}`)}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="sr-only">{t('lessons')}</dt>
          <dd>{t('lessonCount', { count: course.lessonCount })}</dd>
        </div>
        {course.estimatedMinutes > 0 ? (
          <div className="flex gap-1">
            <dt className="sr-only">{t('duration')}</dt>
            <dd>{formatDuration(course.estimatedMinutes, t)}</dd>
          </div>
        ) : null}
        {course.author ? (
          <div className="flex gap-1">
            <dt className="sr-only">{t('author')}</dt>
            <dd>{course.author.displayName}</dd>
          </div>
        ) : null}
      </dl>
    </article>
  );
}
