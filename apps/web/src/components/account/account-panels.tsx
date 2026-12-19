'use client';

import { useFormatter, useTranslations } from 'next-intl';
import QRCode from 'qrcode';
import { type ReactNode, useEffect, useState } from 'react';
import { Alert, Button, Field, PasswordField, useErrorMessage } from '@/components/ui/form';
import { useRouter } from '@/i18n/navigation';
import { type ApiError, apiRequest, formText } from '@/lib/client-api';
import { useReauth } from './reauth';

export function Panel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="rounded-lg border border-border bg-surface p-6 shadow-sm"
    >
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useTranslations('Account.mfa');
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3">
      <h3 className="font-semibold">{t('recoveryTitle')}</h3>
      <p className="text-sm text-muted">{t('recoveryBody')}</p>
      <ul
        className="grid grid-cols-1 gap-1 rounded-md border border-border bg-bg p-3 font-mono text-sm sm:grid-cols-2"
        dir="ltr"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(codes.join('\n'));
            setCopied(true);
          }}
        >
          {copied ? t('copied') : t('copy')}
        </Button>
        <Button type="button" onClick={onDone}>
          {t('recoveryDone')}
        </Button>
      </div>
    </div>
  );
}

type MfaState =
  | { step: 'idle' }
  | { step: 'setup'; secret: string; uri: string; qr: string | null }
  | { step: 'codes'; codes: string[] }
  | { step: 'disable' };

export function MfaPanel({ enabled }: { enabled: boolean }) {
  const t = useTranslations('Account.mfa');
  const tCommon = useTranslations('Common');
  const router = useRouter();
  const message = useErrorMessage();
  const reauth = useReauth();
  const [state, setState] = useState<MfaState>({ step: 'idle' });
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  const finish = () => {
    setState({ step: 'idle' });
    router.refresh();
  };

  return (
    <Panel id="mfa-title" title={t('title')}>
      <p className="text-sm">
        <span
          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
            enabled ? 'bg-bg text-success-text' : 'bg-bg text-warning-text'
          }`}
        >
          {enabled ? t('enabled') : t('disabled')}
        </span>
      </p>
      {error ? <Alert tone="error">{message(error)}</Alert> : null}
      {reauth.prompt}

      {state.step === 'idle' && !enabled ? (
        <Button
          type="button"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const result = await apiRequest<{ secret: string; otpauthUri: string }>(
              'POST',
              '/auth/mfa/setup',
            );
            setBusy(false);
            if (!result.ok) return setError(result.error);
            const qr = await QRCode.toString(result.data.otpauthUri, {
              type: 'svg',
              margin: 1,
            }).catch(() => null);
            setState({
              step: 'setup',
              secret: result.data.secret,
              uri: result.data.otpauthUri,
              qr,
            });
          }}
        >
          {t('start')}
        </Button>
      ) : null}

      {state.step === 'setup' ? (
        <div className="space-y-4">
          <p className="text-sm">{t('scan')}</p>
          {state.qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- SVG généré localement, pas d'optimisation utile
            <img
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(state.qr)}`}
              alt={t('qrAlt')}
              width={192}
              height={192}
              className="rounded-md border border-border bg-white p-2"
            />
          ) : null}
          <div>
            <p className="text-sm font-medium">{t('manualKey')}</p>
            <p className="mt-1 break-all font-mono text-sm" dir="ltr">
              {state.secret.replace(/(.{4})/g, '$1 ').trim()}
            </p>
            <a
              href={state.uri}
              className="mt-1 inline-block text-sm text-primary underline-offset-4 hover:underline"
            >
              {t('openInApp')}
            </a>
          </div>
          <form
            method="post"
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (event) => {
              event.preventDefault();
              const code = formText(new FormData(event.currentTarget), 'code').replace(/\s/g, '');
              setBusy(true);
              setError(null);
              const result = await apiRequest<{ recoveryCodes: string[] }>(
                'POST',
                '/auth/mfa/enable',
                { code },
              );
              setBusy(false);
              if (!result.ok) return setError(result.error);
              setState({ step: 'codes', codes: result.data.recoveryCodes });
            }}
          >
            <Field
              label={t('code')}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
            />
            <Button type="submit" busy={busy}>
              {t('enable')}
            </Button>
          </form>
        </div>
      ) : null}

      {state.step === 'codes' ? <RecoveryCodes codes={state.codes} onDone={finish} /> : null}

      {state.step === 'idle' && enabled ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            busy={busy}
            onClick={async () => {
              setError(null);
              await reauth.run(
                () => apiRequest<{ recoveryCodes: string[] }>('POST', '/auth/mfa/recovery-codes'),
                (result) => {
                  if (!result.ok) return setError(result.error);
                  setState({ step: 'codes', codes: result.data.recoveryCodes });
                },
              );
            }}
          >
            {t('regenerate')}
          </Button>
          <Button type="button" variant="danger" onClick={() => setState({ step: 'disable' })}>
            {t('disable')}
          </Button>
        </div>
      ) : null}

      {state.step === 'disable' ? (
        <form
          method="post"
          className="space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const code = formText(new FormData(event.currentTarget), 'code').replace(/\s/g, '');
            setError(null);
            setBusy(true);
            await reauth.run(
              () => apiRequest('POST', '/auth/mfa/disable', { code }),
              (result) => {
                setBusy(false);
                if (!result.ok) return setError(result.error);
                finish();
              },
            );
            setBusy(false);
          }}
        >
          <p className="text-sm">{t('disableBody')}</p>
          <Field
            label={t('code')}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
          />
          <div className="flex gap-2">
            <Button type="submit" variant="danger" busy={busy}>
              {t('disable')}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setState({ step: 'idle' })}>
              {tCommon('cancel')}
            </Button>
          </div>
        </form>
      ) : null}
    </Panel>
  );
}

