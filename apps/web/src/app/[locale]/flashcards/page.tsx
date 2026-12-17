import { getTranslations } from 'next-intl/server';
import { FlashcardsApp } from '@/components/assessment/flashcards-app';
import { requireUser, resolveLocale } from '@/lib/page-helpers';

export const dynamic = 'force-dynamic';

export default async function FlashcardsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireUser(locale);
  const t = await getTranslations('Assessment');
  return (
    <main id="main" className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('flashcards')}</h1>
      <p className="text-muted">{t('flashcardsIntro')}</p>
      <FlashcardsApp />
    </main>
  );
}
