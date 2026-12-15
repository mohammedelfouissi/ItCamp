import { getTranslations } from 'next-intl/server';
import { LogoutButton } from '@/components/auth/logout-button';
import { LanguageSwitcher } from '@/components/language-switcher';
import { Link } from '@/i18n/navigation';
import type { SessionState } from '@/lib/server-api';

const NAV_LINK = 'rounded-md px-2 py-1 text-sm text-muted hover:bg-border hover:text-fg';

/** En-tête commun : les liens dépendent de l'état réel de la session, résolu côté serveur. */
export async function SiteHeader({ session }: { session: SessionState }) {
  const [t, tCommon] = await Promise.all([getTranslations('Nav'), getTranslations('Common')]);
  const user = session.status === 'authenticated' ? session.user : null;
  const canAdmin = user?.permissions.includes('user:read') ?? false;
  const canStudio = ['course:create', 'course:review', 'course:publish'].some(
    (p) => user?.permissions.includes(p) ?? false,
  );
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <Link href="/" className="text-xl font-bold tracking-tight">
          {tCommon('brand')}
          <span className="ms-2 text-sm font-medium text-muted">{tCommon('slogan')}</span>
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <nav aria-label={t('main')}>
            <ul className="flex flex-wrap items-center gap-1">
              <li>
                <Link href="/catalog" className={NAV_LINK}>
                  {t('catalog')}
                </Link>
              </li>
              {canStudio ? (
                <li>
                  <Link href="/studio" className={NAV_LINK}>
                    {t('studio')}
                  </Link>
                </li>
              ) : null}
              {user ? (
                <>
                  <li>
                    <Link href="/account" className={NAV_LINK}>
                      {t('account')}
                    </Link>
                  </li>
                  {canAdmin ? (
                    <li>
                      <Link href="/admin" className={NAV_LINK}>
                        {t('admin')}
                      </Link>
                    </li>
                  ) : null}
                  <li>
                    <LogoutButton />
                  </li>
                </>
              ) : session.status === 'mfa_required' ? (
                <li>
                  <LogoutButton />
                </li>
              ) : (
                <>
                  <li>
                    <Link href="/login" className={NAV_LINK}>
                      {t('login')}
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/register"
                      className="rounded-md bg-button px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-button-hover"
                    >
                      {t('register')}
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </nav>
          <LanguageSwitcher />
        </div>
      </div>
    </header>
  );
}
