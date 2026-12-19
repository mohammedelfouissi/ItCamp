import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AssistantApp } from '@/components/ai/assistant-app';
import type { Dashboard } from '@/lib/learning';
import { requireUser, resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function AssistantPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const { user } = await requireUser(locale);
  if (!user.permissions.includes('ai:use')) notFound();
  const [t, dashboard] = await Promise.all([
    getTranslations('Ai'),
    serverApiJson<Dashboard>('/learning/dashboard'),
  ]);
  const courses = dashboard.ok
    ? dashboard.data.items.map(({ course }) => ({ slug: course.slug, title: course.title }))
    : [];
  return (
    <main id="main" className="mx-auto max-w-6xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
      <p className="text-muted">{t('intro')}</p>
      <AssistantApp courses={courses} />
    </main>
  );
}
