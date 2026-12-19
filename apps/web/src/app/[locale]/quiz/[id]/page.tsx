import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { QuizRunner } from '@/components/assessment/quiz-runner';
import { Alert } from '@/components/ui/form';
import { Link } from '@/i18n/navigation';
import { type LearnerQuiz, UUID } from '@/lib/assessment';
import { requireUser, resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function QuizPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const locale = await resolveLocale(params);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireUser(locale);
  const [result, t] = await Promise.all([
    serverApiJson<LearnerQuiz>(`/learning/quizzes/${id}`),
    getTranslations('Assessment'),
  ]);
  if (!result.ok) {
    if (result.status === 403) {
      return (
        <main id="main" className="mx-auto max-w-3xl space-y-4 px-4 py-12 sm:px-6">
          <h1 className="text-3xl font-bold tracking-tight">{t('quiz')}</h1>
          <Alert tone="info">{t('enrollFirst')}</Alert>
        </main>
      );
    }
    if (result.status === 404) notFound();
    throw new Error('quiz_unavailable');
  }
  const quiz = result.data;
  return (
    <main id="main" className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
      <nav aria-label={t('breadcrumb')} className="text-sm text-muted">
        <Link href={`/catalog/${quiz.course.slug}`} className="underline">
          {quiz.course.title}
        </Link>
      </nav>
      <h1 className="text-3xl font-bold tracking-tight">{quiz.title}</h1>
      <QuizRunner initial={quiz} />
    </main>
  );
}
