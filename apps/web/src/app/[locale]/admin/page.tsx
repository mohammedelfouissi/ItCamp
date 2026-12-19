import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AiAdminPanel } from '@/components/ai/ai-admin';
import { AuditPanel, UsersPanel } from '@/components/admin/admin-panels';
import { CertificateRevokePanel } from '@/components/admin/certificate-revoke';
import { Link } from '@/i18n/navigation';
import { requireUser, resolveLocale } from '@/lib/page-helpers';

export const dynamic = 'force-dynamic';

/** L'affichage suit les permissions renvoyées par l'API ; l'API reste seule juge de chaque action. */
export default async function AdminPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const { user } = await requireUser(locale);
  const canReadUsers = user.permissions.includes('user:read');
  const canReadAudit = user.permissions.includes('audit:read');
  const canRevoke = user.permissions.includes('certificate:revoke');
  const canManageAi = user.permissions.includes('ai:manage');
  if (!canReadUsers && !canReadAudit && !canRevoke && !canManageAi) notFound();
  const t = await getTranslations('Admin');
  return (
    <main id="main" className="mx-auto max-w-6xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
      {user.permissions.includes('category:manage') ? (
        <p>
          <Link href="/admin/catalog" className="text-primary underline">
            {t('catalogLink')}
          </Link>
        </p>
      ) : null}
      {canReadUsers ? (
        <UsersPanel
          currentUserId={user.id}
          canAssignAdmin={user.permissions.includes('role:assign:admin')}
          canAssign={user.permissions.includes('role:assign:basic')}
          canUpdate={user.permissions.includes('user:update')}
        />
      ) : null}
      {canRevoke ? <CertificateRevokePanel /> : null}
      {canManageAi ? <AiAdminPanel /> : null}
      {canReadAudit ? <AuditPanel /> : null}
    </main>
  );
}
