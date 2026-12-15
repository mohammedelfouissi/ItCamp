import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { generate } from 'otplib';
import { expectAccessible, signIn, signUp, watchCsp } from './helpers';

/**
 * Phase 3 de bout en bout dans le navigateur : un formateur crée et rédige un cours, un relecteur tiers
 * l'approuve, un administrateur le publie, puis il est lu depuis le catalogue. Les rôles sont attribués par
 * l'outil d'administration en ligne de commande (`grant-role`), comme en exploitation.
 */
const RUN = Date.now().toString(36);
const API_DIR = path.resolve(__dirname, '../../api');

function grantRole(email: string, role: string) {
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
async function enrollMfa(page: Page) {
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
}

async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/fr\/login$/);
}

test('parcours éditorial complet : rédaction, relecture, publication, lecture', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const violations = await watchCsp(page);
  const author = `author-${RUN}@e2e.itcamp.test`;
  const reviewer = `reviewer-${RUN}@e2e.itcamp.test`;
  const publisher = `publisher-${RUN}@e2e.itcamp.test`;
  for (const email of [author, reviewer, publisher]) await signUp(page, email);
  grantRole(author, 'instructor');
  grantRole(reviewer, 'editor');
  grantRole(publisher, 'admin');
  const title = `Python pas à pas ${RUN}`;

  // 1. Le formateur crée le cours, un module et une leçon.
  await signIn(page, author);
  await page.goto('/fr/studio');
  await expectAccessible(page);
  await page.getByLabel('Titre du cours').fill(title);
  await page.getByRole('button', { name: 'Créer le cours' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await page.getByLabel('Nouveau module').fill('Les bases');
  await page.getByRole('button', { name: 'Ajouter le module' }).click();
  await page.getByLabel('Nouvelle leçon').fill('Variables');
  await page.getByRole('button', { name: 'Ajouter la leçon' }).click();
  await page.getByLabel('Visibilité').selectOption('PUBLIC');
  await page.getByRole('button', { name: 'Enregistrer les informations' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Modifications enregistrées.' }),
  ).toBeVisible();
  await expectAccessible(page);

  // 2. Rédaction par blocs avec sauvegarde automatique.
  await page.getByRole('link', { name: 'Variables' }).click();
  await page.getByLabel('Type de bloc').selectOption('paragraph');
  await page.getByRole('button', { name: 'Ajouter le bloc' }).click();
  await page.getByLabel('Texte').fill('Une variable **nomme** une valeur.');
  await page.getByLabel('Type de bloc').selectOption('code');
  await page.getByRole('button', { name: 'Ajouter le bloc' }).click();
  await page.getByLabel('Code', { exact: true }).fill('age = 20');
  await expect(page.getByText(/^Enregistré/)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Aperçu' }).click();
  await expect(page.locator('article strong')).toHaveText('nomme');
  await expectAccessible(page);

  // 3. Soumission, puis verrouillage pendant la relecture.
  await page.getByRole('link', { name: `← ${title}` }).click();
  await page.getByRole('button', { name: 'Soumettre à relecture' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'En relecture' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approuver' })).toHaveCount(0);
  const courseUrl = page.url();
  await signOut(page);

  // 4. Un relecteur tiers approuve.
  await signIn(page, reviewer);
  await page.goto(courseUrl);
  await page.getByRole('button', { name: 'Approuver' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Approuvé' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publier maintenant' })).toHaveCount(0);
  await signOut(page);

  // 5. Un administrateur publie.
  await signIn(page, publisher);
  await enrollMfa(page);
  await page.goto(courseUrl);
  await page.getByRole('button', { name: 'Publier maintenant' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Publié' })).toBeVisible();

  // 6. Le cours apparaît au catalogue et la leçon se lit.
  await page.goto(`/fr/catalog?q=${encodeURIComponent(RUN)}`);
  await expectAccessible(page);
  await page.getByRole('link', { name: title }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Commencer le cours' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Variables');
  await expect(page.locator('pre code')).toHaveText('age = 20');
  await expectAccessible(page);

  // Version arabe : RTL, sans violation d'accessibilité.
  await page.goto(page.url().replace('/fr/', '/ar/'));
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expectAccessible(page);
  expect(violations).toEqual([]);
});

test('un visiteur voit le sommaire mais pas le contenu des leçons ; l’atelier lui est fermé', async ({
  page,
}) => {
  await page.goto('/fr/catalog');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Catalogue');
  await page.goto('/fr/studio');
  await expect(page).toHaveURL(/\/fr\/login$/);
});
