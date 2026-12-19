'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  useId,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ApiError } from '@/lib/client-api';

const INPUT_CLASS =
  'mt-1 block w-full rounded-md border border-border bg-surface px-3 py-2 text-fg shadow-sm ' +
  'placeholder:text-muted aria-[invalid=true]:border-error';

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  hint?: string;
}

/** Champ libellé ; l'aide est reliée par aria-describedby (WCAG 1.3.1, 3.3.2). */
export function Field({ label, hint, className, ...input }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input id={id} aria-describedby={hintId} className={INPUT_CLASS} {...input} />
      {hint ? (
        <p id={hintId} className="mt-1 text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function PasswordField({ label, hint, className, ...input }: FieldProps) {
  const t = useTranslations('Auth');
  const id = useId();
  const [visible, setVisible] = useState(false);
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          aria-describedby={hintId}
          className={`${INPUT_CLASS} pe-11`}
          {...input}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? t('hidePassword') : t('showPassword')}
          aria-pressed={visible}
          className="absolute inset-y-0 end-0 flex w-10 items-center justify-center rounded-md text-muted hover:text-fg"
        >
          {visible ? (
            <EyeOff aria-hidden="true" className="size-4" />
          ) : (
            <Eye aria-hidden="true" className="size-4" />
          )}
        </button>
      </div>
      {hint ? (
        <p id={hintId} className="mt-1 text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

type Variant = 'primary' | 'secondary' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-button text-primary-foreground hover:bg-button-hover',
  secondary: 'border border-border bg-surface text-fg hover:bg-bg',
  danger: 'border border-error bg-surface text-error-text hover:bg-bg',
};

const noSubscription = () => () => {};

/** Faux dans le HTML du serveur, vrai dès que React a pris la main sur le composant. */
function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}

/**
 * Un bouton `type="button"` n'agit que par JavaScript : il reste inactif tant que la page n'est pas prête, sinon un clic
 * trop rapide serait perdu sans aucun retour. Son apparence ne change pas pendant ce court instant.
 */
export function Button({
  variant = 'primary',
  busy = false,
  className = '',
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  const hydrated = useHydrated();
  const off = Boolean(disabled) || busy;
  return (
    <button
      {...props}
      disabled={off || (props.type === 'button' && !hydrated)}
      aria-busy={busy || undefined}
      className={`inline-flex min-h-10 items-center justify-center rounded-md px-4 py-2 text-sm font-semibold ${off ? 'cursor-not-allowed opacity-60' : ''} ${VARIANTS[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

/** Message d'état : `alert` pour les erreurs (annoncées immédiatement), `status` sinon. */
export function Alert({
  tone,
  children,
}: {
  tone: 'error' | 'success' | 'info';
  children: ReactNode;
}) {
  const styles = {
    error: 'border-error text-error-text',
    success: 'border-success text-success-text',
    info: 'border-border text-fg',
  }[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-md border bg-surface p-3 text-sm ${styles}`}
    >
      {children}
    </div>
  );
}

const KNOWN_CODES = new Set([
  'unsupported_type',
  'file_too_large',
  'upload_expired',
  'upload_missing',
  'upload_mismatch',
  'upload_failed',
  'media_busy',
  'media_quarantined',
  'media_not_ready',
  'invalid_media',
  'invalid_chapters',
  'invalid_subtitles',
  'invalid_lang',
  'not_a_video',
  'not_a_file',
  'invalid_credentials',
  'email_not_verified',
  'invalid_token',
  'mfa_invalid_code',
  'mfa_already_enabled',
  'mfa_not_pending',
  'reauth_failed',
  'password_too_short',
  'password_too_long',
  'password_too_common',
  'password_contains_email',
  'forbidden',
  'self_role_change',
  'last_super_admin',
  'invalid_status_change',
  'mfa_enrollment_required',
  'version_conflict',
  'course_locked',
  'slug_taken',
  'slug_locked',
  'invalid_slug',
  'forbidden_transition',
  'course_empty',
  'invalid_publish_at',
  'invalid_content',
  'invalid_structure',
  'invalid_reference',
  'in_use',
  'invalid_parent',
  'limit_reached',
  'duplicate_course',
  'not_found',
  'enrollment_required',
  'not_enrolled',
  'name_taken',
  'invalid_question',
  'invalid_rubric',
  'invalid_grade',
  'invalid_answer',
  'attempt_expired',
  'attempt_closed',
  'attempts_exhausted',
  'quiz_empty',
  'empty_submission',
  'invalid_github_url',
  'already_accepted',
  'certificate_not_eligible',
  'invalid_certificate_name',
  'already_revoked',
  'ai_unavailable',
  'overloaded',
  'ai_disabled',
  'ai_not_configured',
  'ai_budget_exhausted',
  'ai_quota_exceeded',
  'ai_blocked',
  'ai_question_required',
  'ai_course_required',
  'ai_lesson_required',
  'ai_lesson_empty',
  'ai_nothing_to_review',
  'ai_no_result',
  'ai_draft_decided',
  'ai_deck_required',
]);

/** Traduit une erreur d'API en message lisible ; aucun détail technique n'est affiché. */
export function useErrorMessage(): (error: ApiError) => string {
  const t = useTranslations('Errors');
  return (error) => {
    if (error.code === 'network_error') return t('network');
    if (error.code === 'ai_quota_exceeded') return t(error.code);
    if (error.code === 'rate_limited' || error.status === 429) {
      return t('rate_limited', { seconds: error.retryAfterSeconds ?? 60 });
    }
    if (error.code && KNOWN_CODES.has(error.code)) return t(error.code);
    if (error.status === 401) return t('session_expired');
    if (error.status === 403) return t('forbidden');
    if (error.status === 400) return t('validation');
    return t('generic');
  };
}
