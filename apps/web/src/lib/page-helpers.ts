import 'server-only';
import { setRequestLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { getSession, type SessionState } from './server-api';

export async function resolveLocale(params: Promise<{ locale: string }>): Promise<Locale> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return locale;
}

/** Pages réservées aux visiteurs non connectés (connexion, inscription…). */
export async function requireGuest(locale: Locale): Promise<void> {
  const session = await getSession();
  if (session.status === 'authenticated' || session.status === 'mfa_enrollment_required') {
    redirect({ href: '/account', locale });
  }
  if (session.status === 'mfa_required') redirect({ href: '/mfa', locale });
}

/** Pages authentifiées : l'état est toujours vérifié par l'API, jamais supposé côté client. */
export async function requireUser(
  locale: Locale,
): Promise<Extract<SessionState, { status: 'authenticated' }>> {
  const session = await getSession();
  if (session.status === 'mfa_required') redirect({ href: '/mfa', locale });
  if (session.status !== 'authenticated') redirect({ href: '/login', locale });
  return session as Extract<SessionState, { status: 'authenticated' }>;
}

/** Jeton d'un lien d'email : 43 caractères base64url, sinon ignoré. */
export function tokenParam(value: string | string[] | undefined): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}
