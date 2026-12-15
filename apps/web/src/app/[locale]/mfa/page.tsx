import { getTranslations } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell';
import { MfaChallengeForm } from '@/components/auth/auth-forms';
import { redirect } from '@/i18n/navigation';
import { resolveLocale } from '@/lib/page-helpers';
import { getSession } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function MfaPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const session = await getSession();
  if (session.status === 'anonymous') redirect({ href: '/login', locale });
  if (session.status !== 'mfa_required') redirect({ href: '/account', locale });
  const t = await getTranslations('Auth');
  return (
    <AuthShell title={t('mfa.title')} intro={t('mfa.body')}>
      <MfaChallengeForm />
    </AuthShell>
  );
}
