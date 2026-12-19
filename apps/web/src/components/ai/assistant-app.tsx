'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { useAiStatus, type AiConversation } from '@/lib/ai';
import { apiRequest, type ApiError } from '@/lib/client-api';
import { AssistantChat } from './assistant-chat';

interface Summary {
  id: string;
  title: string;
  courseTitle: string | null;
  updatedAt: string;
}

/** Assistant ItCamp AI : conversations privées, limitées si besoin à un cours suivi par l'utilisateur. */
export function AssistantApp({ courses }: { courses: { slug: string; title: string }[] }) {
  const t = useTranslations('Ai');
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const courseId = useId();
  const [version, setVersion] = useState(0);
  const status = useAiStatus(version);
  const [items, setItems] = useState<Summary[] | null>(null);
  const [conversation, setConversation] = useState<AiConversation | null>(null);
  const [courseSlug, setCourseSlug] = useState('');
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    let alive = true;
    void apiRequest<{ items: Summary[] }>('GET', '/ai/conversations').then((r) => {
      if (!alive) return;
      if (r.ok) setItems(r.data.items);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [version]);

  const reload = () => setVersion((v) => v + 1);

  const open = async (id: string) => {
    const r = await apiRequest<AiConversation>('GET', `/ai/conversations/${id}`);
    if (!r.ok) return setError(r.error);
    setError(null);
    setConversation(r.data);
  };

  const remove = async (id: string | null) => {
    if (!window.confirm(id ? t('confirmDelete') : t('confirmDeleteAll'))) return;
    const r = await apiRequest('DELETE', id ? `/ai/conversations/${id}` : '/ai/conversations');
    if (!r.ok) return setError(r.error);
    setError(null);
    if (id === null || conversation?.id === id) setConversation(null);
    reload();
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[18rem_1fr]">
      <section aria-labelledby="ai-history" className="space-y-3">
        <h2 id="ai-history" className="text-xl font-semibold">
          {t('history')}
        </h2>
        {items?.length ? (
          <>
            <ul className="space-y-2">
              {items.map((c) => (
                <li key={c.id} className="rounded-md border border-border bg-surface p-3 text-sm">
                  <button
                    type="button"
                    className="block w-full break-words text-start font-medium text-primary underline"
                    aria-current={conversation?.id === c.id ? 'true' : undefined}
                    onClick={() => void open(c.id)}
                  >
                    {c.title}
                  </button>
                  <p className="text-muted">
                    {c.courseTitle ? `${c.courseTitle} · ` : ''}
                    {format.dateTime(new Date(c.updatedAt), { dateStyle: 'medium' })}
                  </p>
                  <button
                    type="button"
                    className="text-error-text underline"
                    aria-label={t('deleteNamed', { title: c.title })}
                    onClick={() => void remove(c.id)}
                  >
                    {t('delete')}
                  </button>
                </li>
              ))}
            </ul>
            <Button variant="danger" onClick={() => void remove(null)}>
              {t('deleteAll')}
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted">{items ? t('noHistory') : t('loading')}</p>
        )}
      </section>

      <section aria-labelledby="ai-chat" className="space-y-4">
        <h2 id="ai-chat" className="break-words text-xl font-semibold">
          {conversation?.title ?? t('newConversation')}
        </h2>
        {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
        {status === null ? (
          <p role="status">{t('loading')}</p>
        ) : !status.enabled ? (
          <Alert tone="info">{t('disabled')}</Alert>
        ) : (
          <>
            {conversation ? (
              <Button variant="secondary" onClick={() => setConversation(null)}>
                {t('newConversation')}
              </Button>
            ) : (
              <div>
                <label htmlFor={courseId} className="text-sm font-medium">
                  {t('scope')}
                </label>
                <select
                  id={courseId}
                  className="mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2"
                  value={courseSlug}
                  onChange={(e) => setCourseSlug(e.target.value)}
                >
                  <option value="">{t('allCourses')}</option>
                  {courses.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <AssistantChat
              key={conversation?.id ?? 'new'}
              status={status}
              scope={courseSlug ? { courseSlug } : {}}
              conversation={conversation}
              onConversation={(c) => {
                setConversation(c);
                reload();
              }}
            />
          </>
        )}
      </section>
    </div>
  );
}
