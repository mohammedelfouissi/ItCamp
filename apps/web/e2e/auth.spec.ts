import { expect, test } from '@playwright/test';
import { PASSWORD, expectAccessible, verificationLink, watchCsp } from './helpers';

for (const path of ['/fr', '/fr/login', '/fr/register', '/en/forgot-password', '/ar/login']) {
  test(`page ${path} : accessible (axe WCAG 2.2 AA) et sans violation CSP`, async ({ page }) => {
    const violations = await watchCsp(page);
    await page.goto(path);
    await expect(page.locator('h1')).toHaveCount(1);
    await expectAccessible(page);
    expect(violations).toEqual([]);
  });
}

test('la page arabe est en RTL', async ({ page }) => {
  await page.goto('/ar/login');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
});

test('un visiteur anonyme est redirigé de /account vers /login', async ({ page }) => {
  await page.goto('/fr/account');
  await expect(page).toHaveURL(/\/fr\/login$/);
});

test('parcours complet : inscription, vérification, connexion, compte, déconnexion', async ({
  page,
}) => {
  const violations = await watchCsp(page);
  const email = `pw-${Date.now()}@e2e.itcamp.test`;

  await page.goto('/fr/register');
  await page.getByLabel('Nom affiché').fill('Test Playwright');
  await page.getByLabel('Adresse email').fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Vérifiez votre boîte mail' }),
  ).toBeVisible();

  await page.goto(await verificationLink(email));
  await page.getByRole('button', { name: 'Confirmer mon adresse' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Votre adresse est confirmée' }),
  ).toBeVisible();

  await page.goto('/fr/login');
  await page.getByLabel('Adresse email').fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(`${PASSWORD}-faux`);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Email ou mot de passe incorrect' }),
  ).toBeVisible();

  await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/fr\/account$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mon compte');
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByText('Cette session')).toBeVisible();

  // Le cookie de session n'est pas lisible par JavaScript.
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name.endsWith('itc_sid'))?.httpOnly).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain('itc_sid');

  await expectAccessible(page);

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/fr\/login$/);
  await page.goto('/fr/account');
  await expect(page).toHaveURL(/\/fr\/login$/);
  expect(violations).toEqual([]);
});
