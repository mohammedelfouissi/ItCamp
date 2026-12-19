import { NextRequest } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';
import { buildContentSecurityPolicy, generateNonce, originOf } from './lib/csp';

const handleI18nRouting = createMiddleware(routing);

/**
 * Next.js 16 : `proxy` remplace `middleware`. Négociation de langue (next-intl) et CSP à nonce :
 * un nonce par requête, transmis à Next.js par l'en-tête de requête `Content-Security-Policy`
 * (Next l'applique à ses propres scripts) et renvoyé au navigateur dans la réponse.
 */
export default function proxy(request: NextRequest) {
  const nonce = generateNonce();
  const forwardedProto = request.headers.get('x-forwarded-proto');
  const csp = buildContentSecurityPolicy(nonce, {
    isDev: process.env.NODE_ENV === 'development',
    https: (forwardedProto ?? request.nextUrl.protocol.replace(':', '')) === 'https',
    // Origine du stockage des médias (URLs présignées), lue à l'exécution : jamais incluse dans le build.
    mediaOrigin: originOf(process.env.MEDIA_PUBLIC_ORIGIN),
  });

  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', csp);
  const response = handleI18nRouting(new NextRequest(request, { headers }));
  response.headers.set('content-security-policy', csp);
  return response;
}

// Aucun fichier n'est servi à la racine : un chemin avec un point (/robots.txt) reçoit aussi la CSP de la page 404.
export const config = {
  matcher: '/((?!api|_next|_vercel).*)',
};
