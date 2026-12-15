import { getTranslations } from 'next-intl/server';
import { FavoritesBoard } from '@/components/learning/favorites-board';
import { requireUser, resolveLocale } from '@/lib/page-helpers';

export const dynamic = 'force-dynamic';

export default async function FavoritesPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireUser(locale);
  const t = await getTranslations('Learning');
  return (
    <main id="main" className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('myFavorites')}</h1>
      <FavoritesBoard />
    </main>
  );
}
