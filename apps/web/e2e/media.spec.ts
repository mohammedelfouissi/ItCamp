import { type ChildProcess, spawn } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { API_DIR, expectAccessible, grantRole, signIn, signUp, watchCsp } from './helpers';

/**
 * Phase 4 dans le navigateur : téléversement direct vers le stockage (URL présignée), analyse antivirus par le
 * worker, mise en quarantaine d'un fichier malveillant, puis utilisation d'un document dans une leçon.
 * Le worker est lancé par ce test (vrais Redis, SeaweedFS et ClamAV).
 */
const RUN = Date.now().toString(36);
let worker: ChildProcess;

test.beforeAll(() => {
  worker = spawn(process.execPath, ['--env-file-if-exists=../../.env', 'dist/worker.js'], {
    cwd: API_DIR,
    stdio: 'ignore',
    env: { ...process.env, LOG_LEVEL: 'warn' },
  });
});

test.afterAll(() => {
  worker.kill();
});

function pdf(text: string): Buffer {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\n` +
      `% ${text}\ntrailer<</Root 1 0 R>>\n%%EOF\n`,
  );
}

/** Fichier de test antivirus EICAR (inoffensif), reconstitué en mémoire pour ne pas figurer dans le dépôt. */
function eicar(): Buffer {
  const reversed =
    'KkgrSCQhRUxJRi1UU0VULVNVUklWSVROQS1EUkFETkFUUy1SQUNJRSR9NylDQzcpXlAoNDVYWlBcNFtQQUAlUCFPNVg=';
  return Buffer.from(
    Buffer.from(reversed, 'base64').toString('latin1').split('').reverse().join(''),
    'latin1',
  );
}

test('médiathèque : envoi, analyse, quarantaine, puis document dans une leçon', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const violations = await watchCsp(page);
  const author = `media-${RUN}@e2e.itcamp.test`;
  await signUp(page, author);
  grantRole(author, 'instructor');
  await signIn(page, author);

  await page.goto('/fr/studio');
  await page.getByRole('link', { name: 'Médiathèque' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Médiathèque');
  await expectAccessible(page);

  // 1. Document sain : envoyé directement au stockage, analysé, puis disponible.
  await page.getByLabel('Fichier', { exact: true }).setInputFiles({
    name: 'support.pdf',
    mimeType: 'application/pdf',
    buffer: pdf(`support ${RUN}`),
  });
  await page.getByLabel('Titre').fill(`Support ${RUN}`);
  await page.getByRole('button', { name: 'Envoyer' }).click();
  const sane = page.getByRole('listitem').filter({ hasText: `Support ${RUN}` });
  await expect(sane.getByText('Disponible')).toBeVisible({ timeout: 60_000 });

  // 2. Fichier malveillant déguisé en PDF : mis en quarantaine, jamais diffusé.
  await page.getByLabel('Fichier', { exact: true }).setInputFiles({
    name: 'piege.pdf',
    mimeType: 'application/pdf',
    buffer: eicar(),
  });
  await page.getByLabel('Titre').fill(`Piège ${RUN}`);
  await page.getByRole('button', { name: 'Envoyer' }).click();
  const trap = page.getByRole('listitem').filter({ hasText: `Piège ${RUN}` });
  await expect(trap.getByText('Quarantaine')).toBeVisible({ timeout: 60_000 });
  await expect(trap.getByText('logiciel malveillant détecté')).toBeVisible();
  await expectAccessible(page);

  // 3. Le document disponible est proposé dans l'éditeur ; une vidéo YouTube s'ajoute par son URL.
  await page.goto('/fr/studio');
  await page.getByLabel('Titre du cours').fill(`Cours médias ${RUN}`);
  await page.getByRole('button', { name: 'Créer le cours' }).click();
  await page.getByLabel('Nouveau module').fill('Ressources');
  await page.getByRole('button', { name: 'Ajouter le module' }).click();
  await page.getByLabel('Nouvelle leçon').fill('Documents');
  await page.getByRole('button', { name: 'Ajouter la leçon' }).click();
  await page.getByRole('link', { name: 'Documents' }).click();
  await page.getByLabel('Type de bloc').selectOption('file');
  await page.getByRole('button', { name: 'Ajouter le bloc' }).click();
  const picker = page.getByLabel('Document de la médiathèque');
  await expect(picker.getByRole('option', { name: `Support ${RUN}` })).toHaveCount(1);
  await expect(picker.getByRole('option', { name: `Piège ${RUN}` })).toHaveCount(0);
  await picker.selectOption({ label: `Support ${RUN}` });
  await page.getByLabel('Libellé').fill('Télécharger le support');
  await page.getByLabel('Type de bloc').selectOption('embed');
  await page.getByRole('button', { name: 'Ajouter le bloc' }).click();
  await page.getByLabel('Adresse de la vidéo').fill('https://evil.example/watch?v=dQw4w9WgXcQ');
  await expect(page.getByText('Adresse non reconnue')).toBeVisible();
  await page.getByLabel('Adresse de la vidéo').fill('https://youtu.be/dQw4w9WgXcQ');
  await page.getByLabel('Titre', { exact: true }).last().fill('Démonstration');
  await expect(page.getByText(/^Enregistré/)).toBeVisible({ timeout: 15_000 });

  // 4. Aperçu : lien de téléchargement signé, lecteur YouTube sans cookie.
  await page.getByRole('button', { name: 'Aperçu' }).click();
  await expect(page.locator('iframe[title="Démonstration"]')).toHaveAttribute(
    'src',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  );
  const download = page.waitForRequest((r) =>
    r.url().startsWith('http://localhost:8333/itcamp-media/'),
  );
  await page.getByRole('button', { name: 'Télécharger : Télécharger le support' }).click();
  const signed = new URL((await download).url());
  expect(signed.searchParams.get('X-Amz-Signature')).toBeTruthy();
  expect(violations).toEqual([]);
});
