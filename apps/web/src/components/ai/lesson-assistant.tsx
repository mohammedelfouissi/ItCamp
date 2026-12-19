'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { Link } from '@/i18n/navigation';
import { useAiLanguage, useAiStatus, type AiConversation } from '@/lib/ai';
import { apiRequest, type ApiError } from '@/lib/client-api';
import { AssistantChat } from './assistant-chat';

/** Assistant dans une leçon : question, résumé, exercices, flashcards. Absent si l'assistant n'est pas activé. */
export function LessonAssistant({
  courseSlug,
  lessonSlug,
}: {
  courseSlug: string;
  lessonSlug: string;
}) {
  const t = useTranslations('Ai');
  const errorMessage = useErrorMessage();
  const language = useAiLanguage();
  const [version, setVersion] = useState(0);
  const status = useAiStatus(version);
  const [conversation, setConversation] = useState<AiConversation | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<number | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  if (!status?.enabled) return null;

  const flashcards = async () => {
    setBusy(true);
    setError(null);
    setCreated(null);
    const r = await apiRequest<{ created: number }>('POST', '/ai/flashcards', {
      courseSlug,
      lessonSlug,
      count: 5,
      language,
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setCreated(r.data.created);
    setVersion((v) => v + 1);
  };

  return (
    <details className="rounded-lg border border-border bg-surface p-4">
      <summary className="cursor-pointer font-semibold">{t('lessonTitle')}</summary>
      <div className="mt-4 space-y-6">
        <AssistantChat
          status={status}
          scope={{ courseSlug, lessonSlug }}
          conversation={conversation}
          onConversation={(c) => {
            setConversation(c);
            setVersion((v) => v + 1);
          }}
        />
        <div className="space-y-2 border-t border-border pt-4">
          <Button
            variant="secondary"
            busy={busy}
            disabled={!status.available}
            onClick={() => void flashcards()}
          >
            {t('makeFlashcards')}
          </Button>
          <p role="status" className="text-sm">
            {busy ? t('thinking') : null}
            {created !== null ? (
              <>
                {t('flashcardsReady', { count: created })}{' '}
                <Link href="/flashcards" className="text-primary underline">
                  {t('reviewDrafts')}
                </Link>
              </>
            ) : null}
          </p>
          {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
        </div>
      </div>
    </details>
  );
}
