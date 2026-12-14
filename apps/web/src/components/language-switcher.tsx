import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';

/** Liens de changement de langue (navigation réelle, pas de bouton factice). */
export async function LanguageSwitcher({ current }: { current: Locale }) {
  const t = await getTranslations('Common');
  return (
    <nav aria-label={t('languageSwitcher')}>
      <ul className="flex gap-1 text-sm">
        {routing.locales.map((locale) => (
          <li key={locale}>
            <Link
              href="/"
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
