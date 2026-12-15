'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { apiRequest } from '@/lib/client-api';

export function LogoutButton({ className = '' }: { className?: string }) {
  const t = useTranslations('Nav');
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await apiRequest('POST', '/auth/logout');
        router.replace('/login');
        router.refresh();
      }}
      className={`rounded-md px-2 py-1 text-sm text-muted hover:bg-border hover:text-fg ${className}`}
    >
      {t('logout')}
    </button>
  );
}
