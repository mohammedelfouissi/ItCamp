import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { LessonEditor } from '@/components/studio/lesson-editor';
import type { AuthoringLesson } from '@/lib/catalog-types';
import { requireUser, resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function StudioLessonPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const locale = await resolveLocale(params);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireUser(locale);
  const [lesson, t] = await Promise.all([
    serverApiJson<AuthoringLesson>(`/authoring/lessons/${id}`),
    getTranslations('Studio'),
  ]);
  if (!lesson.ok) {
    if (lesson.status === 404 || lesson.status === 403) notFound();
    throw new Error('studio_unavailable');
  }
  return (
    <main id="main" className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="sr-only">{t('lessonEditor')}</h1>
      <LessonEditor initial={lesson.data} />
    </main>
  );
}
