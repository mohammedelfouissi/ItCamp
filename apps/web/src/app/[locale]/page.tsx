import { BookOpenCheck, Hammer, Repeat } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { StatusBadge } from '@/components/status-badge';
import type { Locale } from '@/i18n/routing';
import { fetchApiStatus } from '@/lib/api-status';

// L'état des services est lu à chaque requête : jamais de valeur mise en cache ou inventée.
export const dynamic = 'force-dynamic';

const PILLARS = [
  { key: 'paths', Icon: BookOpenCheck },
  { key: 'practice', Icon: Hammer },
  { key: 'retention', Icon: Repeat },
] as const;

export default function HomePage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return <Home locale={locale} />;
}

async function Home({ locale }: { locale: Locale }) {
  const [t, tCommon, tStatus, status] = await Promise.all([
    getTranslations('Home'),
    getTranslations('Common'),
    getTranslations('Status'),
    fetchApiStatus(),
  ]);

  return (
    <>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <p className="text-xl font-bold tracking-tight">
            {tCommon('brand')}
            <span className="ms-2 text-sm font-medium text-muted">{tCommon('slogan')}</span>
          </p>
          <LanguageSwitcher current={locale} />
        </div>
      </header>

      <main id="main" className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <section aria-labelledby="headline" className="max-w-3xl">
          <h1 id="headline" className="text-4xl font-bold tracking-tight sm:text-5xl">
            {t('headline')}
          </h1>
          <p className="mt-6 text-lg leading-relaxed text-muted">{t('intro')}</p>
          <p className="mt-6 rounded-lg border border-border bg-surface p-4 text-sm">
            {t('buildNotice')}
          </p>
        </section>

        <section aria-labelledby="pillars" className="mt-16">
          <h2 id="pillars" className="text-2xl font-semibold">
            {t('pillarsTitle')}
          </h2>
          <ul className="mt-6 grid gap-4 md:grid-cols-3">
            {PILLARS.map(({ key, Icon }) => (
              <li key={key} className="rounded-lg border border-border bg-surface p-6 shadow-sm">
                <Icon aria-hidden="true" className="size-6 text-accent-text" />
                <h3 className="mt-4 font-semibold">{t(`pillars.${key}.title`)}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  {t(`pillars.${key}.body`)}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="status" className="mt-16">
          <h2 id="status" className="text-2xl font-semibold">
            {tStatus('title')}
          </h2>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <StatusBadge status={status} label={tStatus(status)} />
            <p className="text-sm text-muted">{tStatus('detail')}</p>
          </div>
        </section>
      </main>
    </>
  );
}
