import { expect, type Browser, type Page, test } from '@playwright/test';
import { api, enrollMfa, expectAccessible, grantRole, signIn, signUp, watchCsp } from './helpers';

/**
 * Phase 5 de bout en bout dans le navigateur : un apprenant s'inscrit à un cours publié, suit une leçon (leçon
 * terminée, note privée ancrée à une section, favori), retrouve tout dans « Mon apprentissage », ses notes, ses
 * favoris et la recherche, puis consulte la roadmap d'un parcours. Le cours et le parcours sont préparés par
 * l'API (le workflow éditorial complet est déjà couvert par catalog.spec.ts). Contrôles axe et CSP à chaque page.
 */
const RUN = Date.now().toString(36);
const WORD = `quokka${RUN.replace(/[^a-z]/g, '')}`;

async function actor(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signUp(page, email);
  return page;
}

async function publishCourse(author: Page, reviewer: Page, admin: Page, slug: string) {
  const created = await api(author, 'POST', '/authoring/courses', {
    title: `Cours ${slug}`,
    slug,
  });
  expect(created.status).toBe(201);
  const id = String(created.body.id);
  const course = await api(author, 'GET', `/authoring/courses/${id}`);
  await api(author, 'PATCH', `/authoring/courses/${id}`, {
    expectedVersion: Number(course.body.version),
    visibility: 'PUBLIC',
    description: 'Un cours préparé pour le test de bout en bout.',
  });
  const mod = await api(author, 'POST', `/authoring/courses/${id}/modules`, { title: 'Module' });
  for (const [title, text] of [
    ['Première leçon', `Le mot rare ${WORD} apparaît ici.`],
    ['Deuxième leçon', 'Suite du cours.'],
  ] as const) {
    const lesson = await api(author, 'POST', `/authoring/modules/${String(mod.body.id)}/lessons`, {
      title,
    });
    const current = await api(author, 'GET', `/authoring/lessons/${String(lesson.body.id)}`);
    const saved = await api(author, 'PATCH', `/authoring/lessons/${String(lesson.body.id)}`, {
      expectedVersion: Number(current.body.version),
      content: [
        { id: 'h1', type: 'heading', level: 2, text: 'Notions clés' },
        { id: 'p1', type: 'paragraph', text },
      ],
    });
    expect(saved.status).toBe(200);
  }
  const go = (page: Page, to: string) =>
    api(page, 'POST', `/authoring/courses/${id}/transitions`, { to });
  expect((await go(author, 'IN_REVIEW')).status).toBe(201);
  expect((await go(reviewer, 'APPROVED')).status).toBe(201);
  expect((await go(admin, 'PUBLISHED')).status).toBe(201);
  return id;
}

test('apprenant : inscription, leçon, notes, favoris, tableau de bord, recherche, roadmap', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const emails = ['author', 'reviewer', 'admin', 'learner'].map(
    (r) => `${r}-l-${RUN}@e2e.itcamp.test`,
  );
  const [authorEmail, reviewerEmail, adminEmail, learnerEmail] = emails as [
    string,
    string,
    string,
    string,
  ];
  const [author, reviewer, admin, learner] = (await Promise.all(
    emails.map((e) => actor(browser, e)),
  )) as [Page, Page, Page, Page];
  grantRole(authorEmail, 'instructor');
  grantRole(reviewerEmail, 'editor');
  grantRole(adminEmail, 'admin');
  await signIn(author, authorEmail);
  await signIn(reviewer, reviewerEmail);
  await signIn(admin, adminEmail);
  await enrollMfa(admin);
  await signIn(learner, learnerEmail);
  const violations = await watchCsp(learner);

  const first = await publishCourse(author, reviewer, admin, `bases-${RUN}`);
  const second = await publishCourse(author, reviewer, admin, `suite-${RUN}`);
  const path = await api(admin, 'POST', '/admin/paths', {
    title: `Parcours ${RUN}`,
    slug: `parcours-${RUN}`,
    isPublished: true,
  });
  await api(admin, 'PUT', `/admin/paths/${String(path.body.id)}/courses`, {
    courseIds: [second, first],
  });
  expect(
    (
      await api(admin, 'PUT', `/admin/paths/${String(path.body.id)}/roadmap`, {
        nodes: [],
        edges: [{ from: first, to: second }],
      })
    ).status,
  ).toBe(200);

  // 1. Inscription depuis la page du cours.
  await learner.goto(`/fr/catalog/bases-${RUN}`);
  await learner.getByRole('button', { name: "M'inscrire" }).click();
  await expect(learner.getByText('Vous êtes inscrit à ce cours.')).toBeVisible();
  await expectAccessible(learner);

  // 2. Leçon : favori, note ancrée à une section, leçon terminée.
  await learner.getByRole('link', { name: 'Reprendre : Première leçon' }).click();
  await expect(learner.getByRole('heading', { level: 1 })).toHaveText('Première leçon');
  await learner.getByRole('button', { name: 'Ajouter aux favoris' }).click();
  await expect(learner.getByRole('button', { name: 'Dans vos favoris' })).toBeVisible();
  await learner.getByLabel('Nouvelle note').fill('Penser à réviser');
  await learner.getByLabel('Section').selectOption({ label: 'Notions clés' });
  await learner.getByRole('button', { name: 'Ajouter la note' }).click();
  await expect(learner.getByText('Penser à réviser')).toBeVisible();
  await learner.getByRole('button', { name: 'Marquer comme terminée' }).click();
  await expect(learner.getByRole('status').filter({ hasText: 'Leçon terminée' })).toBeVisible();
  await expectAccessible(learner);

  // 3. Tableau de bord « Reprendre » : chiffres réels.
  await learner.goto('/fr/dashboard');
  await expect(learner.getByText('50 % terminé')).toBeVisible();
  await expect(learner.getByRole('link', { name: 'Reprendre : Deuxième leçon' })).toBeVisible();
  await expectAccessible(learner);

  // 4. Notes : recherche et lien vers la section.
  await learner.goto('/fr/notes');
  await learner.getByLabel('Rechercher dans mes notes').fill('réviser');
  await expect(learner.getByRole('status')).toHaveText('1 note');
  await expect(learner.getByRole('link', { name: /Première leçon/ })).toHaveAttribute(
    'href',
    /#block-h1$/,
  );
  await expectAccessible(learner);

  // 5. Favoris : collection.
  await learner.goto('/fr/favorites');
  await learner.getByLabel('Nouvelle collection').fill('À revoir');
  await learner.getByRole('button', { name: 'Créer' }).click();
  await learner.getByLabel('Ranger dans').selectOption({ label: 'À revoir' });
  await expect(learner.getByRole('region', { name: 'À revoir' })).toContainText('Première leçon');
  await expectAccessible(learner);

  // 6. Recherche globale avec surlignage.
  await learner.goto(`/fr/search?q=${WORD}`);
  await expect(learner.locator('mark').first()).toHaveText(WORD);
  await expectAccessible(learner);

  // 7. Parcours : ordre des dépendances et roadmap.
  await learner.goto(`/fr/paths/parcours-${RUN}`);
  const steps = learner.locator('ol > li h3');
  await expect(steps).toHaveText([`Cours bases-${RUN}`, `Cours suite-${RUN}`]);
  await expect(learner.getByText(`Prérequis : Cours bases-${RUN}`)).toBeVisible();
  await expect(learner.locator('.react-flow__node')).toHaveCount(2);
  await expectAccessible(learner);

  expect(violations).toEqual([]);
});
