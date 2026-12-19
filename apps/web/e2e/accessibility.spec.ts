import { expect, test } from '@playwright/test';
import { api, enrollMfa, expectAccessible, grantRole, signUp, signIn } from './helpers';

/**
 * Phase 8, NFR-6 et NFR-8 : toutes les pages, en thème clair et sombre, en français et en arabe (droite à gauche),
 * sans violation axe WCAG 2.2 AA ni défilement horizontal de 320 à 1920 px. L'analyse automatique ne remplace pas
 * un essai avec un lecteur d'écran (docs/reports/ACCESSIBILITY.md).
 */
const PUBLIC = [
  '',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/catalog',
  '/paths',
  '/search?q=cours',
  '/verify/AAAAAAAAAAAAAAAAAAAAAAAAAA',
  '/page-inexistante',
];
const PRIVATE = [
  '/account',
  '/dashboard',
  '/notes',
  '/favorites',
  '/flashcards',
  '/certificates',
  '/assistant',
  '/studio',
  '/studio/media',
  '/admin',
  '/admin/catalog',
];
const VARIANTS = [
  { locale: 'fr', scheme: 'light', width: 1920 },
  { locale: 'fr', scheme: 'dark', width: 768 },
  { locale: 'ar', scheme: 'light', width: 320 },
] as const;

test('toutes les pages : axe, thèmes, arabe, 320 à 1920 px', async ({ page }) => {
  test.setTimeout(600_000);
  const email = `a11y-${Date.now()}@e2e.itcamp.test`;
  await signUp(page, email);
  for (const role of ['instructor', 'admin']) grantRole(email, role);
  await signIn(page, email);
  await enrollMfa(page);

  const courses = await api<{ items: { slug: string }[] }>(page, 'GET', '/catalog/courses');
  let lessonPath: string | undefined;
  for (const { slug } of courses.body.items) {
    const course = await api<{ modules?: { lessons: { slug: string }[] }[] }>(
      page,
      'GET',
      `/catalog/courses/${slug}`,
    );
    const lesson = course.body.modules?.[0]?.lessons[0]?.slug;
    if (lesson) {
      lessonPath = `/catalog/${slug}/${lesson}`;
      break;
    }
  }
  if (!lessonPath) throw new Error('aucune leçon publiée dans la base de test');

  const paths = [...PUBLIC, ...PRIVATE, lessonPath.replace(/\/[^/]+$/, ''), lessonPath];
  const problems: string[] = [];
  for (const { locale, scheme, width } of VARIANTS) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height: 900 });
    for (const path of paths) {
      const where = `${locale} ${scheme} ${width}px ${path || '/'}`;
      await page.goto(`/${locale}${path}`);
      await page.waitForLoadState('networkidle');
      // Une redirection vers la connexion ferait tester la mauvaise page sans le dire.
      if (PRIVATE.includes(path)) expect(new URL(page.url()).pathname).toBe(`/${locale}${path}`);
      const facts = await page.evaluate(() => ({
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        h1: document.querySelectorAll('h1').length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));
      if (facts.lang !== locale) problems.push(`${where} : lang=${facts.lang}`);
      if (locale === 'ar' && facts.dir !== 'rtl') problems.push(`${where} : dir=${facts.dir}`);
      if (facts.h1 !== 1) problems.push(`${where} : ${facts.h1} titres h1`);
      if (facts.overflow > 0) problems.push(`${where} : déborde de ${facts.overflow}px`);
      await expectAccessible(page).catch((error: Error) =>
        problems.push(`${where} : ${error.message.slice(0, 700)}`),
      );
    }
  }
  expect(problems).toEqual([]);
});

test('clavier : lien d’évitement, puis champs de connexion dans l’ordre', async ({
  page,
  browserName,
}) => {
  await page.goto('/fr/login');
  const skip = page.getByRole('link', { name: /contenu/i });
  // Par défaut, Safari ne s'arrête que sur les champs et les boutons avec Tab : le lien reçoit le focus directement.
  if (browserName === 'webkit') await skip.focus();
  else await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  const order: string[] = [];
  for (let i = 0; i < 12 && !order.includes('password'); i++) {
    await page.keyboard.press('Tab');
    order.push(
      await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.type ?? ''),
    );
  }
  expect(order.indexOf('email')).toBeGreaterThanOrEqual(0);
  expect(order.indexOf('password')).toBeGreaterThan(order.indexOf('email'));
});

test('formulaires envoyés avant le chargement de JavaScript : aucun mot de passe dans l’adresse', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/fr/login');
  await page.getByLabel('Adresse email').fill('a@e2e.itcamp.test');
  await page.getByLabel('Mot de passe', { exact: true }).fill('ne-doit-pas-fuiter');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.waitForLoadState();
  expect(page.url()).not.toContain('fuiter');
  // Un chemin qui ressemble à un fichier reçoit aussi la CSP.
  const response = await page.goto('/robots.txt');
  expect(response?.headers()['content-security-policy']).toContain("script-src 'self' 'nonce-");
  await context.close();
});
