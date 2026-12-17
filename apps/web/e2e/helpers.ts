import { execFileSync } from 'node:child_process';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

export const MAILPIT = process.env.MAILPIT_API_URL ?? 'http://localhost:8025';
// Mot de passe de test généré à chaque exécution (aucune valeur fixe dans le dépôt).
export const PASSWORD = `essai ${randomUUID()} e2e`;

/** Collecte les violations CSP signalées par le navigateur pendant le test. */
export async function watchCsp(page: Page): Promise<string[]> {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy/i.test(message.text())) violations.push(message.text());
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      // eslint-disable-next-line no-console -- remonte la violation au test via l'événement console
      console.error(
        `Content Security Policy violation: ${event.violatedDirective} ${event.blockedURI} on ${location.pathname} ${event.sample}`,
      );
    });
  });
  return violations;
}

export async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    results.violations.map(
      (v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

export async function verificationLink(email: string): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const search = (await (
      await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)
    ).json()) as { messages: { ID: string }[] };
    const id = search.messages[0]?.ID;
    if (id) {
      const message = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as {
        Text: string;
      };
      const link = /https?:\/\/\S+\/verify-email\?token=[A-Za-z0-9_-]{43}/.exec(message.Text)?.[0];
      if (link) return new URL(link).pathname + new URL(link).search;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('email de vérification non reçu');
}

/** Inscription et confirmation de l'email via l'interface. */
export async function signUp(page: Page, email: string, name = 'Test Playwright') {
  await page.goto('/fr/register');
  await page.getByLabel('Nom affiché').fill(name);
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
}

export async function signIn(page: Page, email: string) {
  await page.goto('/fr/login');
  await page.getByLabel('Adresse email').fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/fr\/account$/);
}

export const API_DIR = path.resolve(__dirname, '../../api');

/** Attribution d'un rôle par l'outil d'administration en ligne de commande, comme en exploitation. */
export function grantRole(email: string, role: string) {
  execFileSync(
    process.execPath,
    [
      '--env-file-if-exists=../../.env',
      'dist/cli/grant-role.js',
      '--email',
      email,
      '--role',
      role,
      '--confirm',
    ],
    { cwd: API_DIR, stdio: 'pipe' },
  );
}
