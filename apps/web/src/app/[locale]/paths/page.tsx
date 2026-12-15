import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { PathSummary } from '@/lib/catalog-types';
import { resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function PathsPage({ params }: { params: Promise<{ locale: string }> }) {
  await resolveLocale(params);
  const [result, t] = await Promise.all([
    serverApiJson<{ items: PathSummary[] }>('/catalog/paths'),
    getTranslations('Catalog'),
  ]);
  return (
    <main id="main" className="mx-auto max-w-5xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('pathsTitle')}</h1>
      {!result.ok ? (
        <p role="alert" className="text-error-text">
          {t('unavailable')}
        </p>
      ) : result.data.items.length === 0 ? (
        <p className="text-muted">{t('noPaths')}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {result.data.items.map((p) => (
            <li key={p.slug} className="rounded-lg border border-border bg-surface p-4">
              <h2 className="text-lg font-semibold">
                <Link href={`/paths/${p.slug}`} className="text-primary underline">
                  {p.title}
                </Link>
              </h2>
              {p.description ? <p className="mt-1 text-sm text-muted">{p.description}</p> : null}
              <p className="mt-2 text-xs text-muted">
                {t('courseCount', { count: p.courseCount })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
