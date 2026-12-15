import { getTranslations } from 'next-intl/server';
import { NotesLibrary } from '@/components/learning/notes-library';
import { requireUser, resolveLocale } from '@/lib/page-helpers';

export const dynamic = 'force-dynamic';

export default async function NotesPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireUser(locale);
  const t = await getTranslations('Learning');
  return (
    <main id="main" className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('myNotes')}</h1>
      <p className="text-muted">{t('notesPrivate')}</p>
      <NotesLibrary />
    </main>
  );
}
