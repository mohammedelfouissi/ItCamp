import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

export default async function NotFound() {
  const t = await getTranslations('NotFound');
  return (
    <main id="main" className="mx-auto flex max-w-xl flex-col justify-center px-4 py-16">
      <p className="text-sm font-semibold text-primary">404</p>
      <h1 className="mt-2 text-3xl font-bold">{t('title')}</h1>
      <p className="mt-4 text-muted">{t('body')}</p>
      <Link
        href="/"
        className="mt-8 inline-flex w-fit items-center rounded-md bg-button px-4 py-2 font-medium text-primary-foreground hover:bg-button-hover"
      >
        {t('back')}
      </Link>
    </main>
  );
}
