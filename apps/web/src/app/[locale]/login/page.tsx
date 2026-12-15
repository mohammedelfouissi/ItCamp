import { getTranslations } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell';
import { LoginForm } from '@/components/auth/auth-forms';
import { requireGuest, resolveLocale } from '@/lib/page-helpers';

export const dynamic = 'force-dynamic';

export default async function LoginPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireGuest(locale);
  const t = await getTranslations('Auth');
  return (
    <AuthShell title={t('login.title')}>
      <LoginForm />
    </AuthShell>
  );
}
