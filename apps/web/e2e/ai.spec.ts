import { expect, type Browser, type Page, test } from '@playwright/test';
import { api, enrollMfa, expectAccessible, grantRole, signIn, signUp, watchCsp } from './helpers';

/**
 * Phase 7 de bout en bout dans le navigateur, avec une doublure déterministe du service IA : l'administrateur active
 * l'assistant, l'apprenant obtient une réponse avec sa source, crée des flashcards qu'il relit avant de les ajouter,
 * le formateur relit les questions générées. Contrôles axe et CSP.
 */
const RUN = Date.now().toString(36);
const WORD = `zorglub${RUN}`;

async function actor(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signUp(page, email);
  return page;
}

test('assistant IA : activation, réponse avec source, brouillons relus', async ({ browser }) => {
  test.setTimeout(300_000);
  const emails = ['author', 'reviewer', 'admin', 'learner'].map(
    (r) => `${r}-i-${RUN}@e2e.itcamp.test`,
  );
  const [author, reviewer, admin, learner] = (await Promise.all(
    emails.map((e) => actor(browser, e)),
  )) as [Page, Page, Page, Page];
  grantRole(emails[0]!, 'instructor');
  grantRole(emails[1]!, 'editor');
  grantRole(emails[2]!, 'admin');
  await signIn(author, emails[0]!);
  await signIn(reviewer, emails[1]!);
  await signIn(admin, emails[2]!);
  await enrollMfa(admin);
  await signIn(learner, emails[3]!);
  const violations = await watchCsp(learner);

  // Cours publié, préparé par l'API.
  const slug = `assistant-${RUN}`;
  const created = await api(author, 'POST', '/authoring/courses', { title: `Cours ${slug}`, slug });
  const courseId = String(created.body.id);
  const course = await api(author, 'GET', `/authoring/courses/${courseId}`);
  await api(author, 'PATCH', `/authoring/courses/${courseId}`, {
    expectedVersion: Number(course.body.version),
    visibility: 'PUBLIC',
    description: 'Cours préparé pour le test de l’assistant.',
  });
  const mod = await api(author, 'POST', `/authoring/courses/${courseId}/modules`, {
    title: 'Module',
  });
  const lesson = await api(author, 'POST', `/authoring/modules/${String(mod.body.id)}/lessons`, {
    title: 'Les listes',
  });
  const current = await api(author, 'GET', `/authoring/lessons/${String(lesson.body.id)}`);
  await api(author, 'PATCH', `/authoring/lessons/${String(lesson.body.id)}`, {
    expectedVersion: Number(current.body.version),
    content: [{ id: 'p1', type: 'paragraph', text: `Le ${WORD} est une liste.` }],
  });
  for (const [page, to] of [
    [author, 'IN_REVIEW'],
    [reviewer, 'APPROVED'],
    [admin, 'PUBLISHED'],
  ] as const) {
    const r = await api(page, 'POST', `/authoring/courses/${courseId}/transitions`, { to });
    expect(r.status).toBe(201);
  }

  // État de départ connu : désactivé. L'apprenant voit un message clair et la leçon n'affiche pas de panneau.
  await api(admin, 'PUT', '/admin/ai/settings', { enabled: false });
  await learner.goto('/fr/assistant');
  await expect(
    learner.getByText('L’assistant n’est pas activé sur cette plateforme'),
  ).toBeVisible();

  await admin.goto('/fr/admin');
  await admin.getByRole('button', { name: 'Activer l’assistant' }).click();
  await expect(admin.getByText('L’assistant est activé.')).toBeVisible();
  await expectAccessible(admin);
  for (let i = 0; i < 50; i++) {
    const r = await api<{ remaining: boolean }>(admin, 'POST', '/admin/ai/index');
    expect(r.status).toBe(200);
    if (!r.body.remaining) break;
  }

  // Question : réponse, source cliquable, lien généré neutralisé.
  await learner.goto('/fr/assistant');
  await learner.getByLabel('Votre question').fill(`Le ${WORD} ?`);
  await learner.getByRole('button', { name: 'Envoyer' }).click();
  const source = learner.getByRole('link', { name: /Cours assistant-.* — Les listes/ });
  await expect(source).toBeVisible();
  await expect(learner.locator('a[href*="evil.test"]')).toHaveCount(0);
  await expectAccessible(learner);
  await source.click();
  await expect(learner).toHaveURL(new RegExp(`/fr/catalog/${slug}/`));

  // Panneau de la leçon : résumé, puis flashcards relues avant l'ajout.
  await learner.getByText('Assistant pour cette leçon').click();
  await learner.getByLabel('Type d’aide').selectOption('SUMMARY');
  await learner.getByRole('button', { name: 'Envoyer' }).click();
  await expect(learner.getByText('Réponse de test (summary, beginner)')).toBeVisible();
  await learner.getByRole('button', { name: 'Proposer 5 flashcards' }).click();
  await expect(learner.getByText('5 flashcards proposées.')).toBeVisible();
  await expectAccessible(learner);
  await api(learner, 'POST', '/learning/decks', { name: 'Deck IA' });
  await learner.goto('/fr/flashcards');
  await expect(learner.getByText('5 brouillons à relire.')).toBeVisible();
  await learner.getByLabel('Recto').first().fill('Recto relu');
  await learner.getByRole('button', { name: 'Ajouter' }).first().click();
  await expect(learner.getByText('4 brouillons à relire.')).toBeVisible();
  await expect(learner.getByText('1 carte', { exact: false }).first()).toBeVisible();
  await expectAccessible(learner);

  // Formateur : question générée, relue, ajoutée à la banque.
  await author.goto(`/fr/studio/courses/${courseId}`);
  await author.getByLabel('Leçon', { exact: true }).first().selectOption({ label: 'Les listes' });
  await author.getByLabel('Nombre').fill('2');
  await author.getByRole('button', { name: 'Générer des brouillons' }).click();
  await expect(author.getByText('2 brouillons à relire.')).toBeVisible();
  await expectAccessible(author);
  await author.getByRole('button', { name: /^Ajouter : Question générée 1/ }).click();
  await author.getByRole('button', { name: /^Écarter : Question générée 2/ }).click();
  await expect(author.getByText('à relire')).toHaveCount(0);
  const bank = await api<{ items: unknown[] }>(
    author,
    'GET',
    `/authoring/courses/${courseId}/questions`,
  );
  expect(bank.body.items).toHaveLength(1);

  // Arabe, de droite à gauche, puis suppression de l'historique.
  await learner.goto('/ar/assistant');
  await expect(learner.locator('html')).toHaveAttribute('dir', 'rtl');
  await expectAccessible(learner);
  learner.on('dialog', (dialog) => void dialog.accept());
  await learner.goto('/fr/assistant');
  await learner.getByRole('button', { name: 'Tout supprimer' }).click();
  await expect(learner.getByText('Aucune conversation.')).toBeVisible();

  await api(admin, 'PUT', '/admin/ai/settings', { enabled: false });
  expect(violations).toEqual([]);
});
