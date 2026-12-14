import { defineRouting } from 'next-intl/routing';

export const locales = ['fr', 'en', 'ar'] as const;
export type Locale = (typeof locales)[number];

export const routing = defineRouting({
  locales,
  defaultLocale: 'fr',
});

const RTL_LOCALES: ReadonlySet<Locale> = new Set(['ar']);

/** Sens d'écriture d'une locale (NFR-7 : interfaces RTL et LTR). */
export function getDirection(locale: Locale): 'rtl' | 'ltr' {
  return RTL_LOCALES.has(locale) ? 'rtl' : 'ltr';
}
