import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import { CERTIFICATE_CODE } from '@/lib/assessment';
import { resolveLocale } from '@/lib/page-helpers';
import { serverApiJson } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

interface Verification {
  code: string;
  holderName: string;
  courseTitle: string;
  issuedAt: string;
  status: 'VALID' | 'REVOKED';
  revokedAt: string | null;
}

/** Vérification publique d'un certificat (FR-CERT-1) : aucune donnée personnelle au-delà du nom imprimé. */
export default async function VerifyCertificatePage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  await resolveLocale(params);
  const { code } = await params;
  const [t, format] = await Promise.all([getTranslations('Assessment'), getFormatter()]);
  if (!CERTIFICATE_CODE.test(code)) notFound();
  const result = await serverApiJson<Verification>(`/certificates/${code}`);
  if (!result.ok && result.status !== 404) throw new Error('verify_unavailable');
  const cert = result.ok ? result.data : null;
  return (
    <main id="main" className="mx-auto max-w-2xl space-y-6 px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('verifyTitle')}</h1>
      {cert ? (
        <section
          aria-labelledby="verdict"
          className={`space-y-3 rounded-lg border-2 bg-surface p-6 ${cert.status === 'VALID' ? 'border-success' : 'border-error'}`}
        >
          <h2
            id="verdict"
            className={`text-xl font-semibold ${cert.status === 'VALID' ? 'text-success-text' : 'text-error-text'}`}
          >
            {cert.status === 'VALID' ? t('certificateValid') : t('certificateRevoked')}
          </h2>
          <dl className="grid gap-2 sm:grid-cols-[auto_1fr] sm:gap-x-6">
            <dt className="text-muted">{t('holder')}</dt>
            <dd className="font-medium">{cert.holderName}</dd>
            <dt className="text-muted">{t('course')}</dt>
            <dd>{cert.courseTitle}</dd>
            <dt className="text-muted">{t('issuedAt')}</dt>
            <dd>{format.dateTime(new Date(cert.issuedAt), { dateStyle: 'long' })}</dd>
            {cert.revokedAt ? (
              <>
                <dt className="text-muted">{t('revokedAt')}</dt>
                <dd>{format.dateTime(new Date(cert.revokedAt), { dateStyle: 'long' })}</dd>
              </>
            ) : null}
            <dt className="text-muted">{t('identifier')}</dt>
            <dd className="font-mono" dir="ltr">
              {cert.code}
            </dd>
          </dl>
        </section>
      ) : (
        <section className="rounded-lg border-2 border-error bg-surface p-6">
          <h2 className="text-xl font-semibold text-error-text">{t('certificateUnknown')}</h2>
        </section>
      )}
      <p className="text-sm text-muted">{t('notAccredited')}</p>
    </main>
  );
}
