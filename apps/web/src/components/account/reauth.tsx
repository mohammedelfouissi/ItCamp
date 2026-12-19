'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Alert, Button, PasswordField, useErrorMessage } from '@/components/ui/form';
import { type ApiError, type ApiResult, apiRequest, formText } from '@/lib/client-api';

type Action<T> = () => Promise<ApiResult<T>>;

/**
 * Exécute une action sensible ; si l'API exige une réauthentification récente, demande le mot de passe
 * puis rejoue l'action une seule fois (SR-AUTH-6).
 */
export function useReauth() {
  const [pending, setPending] = useState<{ retry: () => Promise<void> } | null>(null);

  async function run<T>(action: Action<T>, onResult: (result: ApiResult<T>) => void) {
    const first = await action();
    if (!first.ok && first.error.code === 'reauthentication_required') {
      setPending({
        retry: async () => {
          setPending(null);
          onResult(await action());
        },
      });
      return;
    }
    onResult(first);
  }

  const prompt = pending ? (
    <ReauthPrompt onConfirmed={pending.retry} onCancel={() => setPending(null)} />
  ) : null;
  return { run, prompt };
}

function ReauthPrompt({
  onConfirmed,
  onCancel,
}: {
  onConfirmed: () => Promise<void>;
  onCancel: () => void;
}) {
  const t = useTranslations('Account.reauth');
  const tAuth = useTranslations('Auth');
  const tCommon = useTranslations('Common');
  const message = useErrorMessage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  return (
    <section
      aria-labelledby="reauth-title"
      className="rounded-md border border-warning bg-surface p-4"
    >
      <h3 id="reauth-title" className="font-semibold">
        {t('title')}
      </h3>
      <p className="mt-1 text-sm text-muted">{t('body')}</p>
      <form
        method="post"
        className="mt-3 space-y-3"
        onSubmit={async (event) => {
          event.preventDefault();
          const password = formText(new FormData(event.currentTarget), 'password');
          setBusy(true);
          setError(null);
          const result = await apiRequest('POST', '/auth/reauthenticate', {
            password,
          });
          setBusy(false);
          if (!result.ok) {
            setError(result.error);
            return;
          }
          await onConfirmed();
        }}
      >
        {error ? <Alert tone="error">{message(error)}</Alert> : null}
        <PasswordField
          label={tAuth('password')}
          name="password"
          autoComplete="current-password"
          autoFocus
          required
        />
        <div className="flex gap-2">
          <Button type="submit" busy={busy}>
            {t('submit')}
          </Button>
          <Button type="button" variant="secondary" onClick={onCancel}>
            {tCommon('cancel')}
          </Button>
        </div>
      </form>
    </section>
  );
}
