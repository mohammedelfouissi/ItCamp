import { execFileSync } from 'node:child_process';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { generate } from 'otplib';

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
    // Lecteur YouTube : page d'un tiers, hors de notre contrôle (titre du cadre vérifié par block-renderer.test.tsx).
    .exclude('iframe[src*="youtube-nocookie.com"]')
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

/** Rôle privilégié : activation de la MFA depuis « Mon compte », code TOTP calculé à partir de la clé affichée. */
export async function enrollMfa(page: Page) {
  await page.goto('/fr/account');
  await page.getByRole('button', { name: 'Configurer' }).click();
  const key = page.getByText('Clé de configuration').locator('xpath=following-sibling::p[1]');
  const secret = (await key.innerText()).replace(/\s/g, '');
  await page.getByLabel('Code à 6 chiffres').fill(await generate({ secret }));
  await page.getByRole('button', { name: 'Activer' }).click();
  await page
    .getByRole('button', { name: 'J’ai enregistré mes codes' })
    .or(page.getByRole('button', { name: "J'ai enregistré mes codes" }))
    .click();
  // Les données du serveur se rechargent ensuite : partir avant la fin ferait revenir Firefox et Safari sur la page.
  await expect(
    page.getByRole('button', { name: 'Générer de nouveaux codes de récupération' }),
  ).toBeVisible();
}

/**
 * Appel de l'API depuis la page (même origine, cookies de session et jeton CSRF du navigateur), pour préparer
 * des données sans repasser par toute l'interface déjà couverte par d'autres tests.
 */
export async function api<T = Record<string, unknown>>(
  page: Page,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<{ status: number; body: T }> {
  return page.evaluate(
    async ({ method, path, body }) => {
      const csrf = /(?:^|; )(?:__Host-)?itc_csrf=([^;]+)/.exec(document.cookie)?.[1];
      const response = await fetch(`/api/v1${path}`, {
        method,
        credentials: 'same-origin',
        headers: {
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await response.text();
      return { status: response.status, body: (text ? JSON.parse(text) : {}) as T };
    },
    { method, path, body },
  );
}
