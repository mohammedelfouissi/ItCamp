'use client';

import { ASSIGNMENT_KINDS, type AssignmentKind } from '@itcamp/content';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Alert, Button, Field, useErrorMessage } from '@/components/ui/form';
import type { RubricCriterion } from '@/lib/assessment';
import { apiRequest, type ApiError } from '@/lib/client-api';

interface TeamAssignment {
  id: string;
  title: string;
  instructions: string;
  kind: AssignmentKind;
  allowFile: boolean;
  allowLink: boolean;
  rubric: RubricCriterion[];
  passPercent: number;
  dueAt: string | null;
  isPublished: boolean;
  toReview?: number;
}

const INPUT = 'mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2';

const blank = (): Omit<TeamAssignment, 'id'> & { id: string | null } => ({
  id: null,
  title: '',
  instructions: '',
  kind: 'EXERCISE',
  allowFile: true,
  allowLink: true,
  rubric: [{ id: 'c1', title: '', description: '', maxPoints: 10 }],
  passPercent: 50,
  dueAt: null,
  isPublished: false,
});

/** « 2026-12-31T23:59 » pour un champ datetime-local, à partir d'une date ISO (heure locale du navigateur). */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Exercices, labs et projets (FR-PRJ-1) : consignes, modes de dépôt, grille d'évaluation, échéance. */
export function AssignmentEditor({ courseId }: { courseId: string }) {
  const t = useTranslations('Assessment');
  const errorMessage = useErrorMessage();
  const ids = { instr: useId(), kind: useId(), pass: useId(), due: useId() };
  const [items, setItems] = useState<TeamAssignment[] | null>(null);
  const [draft, setDraft] = useState<ReturnType<typeof blank> | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    void apiRequest<{ items: TeamAssignment[] }>(
      'GET',
      `/authoring/courses/${courseId}/assignments`,
    ).then((r) => {
      if (!alive) return;
      if (r.ok) setItems(r.data.items);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [courseId, version]);

  const save = async () => {
    if (!draft) return;
    const body = {
      title: draft.title.trim(),
      instructions: draft.instructions.trim(),
      kind: draft.kind,
      allowFile: draft.allowFile,
      allowLink: draft.allowLink,
      rubric: draft.rubric.map((c) => ({
        ...c,
        title: c.title.trim(),
        description: c.description.trim(),
      })),
      passPercent: draft.passPercent,
      dueAt: draft.dueAt,
      isPublished: draft.isPublished,
    };
    const r = draft.id
      ? await apiRequest('PATCH', `/authoring/assignments/${draft.id}`, body)
      : await apiRequest('POST', `/authoring/courses/${courseId}/assignments`, body);
    if (!r.ok) return setError(r.error);
    setError(null);
    setDraft(null);
    setVersion((v) => v + 1);
  };

  const setCriterion = (index: number, patch: Partial<RubricCriterion>) =>
    draft &&
    setDraft({
      ...draft,
      rubric: draft.rubric.map((c, i) => (i === index ? { ...c, ...patch } : c)),
    });

  return (
    <div className="space-y-4">
      <Button onClick={() => setDraft(blank())}>{t('newAssignment')}</Button>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {draft ? (
        <form
          method="post"
          className="space-y-3 rounded-lg border border-border bg-surface p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field
            label={t('title')}
            value={draft.title}
            required
            maxLength={160}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
          <div>
            <label htmlFor={ids.instr} className="block text-sm font-medium">
              {t('instructions')}
            </label>
            <textarea
              id={ids.instr}
              required
              rows={6}
              maxLength={20_000}
              className={INPUT}
              value={draft.instructions}
              onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor={ids.kind} className="block text-sm font-medium">
                {t('kindLabel')}
              </label>
              <select
                id={ids.kind}
                className={INPUT}
                value={draft.kind}
                onChange={(e) => setDraft({ ...draft, kind: e.target.value as AssignmentKind })}
              >
                {ASSIGNMENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`kind.${k}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={ids.pass} className="block text-sm font-medium">
                {t('passPercent')}
              </label>
              <input
                id={ids.pass}
                type="number"
                min={0}
                max={100}
                className={INPUT}
                value={draft.passPercent}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    passPercent: Number.isFinite(e.target.valueAsNumber)
                      ? e.target.valueAsNumber
                      : 50,
                  })
                }
              />
            </div>
            <div>
              <label htmlFor={ids.due} className="block text-sm font-medium">
                {t('dueAt')}
              </label>
              <input
                id={ids.due}
                type="datetime-local"
                className={INPUT}
                value={toLocalInput(draft.dueAt)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    dueAt: e.target.value ? new Date(e.target.value).toISOString() : null,
                  })
                }
              />
            </div>
          </div>
          <fieldset className="flex flex-wrap gap-4 text-sm">
            <legend className="sr-only">{t('submissionModes')}</legend>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.allowLink}
                onChange={(e) => setDraft({ ...draft, allowLink: e.target.checked })}
              />
              {t('allowLink')}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.allowFile}
                onChange={(e) => setDraft({ ...draft, allowFile: e.target.checked })}
              />
              {t('allowFile')}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.isPublished}
                onChange={(e) => setDraft({ ...draft, isPublished: e.target.checked })}
              />
              {t('publishAssignment')}
            </label>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="font-semibold">{t('rubric')}</legend>
            {draft.rubric.map((c, i) => (
              <div
                key={i}
                className="grid gap-2 rounded-md border border-border p-2 sm:grid-cols-[1fr_2fr_6rem_auto]"
              >
                <Field
                  label={t('criterion')}
                  value={c.title}
                  required
                  maxLength={120}
                  onChange={(e) => setCriterion(i, { title: e.target.value })}
                />
                <Field
                  label={t('criterionDescription')}
                  value={c.description}
                  maxLength={1000}
                  onChange={(e) => setCriterion(i, { description: e.target.value })}
                />
                <Field
                  label={t('points')}
                  type="number"
                  min={1}
                  max={100}
                  value={c.maxPoints}
                  onChange={(e) => setCriterion(i, { maxPoints: e.target.valueAsNumber || 1 })}
                />
                <button
                  type="button"
                  className="self-end text-sm text-error-text underline disabled:opacity-40"
                  disabled={draft.rubric.length === 1}
                  onClick={() =>
                    setDraft({ ...draft, rubric: draft.rubric.filter((_, j) => j !== i) })
                  }
                >
                  {t('remove')}
                </button>
              </div>
            ))}
            <Button
              type="button"
              variant="secondary"
              disabled={draft.rubric.length >= 20}
              onClick={() => {
                const used = new Set(draft.rubric.map((c) => c.id));
                let n = draft.rubric.length + 1;
                while (used.has(`c${n}`)) n++;
                setDraft({
                  ...draft,
                  rubric: [
                    ...draft.rubric,
                    { id: `c${n}`, title: '', description: '', maxPoints: 10 },
                  ],
                });
              }}
            >
              {t('addCriterion')}
            </Button>
          </fieldset>
          <div className="flex gap-2">
            <Button type="submit">{t('save')}</Button>
            <Button type="button" variant="secondary" onClick={() => setDraft(null)}>
              {t('cancel')}
            </Button>
          </div>
        </form>
      ) : null}
      {items === null ? (
        <p role="status">{t('loading')}</p>
      ) : items.length === 0 ? (
        <p className="text-muted">{t('noAssignment')}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3"
            >
              <div>
                <p className="font-medium">{a.title}</p>
                <p className="text-xs text-muted">
                  {t(`kind.${a.kind}`)} · {a.isPublished ? t('published') : t('draft')}
                  {a.toReview ? ` · ${t('toGrade', { count: a.toReview })}` : ''}
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setDraft({ ...a })}>
                  {t('edit')}
                </Button>
                <Button
                  variant="danger"
                  onClick={async () => {
                    if (!window.confirm(t('confirmDeleteAssignment'))) return;
                    const r = await apiRequest('DELETE', `/authoring/assignments/${a.id}`);
                    if (!r.ok) return setError(r.error);
                    setVersion((v) => v + 1);
                  }}
                >
                  {t('delete')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
