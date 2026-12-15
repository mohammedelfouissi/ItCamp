'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';

/** Liens de changement de langue : la page courante est conservée (navigation réelle). */
export function LanguageSwitcher() {
  const t = useTranslations('Common');
  const current = useLocale();
  const pathname = usePathname();
  return (
    <nav aria-label={t('languageSwitcher')}>
      <ul className="flex gap-1 text-sm">
        {routing.locales.map((locale) => (
          <li key={locale}>
            <Link
              href={pathname}
              locale={locale}
              lang={locale}
              aria-current={locale === current ? 'true' : undefined}
              className={`inline-flex min-h-6 min-w-6 items-center rounded-md px-2 py-1 hover:bg-border ${
                locale === current ? 'font-semibold text-primary' : 'text-muted'
              }`}
            >
              {t(`languages.${locale}`)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
