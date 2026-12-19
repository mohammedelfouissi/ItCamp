'use client';

import { slugify } from '@itcamp/content';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Alert, Button, Field, useErrorMessage } from '@/components/ui/form';
import type { AuthoringCourseRow, Taxonomy } from '@/lib/catalog-types';
import { apiRequest, formText, type ApiResult } from '@/lib/client-api';
import { RoadmapEditor, type RoadmapData } from './roadmap-editor';

interface PathRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  domainId: string | null;
  isPublished: boolean;
  courseIds: string[];
  roadmap: RoadmapData;
}

type Kind = 'domains' | 'categories' | 'tags';

function useRunner(onDone: () => Promise<void>) {
  const errorMessage = useErrorMessage();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<ApiResult<unknown>>) => {
    setBusy(true);
    setError(null);
    const res = await action();
    if (!res.ok) setError(errorMessage(res.error));
    await onDone();
    setBusy(false);
    return res.ok;
  };
  return { error, busy, run };
}

export function CatalogAdmin({
  initialTaxonomy,
  initialPaths,
  courses,
}: {
  initialTaxonomy: Taxonomy;
  initialPaths: PathRow[];
  courses: AuthoringCourseRow[];
}) {
  const t = useTranslations('CatalogAdmin');
  const [taxonomy, setTaxonomy] = useState(initialTaxonomy);
  const [paths, setPaths] = useState(initialPaths);
  const reload = async () => {
    const [tax, p] = await Promise.all([
      apiRequest<Taxonomy>('GET', '/catalog/taxonomy'),
      apiRequest<{ items: PathRow[] }>('GET', '/admin/paths'),
    ]);
    if (tax.ok) setTaxonomy(tax.data);
    if (p.ok) setPaths(p.data.items);
  };
  const { error, busy, run } = useRunner(reload);

  const create = (kind: Kind) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const name = formText(data, 'name').trim();
    const body: Record<string, unknown> = { name, slug: formText(data, 'slug') || slugify(name) };
    if (kind === 'domains' && formText(data, 'parentId'))
      body.parentId = formText(data, 'parentId');
    void run(() => apiRequest('POST', `/admin/${kind}`, body)).then((ok) => ok && form.reset());
  };

  const rename = (kind: Kind, id: string, current: string) => {
    const name = window.prompt(t('renamePrompt'), current)?.trim();
    if (name) void run(() => apiRequest('PATCH', `/admin/${kind}/${id}`, { name }));
  };
  const remove = (kind: Kind, id: string, name: string) => {
    if (window.confirm(t('confirmDelete', { name })))
      void run(() => apiRequest('DELETE', `/admin/${kind}/${id}`));
  };

  const lists: {
    kind: Kind;
    items: { id: string; name: string; slug: string; parentId?: string | null }[];
  }[] = [
    { kind: 'domains', items: taxonomy.domains },
    { kind: 'categories', items: taxonomy.categories },
    { kind: 'tags', items: taxonomy.tags },
  ];
  const domainName = (id: string | null | undefined) =>
    taxonomy.domains.find((d) => d.id === id)?.name;
  const courseTitle = (id: string) => courses.find((c) => c.id === id)?.title ?? id;

  return (
    <div className="space-y-6">
      {error ? <Alert tone="error">{error}</Alert> : null}
      <div className="grid gap-6 lg:grid-cols-3">
        {lists.map(({ kind, items }) => (
          <section
            key={kind}
            aria-labelledby={`${kind}-title`}
            className="space-y-3 rounded-lg border border-border bg-surface p-4"
          >
            <h2 id={`${kind}-title`} className="text-lg font-semibold">
              {t(kind)}
            </h2>
            {items.length === 0 ? <p className="text-sm text-muted">{t('empty')}</p> : null}
            <ul className="space-y-1 text-sm">
              {items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {item.name}{' '}
                    <span dir="ltr" className="text-xs text-muted">
                      ({item.slug})
                    </span>
                    {item.parentId ? (
                      <span className="block text-xs text-muted">
                        ↳ {domainName(item.parentId)}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex gap-2 text-xs">
                    <button
                      type="button"
                      className="text-primary underline"
                      onClick={() => rename(kind, item.id, item.name)}
                    >
                      {t('rename')}
                    </button>
                    <button
                      type="button"
                      className="text-error-text underline"
                      onClick={() => remove(kind, item.id, item.name)}
                    >
                      {t('delete')}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            <form
              method="post"
              onSubmit={create(kind)}
              className="space-y-2 border-t border-border pt-3"
            >
              <Field
                label={t('name')}
                name="name"
                required
                maxLength={kind === 'tags' ? 80 : 120}
              />
              <Field
                label={t('slug')}
                name="slug"
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                maxLength={80}
                dir="ltr"
                hint={t('slugHint')}
              />
              {kind === 'domains' ? (
                <label className="block text-sm font-medium">
                  {t('parent')}
                  <select
                    name="parentId"
                    className="mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2 text-sm"
                  >
                    <option value="">—</option>
                    {taxonomy.domains.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <Button type="submit" busy={busy}>
                {t('add')}
              </Button>
            </form>
          </section>
        ))}
      </div>

      <section
        aria-labelledby="paths-title"
        className="space-y-4 rounded-lg border border-border bg-surface p-4"
      >
        <h2 id="paths-title" className="text-lg font-semibold">
          {t('paths')}
        </h2>
        {paths.length === 0 ? <p className="text-sm text-muted">{t('empty')}</p> : null}
        <ul className="space-y-4">
          {paths.map((path) => {
            const setCourses = (ids: string[]) =>
              void run(() =>
                apiRequest('PUT', `/admin/paths/${path.id}/courses`, { courseIds: ids }),
              );
            const moveCourse = (index: number, delta: number) => {
              const ids = [...path.courseIds];
              const target = index + delta;
              if (target < 0 || target >= ids.length) return;
              [ids[index], ids[target]] = [ids[target]!, ids[index]!];
              setCourses(ids);
            };
            return (
              <li key={path.id} className="space-y-2 rounded-md border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    {path.title}{' '}
                    <span dir="ltr" className="text-xs text-muted">
                      ({path.slug})
                    </span>{' '}
                    ·{' '}
                    <span className={path.isPublished ? 'text-success-text' : 'text-muted'}>
                      {path.isPublished ? t('published') : t('unpublished')}
                    </span>
                  </p>
                  <span className="flex gap-2 text-xs">
                    <button
                      type="button"
                      className="text-primary underline"
                      onClick={() =>
                        void run(() =>
                          apiRequest('PATCH', `/admin/paths/${path.id}`, {
                            isPublished: !path.isPublished,
                          }),
                        )
                      }
                    >
                      {path.isPublished ? t('unpublish') : t('publish')}
                    </button>
                    <button
                      type="button"
                      className="text-error-text underline"
                      onClick={() => {
                        if (window.confirm(t('confirmDelete', { name: path.title })))
                          void run(() => apiRequest('DELETE', `/admin/paths/${path.id}`));
                      }}
                    >
                      {t('delete')}
                    </button>
                  </span>
                </div>
                <ol className="space-y-1 text-sm">
                  {path.courseIds.map((id, index) => (
                    <li key={id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {index + 1}. {courseTitle(id)}
                      </span>
                      <span className="flex gap-1 text-xs">
                        <button
                          type="button"
                          disabled={index === 0}
                          className="rounded border border-border px-2 py-0.5 disabled:opacity-50"
                          onClick={() => moveCourse(index, -1)}
                        >
                          {t('moveUp')}
                        </button>
                        <button
                          type="button"
                          disabled={index === path.courseIds.length - 1}
                          className="rounded border border-border px-2 py-0.5 disabled:opacity-50"
                          onClick={() => moveCourse(index, 1)}
                        >
                          {t('moveDown')}
                        </button>
                        <button
                          type="button"
                          className="rounded border border-error px-2 py-0.5 text-error-text"
                          onClick={() => setCourses(path.courseIds.filter((c) => c !== id))}
                        >
                          {t('remove')}
                        </button>
                      </span>
                    </li>
                  ))}
                </ol>
                <label className="block text-sm">
                  {t('addCourse')}
                  <select
                    value=""
                    onChange={(e) =>
                      e.target.value && setCourses([...path.courseIds, e.target.value])
                    }
                    className="mt-1 block max-w-full rounded-md border border-border bg-bg px-3 py-2 text-sm"
                  >
                    <option value="">—</option>
                    {courses
                      .filter((c) => !path.courseIds.includes(c.id))
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                  </select>
                </label>
                <details className="rounded-md border border-border p-2">
                  <summary className="cursor-pointer text-sm font-medium">{t('roadmap')}</summary>
                  <div className="pt-3">
                    <RoadmapEditor
                      key={`${path.courseIds.join(',')}|${path.roadmap.edges.length}`}
                      pathId={path.id}
                      roadmap={path.roadmap}
                      onSaved={reload}
                    />
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
        <form
          method="post"
          className="grid gap-2 border-t border-border pt-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            const title = formText(data, 'title').trim();
            void run(() =>
              apiRequest('POST', '/admin/paths', {
                title,
                slug: formText(data, 'slug') || slugify(title),
                description: formText(data, 'description'),
                ...(formText(data, 'domainId') ? { domainId: formText(data, 'domainId') } : {}),
              }),
            ).then((ok) => ok && form.reset());
          }}
        >
          <Field label={t('title')} name="title" required minLength={3} maxLength={160} />
          <Field
            label={t('slug')}
            name="slug"
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            maxLength={80}
            dir="ltr"
            hint={t('slugHint')}
          />
          <label className="text-sm font-medium md:col-span-2">
            {t('description')}
            <textarea
              name="description"
              rows={3}
              maxLength={5000}
              className="mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2 text-sm"
            />
          </label>
          <label className="text-sm font-medium">
            {t('domain')}
            <select
              name="domainId"
              className="mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2 text-sm"
            >
              <option value="">—</option>
              {taxonomy.domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <div className="self-end">
            <Button type="submit" busy={busy}>
              {t('addPath')}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
