/**
 * Test de charge de l'API (NFR-2, NFR-3, NFR-4), sur un environnement de test local uniquement.
 *
 * Profil : chaque utilisateur virtuel lit le catalogue, ouvre un cours et une leçon, cherche, consulte son tableau
 * de bord et enregistre sa progression, avec 1 à 3 s de pause entre deux actions. L'assistant IA n'est pas appelé.
 *
 * L'API fait confiance au dernier en-tête X-Forwarded-For (TRUST_PROXY) : chaque utilisateur virtuel présente sa
 * propre adresse, sinon les limites par IP arrêteraient le test. Les limites elles-mêmes restent actives.
 *
 * Voir docs/reports/PERFORMANCE.md pour la commande et les résultats.
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const API = __ENV.API_URL || 'http://api:4000/api/v1';
const MAILPIT = __ENV.MAILPIT_URL || 'http://mailpit:8025';
const ORIGIN = __ENV.ORIGIN || 'http://localhost:3000';
const VUS = Number(__ENV.VUS || 100);
const ACCOUNTS = Number(__ENV.ACCOUNTS || 20);
const PASSWORD = `charge ${Date.now()} k6 itcamp`;

const serverErrors = new Counter('erreurs_5xx');
const searchTime = new Trend('duree_recherche', true);
const readTime = new Trend('duree_lecture', true);
const writeTime = new Trend('duree_ecriture', true);

export const options = {
  setupTimeout: '180s',
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
  scenarios: {
    apprenants: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: VUS },
        { duration: __ENV.DURATION || '90s', target: VUS },
        { duration: '10s', target: 0 },
      ],
    },
  },
  thresholds: {
    duree_lecture: ['p(95)<200'],
    duree_ecriture: ['p(95)<500'],
    duree_recherche: ['p(95)<500'],
    http_req_failed: ['rate<0.005'],
  },
};

const ip = (n) => `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const cookieHeader = (c) =>
  Object.keys(c)
    .map((k) => `${k}=${c[k]}`)
    .join('; ');

/** Crée les comptes (inscription, email lu dans Mailpit, connexion) et choisit des cours publics. */
export function setup() {
  const sessions = [];
  // Adresses différentes à chaque exécution : l'API n'accepte que 5 inscriptions par heure et par adresse.
  const base = 0x800000 + Math.floor(Math.random() * 0x700000);
  for (let i = 0; i < ACCOUNTS; i++) {
    const headers = {
      'Content-Type': 'application/json',
      Origin: ORIGIN,
      'X-Forwarded-For': ip(base + i),
    };
    const jar = new http.CookieJar();
    const email = `k6-${Date.now()}-${i}@charge.itcamp.test`;
    const created = http.post(
      `${API}/auth/register`,
      JSON.stringify({ email, password: PASSWORD, displayName: 'Charge k6' }),
      { headers, jar },
    );
    if (created.status !== 202) throw new Error(`création : ${created.status} ${created.body}`);
    let token;
    for (let n = 0; n < 40 && !token; n++) {
      const found = http
        .get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)
        .json('messages.0.ID');
      if (found) {
        const match = /token=([A-Za-z0-9_-]{43})/.exec(
          http.get(`${MAILPIT}/api/v1/message/${found}`).json('Text'),
        );
        token = match && match[1];
      } else sleep(0.2);
    }
    http.post(`${API}/auth/verify-email`, JSON.stringify({ token }), { headers, jar });
    const login = http.post(`${API}/auth/login`, JSON.stringify({ email, password: PASSWORD }), {
      headers,
      jar,
    });
    if (login.status !== 200) throw new Error(`connexion : ${login.status} ${login.body}`);
    const cookies = {};
    for (const name of Object.keys(login.cookies)) cookies[name] = login.cookies[name][0].value;
    sessions.push(cookies);
  }

  const enroll = (cookies, courseSlug) =>
    http.post(`${API}/learning/enrollments`, JSON.stringify({ courseSlug }), {
      headers: auth(cookies, ip(base)),
      jar: new http.CookieJar(),
    });
  const courses = [];
  for (const item of http.get(`${API}/catalog/courses`).json('items')) {
    const modules = http.get(`${API}/catalog/courses/${item.slug}`).json('modules') || [];
    const lessons = modules.flatMap((m) => m.lessons.map((l) => l.slug));
    // Le catalogue montre aussi des cours sur invitation (403 à l'inscription) : ignorés.
    if (lessons.length === 0 || enroll(sessions[0], item.slug).status >= 400) continue;
    courses.push({ slug: item.slug, lessons });
    if (courses.length === 10) break;
  }
  if (courses.length === 0) throw new Error('aucun cours public : publier au moins un cours');
  for (const cookies of sessions.slice(1)) {
    for (const { slug } of courses) {
      const res = enroll(cookies, slug);
      if (res.status >= 400) throw new Error(`inscription : ${res.status} ${res.body}`);
    }
  }
  return { sessions, courses };
}

function auth(cookies, address) {
  return {
    'Content-Type': 'application/json',
    Origin: ORIGIN,
    'X-CSRF-Token': cookies.itc_csrf,
    Cookie: cookieHeader(cookies),
    'X-Forwarded-For': address,
  };
}

function record(res, name, trend) {
  trend.add(res.timings.duration);
  if (res.status >= 500 || res.status === 0) serverErrors.add(1);
  check(res, { [`${name} : 2xx`]: (r) => r.status >= 200 && r.status < 300 });
  sleep(1 + Math.random() * 2);
}

export default function (data) {
  const headers = auth(data.sessions[__VU % data.sessions.length], ip(__VU));
  const course = pick(data.courses);
  const lesson = pick(course.lessons);
  const get = (path, name) => http.get(`${API}${path}`, { headers, tags: { name } });

  record(get('/catalog/courses', 'catalogue'), 'catalogue', readTime);
  record(get(`/catalog/courses/${course.slug}`, 'cours'), 'cours', readTime);
  record(get(`/catalog/courses/${course.slug}/lessons/${lesson}`, 'leçon'), 'leçon', readTime);
  // Une progression sur trois itérations : l'écriture est limitée par compte, et les comptes sont partagés.
  if (__ITER % 3 === 0) {
    record(
      http.put(
        `${API}/learning/courses/${course.slug}/lessons/${lesson}/progress`,
        JSON.stringify({ readPercent: 50 }),
        { headers, tags: { name: 'progression' } },
      ),
      'progression',
      writeTime,
    );
  }
  record(
    get(`/search?q=${pick(['python', 'liste', 'cours', 'test'])}`, 'recherche'),
    'recherche',
    searchTime,
  );
  record(get('/learning/dashboard', 'tableau de bord'), 'tableau de bord', readTime);
}
