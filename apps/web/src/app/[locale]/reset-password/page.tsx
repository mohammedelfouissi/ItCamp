import { getTranslations } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell';
import { ResetPasswordForm } from '@/components/auth/auth-forms';
import { resolveLocale, tokenParam } from '@/lib/page-helpers';

export const dynamic = 'force-dynamic';

export default async function ResetPasswordPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await resolveLocale(params);
  const [t, query] = await Promise.all([getTranslations('Auth'), searchParams]);
  return (
    <AuthShell title={t('reset.title')}>
      <ResetPasswordForm token={tokenParam(query.token)} />
    </AuthShell>
  );
}
