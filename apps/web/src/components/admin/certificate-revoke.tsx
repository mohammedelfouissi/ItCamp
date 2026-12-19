'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Alert, Button, Field, useErrorMessage } from '@/components/ui/form';
import { CERTIFICATE_CODE } from '@/lib/assessment';
import { apiRequest, type ApiError } from '@/lib/client-api';

interface AdminCertificate {
  code: string;
  holderName: string;
  holderEmail: string;
  courseTitle: string;
  issuedAt: string;
  revocation: { reason: string; revokedAt: string; by: string | null } | null;
}

/** Recherche d'un certificat par identifiant et révocation définitive, motivée et journalisée. */
export function CertificateRevokePanel() {
  const t = useTranslations('Assessment');
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const reasonId = useId();
  const [code, setCode] = useState('');
  const [cert, setCert] = useState<AdminCertificate | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<ApiError | null>(null);
  const [notFound, setNotFound] = useState(false);

  return (
    <section aria-labelledby="cert-admin" className="space-y-3">
      <h2 id="cert-admin" className="text-xl font-semibold">
        {t('certificatesAdmin')}
      </h2>
      <form
        method="post"
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setCert(null);
          setError(null);
          const value = code.trim().toUpperCase();
          if (!CERTIFICATE_CODE.test(value)) return setNotFound(true);
          const r = await apiRequest<AdminCertificate>('GET', `/admin/certificates/${value}`);
          if (!r.ok) {
            if (r.error.status === 404) return setNotFound(true);
            return setError(r.error);
          }
          setNotFound(false);
          setCert(r.data);
        }}
      >
        <Field
          label={t('identifier')}
          value={code}
          dir="ltr"
          maxLength={26}
          required
          onChange={(e) => setCode(e.target.value)}
        />
        <Button type="submit">{t('find')}</Button>
      </form>
      {notFound ? <Alert tone="info">{t('certificateUnknown')}</Alert> : null}
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {cert ? (
        <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
          <p>
            <span className="font-medium">{cert.holderName}</span> ({cert.holderEmail}) ·{' '}
            {cert.courseTitle} · {format.dateTime(new Date(cert.issuedAt), { dateStyle: 'long' })}
          </p>
          {cert.revocation ? (
            <Alert tone="info">
              {t('revokedOn', {
                date: format.dateTime(new Date(cert.revocation.revokedAt), { dateStyle: 'long' }),
                reason: cert.revocation.reason,
              })}
            </Alert>
          ) : (
            <form
              method="post"
              className="space-y-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!window.confirm(t('confirmRevoke'))) return;
                const r = await apiRequest<AdminCertificate>(
                  'POST',
                  `/admin/certificates/${cert.code}/revoke`,
                  {
                    reason: reason.trim(),
                  },
                );
                if (!r.ok) return setError(r.error);
                setCert(r.data);
                setReason('');
              }}
            >
              <label htmlFor={reasonId} className="block text-sm font-medium">
                {t('revokeReason')}
              </label>
              <textarea
                id={reasonId}
                required
                minLength={3}
                maxLength={500}
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="block w-full rounded-md border border-border bg-bg px-3 py-2"
              />
              <Button type="submit" variant="danger" disabled={reason.trim().length < 3}>
                {t('revoke')}
              </Button>
            </form>
          )}
        </div>
      ) : null}
    </section>
  );
}
