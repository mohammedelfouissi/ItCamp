import { getTranslations } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell';
import { RegisterForm } from '@/components/auth/auth-forms';
import { requireGuest, resolveLocale } from '@/lib/page-helpers';

export const dynamic = 'force-dynamic';

export default async function RegisterPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  await requireGuest(locale);
  const t = await getTranslations('Auth');
  return (
    <AuthShell title={t('register.title')}>
      <RegisterForm />
    </AuthShell>
  );
}
