import { notFound } from 'next/navigation';
import { AssessmentStudio } from '@/components/studio/assessment/assessment-studio';
import { CourseEditor } from '@/components/studio/course-editor';
import type { AuthoringCourse, Taxonomy } from '@/lib/catalog-types';
import { requireUser, resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function StudioCoursePage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const locale = await resolveLocale(params);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireUser(locale);
  const [course, taxonomy] = await Promise.all([
    serverApiJson<AuthoringCourse>(`/authoring/courses/${id}`),
    serverApiJson<Taxonomy>('/catalog/taxonomy'),
  ]);
  if (!course.ok) {
    if (course.status === 404 || course.status === 403) notFound();
    throw new Error('studio_unavailable');
  }
  return (
    <main id="main" className="mx-auto max-w-5xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{course.data.title}</h1>
      <CourseEditor
        initial={course.data}
        taxonomy={taxonomy.ok ? taxonomy.data : { domains: [], categories: [], tags: [] }}
      />
      {course.data.canEdit ? (
        <AssessmentStudio
          courseId={course.data.id}
          lessons={course.data.modules.flatMap((m) =>
            m.lessons.map((l) => ({ id: l.id, title: l.title })),
          )}
        />
      ) : null}
    </main>
  );
}
