import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { CatalogAdmin } from '@/components/admin/catalog-admin';
import type { AuthoringCourseRow, Taxonomy } from '@/lib/catalog-types';
import { requireUser, resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function CatalogAdminPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await resolveLocale(params);
  const { user } = await requireUser(locale);
  if (!user.permissions.includes('category:manage')) notFound();
  const [taxonomy, paths, courses, t] = await Promise.all([
    serverApiJson<Taxonomy>('/catalog/taxonomy'),
    serverApiJson<{ items: Parameters<typeof CatalogAdmin>[0]['initialPaths'] }>('/admin/paths'),
    serverApiJson<{ items: AuthoringCourseRow[] }>('/authoring/courses?scope=all'),
    getTranslations('CatalogAdmin'),
  ]);
  if (!taxonomy.ok || !paths.ok) throw new Error('admin_unavailable');
  return (
    <main id="main" className="mx-auto max-w-6xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('pageTitle')}</h1>
      <CatalogAdmin
        initialTaxonomy={taxonomy.data}
        initialPaths={paths.data.items}
        courses={courses.ok ? courses.data.items : []}
      />
    </main>
  );
}
