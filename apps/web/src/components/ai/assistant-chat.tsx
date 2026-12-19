'use client';

import { markdownToBlocks, type AiLevel } from '@itcamp/content';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { BlockRenderer } from '@/components/content/block-renderer';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { Link } from '@/i18n/navigation';
import {
  LEVELS,
  sourceHref,
  useAiLanguage,
  type AiConversation,
  type AiMessage,
  type AiMode,
  type AiStatus,
} from '@/lib/ai';
import { apiRequest, type ApiError } from '@/lib/client-api';

const INPUT = 'mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2';

/** Où partent les questions, et ce qu'il reste du quota : toujours affiché avant l'envoi. */
export function AiNotice({ status }: { status: AiStatus }) {
  const t = useTranslations('Ai');
  if (!status.available) return <Alert tone="error">{t('unavailable')}</Alert>;
  return (
    <div className="space-y-1 text-sm text-muted">
      <p>{t('disclaimer')}</p>
      <p>
        {status.external
          ? t('external', { provider: status.provider ?? '', model: status.model ?? '' })
          : t('local', { model: status.model ?? '' })}{' '}
        {t('quota', status.quota.requests)}
      </p>
    </div>
  );
}

/** Réponse générée : Markdown limité, converti en blocs puis en éléments React. Aucun HTML n'est interprété. */
function Answer({ message }: { message: AiMessage }) {
  const t = useTranslations('Ai');
  const blocks = useMemo(
    () => markdownToBlocks(message.content, idFactory(message.id)),
    [message.content, message.id],
  );
  if (!message.sufficient && !message.content) return <p>{t('insufficient')}</p>;
  return (
    <div className="space-y-3">
      <BlockRenderer blocks={blocks} />
      {message.sufficient ? null : <p className="text-sm">{t('insufficient')}</p>}
      {message.partial ? <p className="text-sm text-muted">{t('partial')}</p> : null}
      {message.sources.length > 0 ? (
        <div className="border-t border-border pt-2 text-sm">
          <p className="font-medium">{t('sources')}</p>
          <ul>
            {message.sources.map((s) => (
              <li key={s.ref}>
                [{s.ref}]{' '}
                <Link href={sourceHref(s)} className="text-primary underline">
                  {s.courseTitle} — {s.lessonTitle}
                  {s.heading ? ` — ${s.heading}` : ''}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : message.sufficient ? (
        <p className="text-sm text-muted">{t('noSource')}</p>
      ) : null}
    </div>
  );
}

/** Identifiants stables : ceux d'une réponse ne changent pas d'un rendu à l'autre et ne se répètent pas. */
function idFactory(messageId: string) {
  let n = 0;
  return () => `ai-${messageId.slice(0, 8)}-${n++}`;
}

export function AssistantChat({
  status,
  scope,
  conversation,
  onConversation,
}: {
  status: AiStatus;
  scope: { courseSlug?: string; lessonSlug?: string };
  conversation: AiConversation | null;
  onConversation: (conversation: AiConversation) => void;
}) {
  const t = useTranslations('Ai');
  const errorMessage = useErrorMessage();
  const language = useAiLanguage();
  const ids = { question: useId(), level: useId(), mode: useId() };
  const [question, setQuestion] = useState('');
  const [mode, setMode] = useState<AiMode>('ASK');
  const [level, setLevel] = useState<AiLevel>('beginner');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const hasLesson = Boolean(conversation ? conversation.lessonSlug : scope.lessonSlug);
  const hasCourse = Boolean(conversation ? conversation.courseSlug : scope.courseSlug);
  const modes: AiMode[] = [
    'ASK',
    'EXPLAIN_ERROR',
    ...(hasLesson ? (['SUMMARY', 'EXERCISES'] as const) : []),
    ...(hasCourse ? (['REVISION_PLAN'] as const) : []),
  ];
  const current = modes.includes(mode) ? mode : 'ASK';
  const needsQuestion = current === 'ASK' || current === 'EXPLAIN_ERROR';

  const send = async () => {
    setBusy(true);
    setError(null);
    const r = await apiRequest<AiConversation>('POST', '/ai/ask', {
      mode: current,
      level,
      language,
      ...(question.trim() ? { question: question.trim() } : {}),
      ...(conversation ? { conversationId: conversation.id } : scope),
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setQuestion('');
    onConversation(r.data);
  };

  return (
    <div className="space-y-4">
      <AiNotice status={status} />
      {conversation ? (
        <ol aria-label={t('messages')} aria-live="polite" className="space-y-3">
          {conversation.messages.map((m) => (
            <li
              key={m.id}
              className={`rounded-lg border border-border p-4 ${m.role === 'USER' ? 'bg-bg' : 'bg-surface'}`}
            >
              <p className="mb-2 text-xs font-semibold text-muted">
                {m.role === 'USER' ? t('you') : t('assistant')} · {t(`mode.${m.mode}`)}
              </p>
              {m.role === 'USER' ? (
                <p className="whitespace-pre-wrap break-words">
                  {m.content || t(`mode.${m.mode}`)}
                </p>
              ) : (
                <Answer message={m} />
              )}
            </li>
          ))}
        </ol>
      ) : null}
      <form
        method="post"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={ids.mode} className="text-sm font-medium">
              {t('modeLabel')}
            </label>
            <select
              id={ids.mode}
              className={INPUT}
              value={current}
              onChange={(e) => setMode(e.target.value as AiMode)}
            >
              {modes.map((m) => (
                <option key={m} value={m}>
                  {t(`mode.${m}`)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={ids.level} className="text-sm font-medium">
              {t('levelLabel')}
            </label>
            <select
              id={ids.level}
              className={INPUT}
              value={level}
              onChange={(e) => setLevel(e.target.value as AiLevel)}
            >
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {t(`level.${l}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor={ids.question} className="text-sm font-medium">
            {needsQuestion ? t('question') : t('instruction')}
          </label>
          <textarea
            id={ids.question}
            dir="auto"
            rows={4}
            maxLength={6000}
            minLength={needsQuestion ? 3 : undefined}
            required={needsQuestion}
            className={INPUT}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <p className="mt-1 text-sm text-muted">{t('privacy')}</p>
        </div>
        <Button type="submit" busy={busy} disabled={!status.available}>
          {t('send')}
        </Button>
        <p role="status" className="text-sm text-muted">
          {busy ? t('thinking') : ''}
        </p>
        {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      </form>
    </div>
  );
}
