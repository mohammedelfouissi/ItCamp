import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { highlightSegments, type SearchHit } from '@/lib/learning';
import { resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

/**
 * Recherche globale (FR-SRCH-1) : résultats filtrés côté API selon les droits du visiteur ; les extraits sont du
 * texte brut dont les correspondances sont rendues en <mark> (aucun HTML venant du serveur).
 */
export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  await resolveLocale(params);
  const raw = (await searchParams).q;
  const q = typeof raw === 'string' ? raw.trim().slice(0, 100) : '';
  const t = await getTranslations('Learning');
  const result =
    q.length >= 2
      ? await serverApiJson<{ items: SearchHit[] }>(`/search?q=${encodeURIComponent(q)}&limit=30`)
      : null;
  if (result && !result.ok && result.status !== 429) throw new Error('search_unavailable');
  const items = result?.ok ? result.data.items : [];

  return (
    <main id="main" className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('searchTitle')}</h1>
      <form role="search" action="" method="get" className="flex flex-wrap gap-2">
        <label htmlFor="search-q" className="sr-only">
          {t('searchLabel')}
        </label>
        <input
          id="search-q"
          name="q"
          type="search"
          defaultValue={q}
          minLength={2}
          maxLength={100}
          required
          className="min-w-0 flex-1 rounded-md border border-border bg-bg px-3 py-2"
        />
        <button
          type="submit"
          className="rounded-md bg-button px-4 py-2 font-semibold text-primary-foreground hover:bg-button-hover"
        >
          {t('searchButton')}
        </button>
      </form>
      {result && !result.ok ? <p role="alert">{t('searchRateLimited')}</p> : null}
      {result?.ok ? (
        <p role="status" className="text-sm text-muted">
          {t('searchCount', { count: items.length, q })}
        </p>
      ) : null}
      <ul className="space-y-4">
        {items.map((hit) => (
          <li
            key={`${hit.course.slug}/${hit.lesson?.slug ?? ''}`}
            className="space-y-1 rounded-lg border border-border bg-surface p-4"
          >
            <p className="text-xs uppercase tracking-wide text-muted">
              {hit.kind === 'COURSE' ? t('kindCourse') : t('kindLesson')}
            </p>
            <h2 className="font-semibold">
              <Link
                href={
                  hit.lesson
                    ? `/catalog/${hit.course.slug}/${hit.lesson.slug}`
                    : `/catalog/${hit.course.slug}`
                }
                className="text-primary underline"
              >
                {hit.lesson ? hit.lesson.title : hit.course.title}
              </Link>
            </h2>
            {hit.lesson ? <p className="text-sm text-muted">{hit.course.title}</p> : null}
            {hit.snippet ? (
              <p className="text-sm">
                …
                {highlightSegments(hit.snippet).map((s, i) =>
                  s.mark ? (
                    <mark key={i} className="rounded bg-accent/30 px-0.5 text-fg">
                      {s.text}
                    </mark>
                  ) : (
                    <span key={i}>{s.text}</span>
                  ),
                )}
                …
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </main>
  );
}
