'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Alert, Button, Field, PasswordField, useErrorMessage } from '@/components/ui/form';
import { Link, useRouter } from '@/i18n/navigation';
import { type ApiError, apiRequest } from '@/lib/client-api';

const LINK = 'font-medium text-primary underline-offset-4 hover:underline';

function formValues(event: FormEvent<HTMLFormElement>): Record<string, string> {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const values: Record<string, string> = {};
  for (const [key, value] of data.entries()) if (typeof value === 'string') values[key] = value;
  return values;
}

/** État commun d'un formulaire : envoi en cours, erreur traduite. */
function useSubmission() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const message = useErrorMessage();
  return {
    busy,
    error: error ? message(error) : null,
    async run<T>(action: () => Promise<{ ok: true; data: T } | { ok: false; error: ApiError }>) {
      setBusy(true);
      setError(null);
      const result = await action();
      setBusy(false);
      if (!result.ok) setError(result.error);
      return result;
    },
  };
}

export function LoginForm() {
  const t = useTranslations('Auth');
  const router = useRouter();
  const submission = useSubmission();
  return (
    <form
      method="post"
      className="space-y-4"
      onSubmit={async (event) => {
        const values = formValues(event);
        const result = await submission.run(() =>
          apiRequest<{ mfaRequired: boolean }>('POST', '/auth/login', {
            email: values.email,
            password: values.password,
          }),
        );
        if (result.ok) {
          router.replace(result.data.mfaRequired ? '/mfa' : '/account');
          router.refresh();
        }
      }}
    >
      {submission.error ? <Alert tone="error">{submission.error}</Alert> : null}
      <Field label={t('email')} name="email" type="email" autoComplete="username" required />
      <PasswordField
        label={t('password')}
        name="password"
        autoComplete="current-password"
        required
      />
      <Button type="submit" busy={submission.busy} className="w-full">
        {t('login.submit')}
      </Button>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <Link href="/forgot-password" className={LINK}>
          {t('login.forgot')}
        </Link>
        <span>
          {t('login.noAccount')}{' '}
          <Link href="/register" className={LINK}>
            {t('login.registerLink')}
          </Link>
        </span>
      </div>
    </form>
  );
}

