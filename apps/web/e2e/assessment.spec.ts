import { expect, type Browser, type Page, test } from '@playwright/test';
import { api, enrollMfa, expectAccessible, grantRole, signIn, signUp, watchCsp } from './helpers';

/**
 * Phase 6 de bout en bout dans le navigateur : l'apprenant passe un quiz (QCM, numérique, question ouverte),
 * le formateur corrige la réponse ouverte depuis l'atelier, l'apprenant voit son score et la leçon à revoir,
 * termine le cours, obtient son certificat interne et le vérifie sur la page publique ; il crée aussi un deck
 * de révision et révise une carte. Le cours, les questions et le quiz sont préparés par l'API. Contrôles axe
 * et CSP à chaque page.
 */
const RUN = Date.now().toString(36);

async function actor(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signUp(page, email);
  return page;
}

test('évaluation : quiz, correction, certificat, vérification publique, flashcards', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const emails = ['author', 'reviewer', 'admin', 'learner'].map(
    (r) => `${r}-a-${RUN}@e2e.itcamp.test`,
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
  const authorViolations = await watchCsp(author);

  // Préparation par l'API : cours publié, questions, quiz publié requis pour le certificat.
  const slug = `evaluation-${RUN}`;
  const created = await api(author, 'POST', '/authoring/courses', { title: `Cours ${slug}`, slug });
  const courseId = String(created.body.id);
  const course = await api(author, 'GET', `/authoring/courses/${courseId}`);
  await api(author, 'PATCH', `/authoring/courses/${courseId}`, {
    expectedVersion: Number(course.body.version),
    visibility: 'PUBLIC',
    description: 'Cours préparé pour le test des évaluations.',
  });
  const mod = await api(author, 'POST', `/authoring/courses/${courseId}/modules`, {
    title: 'Module',
  });
  const lesson = await api(author, 'POST', `/authoring/modules/${String(mod.body.id)}/lessons`, {
    title: 'Les listes',
  });
  const lessonId = String(lesson.body.id);
  const current = await api(author, 'GET', `/authoring/lessons/${lessonId}`);
  await api(author, 'PATCH', `/authoring/lessons/${lessonId}`, {
    expectedVersion: Number(current.body.version),
    content: [{ id: 'p1', type: 'paragraph', text: 'Une liste est ordonnée et mutable.' }],
  });
  const go = (page: Page, to: string) =>
    api(page, 'POST', `/authoring/courses/${courseId}/transitions`, { to });
  expect((await go(author, 'IN_REVIEW')).status).toBe(201);
  expect((await go(reviewer, 'APPROVED')).status).toBe(201);
  expect((await go(admin, 'PUBLISHED')).status).toBe(201);

  const question = async (body: object) => {
    const r = await api(author, 'POST', `/authoring/courses/${courseId}/questions`, body);
    expect(r.status).toBe(201);
    return String(r.body.id);
  };
  const q1 = await question({
    type: 'SINGLE_CHOICE',
    prompt: 'Quelle structure est mutable ?',
    explanation: 'Une liste peut être modifiée.',
    lessonId,
    spec: {
      options: [
        { id: 'a', text: 'Liste' },
        { id: 'b', text: 'Tuple' },
      ],
      correct: 'a',
    },
  });
  const q2 = await question({
    type: 'NUMERIC',
    prompt: 'Combien vaut len([1, 2, 3]) ?',
    spec: { value: 3, tolerance: 0 },
  });
  const q3 = await question({
    type: 'OPEN',
    prompt: 'Expliquez la différence entre liste et tuple.',
    points: 2,
    spec: { maxLength: 2000 },
  });
  const quiz = await api(author, 'POST', `/authoring/courses/${courseId}/quizzes`, {
    title: `Quiz ${RUN}`,
    passPercent: 50,
    requiredForCertificate: true,
  });
  const quizId = String(quiz.body.id);
  await api(author, 'PUT', `/authoring/quizzes/${quizId}/questions`, { questionIds: [q1, q2, q3] });
  expect(
    (await api(author, 'PATCH', `/authoring/quizzes/${quizId}`, { isPublished: true })).status,
  ).toBe(200);
  expect(
    (await api(author, 'PUT', `/authoring/courses/${courseId}/certificate`, { enabled: true }))
      .status,
  ).toBe(200);

  // 1. Inscription et activités du cours.
  await learner.goto(`/fr/catalog/${slug}`);
  await learner.getByRole('button', { name: "M'inscrire" }).click();
  const activities = learner.getByRole('region', { name: 'Évaluations et activités' });
  await expect(activities.getByRole('link', { name: `Quiz ${RUN}` }).first()).toBeVisible();
  await expect(activities.getByText('Terminer toutes les leçons du cours')).toBeVisible();
  await expectAccessible(learner);

  // 2. Passage du quiz : une mauvaise réponse, une bonne, une réponse ouverte.
  await activities
    .getByRole('link', { name: `Quiz ${RUN}` })
    .first()
    .click();
  await expect(learner.getByRole('heading', { level: 1 })).toHaveText(`Quiz ${RUN}`);
  await expectAccessible(learner);
  await learner.getByRole('button', { name: 'Commencer' }).click();
  const item = (text: string) => learner.getByRole('listitem').filter({ hasText: text });
  await item('Quelle structure est mutable').getByRole('radio', { name: 'Tuple' }).check();
  await item('Combien vaut').getByLabel('Votre réponse').fill('3');
  await item('Expliquez la différence').getByLabel('Votre réponse').fill('La liste est mutable.');
  await expect(
    learner.getByRole('status').filter({ hasText: '3 / 3 questions répondues' }),
  ).toBeVisible();
  await expect(item('Expliquez la différence').getByText('Réponse enregistrée')).toBeVisible();
  await expectAccessible(learner);
  await learner.getByRole('button', { name: 'Soumettre' }).click();
  await expect(learner.getByText(/doivent être corrigées par l’équipe du cours/)).toBeVisible();
  await expectAccessible(learner);

  // 3. Le formateur corrige la réponse ouverte depuis l'atelier.
  await author.goto(`/fr/studio/courses/${courseId}`);
  await author.getByRole('tab', { name: 'Correction' }).click();
  await author.getByRole('button', { name: 'Corriger' }).first().click();
  await author.getByLabel('Points (sur 2)').fill('2');
  await author.getByLabel('Commentaire').fill('Très bien expliqué.');
  await expectAccessible(author);
  await author.getByRole('button', { name: 'Enregistrer la correction' }).click();
  await expect(author.getByText('Rien à corriger.').first()).toBeVisible();
  await author.getByRole('tab', { name: 'Statistiques et certificat' }).click();
  await expect(author.getByRole('table')).toContainText('Quelle structure est mutable');
  await expectAccessible(author);

  // 4. Résultat : score, corrigé, commentaire et leçon à revoir.
  await learner.goto(`/fr/quiz/${quizId}`);
  await learner.getByRole('button', { name: 'Voir le résultat' }).click();
  await expect(learner.getByText('Score : 3 / 4 (75 %)')).toBeVisible();
  await expect(learner.getByText('Très bien expliqué.')).toBeVisible();
  await expect(learner.getByRole('link', { name: 'Les listes' })).toBeVisible();
  await expect(learner.getByText('Une liste peut être modifiée.')).toBeVisible();
  await expectAccessible(learner);

  // 5. Leçon terminée, certificat obtenu, PDF et vérification publique.
  await learner.goto(`/fr/catalog/${slug}/${String(lesson.body.slug)}`);
  await learner.getByRole('button', { name: 'Marquer comme terminée' }).click();
  await expect(learner.getByRole('status').filter({ hasText: 'Leçon terminée' })).toBeVisible();
  await learner.goto(`/fr/catalog/${slug}`);
  await learner.getByLabel('Nom à imprimer sur le certificat').fill('Camille Durand');
  await learner.getByRole('button', { name: 'Obtenir mon certificat' }).click();
  const verifyLink = learner.getByRole('link', { name: 'Page de vérification publique' });
  await expect(verifyLink).toBeVisible();
  await expectAccessible(learner);
  const pdf = await learner.request.get(
    String(await learner.getByRole('link', { name: 'Télécharger le PDF' }).getAttribute('href')),
  );
  expect(pdf.headers()['content-type']).toContain('application/pdf');
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');

  const href = String(await verifyLink.getAttribute('href'));
  const visitor = await (await browser.newContext()).newPage();
  const visitorViolations = await watchCsp(visitor);
  await visitor.goto(href);
  await expect(
    visitor.getByRole('heading', { name: 'Certificat authentique et valide' }),
  ).toBeVisible();
  await expect(visitor.getByText('Camille Durand')).toBeVisible();
  await expect(
    visitor.getByText(/ni un diplôme ni une certification officiellement accréditée/),
  ).toBeVisible();
  await expectAccessible(visitor);

  // 6. Flashcards : deck, carte, révision notée.
  await learner.goto('/fr/flashcards');
  await learner.getByLabel('Nouveau deck').fill(`Python ${RUN}`);
  await learner.getByRole('button', { name: 'Créer' }).click();
  await learner.getByRole('button', { name: 'Gérer les cartes' }).click();
  await learner.getByLabel('Recto (question)').fill('Une liste est-elle mutable ?');
  await learner.getByLabel('Verso (réponse)').fill('Oui.');
  await learner.getByRole('button', { name: 'Ajouter la carte' }).click();
  await expect(learner.getByText('Une liste est-elle mutable ?')).toBeVisible();
  await expectAccessible(learner);
  await learner.getByRole('button', { name: 'Retour aux decks' }).click();
  await learner.getByRole('button', { name: 'Réviser', exact: true }).click();
  await learner.getByRole('button', { name: 'Afficher la réponse' }).click();
  await expectAccessible(learner);
  await learner.getByRole('button', { name: 'Facile' }).click();
  await expect(learner.getByText(/Session terminée/)).toBeVisible();

  expect(violations).toEqual([]);
  expect(authorViolations).toEqual([]);
  expect(visitorViolations).toEqual([]);
});
