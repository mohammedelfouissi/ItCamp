/**
 * Charge le parcours de démonstration dans un ItCamp LOCAL de développement, par l'API publique : inscription,
 * confirmation de l'email, rédaction, relecture, approbation, publication. Aucune écriture directe en base, donc
 * toutes les règles (permissions, MFA, validation des blocs, workflow éditorial, audit) s'appliquent.
 *
 *   pnpm demo            (API et Mailpit démarrés, seed de référence fait)
 *
 * Un chargement interrompu peut être relancé : les comptes et les cours déjà publiés sont repris.
 *
 * Les mots de passe sont tirés au hasard et enregistrés dans `.env.demo` (ignoré par Git). Refusé en production et
 * sur toute adresse qui n'est pas locale.
 */
import { execFileSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import {
  ASSIGNMENT_KINDS,
  lessonContentSchema,
  questionSpecSchema,
  rubricSchema,
} from '../../packages/content/dist/index.js';
import { courses, flashcards, path, taxonomy } from './python-fundamentals.mjs';

const ROOT = new URL('../../', import.meta.url);
const API = process.env.DEMO_API_URL ?? 'http://localhost:4000/api/v1';
const MAILPIT = process.env.DEMO_MAILPIT_URL ?? 'http://localhost:8025';
const ORIGIN = process.env.DEMO_ORIGIN ?? 'http://localhost:3000';
const CREDENTIALS = new URL('.env.demo', ROOT);

if (process.env.NODE_ENV === 'production') fail('refusé en production.');
for (const url of [API, MAILPIT]) {
  if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) fail(`${url} n'est pas local.`);
}

function fail(message) {
  console.error(`Démonstration non chargée : ${message}`);
  process.exit(1);
}

/** Client HTTP d'un compte : cookies de session et jeton CSRF, comme le navigateur. */
class Client {
  cookies = new Map();

