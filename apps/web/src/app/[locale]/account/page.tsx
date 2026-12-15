import { getTranslations } from 'next-intl/server';
import { MfaPanel, Panel, PasswordPanel, SessionsPanel } from '@/components/account/account-panels';
import { requireUser, resolveLocale } from '@/lib/page-helpers';

export const dynamic = 'force-dynamic';

const PRIVILEGED = new Set(['admin', 'super_admin']);

export default async function AccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const { user } = await requireUser(locale);
  const t = await getTranslations('Account');
  const enrollmentRequired = !user.mfaEnabled && user.roles.some((role) => PRIVILEGED.has(role));

  return (
    <main id="main" className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
      {enrollmentRequired ? (
        <p
          role="status"
          className="rounded-md border border-warning bg-surface p-3 text-sm text-warning-text"
        >
          {t('enrollmentRequired')}
        </p>
      ) : null}
      <Panel id="profile-title" title={t('profile')}>
        <dl className="grid gap-3 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="font-medium text-muted">{t('displayName')}</dt>
          <dd>{user.displayName ?? '—'}</dd>
          <dt className="font-medium text-muted">{t('email')}</dt>
          <dd>
            <span dir="ltr">{user.email}</span>
          </dd>
          <dt className="font-medium text-muted">{t('roles')}</dt>
          <dd>
            <ul className="flex flex-wrap gap-1">
              {user.roles.map((role) => (
                <li key={role} className="rounded-full border border-border px-2 py-0.5 text-xs">
                  {t.has(`roleNames.${role}`) ? t(`roleNames.${role}`) : role}
                </li>
              ))}
            </ul>
          </dd>
        </dl>
      </Panel>
      <MfaPanel enabled={user.mfaEnabled} />
      <PasswordPanel />
      <SessionsPanel />
    </main>
  );
}
