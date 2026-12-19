import { getFormatter, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { MyCertificate } from '@/lib/assessment';
import { requireUser, resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function CertificatesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await resolveLocale(params);
  await requireUser(locale);
  const [result, t, format] = await Promise.all([
    serverApiJson<{ items: MyCertificate[] }>('/learning/certificates'),
    getTranslations('Assessment'),
    getFormatter(),
  ]);
  if (!result.ok) throw new Error('certificates_unavailable');
  const items = result.data.items;
  return (
    <main id="main" className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('myCertificates')}</h1>
      <p className="text-muted">{t('notAccredited')}</p>
      {items.length === 0 ? (
        <p>{t('noCertificate')}</p>
      ) : (
        <ul className="space-y-3">
          {items.map((c) => (
            <li key={c.code} className="space-y-2 rounded-lg border border-border bg-surface p-4">
              <h2 className="font-semibold">
                <Link href={`/catalog/${c.courseSlug}`} className="text-primary underline">
                  {c.courseTitle}
                </Link>
              </h2>
              <p className="text-sm text-muted">
                {c.holderName} · {format.dateTime(new Date(c.issuedAt), { dateStyle: 'long' })}
                {c.revoked ? ` · ${t('certificateRevoked')}` : ''}
              </p>
              <p className="flex flex-wrap gap-4 text-sm">
                <a
                  href={`/api/v1/learning/certificates/${c.code}/pdf`}
                  className="text-primary underline"
                  download
                >
                  {t('downloadPdf')}
                </a>
                <Link href={`/verify/${c.code}`} className="text-primary underline">
                  {t('verifyLink')}
                </Link>
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
