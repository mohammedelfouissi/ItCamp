import { z } from 'zod';

// Ces schémas sont aussi évalués dans le navigateur, sous une CSP sans 'unsafe-eval' : on désactive la
// compilation JIT de Zod (qui sonde `new Function` et déclencherait une violation CSP).
z.config({ jitless: true });
import { isSafeHref } from './inline.js';

/**
 * Blocs de contenu d'une leçon. Chaque type a un schéma strict (champs inconnus refusés, longueurs bornées).
 * L'API valide avant toute écriture ; le web rend chaque bloc par un composant dédié, sans HTML brut.
 * Les blocs médias (image, vidéo, audio, fichier) arrivent en Phase 4 avec le stockage objet et l'antivirus.
 */
const inline = (max = 5000) => z.string().max(max);
const line = (max = 200) => z.string().trim().min(1).max(max);
const items = <T extends z.ZodType>(item: T, max = 50) => z.array(item).min(1).max(max);
const safeUrl = z
  .string()
  .max(2000)
  .refine(isSafeHref, { message: 'URL https ou chemin interne attendu' });
const language = z
  .string()
  .regex(/^[a-z0-9+#-]{1,30}$/)
  .default('text');

const base = { id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/) };
const block = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) =>
  z.strictObject({ ...base, type: z.literal(type), ...shape });

const mediaId = z.uuid();

/**
 * Fournisseurs vidéo approuvés (FR-MED-2, SR-SSRF). Seul l'identifiant est stocké : l'URL d'intégration est
 * reconstruite côté client vers un domaine fixe, et le serveur ne récupère jamais d'URL fournie par un auteur.
 */
export const EMBED_PROVIDERS = ['youtube', 'vimeo'] as const;
export type EmbedProvider = (typeof EMBED_PROVIDERS)[number];
export const EMBED_ID_PATTERNS: Record<EmbedProvider, RegExp> = {
  youtube: /^[A-Za-z0-9_-]{11}$/,
  vimeo: /^\d{6,12}$/,
};

export const CALLOUT_TONES = ['info', 'tip', 'warning', 'danger', 'success'] as const;

export const blockSchemas = [
  block('paragraph', { text: inline() }),
  block('heading', { level: z.union([z.literal(2), z.literal(3), z.literal(4)]), text: line() }),
  block('bulletList', { items: items(inline(1000)) }),
  block('orderedList', { items: items(inline(1000)) }),
  block('checklist', { items: items(inline(500)) }),
  block('quote', { text: inline(2000), cite: z.string().max(200).optional() }),
  block('callout', {
    tone: z.enum(CALLOUT_TONES),
    title: z.string().max(120).optional(),
    text: inline(2000),
  }),
  block('code', {
    language,
    filename: z.string().max(120).optional(),
    code: z.string().max(20000),
  }),
  block('codeTabs', {
    tabs: items(z.strictObject({ label: line(40), language, code: z.string().max(20000) }), 8),
  }),
  block('terminal', {
    commands: items(z.string().max(500), 30),
    output: z.string().max(5000).optional(),
  }),
  block('diff', { language, before: z.string().max(10000), after: z.string().max(10000) }),
  block('fileTree', { tree: z.string().max(5000) }),
  block('divider', {}),
  block('table', {
    caption: z.string().max(200).optional(),
    header: items(z.string().max(200), 12),
    rows: z.array(z.array(inline(500)).max(12)).max(100),
  }),
  block('math', { latex: z.string().min(1).max(2000), display: z.boolean().default(true) }),
  block('toggle', { summary: line(), text: inline() }),
  block('tabs', { tabs: items(z.strictObject({ label: line(40), text: inline() }), 8) }),
  block('steps', { steps: items(z.strictObject({ title: line(), text: inline(2000) }), 30) }),
  block('objectives', { items: items(inline(300), 20) }),
  block('prerequisites', { items: items(inline(300), 20) }),
  block('keyTakeaways', { items: items(inline(500), 20) }),
  block('summary', { text: inline() }),
  block('definition', { term: line(), text: inline(2000) }),
  block('glossary', { terms: items(z.strictObject({ term: line(), text: inline(1000) }), 50) }),
  block('exercise', {
    prompt: inline(),
    hints: z.array(inline(1000)).max(5).default([]),
    solution: inline(10000).optional(),
  }),
  block('faq', { items: items(z.strictObject({ question: line(300), answer: inline(2000) }), 30) }),
  block('prosCons', { pros: z.array(inline(300)).max(20), cons: z.array(inline(300)).max(20) }),
  block('timeline', { items: items(z.strictObject({ label: line(60), text: inline(1000) }), 30) }),
  block('linkCard', { url: safeUrl, title: line(), description: z.string().max(300).optional() }),
  block('keyboard', {
    keys: items(z.string().regex(/^[\p{L}\p{N} +\-_.,/]{1,20}$/u), 6),
    description: line(),
  }),
  // --- Phase 4 : médias. `mediaId` désigne un média de la médiathèque ; l'API vérifie qu'il existe, que
  // l'auteur y a droit et qu'il est disponible avant la relecture.
  block('video', { mediaId, caption: z.string().max(300).optional() }),
  block('image', { mediaId, alt: line(300), caption: z.string().max(300).optional() }),
  block('file', { mediaId, label: line(120) }),
  block('embed', {
    provider: z.enum(EMBED_PROVIDERS),
    videoId: z.string().max(20),
    title: line(160),
  }).refine((b) => EMBED_ID_PATTERNS[b.provider].test(b.videoId), {
    message: 'identifiant de vidéo invalide pour ce fournisseur',
    path: ['videoId'],
  }),
] as const;

export const contentBlockSchema = z.discriminatedUnion('type', blockSchemas);
export type ContentBlock = z.infer<typeof contentBlockSchema>;
export type BlockType = ContentBlock['type'];
export const BLOCK_TYPES = blockSchemas.map((s) => s.shape.type.value) as readonly BlockType[];

/** Contenu complet d'une leçon : identifiants uniques, taille bornée. */
export const MAX_BLOCKS_PER_LESSON = 300;
export const lessonContentSchema = z
  .array(contentBlockSchema)
  .max(MAX_BLOCKS_PER_LESSON)
  .superRefine((blocks, ctx) => {
    const seen = new Set<string>();
    blocks.forEach((b, index) => {
      if (seen.has(b.id))
        ctx.addIssue({
          code: 'custom',
          message: 'identifiant de bloc dupliqué',
          path: [index, 'id'],
        });
      seen.add(b.id);
    });
  });
