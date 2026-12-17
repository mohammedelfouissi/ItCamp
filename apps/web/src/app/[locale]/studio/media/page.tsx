import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { MediaLibrary } from '@/components/media/media-library';
import { Link } from '@/i18n/navigation';
import type { MediaItem } from '@/lib/media';
import { requireUser, resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

/** Médiathèque de l'atelier : téléversements, état des analyses, chapitres et sous-titres. */
export default async function MediaPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const { user } = await requireUser(locale);
  if (!user.permissions.includes('media:upload')) notFound();
  const [result, t] = await Promise.all([
    serverApiJson<{ items: MediaItem[] }>('/media'),
    getTranslations('Media'),
  ]);
  if (!result.ok) throw new Error('media_unavailable');
  return (
    <main id="main" className="mx-auto max-w-5xl space-y-8 px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
        <Link href="/studio" className="text-sm text-primary underline">
          {t('backToStudio')}
        </Link>
      </div>
      <p className="text-muted">{t('intro')}</p>
      <MediaLibrary initial={result.data.items} />
    </main>
  );
}
