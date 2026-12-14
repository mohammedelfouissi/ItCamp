import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

// Next.js 16 : le fichier « proxy » remplace « middleware ». Il gère la négociation de langue.
export default createMiddleware(routing);

export const config = {
  matcher: '/((?!api|_next|_vercel|.*\\..*).*)',
};