export function RegisterForm() {
  const t = useTranslations('Auth');
  const locale = useLocale();
  const submission = useSubmission();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  if (sentTo) {
    return (
      <div className="space-y-4">
        <Alert tone="success">
          <p className="font-semibold">{t('register.successTitle')}</p>
          <p className="mt-1">{t('register.successBody')}</p>
        </Alert>
        {resent ? <Alert tone="info">{t('register.resent')}</Alert> : null}
        {submission.error ? <Alert tone="error">{submission.error}</Alert> : null}
        <Button
          type="button"
          variant="secondary"
          busy={submission.busy}
          onClick={async () => {
            const result = await submission.run(() =>
              apiRequest('POST', '/auth/verify-email/resend', { email: sentTo, locale }),
            );
            if (result.ok) setResent(true);
          }}
        >
          {t('register.resend')}
        </Button>
        <p className="text-sm">
          <Link href="/login" className={LINK}>
            {t('backToLogin')}
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form
      method="post"
      className="space-y-4"
      onSubmit={async (event) => {
        const values = formValues(event);
        const email = values.email ?? '';
        const result = await submission.run(() =>
          apiRequest('POST', '/auth/register', {
            displayName: values.displayName,
            email,
            password: values.password,
            locale,
          }),
        );
        if (result.ok) setSentTo(email);
      }}
    >
      {submission.error ? <Alert tone="error">{submission.error}</Alert> : null}
      <Field
        label={t('register.displayName')}
        name="displayName"
        autoComplete="name"
        maxLength={80}
        required
      />
      <Field label={t('email')} name="email" type="email" autoComplete="email" required />
      <PasswordField
        label={t('password')}
        name="password"
        autoComplete="new-password"
        hint={t('passwordHint')}
        minLength={12}
        maxLength={128}
        required
      />
      <Button type="submit" busy={submission.busy} className="w-full">
        {t('register.submit')}
      </Button>
      <p className="text-sm">
        {t('register.haveAccount')}{' '}
        <Link href="/login" className={LINK}>
          {t('register.loginLink')}
        </Link>
      </p>
    </form>
  );
}

/** Confirmation explicite par un clic : un lien ouvert par un scanner d'emails ne valide rien. */
export function VerifyEmailForm({ token }: { token: string | null }) {
  const t = useTranslations('Auth');
  const submission = useSubmission();
  const [done, setDone] = useState(false);
  if (!token) return <Alert tone="error">{t('verify.missingToken')}</Alert>;
  if (done) {
    return (
      <div className="space-y-4">
        <Alert tone="success">{t('verify.success')}</Alert>
        <Link href="/login" className={LINK}>
          {t('register.loginLink')}
        </Link>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {submission.error ? <Alert tone="error">{submission.error}</Alert> : null}
      <Button
        type="button"
        busy={submission.busy}
        className="w-full"
        onClick={async () => {
          const result = await submission.run(() =>
            apiRequest('POST', '/auth/verify-email', { token }),
          );
          if (result.ok) setDone(true);
        }}
      >
        {t('verify.submit')}
      </Button>
    </div>
  );
}

export function ForgotPasswordForm() {
  const t = useTranslations('Auth');
  const locale = useLocale();
  const submission = useSubmission();
  const [done, setDone] = useState(false);
  if (done) {
    return (
      <div className="space-y-4">
        <Alert tone="success">{t('forgot.success')}</Alert>
        <Link href="/login" className={LINK}>
          {t('backToLogin')}
        </Link>
      </div>
    );
  }
  return (
    <form
      method="post"
      className="space-y-4"
      onSubmit={async (event) => {
        const values = formValues(event);
        const result = await submission.run(() =>
          apiRequest('POST', '/auth/password/forgot', { email: values.email, locale }),
        );
        if (result.ok) setDone(true);
      }}
    >
      {submission.error ? <Alert tone="error">{submission.error}</Alert> : null}
      <Field label={t('email')} name="email" type="email" autoComplete="email" required />
      <Button type="submit" busy={submission.busy} className="w-full">
        {t('forgot.submit')}
      </Button>
      <Link href="/login" className={`block text-sm ${LINK}`}>
        {t('backToLogin')}
      </Link>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string | null }) {
  const t = useTranslations('Auth');
  const submission = useSubmission();
  const [mismatch, setMismatch] = useState(false);
  const [done, setDone] = useState(false);
  if (!token) return <Alert tone="error">{t('verify.missingToken')}</Alert>;
  if (done) {
    return (
      <div className="space-y-4">
        <Alert tone="success">{t('reset.success')}</Alert>
        <Link href="/login" className={LINK}>
          {t('register.loginLink')}
        </Link>
      </div>
    );
  }
  return (
    <form
      method="post"
      className="space-y-4"
      onSubmit={async (event) => {
        const values = formValues(event);
        if (values.newPassword !== values.confirmPassword) {
          setMismatch(true);
          return;
        }
        setMismatch(false);
        const result = await submission.run(() =>
          apiRequest('POST', '/auth/password/reset', { token, newPassword: values.newPassword }),
        );
        if (result.ok) setDone(true);
      }}
    >
      {mismatch ? <Alert tone="error">{t('reset.mismatch')}</Alert> : null}
      {submission.error ? <Alert tone="error">{submission.error}</Alert> : null}
      <PasswordField
        label={t('reset.newPassword')}
        name="newPassword"
        autoComplete="new-password"
        hint={t('passwordHint')}
        minLength={12}
        maxLength={128}
        required
      />
      <PasswordField
        label={t('reset.confirmPassword')}
        name="confirmPassword"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        required
      />
      <Button type="submit" busy={submission.busy} className="w-full">
        {t('reset.submit')}
      </Button>
    </form>
  );
}

export function MfaChallengeForm() {
  const t = useTranslations('Auth');
  const router = useRouter();
  const submission = useSubmission();
  const [recovery, setRecovery] = useState(false);
  return (
    <form
      method="post"
      className="space-y-4"
      onSubmit={async (event) => {
        const values = formValues(event);
        const body = recovery
          ? { recoveryCode: (values.recoveryCode ?? '').trim().toUpperCase() }
          : { code: (values.code ?? '').replace(/\s/g, '') };
        const result = await submission.run(() => apiRequest('POST', '/auth/mfa/verify', body));
        if (result.ok) {
          router.replace('/account');
          router.refresh();
        }
      }}
    >
      {submission.error ? <Alert tone="error">{submission.error}</Alert> : null}
      {recovery ? (
        <Field
          key="recovery"
          label={t('mfa.recoveryCode')}
          name="recoveryCode"
          autoComplete="off"
          spellCheck={false}
          required
        />
      ) : (
        <Field
          key="code"
          label={t('mfa.code')}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
        />
      )}
      <Button type="submit" busy={submission.busy} className="w-full">
        {t('mfa.submit')}
      </Button>
      <button
        type="button"
        className={`text-sm ${LINK}`}
        onClick={() => setRecovery((value) => !value)}
      >
        {recovery ? t('mfa.useCode') : t('mfa.useRecovery')}
      </button>
    </form>
  );
}
