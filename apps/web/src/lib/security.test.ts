import { describe, expect, it } from 'vitest';
import { buildTargetUrl, forwardRequestHeaders, forwardResponseHeaders } from './api-proxy';
import { formText, readCsrfToken } from './client-api';
import { buildContentSecurityPolicy, generateNonce, originOf } from './csp';

describe('proxy API même origine', () => {
  const base = 'http://api:4000/api/v1';

  it('construit l URL cible avec la query string', () => {
    expect(buildTargetUrl(base, ['auth', 'me'], '?x=1')?.toString()).toBe(
      'http://api:4000/api/v1/auth/me?x=1',
    );
  });

  it('refuse la traversée de chemin et les segments inattendus', () => {
    expect(buildTargetUrl(base, ['..', 'internal'], '')).toBeNull();
    expect(buildTargetUrl(base, ['auth', '.'], '')).toBeNull();
    expect(buildTargetUrl(base, ['a%2F..'], '')).toBeNull();
    expect(buildTargetUrl(base, ['http:', '', 'evil.example'], '')).toBeNull();
    expect(buildTargetUrl(base, [], '')).toBeNull();
  });

  it('ne transmet que les en-têtes autorisés à l API', () => {
    const incoming = new Headers({
      cookie: 'itc_sid=abc',
      'x-csrf-token': 't',
      origin: 'http://localhost:3000',
      host: 'evil.example',
      authorization: 'Bearer x',
      'x-forwarded-for': '203.0.113.7',
      'x-internal-admin': '1',
    });
    const forwarded = forwardRequestHeaders(incoming);
    expect(forwarded.get('cookie')).toBe('itc_sid=abc');
    expect(forwarded.get('x-csrf-token')).toBe('t');
    expect(forwarded.get('x-forwarded-for')).toBe('203.0.113.7');
    expect(forwarded.get('host')).toBeNull();
    expect(forwarded.get('authorization')).toBeNull();
    expect(forwarded.get('x-internal-admin')).toBeNull();
  });

  it('relaie chaque Set-Cookie et filtre les en-têtes de réponse', () => {
    const upstream = new Headers();
    upstream.append('set-cookie', 'itc_sid=a; HttpOnly');
    upstream.append('set-cookie', 'itc_csrf=b');
    upstream.set('content-type', 'application/json');
    upstream.set('x-powered-by', 'Express');
    const headers = forwardResponseHeaders(upstream);
    expect(headers.getSetCookie()).toEqual(['itc_sid=a; HttpOnly', 'itc_csrf=b']);
    expect(headers.get('x-powered-by')).toBeNull();
  });
});

describe('CSP à nonce', () => {
  it('autorise les scripts par nonce uniquement, sans unsafe-inline ni unsafe-eval en production', () => {
    const csp = buildContentSecurityPolicy('abc', { isDev: false, https: true });
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-(inline|eval)/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain('upgrade-insecure-requests');
  });

  it('n ajoute unsafe-eval qu en développement et pas de mise à niveau en HTTP', () => {
    const csp = buildContentSecurityPolicy('abc', { isDev: true, https: false });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).not.toContain('upgrade-insecure-requests');
  });

  it('autorise seulement l origine du stockage et les lecteurs vidéo approuvés', () => {
    const csp = buildContentSecurityPolicy('abc', {
      isDev: false,
      https: true,
      mediaOrigin: originOf('https://media.itcamp.example/bucket?x=1'),
    });
    expect(csp).toContain("img-src 'self' data: blob: https://media.itcamp.example");
    expect(csp).toContain("media-src 'self' blob: https://media.itcamp.example");
    expect(csp).toContain("connect-src 'self' https://media.itcamp.example");
    expect(csp).toContain('frame-src https://www.youtube-nocookie.com https://player.vimeo.com');
    expect(originOf('javascript:alert(1)')).toBeNull();
    expect(originOf('pas une url')).toBeNull();
    expect(buildContentSecurityPolicy('abc', { isDev: false, https: false })).toContain(
      "connect-src 'self';",
    );
  });

  it('génère un nonce aléatoire de 128 bits', () => {
    const a = generateNonce();
    expect(atob(a)).toHaveLength(16);
    expect(generateNonce()).not.toBe(a);
  });
});

describe('client API', () => {
  it('lit le jeton CSRF, préfixé __Host- ou non', () => {
    expect(readCsrfToken('a=1; __Host-itc_csrf=tok%3D; b=2')).toBe('tok=');
    expect(readCsrfToken('itc_csrf=abc')).toBe('abc');
    expect(readCsrfToken('itc_sid=abc')).toBeNull();
  });

  it('lit un champ de formulaire texte sans valeur par défaut trompeuse', () => {
    const data = new FormData();
    data.set('email', 'a@b.c');
    expect(formText(data, 'email')).toBe('a@b.c');
    expect(formText(data, 'absent')).toBe('');
  });
});