  async call(method, route, body) {
    const csrf = this.cookies.get('itc_csrf');
    const response = await fetch(`${API}${route}`, {
      method,
      headers: {
        origin: ORIGIN,
        accept: 'application/json',
        ...(body && { 'content-type': 'application/json' }),
        ...(csrf && { 'x-csrf-token': decodeURIComponent(csrf) }),
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      },
      body: body && JSON.stringify(body),
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const at = pair.indexOf('=');
      this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    const text = await response.text();
    if (!response.ok)
      throw new Error(`${method} ${route} : ${response.status} ${text.slice(0, 600)}`);
    return text ? JSON.parse(text) : {};
  }
}

/** Code TOTP (RFC 6238) : l'administrateur de démonstration active vraiment sa MFA. */
function totp(secret) {
  const bits = [...secret.replace(/=+$/, '')]
    .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac('sha1', key).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

async function verificationToken(email) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const query = encodeURIComponent(`to:"${email}"`);
    const found = await (await fetch(`${MAILPIT}/api/v1/search?query=${query}`)).json();
    if (found.messages?.[0]) {
      const mail = await (await fetch(`${MAILPIT}/api/v1/message/${found.messages[0].ID}`)).json();
      const token = /token=([A-Za-z0-9_-]{43})/.exec(mail.Text)?.[1];
      if (token) return token;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`email de confirmation non reçu pour ${email}`);
}

const saved = existsSync(CREDENTIALS) ? parseEnv(readFileSync(CREDENTIALS, 'utf8')) : {};
function remember(values) {
  Object.assign(saved, values);
  const lines = Object.entries(saved).map(([k, v]) => `${k}=${v}`);
  writeFileSync(CREDENTIALS, `${lines.join('\n')}\n`, { mode: 0o600 });
}

async function account(name, displayName, role) {
  const key = `DEMO_${name.toUpperCase()}`;
  const email = `${name}@demo.itcamp.test`;
  const client = new Client();
  if (!saved[`${key}_PASSWORD`]) {
    const password = `demo-${randomBytes(15).toString('base64url')}`;
    await client.call('POST', '/auth/register', { email, password, displayName });
    await client.call('POST', '/auth/verify-email', { token: await verificationToken(email) });
    if (role) {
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
        { cwd: new URL('apps/api/', ROOT), stdio: 'pipe' },
      );
    }
    remember({ [`${key}_EMAIL`]: email, [`${key}_PASSWORD`]: password });
  }
  await client.call('POST', '/auth/login', { email, password: saved[`${key}_PASSWORD`] });
  if (role === 'admin') {
    const secret = saved[`${key}_TOTP_SECRET`];
    if (secret) {
      await client.call('POST', '/auth/mfa/verify', { code: totp(secret) });
    } else {
      const setup = await client.call('POST', '/auth/mfa/setup');
      await client.call('POST', '/auth/mfa/enable', { code: totp(setup.secret) });
      remember({ [`${key}_TOTP_SECRET`]: setup.secret });
    }
  }
  return client;
}

const withIds = (content) => content.map((block, i) => ({ id: `b${i + 1}`, ...block }));

/** Tout le contenu est validé avec les schémas de l'application avant la première écriture. */
function validate() {
  for (const course of courses) {
    const slugs = new Set();
    for (const lesson of course.modules.flatMap((m) => m.lessons)) {
      slugs.add(lesson.slug);
      lessonContentSchema.parse(withIds(lesson.content));
    }
    for (const question of course.questions) {
      questionSpecSchema.parse({ type: question.type, ...question.spec });
      if (!slugs.has(question.lesson)) throw new Error(`leçon inconnue : ${question.lesson}`);
    }
    rubricSchema.parse(course.assignment.rubric);
    if (!ASSIGNMENT_KINDS.includes(course.assignment.kind))
      throw new Error(`type d'exercice inconnu : ${course.assignment.kind}`);
  }
}

async function loadCourse(course, { author, reviewer, admin, domainId, categoryId, tagIds }) {
  const { id } = await author.call('POST', '/authoring/courses', {
    title: course.title,
    slug: course.slug,
  });
  const { version } = await author.call('GET', `/authoring/courses/${id}`);
  await author.call('PATCH', `/authoring/courses/${id}`, {
    expectedVersion: version,
    subtitle: course.subtitle,
    description: course.description,
    level: course.level,
    language: 'fr',
    visibility: 'PUBLIC',
    estimatedMinutes: course.estimatedMinutes,
    objectives: course.objectives,
    prerequisites: course.prerequisites,
    domainId,
    categoryIds: [categoryId],
    tagIds,
  });

  const lessonIds = new Map();
  for (const module of course.modules) {
    const created = await author.call('POST', `/authoring/courses/${id}/modules`, {
      title: module.title,
    });
    await author.call('PATCH', `/authoring/modules/${created.id}`, { summary: module.summary });
    for (const lesson of module.lessons) {
      const added = await author.call('POST', `/authoring/modules/${created.id}/lessons`, {
        title: lesson.title,
      });
      const current = await author.call('GET', `/authoring/lessons/${added.id}`);
      await author.call('PATCH', `/authoring/lessons/${added.id}`, {
        expectedVersion: current.version,
        slug: lesson.slug,
        estimatedMinutes: lesson.minutes,
        content: withIds(lesson.content),
      });
      lessonIds.set(lesson.slug, added.id);
    }
  }

  const questionIds = [];
  for (const { lesson, ...question } of course.questions) {
    const lessonId = lessonIds.get(lesson);
    const created = await author.call('POST', `/authoring/courses/${id}/questions`, {
      ...question,
      lessonId,
    });
    questionIds.push(created.id);
  }
  const quiz = await author.call('POST', `/authoring/courses/${id}/quizzes`, {
    ...course.quiz,
    requiredForCertificate: true,
  });
  await author.call('PUT', `/authoring/quizzes/${quiz.id}/questions`, { questionIds });
  await author.call('PATCH', `/authoring/quizzes/${quiz.id}`, { isPublished: true });
  await author.call('POST', `/authoring/courses/${id}/assignments`, {
    ...course.assignment,
    isPublished: true,
  });
  await author.call('PUT', `/authoring/courses/${id}/certificate`, { enabled: true });

  const go = (client, to) => client.call('POST', `/authoring/courses/${id}/transitions`, { to });
  await go(author, 'IN_REVIEW');
  await go(reviewer, 'APPROVED');
  await go(admin, 'PUBLISHED');
  console.log(
    `Publié : ${course.title} (${lessonIds.size} leçons, ${questionIds.length} questions)`,
  );
  return id;
}

async function main() {
  const existing = await fetch(`${API}/catalog/paths/${path.slug}`).catch(() =>
    fail(`API injoignable (${API}).`),
  );
  if (existing.ok) return console.log(`Déjà chargé : ${ORIGIN}/fr/paths/${path.slug}`);
  validate();

  const author = await account('formateur', 'Formateur de démonstration', 'instructor');
  const reviewer = await account('relecteur', 'Relecteur de démonstration', 'editor');
  const admin = await account('administrateur', 'Administrateur de démonstration', 'admin');
  const learner = await account('apprenant', 'Apprenant de démonstration');

  // Réutilise un domaine, une catégorie ou une étiquette déjà présents.
  const known = await admin.call('GET', '/catalog/taxonomy');
  const ensure = async (kind, item) =>
    (
      known[kind]?.find((x) => x.slug === item.slug) ??
      (await admin.call('POST', `/admin/${kind}`, item))
    ).id;
  const domainId = await ensure('domains', taxonomy.domain);
  const categoryId = await ensure('categories', taxonomy.category);
  const tagIds = [];
  for (const tag of taxonomy.tags) tagIds.push(await ensure('tags', tag));

  const mine = (await author.call('GET', '/authoring/courses')).items;
  const courseIds = [];
  for (const course of courses) {
    const previous = mine.find((c) => c.slug === course.slug);
    if (previous?.status === 'PUBLISHED') {
      courseIds.push(previous.id);
      continue;
    }
    // Cours resté incomplet : rien n'est supprimé, il libère seulement son adresse.
    if (previous) {
      const { version } = await author.call('GET', `/authoring/courses/${previous.id}`);
      await author.call('PATCH', `/authoring/courses/${previous.id}`, {
        expectedVersion: version,
        title: `${course.title} (incomplet)`,
        slug: `${course.slug}-incomplet-${Date.now().toString(36)}`,
      });
    }
    courseIds.push(
      await loadCourse(course, { author, reviewer, admin, domainId, categoryId, tagIds }),
    );
  }

  const created = await admin.call('POST', '/admin/paths', { ...path, domainId });
  await admin.call('PUT', `/admin/paths/${created.id}/courses`, { courseIds });
  await admin.call('PUT', `/admin/paths/${created.id}/roadmap`, {
    nodes: courseIds.map((courseId, i) => ({ courseId, x: 0, y: i * 160 })),
    edges: courseIds.slice(1).map((to, i) => ({ from: courseIds[i], to })),
  });

  for (const course of courses)
    await learner.call('POST', '/learning/enrollments', { courseSlug: course.slug });
  const { cards, ...deck } = flashcards;
  const { id: deckId } = await learner.call('POST', '/learning/decks', deck);
  for (const [front, back] of cards)
    await learner.call('POST', `/learning/decks/${deckId}/cards`, { front, back });

  await admin.call('PATCH', `/admin/paths/${created.id}`, { isPublished: true });
  console.log(`Parcours prêt : ${ORIGIN}/fr/paths/${path.slug}`);
  console.log(
    'Identifiants des comptes de démonstration : fichier .env.demo (local, ignoré par Git).',
  );
}

main().catch((error) => fail(error.message));
