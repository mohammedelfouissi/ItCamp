'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { apiRequest, type ApiError } from '@/lib/client-api';

interface Granted {
  id: string;
  status: string;
  enrolledAt: string;
  email: string;
  displayName: string | null;
}

/**
 * Accès aux cours RESTRICTED et PRIVATE (P3-09) : l'équipe du cours accorde ou retire l'accès par email d'un compte
 * existant. Chaque action est journalisée côté serveur ; aucune invitation n'est envoyée à une adresse inconnue.
 */
export function CourseAccess({ courseId }: { courseId: string }) {
  const t = useTranslations('Studio');
  const errorMessage = useErrorMessage();
  const emailId = useId();
  const [items, setItems] = useState<Granted[] | null>(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const [version, setVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void apiRequest<{ items: Granted[] }>('GET', `/authoring/courses/${courseId}/enrollments`).then(
      (result) => {
        if (cancelled) return;
        if (result.ok) setItems(result.data.items);
        else setError(result.error);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [courseId, version]);
  const load = () => setVersion((v) => v + 1);

  return (
    <section
      aria-labelledby={`${emailId}-title`}
      className="space-y-3 rounded-lg border border-border bg-surface p-4"
    >
      <h2 id={`${emailId}-title`} className="text-lg font-semibold">
        {t('accessTitle')}
      </h2>
      <p className="text-sm text-muted">{t('accessHelp')}</p>
      <form
        method="post"
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          const result = await apiRequest('POST', `/authoring/courses/${courseId}/enrollments`, {
            email: email.trim(),
          });
          setBusy(false);
          if (!result.ok) return setError(result.error);
          setError(null);
          setEmail('');
          load();
        }}
      >
        <div>
          <label htmlFor={emailId} className="block text-sm font-medium">
            {t('accessEmail')}
          </label>
          <input
            id={emailId}
            type="email"
            required
            maxLength={254}
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-72 max-w-full rounded-md border border-border bg-bg px-3 py-2"
          />
        </div>
        <Button type="submit" busy={busy}>
          {t('accessGrant')}
        </Button>
      </form>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {items === null ? null : items.length === 0 ? (
        <p className="text-sm text-muted">{t('accessEmpty')}</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {item.displayName ? `${item.displayName} · ` : ''}
                {item.email}
              </span>
              <Button
                variant="danger"
                onClick={async () => {
                  if (!window.confirm(t('accessConfirmRevoke', { email: item.email }))) return;
                  const result = await apiRequest(
                    'DELETE',
                    `/authoring/courses/${courseId}/enrollments/${item.id}`,
                  );
                  if (!result.ok) return setError(result.error);
                  load();
                }}
              >
                {t('accessRevoke')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
