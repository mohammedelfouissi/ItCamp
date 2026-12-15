'use client';

import {
  BLOCK_TYPES,
  blocksToMarkdown,
  lessonContentSchema,
  markdownToBlocks,
  type BlockType,
  type ContentBlock,
} from '@itcamp/content';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BlockRenderer } from '@/components/content/block-renderer';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { Link } from '@/i18n/navigation';
import type { AuthoringLesson, LessonVersionRow } from '@/lib/catalog-types';
import { apiRequest } from '@/lib/client-api';
import { BLOCK_FIELDS, createBlock, newBlockId } from './block-fields';
import { FieldEditor } from './field-editor';

type SaveState = 'saved' | 'dirty' | 'saving' | 'invalid' | 'conflict' | 'error';
interface Draft {
  title: string;
  blocks: ContentBlock[];
}

const AUTOSAVE_MS = 2000;
const HISTORY_LIMIT = 100;
const LIST_KEYS = new Set(['items', 'commands', 'hints', 'pros', 'cons', 'keys', 'header']);
const OPTIONAL_KEYS = new Set(['cite', 'filename', 'output', 'caption', 'description', 'solution']);

/** Nettoie les saisies avant envoi : lignes vides des listes, champs facultatifs vides. */
export function prepareBlocks(blocks: ContentBlock[]): ContentBlock[] {
  return blocks.map((block) => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(block)) {
      if (LIST_KEYS.has(key) && Array.isArray(value))
        // `items` contient des objets pour les blocs faq et timeline : seuls les éléments texte vides sont retirés.
        out[key] = (value as unknown[]).filter((v) => typeof v !== 'string' || v.trim() !== '');
      else if (key === 'rows' && Array.isArray(value))
        out[key] = (value as string[][]).filter((row) => row.some((c) => c.trim() !== ''));
      else if (
        (OPTIONAL_KEYS.has(key) || (block.type === 'callout' && key === 'title')) &&
        value === ''
      )
        continue;
      else out[key] = value;
    }
    return out as ContentBlock;
  });
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function LessonEditor({ initial }: { initial: AuthoringLesson }) {
  const t = useTranslations('Studio');
  const tBlocks = useTranslations('BlockTypes');
  const errorMessage = useErrorMessage();
  const [draft, setDraft] = useState<Draft>({ title: initial.title, blocks: initial.content });
  const [version, setVersion] = useState(initial.version);
  const [state, setState] = useState<SaveState>('saved');
  const [apiError, setApiError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [announce, setAnnounce] = useState('');
  const [newType, setNewType] = useState<BlockType>('paragraph');
  const [importText, setImportText] = useState('');
  const [versions, setVersions] = useState<LessonVersionRow[] | null>(null);
  const [viewing, setViewing] = useState<{ version: number; blocks: ContentBlock[] } | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [past, setPast] = useState<Draft[]>([]);
  const [future, setFuture] = useState<Draft[]>([]);
  const editable = initial.canEdit;

  const prepared = useMemo(() => prepareBlocks(draft.blocks), [draft.blocks]);
  const validation = useMemo(() => lessonContentSchema.safeParse(prepared), [prepared]);
  const invalidIndexes = useMemo(() => {
    if (validation.success) return new Set<number>();
    return new Set(validation.error.issues.map((i) => Number(i.path[0])).filter(Number.isInteger));
  }, [validation]);

  // Historique local d'annulation (FR-CMS-8), distinct des versions enregistrées côté serveur.
  const change = useCallback(
    (next: Draft) => {
      setPast((p) => [...p.slice(-(HISTORY_LIMIT - 1)), draft]);
      setFuture([]);
      setDraft(next);
      setState('dirty');
    },
    [draft],
  );

  const undo = useCallback(() => {
    const previous = past[past.length - 1];
    if (!previous) return;
    setPast(past.slice(0, -1));
    setFuture([draft, ...future]);
    setDraft(previous);
    setState('dirty');
    setAnnounce(t('undone'));
  }, [draft, future, past, t]);

  const redo = useCallback(() => {
    const [next, ...rest] = future;
    if (!next) return;
    setFuture(rest);
    setPast([...past, draft]);
    setDraft(next);
    setState('dirty');
    setAnnounce(t('redone'));
  }, [draft, future, past, t]);

  const save = useCallback(
    async (expected: number) => {
      if (!validation.success) {
        setState('invalid');
        return;
      }
      setState('saving');
      const res = await apiRequest<{ version: number }>(
        'PATCH',
        `/authoring/lessons/${initial.id}`,
        {
          expectedVersion: expected,
          title: draft.title.trim() || initial.title,
          content: validation.data,
        },
      );
      if (res.ok) {
        setVersion(res.data.version);
        setState('saved');
        setApiError(null);
        setVersions(null);
      } else if (res.error.code === 'version_conflict') {
        setState('conflict');
      } else {
        setState('error');
        setApiError(errorMessage(res.error));
      }
    },
    [draft.title, errorMessage, initial.id, initial.title, validation],
  );

  // Sauvegarde automatique après une pause de saisie (FR-CMS-8).
  useEffect(() => {
    if (!editable || state !== 'dirty') return;
    const timer = setTimeout(() => void save(version), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [editable, save, state, version]);

  // Avertit avant de quitter la page avec des modifications non enregistrées.
  useEffect(() => {
    const pending =
      state === 'dirty' || state === 'saving' || state === 'invalid' || state === 'conflict';
    if (!pending) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [state]);

  const reloadFromServer = async () => {
    const res = await apiRequest<AuthoringLesson>('GET', `/authoring/lessons/${initial.id}`);
    if (!res.ok) return setApiError(errorMessage(res.error));
    setPast([]);
    setFuture([]);
    setDraft({ title: res.data.title, blocks: res.data.content });
    setVersion(res.data.version);
    setState('saved');
  };

  const overwrite = async () => {
    const res = await apiRequest<AuthoringLesson>('GET', `/authoring/lessons/${initial.id}`);
    if (!res.ok) return setApiError(errorMessage(res.error));
    await save(res.data.version);
  };

  const setBlocks = (blocks: ContentBlock[]) => change({ ...draft, blocks });
  const updateBlock = (index: number, block: ContentBlock) =>
    setBlocks(draft.blocks.map((b, i) => (i === index ? block : b)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= draft.blocks.length || from === to) return;
    const copy = [...draft.blocks];
    const [item] = copy.splice(from, 1);
    if (!item) return;
    copy.splice(to, 0, item);
    setBlocks(copy);
    setAnnounce(t('moved', { n: to + 1, total: copy.length }));
  };
  const insert = (index: number, type: BlockType) => {
    const copy = [...draft.blocks];
    copy.splice(index, 0, createBlock(type));
    setBlocks(copy);
    setAnnounce(t('added', { type: tBlocks(type) }));
  };

  const loadVersions = async () => {
    const res = await apiRequest<{ items: LessonVersionRow[] }>(
      'GET',
      `/authoring/lessons/${initial.id}/versions`,
    );
    if (res.ok) setVersions(res.data.items);
    else setApiError(errorMessage(res.error));
  };
  const viewVersion = async (v: number) => {
    const res = await apiRequest<{ content: ContentBlock[] }>(
      'GET',
      `/authoring/lessons/${initial.id}/versions/${v}`,
    );
    if (res.ok) setViewing({ version: v, blocks: res.data.content });
    else setApiError(errorMessage(res.error));
  };
  const restore = async (v: number) => {
    const res = await apiRequest('POST', `/authoring/lessons/${initial.id}/versions/${v}/restore`, {
      expectedVersion: version,
    });
    if (res.ok) {
      setViewing(null);
      await reloadFromServer();
      await loadVersions();
      setAnnounce(t('restored', { v }));
    } else if (res.error.code === 'version_conflict') setState('conflict');
    else setApiError(errorMessage(res.error));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.matches('input, textarea, select')) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    }
  };

  const status = {
    saved: t('state.saved'),
    dirty: t('state.dirty'),
    saving: t('state.saving'),
    invalid: t('state.invalid'),
    conflict: t('state.conflict'),
    error: t('state.error'),
  }[state];

  return (
    <div className="space-y-6" onKeyDown={onKeyDown}>
      <p aria-live="polite" className="sr-only">
        {announce}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/studio/courses/${initial.course.id}`}
          className="text-sm text-primary underline"
        >
          ← {initial.course.title}
        </Link>
        <p
          role="status"
          className={`text-sm ${state === 'saved' ? 'text-success-text' : state === 'saving' || state === 'dirty' ? 'text-muted' : 'text-error-text'}`}
        >
          {status} · v{version}
        </p>
      </div>

      {!editable ? <Alert tone="info">{t('readOnly')}</Alert> : null}
      {apiError ? <Alert tone="error">{apiError}</Alert> : null}
      {state === 'conflict' ? (
        <div role="alert" className="space-y-2 rounded-md border border-warning bg-surface p-4">
          <p className="font-semibold">{t('conflictTitle')}</p>
          <p className="text-sm">{t('conflictText')}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void reloadFromServer()}>
              {t('conflictReload')}
            </Button>
            <Button variant="danger" onClick={() => void overwrite()}>
              {t('conflictOverwrite')}
            </Button>
          </div>
        </div>
      ) : null}

      <div>
        <label htmlFor="lesson-title" className="text-sm font-medium">
          {t('lessonTitle')}
        </label>
        <input
          id="lesson-title"
          value={draft.title}
          maxLength={160}
          disabled={!editable}
          onChange={(e) => change({ ...draft, title: e.target.value })}
          className="mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2 text-xl font-bold"
        />
      </div>

      <div className="flex flex-wrap gap-2" role="toolbar" aria-label={t('toolbar')}>
        <Button variant="secondary" onClick={undo} disabled={!editable || past.length === 0}>
          {t('undo')}
        </Button>
        <Button variant="secondary" onClick={redo} disabled={!editable || future.length === 0}>
          {t('redo')}
        </Button>
        <Button variant="secondary" onClick={() => setPreview((p) => !p)} aria-pressed={preview}>
          {preview ? t('edit') : t('preview')}
        </Button>
        <Button
          variant="secondary"
          onClick={() =>
            download(`${initial.slug}.md`, blocksToMarkdown(prepared, draft.title), 'text/markdown')
          }
        >
          {t('exportMarkdown')}
        </Button>
        <Button
          variant="secondary"
          onClick={() => void (versions ? setVersions(null) : loadVersions())}
          aria-expanded={versions !== null}
        >
          {t('history')}
        </Button>
        {editable ? (
          <Button
            onClick={() => void save(version)}
            disabled={state === 'saving' || state === 'saved'}
          >
            {t('saveNow')}
          </Button>
        ) : null}
      </div>

      {versions ? (
        <section
          aria-labelledby="versions-title"
          className="space-y-2 rounded-md border border-border bg-surface p-4"
        >
          <h2 id="versions-title" className="font-semibold">
            {t('history')}
          </h2>
          {versions.length === 0 ? <p className="text-sm text-muted">{t('noVersions')}</p> : null}
          <ul className="max-h-72 space-y-1 overflow-y-auto text-sm">
            {versions.map((v) => (
              <li key={v.version} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  v{v.version} · {new Date(v.createdAt).toLocaleString()} · {v.authorName ?? '—'}
                </span>
                <span className="flex gap-2">
                  <button
                    type="button"
                    className="text-primary underline"
                    onClick={() => void viewVersion(v.version)}
                  >
                    {t('view')}
                  </button>
                  {editable && v.version !== version ? (
                    <button
                      type="button"
                      className="text-primary underline"
                      onClick={() => void restore(v.version)}
                    >
                      {t('restore')}
                    </button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          {viewing ? (
            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-sm font-semibold">{t('viewingVersion', { v: viewing.version })}</p>
              <BlockRenderer blocks={viewing.blocks} />
            </div>
          ) : null}
        </section>
      ) : null}

      {preview || !editable ? (
        <article className="rounded-md border border-border bg-surface p-6">
          <BlockRenderer
            blocks={
              validation.success
                ? validation.data
                : prepared.filter((_, i) => !invalidIndexes.has(i))
            }
          />
        </article>
      ) : (
        <ol className="space-y-4" aria-label={t('blocks')}>
          {draft.blocks.map((block, index) => (
            <li
              key={block.id}
              draggable
              onDragStart={() => setDragIndex(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIndex !== null) move(dragIndex, index);
                setDragIndex(null);
              }}
              className={`space-y-3 rounded-md border bg-surface p-4 ${invalidIndexes.has(index) ? 'border-error' : 'border-border'}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">
                  <span aria-hidden="true" className="me-2 cursor-grab text-muted">
                    ⠿
                  </span>
                  {t('blockN', { n: index + 1, type: tBlocks(block.type) })}
                </h2>
                <div className="flex flex-wrap gap-1 text-xs">
                  <button
                    type="button"
                    className="rounded border border-border px-2 py-1 disabled:opacity-50"
                    disabled={index === 0}
                    onClick={() => move(index, index - 1)}
                  >
                    {t('moveUp')}
                  </button>
                  <button
                    type="button"
                    className="rounded border border-border px-2 py-1 disabled:opacity-50"
                    disabled={index === draft.blocks.length - 1}
                    onClick={() => move(index, index + 1)}
                  >
                    {t('moveDown')}
                  </button>
                  <button
                    type="button"
                    className="rounded border border-border px-2 py-1"
                    onClick={() => {
                      const copy = [...draft.blocks];
                      copy.splice(index + 1, 0, { ...structuredClone(block), id: newBlockId() });
                      setBlocks(copy);
                    }}
                  >
                    {t('duplicate')}
                  </button>
                  <button
                    type="button"
                    className="rounded border border-error px-2 py-1 text-error-text"
                    onClick={() => {
                      setBlocks(draft.blocks.filter((_, i) => i !== index));
                      setAnnounce(t('removed'));
                    }}
                  >
                    {t('delete')}
                  </button>
                </div>
              </div>
              {invalidIndexes.has(index) ? (
                <p className="text-sm text-error-text">{t('blockInvalid')}</p>
              ) : null}
              {BLOCK_FIELDS[block.type].map((spec) => (
                <FieldEditor
                  key={spec.name}
                  spec={spec}
                  value={
                    spec.kind === 'embed' && block.type === 'embed'
                      ? { provider: block.provider, videoId: block.videoId }
                      : (block as Record<string, unknown>)[spec.name]
                  }
                  onChange={(value) =>
                    updateBlock(
                      index,
                      spec.kind === 'embed'
                        ? { ...block, ...(value as object) }
                        : { ...block, [spec.name]: value },
                    )
                  }
                />
              ))}
            </li>
          ))}
        </ol>
      )}

      {editable && !preview ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-2 rounded-md border border-dashed border-border p-4">
            <label className="text-sm font-medium">
              {t('blockType')}
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as BlockType)}
                className="mt-1 block rounded-md border border-border bg-bg px-3 py-2 text-sm"
              >
                {BLOCK_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {tBlocks(type)}
                  </option>
                ))}
              </select>
            </label>
            <Button onClick={() => insert(draft.blocks.length, newType)}>{t('addBlock')}</Button>
          </div>
          <details className="rounded-md border border-border p-4">
            <summary className="cursor-pointer text-sm font-semibold">
              {t('importMarkdown')}
            </summary>
            <label htmlFor="md-import" className="mt-3 block text-sm">
              {t('importHint')}
            </label>
            <textarea
              id="md-import"
              rows={8}
              dir="auto"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              className="mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2 font-mono text-sm"
            />
            <div className="mt-2 flex gap-2">
              <Button
                variant="secondary"
                disabled={!importText.trim()}
                onClick={() => {
                  setBlocks([...draft.blocks, ...markdownToBlocks(importText, newBlockId)]);
                  setImportText('');
                }}
              >
                {t('importAppend')}
              </Button>
              <Button
                variant="danger"
                disabled={!importText.trim()}
                onClick={() => {
                  setBlocks(markdownToBlocks(importText, newBlockId));
                  setImportText('');
                }}
              >
                {t('importReplace')}
              </Button>
            </div>
          </details>
        </div>
      ) : null}
    </div>
  );
}
