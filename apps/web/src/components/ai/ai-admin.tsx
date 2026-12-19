'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { apiRequest, type ApiError } from '@/lib/client-api';

interface Overview {
  configured: boolean;
  enabled: boolean;
  info: {
    provider: string;
    external: boolean;
    chat_model: string;
    embedding_model: string;
  } | null;
  usage: { budget: number; tokens: number; users: number; operations: { requests: number }[] };
  index: { chunks: number; indexed: number };
}

/** Administration de l'assistant : interrupteur, fournisseur réel, consommation du mois et état de l'index. */
export function AiAdminPanel() {
  const t = useTranslations('Ai');
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const [data, setData] = useState<Overview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    let alive = true;
    void apiRequest<Overview>('GET', '/admin/ai').then((r) => {
      if (!alive) return;
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, []);

  const toggle = async (enabled: boolean) => {
    setBusy(true);
    const r = await apiRequest<Overview>('PUT', '/admin/ai/settings', { enabled });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setError(null);
    setData(r.data);
  };

  const rows: [string, string][] = data
    ? [
        [
          t('adminProvider'),
          data.info
            ? `${data.info.provider} (${data.info.external ? t('adminExternal') : t('adminLocal')}) · ${data.info.chat_model} · ${data.info.embedding_model}`
            : t('adminUnreachable'),
        ],
        [
          t('adminTokens'),
          `${format.number(data.usage.tokens)} / ${format.number(data.usage.budget)}`,
        ],
        [
          t('adminRequests'),
          format.number(data.usage.operations.reduce((n, o) => n + o.requests, 0)),
        ],
        [t('adminUsers'), format.number(data.usage.users)],
        [
          t('adminIndex'),
          `${format.number(data.index.indexed)} / ${format.number(data.index.chunks)}`,
        ],
      ]
    : [];

  return (
    <section aria-labelledby="ai-admin" className="space-y-3">
      <h2 id="ai-admin" className="text-xl font-semibold">
        {t('adminTitle')}
      </h2>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {data === null ? null : !data.configured ? (
        <Alert tone="info">{t('adminNotConfigured')}</Alert>
      ) : (
        <>
          <p role="status">{data.enabled ? t('adminOn') : t('adminOff')}</p>
          {data.info?.external ? <p className="text-sm">{t('adminExternalHint')}</p> : null}
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[14rem_1fr]">
            {rows.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <Button
            variant={data.enabled ? 'danger' : 'primary'}
            busy={busy}
            onClick={() => void toggle(!data.enabled)}
          >
            {data.enabled ? t('adminDisable') : t('adminEnable')}
          </Button>
        </>
      )}
    </section>
  );
}