export function PasswordPanel() {
  const t = useTranslations('Account.password');
  const tAuth = useTranslations('Auth');
  const message = useErrorMessage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [done, setDone] = useState(false);
  return (
    <Panel id="password-title" title={t('title')}>
      {error ? <Alert tone="error">{message(error)}</Alert> : null}
      {done ? <Alert tone="success">{t('success')}</Alert> : null}
      <form
        method="post"
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          setBusy(true);
          setError(null);
          setDone(false);
          const result = await apiRequest('POST', '/auth/password/change', {
            currentPassword: formText(data, 'currentPassword'),
            newPassword: formText(data, 'newPassword'),
          });
          setBusy(false);
          if (!result.ok) return setError(result.error);
          form.reset();
          setDone(true);
        }}
      >
        <PasswordField
          label={t('current')}
          name="currentPassword"
          autoComplete="current-password"
          required
        />
        <PasswordField
          label={t('new')}
          name="newPassword"
          autoComplete="new-password"
          hint={tAuth('passwordHint')}
          minLength={12}
          maxLength={128}
          required
        />
        <Button type="submit" busy={busy}>
          {t('submit')}
        </Button>
      </form>
    </Panel>
  );
}

interface SessionItem {
  id: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export function SessionsPanel() {
  const t = useTranslations('Account.sessions');
  const format = useFormatter();
  const router = useRouter();
  const message = useErrorMessage();
  const [items, setItems] = useState<SessionItem[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Rechargement explicite après une action : la liste vient toujours de l'API.
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let active = true;
    void apiRequest<{ items: SessionItem[] }>('GET', '/auth/sessions').then((result) => {
      if (!active) return;
      if (result.ok) setItems(result.data.items);
      else setError(result.error);
    });
    return () => {
      active = false;
    };
  }, [version]);

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const date = (value: string) =>
    format.dateTime(new Date(value), { dateStyle: 'medium', timeStyle: 'short', timeZone });

  return (
    <Panel id="sessions-title" title={t('title')}>
      {error ? <Alert tone="error">{message(error)}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {items ? (
        <ul className="divide-y divide-border">
          {items.map((session) => (
            <li key={session.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0 text-sm">
                <p className="truncate font-medium" title={session.userAgent ?? undefined}>
                  {session.userAgent ? session.userAgent.slice(0, 80) : t('unknownDevice')}
                  {session.current ? (
                    <span className="ms-2 rounded-full bg-bg px-2 py-0.5 text-xs font-semibold text-success-text">
                      {t('current')}
                    </span>
                  ) : null}
                </p>
                <p className="text-muted">
                  {t('ip')} : <span dir="ltr">{session.ip ?? '—'}</span> · {t('lastSeen')} :{' '}
                  {date(session.lastSeenAt)}
                </p>
                <p className="text-muted">
                  {t('created')} {date(session.createdAt)}
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={async () => {
                  setError(null);
                  const result = await apiRequest('DELETE', `/auth/sessions/${session.id}`);
                  if (!result.ok) return setError(result.error);
                  if (session.current) {
                    router.replace('/login');
                    router.refresh();
                    return;
                  }
                  reload();
                }}
              >
                {t('revoke')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <Button
        type="button"
        variant="secondary"
        onClick={async () => {
          setError(null);
          const result = await apiRequest<{ revoked: number }>(
            'POST',
            '/auth/sessions/revoke-all',
            {
              includeCurrent: false,
            },
          );
          if (!result.ok) return setError(result.error);
          setNotice(t('revokedOthers', { count: result.data.revoked }));
          reload();
        }}
      >
        {t('revokeOthers')}
      </Button>
    </Panel>
  );
}
