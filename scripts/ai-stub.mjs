/**
 * Doublure du service IA pour les tests automatisés (API e2e, Playwright) : même contrat HTTP que
 * apps/ai-service, réponses déterministes, aucun modèle. À ne jamais utiliser ailleurs.
 *
 * Usage : AI_INTERNAL_TOKEN=… node scripts/ai-stub.mjs [port]
 * Pilotage des tests : GET /__calls (requêtes reçues), POST /__mode {"mode":"ok"|"down"|"garbage"}.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

const TOKEN = process.env.AI_INTERNAL_TOKEN ?? '';
const CHAT = 'stub-chat';
const EMBED = 'stub-embed';
const DIMENSIONS = 768;
if (TOKEN.length < 32) throw new Error('AI_INTERNAL_TOKEN requis (32 caractères)');
if (process.env.NODE_ENV === 'production') throw new Error('doublure interdite en production');

let mode = 'ok';
let calls = [];

/** Sac de mots haché : deux textes qui partagent des mots sont proches. */
function embed(text) {
  const vector = new Array(DIMENSIONS).fill(0);
  const words = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .match(/[\p{L}\p{N}]{4,}/gu);
  for (const word of words ?? ['vide']) {
    vector[createHash('sha256').update(word).digest().readUInt16BE(0) % DIMENSIONS] += 1;
  }
  const norm = Math.hypot(...vector);
  return vector.map((v) => v / norm);
}

const usage = { input_tokens: 120, output_tokens: 40 };

const routes = {
  'GET /v1/info': () => ({
    provider: 'stub',
    external: false,
    chat_model: CHAT,
    embedding_model: EMBED,
  }),
  'POST /v1/embeddings': (b) => ({
    model: EMBED,
    vectors: b.items.map((i) => embed(`${i.title ?? ''} ${i.text}`)),
    input_tokens: 10 * b.items.length,
  }),
  'POST /v1/answer': (b) => ({
    answer: `Réponse de test (${b.mode}, ${b.level}) : **${b.passages[0].title}** [1]\n\n[piège](https://evil.test/?d=1)`,
    citations: [1],
    sufficient: true,
    model: CHAT,
    ...usage,
  }),
  'POST /v1/generate': (b) => ({
    questions:
      b.kind === 'questions'
        ? Array.from({ length: b.count }, (_, i) => ({
            type: 'SINGLE_CHOICE',
            prompt: `Question générée ${i + 1} : ${b.title} ?`,
            options: ['Bonne', 'Mauvaise', 'Autre'],
            correct: [0],
            explanation: 'Voir la leçon.',
          }))
        : [],
    flashcards:
      b.kind === 'flashcards'
        ? Array.from({ length: b.count }, (_, i) => ({
            front: `Recto généré ${i + 1}`,
            back: `Verso de ${b.title}`,
          }))
        : [],
    rejected: 0,
    model: CHAT,
    ...usage,
  }),
};

function authorized(req) {
  const given = Buffer.from(String(req.headers['x-internal-token'] ?? ''));
  const expected = Buffer.from(TOKEN);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  try {
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    if (req.url === '/health/live') return send(200, { status: 'ok' });
    if (req.url === '/__calls') return send(200, calls);
    if (req.url === '/__mode') {
      mode = body.mode;
      calls = [];
      return send(200, { mode });
    }
    if (!authorized(req)) return send(401, { code: 'unauthorized' });
    const route = routes[`${req.method} ${req.url}`];
    if (!route) return send(404, { code: 'not_found' });
    if (req.method === 'POST') calls.push({ path: req.url, body });
    if (mode === 'down') return send(503, { code: 'provider_unavailable' });
    if (mode === 'garbage' && req.method === 'POST') return send(200, { answer: 42 });
    return send(200, route(body));
  } catch {
    return send(400, { code: 'invalid_request' });
  }
});

server.listen(Number(process.argv[2] ?? 0), '127.0.0.1', () => {
  console.log(`ai-stub ${server.address().port}`);
});
