'use client';

import {
  COURSE_LEVELS,
  COURSE_VISIBILITIES,
  EDITABLE_STATUSES,
  type CourseStatus,
} from '@itcamp/content';
import { useTranslations } from 'next-intl';
import { CourseAccess } from './course-access';
import { type FormEvent, useState } from 'react';
import { Alert, Button, Field, useErrorMessage } from '@/components/ui/form';
import { Link } from '@/i18n/navigation';
import type { AuthoringCourse, Taxonomy } from '@/lib/catalog-types';
import { apiRequest, formText } from '@/lib/client-api';

const INPUT = 'mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2 text-sm';
const lines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

export function StatusBadge({ status }: { status: CourseStatus }) {
  const t = useTranslations('Studio');
  const tone =
    status === 'PUBLISHED'
      ? 'border-success text-success-text'
      : status === 'ARCHIVED'
        ? 'border-border text-muted'
        : status === 'DRAFT'
          ? 'border-border'
          : 'border-warning text-warning-text';
  return (
    <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${tone}`}>
      {t(`status.${status}`)}
    </span>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="space-y-4 rounded-lg border border-border bg-surface p-6"
    >
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function CourseEditor({
  initial,
  taxonomy,
}: {
  initial: AuthoringCourse;
  taxonomy: Taxonomy;
}) {
  const t = useTranslations('Studio');
  const tCatalog = useTranslations('Catalog');
  const errorMessage = useErrorMessage();
  const [course, setCourse] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragLesson, setDragLesson] = useState<{ moduleId: string; lessonId: string } | null>(null);
  const editable = course.canEdit && EDITABLE_STATUSES.includes(course.status);

  const reload = async () => {
    const res = await apiRequest<AuthoringCourse>('GET', `/authoring/courses/${course.id}`);
    if (res.ok) setCourse(res.data);
    else setError(errorMessage(res.error));
  };

  /** Exécute une action, affiche l'erreur éventuelle, puis recharge l'état réel depuis l'API. */
  const run = async (
    action: () => Promise<{ ok: boolean; error?: Parameters<typeof errorMessage>[0] }>,
    success?: string,
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await action();
    if (!res.ok && res.error) setError(errorMessage(res.error));
    else if (success) setNotice(success);
    await reload();
    setBusy(false);
  };

  const onMetadata = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const domainId = formText(data, 'domainId');
    void run(
      () =>
        apiRequest('PATCH', `/authoring/courses/${course.id}`, {
          expectedVersion: course.version,
          title: formText(data, 'title'),
          slug: formText(data, 'slug'),
          subtitle: formText(data, 'subtitle'),
          description: formText(data, 'description'),
          level: formText(data, 'level'),
          language: formText(data, 'language'),
          visibility: formText(data, 'visibility'),
          estimatedMinutes: Number(formText(data, 'estimatedMinutes')) || 0,
          objectives: lines(formText(data, 'objectives')),
          prerequisites: lines(formText(data, 'prerequisites')),
          domainId: domainId === '' ? null : domainId,
          categoryIds: data.getAll('categoryIds').map(String),
          tagIds: data.getAll('tagIds').map(String),
        }),
      t('savedNotice'),
    );
  };

  const onTransition = (to: CourseStatus, form: HTMLFormElement) => {
    const data = new FormData(form);
    const publishAt = formText(data, 'publishAt');
    void run(
      () =>
        apiRequest('POST', `/authoring/courses/${course.id}/transitions`, {
          to,
          comment: formText(data, 'comment') || undefined,
          ...(to === 'SCHEDULED' && publishAt
            ? { publishAt: new Date(publishAt).toISOString() }
            : {}),
        }),
      t('transitionDone', { status: t(`status.${to}`) }),
    );
  };

  const structure = (modules: { id: string; lessonIds: string[] }[]) =>
    run(() =>
      apiRequest('PUT', `/authoring/courses/${course.id}/structure`, {
        expectedVersion: course.version,
        modules,
      }),
    );
  const currentStructure = () =>
    course.modules.map((m) => ({ id: m.id, lessonIds: m.lessons.map((l) => l.id) }));

  const moveModule = (index: number, delta: number) => {
    const s = currentStructure();
    const target = index + delta;
    if (target < 0 || target >= s.length) return;
    [s[index], s[target]] = [s[target]!, s[index]!];
    void structure(s);
  };

  const moveLesson = (lessonId: string, toModuleId: string, toIndex: number) => {
    const s = currentStructure();
    for (const m of s) m.lessonIds = m.lessonIds.filter((id) => id !== lessonId);
    const dest = s.find((m) => m.id === toModuleId);
    if (!dest) return;
    dest.lessonIds.splice(Math.max(0, Math.min(toIndex, dest.lessonIds.length)), 0, lessonId);
    void structure(s);
  };

  const confirmDelete = (message: string) => window.confirm(message);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={course.status} />
        <span className="text-sm text-muted">
          {t(`visibility.${course.visibility}`)} · v{course.version}
          {course.ownerName ? ` · ${course.ownerName}` : ''}
        </span>
        {course.publications.length > 0 && !course.withdrawnAt ? (
          <Link href={`/catalog/${course.slug}`} className="text-sm text-primary underline">
            {t('viewPublished')}
          </Link>
        ) : null}
        <a
          href={`/api/v1/authoring/courses/${course.id}/export?format=json`}
          className="text-sm text-primary underline"
        >
          {t('exportJson')}
        </a>
        <a
          href={`/api/v1/authoring/courses/${course.id}/export?format=markdown`}
          className="text-sm text-primary underline"
        >
          {t('exportMarkdown')}
        </a>
      </div>
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {!editable && course.canEdit ? <Alert tone="info">{t('lockedHint')}</Alert> : null}

      <Section id="workflow-title" title={t('workflow')}>
        {course.transitions.length === 0 ? (
          <p className="text-sm text-muted">{t('noTransition')}</p>
        ) : (
          <form method="post" className="space-y-3" onSubmit={(e) => e.preventDefault()}>
            <label className="block text-sm font-medium">
              {t('comment')}
              <textarea name="comment" rows={2} maxLength={2000} className={INPUT} />
            </label>
            {course.transitions.includes('SCHEDULED') ? (
              <label className="block text-sm font-medium">
                {t('publishAt')}
                <input type="datetime-local" name="publishAt" className={INPUT} />
              </label>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {course.transitions.map((to) => (
                <Button
                  key={to}
                  type="button"
                  busy={busy}
                  variant={to === 'ARCHIVED' ? 'danger' : to === 'DRAFT' ? 'secondary' : 'primary'}
                  onClick={(e) => onTransition(to, e.currentTarget.form!)}
                >
                  {t(`action.${to}`)}
                </Button>
              ))}
            </div>
          </form>
        )}
        {course.history.length > 0 ? (
          <details>
            <summary className="cursor-pointer text-sm font-semibold">{t('historyTitle')}</summary>
            <ol className="mt-2 space-y-1 text-sm">
              {course.history.map((h, i) => (
                <li key={i}>
                  {new Date(h.at).toLocaleString()} · {t(`status.${h.from}`)} →{' '}
                  {t(`status.${h.to}`)}
                  {h.actorName ? ` · ${h.actorName}` : ''}
                  {h.comment ? <span className="block text-muted">« {h.comment} »</span> : null}
                </li>
              ))}
            </ol>
          </details>
        ) : null}
      </Section>

      <Section id="structure-title" title={t('structure')}>
        <ol className="space-y-4">
          {course.modules.map((mod, mIndex) => (
            <li key={mod.id} className="space-y-3 rounded-md border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {tCatalog('moduleN', { n: mIndex + 1 })} — {mod.title}
                </h3>
                {editable ? (
                  <div className="flex flex-wrap gap-1 text-xs">
                    <button
                      type="button"
                      className="rounded border border-border px-2 py-1 disabled:opacity-50"
                      disabled={busy || mIndex === 0}
                      onClick={() => moveModule(mIndex, -1)}
                    >
                      {t('moveUp')}
                    </button>
                    <button
                      type="button"
                      className="rounded border border-border px-2 py-1 disabled:opacity-50"
                      disabled={busy || mIndex === course.modules.length - 1}
                      onClick={() => moveModule(mIndex, 1)}
                    >
                      {t('moveDown')}
                    </button>
                    <button
                      type="button"
                      className="rounded border border-border px-2 py-1"
                      onClick={() => {
                        const title = window.prompt(t('renameModule'), mod.title)?.trim();
                        if (title)
                          void run(() =>
                            apiRequest('PATCH', `/authoring/modules/${mod.id}`, { title }),
                          );
                      }}
                    >
                      {t('rename')}
                    </button>
                    <button
                      type="button"
                      className="rounded border border-error px-2 py-1 text-error-text"
                      onClick={() => {
                        if (
                          confirmDelete(
                            t('confirmDeleteModule', {
                              title: mod.title,
                              count: mod.lessons.length,
                            }),
                          )
                        )
                          void run(() => apiRequest('DELETE', `/authoring/modules/${mod.id}`));
                      }}
                    >
                      {t('delete')}
                    </button>
                  </div>
                ) : null}
              </div>
              <ol
                className="space-y-2"
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragLesson && editable)
                    moveLesson(dragLesson.lessonId, mod.id, mod.lessons.length);
                  setDragLesson(null);
                }}
              >
                {mod.lessons.map((lesson, lIndex) => (
                  <li
                    key={lesson.id}
                    draggable={editable}
                    onDragStart={() => setDragLesson({ moduleId: mod.id, lessonId: lesson.id })}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.stopPropagation();
                      if (dragLesson && editable) moveLesson(dragLesson.lessonId, mod.id, lIndex);
                      setDragLesson(null);
                    }}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-bg px-3 py-2 text-sm"
                  >
                    <span>
                      {editable ? (
                        <span aria-hidden="true" className="me-2 cursor-grab text-muted">
                          ⠿
                        </span>
                      ) : null}
                      <Link
                        href={`/studio/lessons/${lesson.id}`}
                        className="text-primary underline"
                      >
                        {lesson.title}
                      </Link>
                    </span>
                    {editable ? (
                      <span className="flex flex-wrap items-center gap-1 text-xs">
                        <button
                          type="button"
                          className="rounded border border-border px-2 py-1 disabled:opacity-50"
                          disabled={busy || lIndex === 0}
                          onClick={() => moveLesson(lesson.id, mod.id, lIndex - 1)}
                        >
                          {t('moveUp')}
                        </button>
                        <button
                          type="button"
                          className="rounded border border-border px-2 py-1 disabled:opacity-50"
                          disabled={busy || lIndex === mod.lessons.length - 1}
                          onClick={() => moveLesson(lesson.id, mod.id, lIndex + 1)}
                        >
                          {t('moveDown')}
                        </button>
                        {course.modules.length > 1 ? (
                          <select
                            aria-label={t('moveToModule', { title: lesson.title })}
                            value=""
                            onChange={(e) =>
                              e.target.value &&
                              moveLesson(lesson.id, e.target.value, Number.MAX_SAFE_INTEGER)
                            }
                            className="rounded border border-border bg-bg px-1 py-1"
                          >
                            <option value="">{t('moveTo')}</option>
                            {course.modules
                              .filter((m) => m.id !== mod.id)
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.title}
                                </option>
                              ))}
                          </select>
                        ) : null}
                        <button
                          type="button"
                          className="rounded border border-error px-2 py-1 text-error-text"
                          onClick={() => {
                            if (confirmDelete(t('confirmDeleteLesson', { title: lesson.title })))
                              void run(() =>
                                apiRequest('DELETE', `/authoring/lessons/${lesson.id}`),
                              );
                          }}
                        >
                          {t('delete')}
                        </button>
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
              {editable ? (
                <form
                  method="post"
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const title = formText(new FormData(form), 'title').trim();
                    if (title)
                      void run(() =>
                        apiRequest('POST', `/authoring/modules/${mod.id}/lessons`, { title }),
                      ).then(() => form.reset());
                  }}
                >
                  <label className="text-sm">
                    {t('newLesson')}
                    <input name="title" required maxLength={160} className={INPUT} />
                  </label>
                  <Button type="submit" variant="secondary" busy={busy}>
                    {t('addLesson')}
                  </Button>
                </form>
              ) : null}
            </li>
          ))}
        </ol>
        {editable ? (
          <form
            method="post"
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const title = formText(new FormData(form), 'title').trim();
              if (title)
                void run(() =>
                  apiRequest('POST', `/authoring/courses/${course.id}/modules`, { title }),
                ).then(() => form.reset());
            }}
          >
            <label className="text-sm">
              {t('newModule')}
              <input name="title" required maxLength={160} className={INPUT} />
            </label>
            <Button type="submit" busy={busy}>
              {t('addModule')}
            </Button>
          </form>
        ) : null}
      </Section>

      <Section id="metadata-title" title={t('metadata')}>
        <form
          method="post"
          className="grid gap-4 md:grid-cols-2"
          onSubmit={onMetadata}
          key={course.version}
        >
          <fieldset disabled={!editable || busy} className="contents">
            <Field
              label={t('fields.title')}
              name="title"
              defaultValue={course.title}
              required
              minLength={3}
              maxLength={160}
            />
            <Field
              label={t('fields.slug')}
              name="slug"
              defaultValue={course.slug}
              required
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              maxLength={80}
              dir="ltr"
              hint={course.publications.length > 0 ? t('slugLocked') : undefined}
              readOnly={course.publications.length > 0}
            />
            <Field
              label={t('fields.subtitle')}
              name="subtitle"
              defaultValue={course.subtitle ?? ''}
              maxLength={255}
              className="md:col-span-2"
            />
            <label className="text-sm font-medium md:col-span-2">
              {t('fields.description')}
              <textarea
                name="description"
                rows={5}
                maxLength={10000}
                defaultValue={course.description}
                className={INPUT}
              />
            </label>
            <label className="text-sm font-medium">
              {tCatalog('level')}
              <select name="level" defaultValue={course.level} className={INPUT}>
                {COURSE_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {tCatalog(`levels.${l}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              {t('fields.visibility')}
              <select name="visibility" defaultValue={course.visibility} className={INPUT}>
                {COURSE_VISIBILITIES.map((v) => (
                  <option key={v} value={v}>
                    {t(`visibility.${v}`)}
                  </option>
                ))}
              </select>
            </label>
            <Field
              label={t('fields.language')}
              name="language"
              defaultValue={course.language}
              pattern="[a-z]{2}(-[A-Z]{2})?"
              dir="ltr"
              required
            />
            <Field
              label={t('fields.estimatedMinutes')}
              name="estimatedMinutes"
              type="number"
              min={0}
              max={100000}
              defaultValue={course.estimatedMinutes}
            />
            <label className="text-sm font-medium">
              {t('fields.objectives')}
              <textarea
                name="objectives"
                rows={4}
                defaultValue={course.objectives.join('\n')}
                aria-describedby="lines-hint"
                className={INPUT}
              />
            </label>
            <label className="text-sm font-medium">
              {t('fields.prerequisites')}
              <textarea
                name="prerequisites"
                rows={4}
                defaultValue={course.prerequisites.join('\n')}
                aria-describedby="lines-hint"
                className={INPUT}
              />
            </label>
            <p id="lines-hint" className="text-xs text-muted md:col-span-2">
              {t('listHint')}
            </p>
            <label className="text-sm font-medium">
              {tCatalog('domain')}
              <select name="domainId" defaultValue={course.domainId ?? ''} className={INPUT}>
                <option value="">—</option>
                {taxonomy.domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="text-sm">
              <legend className="font-medium">{tCatalog('category')}</legend>
              {taxonomy.categories.length === 0 ? (
                <p className="text-muted">{t('noTaxonomy')}</p>
              ) : null}
              {taxonomy.categories.map((c) => (
                <label key={c.id} className="me-4 inline-flex min-h-8 items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-6"
                    name="categoryIds"
                    value={c.id}
                    defaultChecked={course.categoryIds.includes(c.id)}
                  />
                  {c.name}
                </label>
              ))}
            </fieldset>
            <fieldset className="text-sm md:col-span-2">
              <legend className="font-medium">{tCatalog('tags')}</legend>
              {taxonomy.tags.length === 0 ? <p className="text-muted">{t('noTaxonomy')}</p> : null}
              {taxonomy.tags.map((tag) => (
                <label key={tag.id} className="me-4 inline-flex min-h-8 items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-6"
                    name="tagIds"
                    value={tag.id}
                    defaultChecked={course.tagIds.includes(tag.id)}
                  />
                  {tag.name}
                </label>
              ))}
            </fieldset>
            <div className="md:col-span-2">
              <Button type="submit" busy={busy}>
                {t('saveMetadata')}
              </Button>
            </div>
          </fieldset>
        </form>
      </Section>
      {course.canEdit && (course.visibility === 'RESTRICTED' || course.visibility === 'PRIVATE') ? (
        <CourseAccess courseId={course.id} />
      ) : null}
    </div>
  );
}
