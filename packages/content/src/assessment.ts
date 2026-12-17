import { z } from 'zod';

/**
 * Évaluations (FR-ASM-1/2) : les 11 types de questions, leur définition (avec la clé de correction, qui ne quitte
 * jamais le serveur avant que les règles du quiz ne l'autorisent), la vue publique envoyée à l'apprenant, le format
 * des réponses et la correction automatique. Fonctions pures, partagées par l'API (correction) et le web (saisie).
 */
export const QUESTION_TYPES = [
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'TRUE_FALSE',
  'SHORT_ANSWER',
  'OPEN',
  'FILL_BLANKS',
  'MATCHING',
  'ORDERING',
  'NUMERIC',
  'CODE',
  'CASE_STUDY',
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

/** Types corrigés par une personne (pas de correction automatique honnête possible). */
export const MANUAL_TYPES: ReadonlySet<QuestionType> = new Set(['OPEN', 'CODE', 'CASE_STUDY']);

export const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

const key = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const label = z.string().trim().min(1).max(500);
const choice = z.strictObject({ id: key, text: label });
const accepted = z.array(z.string().trim().min(1).max(200)).min(1).max(20);
const graderNotes = z.string().max(5000).optional();

const uniqueIds = (list: { id: string }[]) => new Set(list.map((x) => x.id)).size === list.length;

const single = z
  .strictObject({
    type: z.literal('SINGLE_CHOICE'),
    options: z.array(choice).min(2).max(10),
    correct: key,
  })
  .refine((q) => uniqueIds(q.options) && q.options.some((o) => o.id === q.correct), {
    message: 'Options uniques et bonne réponse parmi les options',
  });

const multiple = z
  .strictObject({
    type: z.literal('MULTIPLE_CHOICE'),
    options: z.array(choice).min(2).max(10),
    correct: z.array(key).min(1).max(10),
    partialCredit: z.boolean().default(true),
  })
  .refine(
    (q) =>
      uniqueIds(q.options) &&
      new Set(q.correct).size === q.correct.length &&
      q.correct.every((c) => q.options.some((o) => o.id === c)),
    { message: 'Bonnes réponses uniques et parmi les options' },
  );

const trueFalse = z.strictObject({ type: z.literal('TRUE_FALSE'), correct: z.boolean() });

const shortAnswer = z.strictObject({
  type: z.literal('SHORT_ANSWER'),
  accepted,
  caseSensitive: z.boolean().default(false),
});

const open = z.strictObject({
  type: z.literal('OPEN'),
  maxLength: z.number().int().min(50).max(10_000).default(5000),
  graderNotes,
});

/** Trous notés `[[id]]` dans le texte ; chaque trou a ses réponses acceptées. */
export const BLANK_PATTERN = /\[\[([A-Za-z0-9_-]{1,40})\]\]/g;
export function blankIds(text: string): string[] {
  return [...text.matchAll(BLANK_PATTERN)].map((m) => m[1] ?? '');
}
const fillBlanks = z
  .strictObject({
    type: z.literal('FILL_BLANKS'),
    text: z.string().trim().min(1).max(5000),
    blanks: z
      .array(z.strictObject({ id: key, accepted }))
      .min(1)
      .max(20),
    caseSensitive: z.boolean().default(false),
    partialCredit: z.boolean().default(true),
  })
  .refine(
    (q) => {
      const ids = blankIds(q.text);
      return (
        uniqueIds(q.blanks) &&
        new Set(ids).size === ids.length &&
        ids.length === q.blanks.length &&
        q.blanks.every((b) => ids.includes(b.id))
      );
    },
    { message: 'Chaque trou [[id]] du texte doit avoir exactement une définition' },
  );

const matching = z
  .strictObject({
    type: z.literal('MATCHING'),
    left: z.array(choice).min(2).max(10),
    right: z.array(choice).min(2).max(12),
    pairs: z
      .array(z.strictObject({ left: key, right: key }))
      .min(2)
      .max(10),
    partialCredit: z.boolean().default(true),
  })
  .refine(
    (q) =>
      uniqueIds(q.left) &&
      uniqueIds(q.right) &&
      q.pairs.length === q.left.length &&
      q.left.every((l) => q.pairs.filter((p) => p.left === l.id).length === 1) &&
      q.pairs.every((p) => q.right.some((r) => r.id === p.right)),
    { message: 'Chaque élément de gauche a exactement une correspondance à droite' },
  );

const ordering = z
  .strictObject({
    type: z.literal('ORDERING'),
    /** Éléments dans l'ordre correct. */
    items: z.array(choice).min(2).max(10),
    partialCredit: z.boolean().default(true),
  })
  .refine((q) => uniqueIds(q.items), { message: 'Éléments uniques' });

const numeric = z.strictObject({
  type: z.literal('NUMERIC'),
  value: z.number().finite(),
  tolerance: z.number().finite().min(0).default(0),
  unit: z.string().trim().max(20).optional(),
});

/** Exercice de programmation : corrigé par une personne, le code n'est jamais exécuté (ADR-0007). */
const code = z.strictObject({
  type: z.literal('CODE'),
  language: z.string().regex(/^[a-z0-9+#-]{1,30}$/),
  starterCode: z.string().max(20_000).optional(),
  graderNotes,
});

const caseStudy = z.strictObject({
  type: z.literal('CASE_STUDY'),
  scenario: z.string().trim().min(1).max(20_000),
  graderNotes,
});

export const questionSpecSchema = z.discriminatedUnion('type', [
  single,
  multiple,
  trueFalse,
  shortAnswer,
  open,
  fillBlanks,
  matching,
  ordering,
  numeric,
  code,
  caseStudy,
]);
export type QuestionSpec = z.infer<typeof questionSpecSchema>;

/** Vue publique d'une question : jamais de clé de correction ni de notes de correcteur. */
export type PublicQuestionView =
  | { type: 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE'; options: { id: string; text: string }[] }
  | { type: 'TRUE_FALSE' | 'SHORT_ANSWER' }
  | { type: 'OPEN'; maxLength: number }
  | { type: 'FILL_BLANKS'; text: string }
  | {
      type: 'MATCHING';
      left: { id: string; text: string }[];
      right: { id: string; text: string }[];
    }
  | { type: 'ORDERING'; items: { id: string; text: string }[] }
  | { type: 'NUMERIC'; unit: string | null }
  | { type: 'CODE'; language: string; starterCode: string }
  | { type: 'CASE_STUDY'; scenario: string };

/** `shuffle` reçoit une liste et en renvoie une permutation (aléatoire côté serveur, identité dans les tests). */
export function publicView(
  spec: QuestionSpec,
  shuffle: <T>(list: T[]) => T[],
  shuffleOptions: boolean,
): PublicQuestionView {
  const mix = <T>(list: T[]) => (shuffleOptions ? shuffle(list) : list);
  switch (spec.type) {
    case 'SINGLE_CHOICE':
    case 'MULTIPLE_CHOICE':
      return { type: spec.type, options: mix(spec.options) };
    case 'TRUE_FALSE':
    case 'SHORT_ANSWER':
      return { type: spec.type };
    case 'OPEN':
      return { type: 'OPEN', maxLength: spec.maxLength };
    case 'FILL_BLANKS':
      return { type: 'FILL_BLANKS', text: spec.text };
    case 'MATCHING':
      return { type: 'MATCHING', left: spec.left, right: shuffle(spec.right) };
    case 'ORDERING': {
      // Toujours mélangé : présenter l'ordre correct reviendrait à donner la réponse.
      let items = shuffle(spec.items);
      if (items.every((it, i) => it.id === spec.items[i]?.id))
        items = [...items.slice(1), items[0]!];
      return { type: 'ORDERING', items };
    }
    case 'NUMERIC':
      return { type: 'NUMERIC', unit: spec.unit ?? null };
    case 'CODE':
      return { type: 'CODE', language: spec.language, starterCode: spec.starterCode ?? '' };
    case 'CASE_STUDY':
      return { type: 'CASE_STUDY', scenario: spec.scenario };
  }
}

/** Réponses de l'apprenant, validées strictement selon le type de la question. */
const answerSchemas = {
  SINGLE_CHOICE: z.strictObject({ optionId: key }),
  MULTIPLE_CHOICE: z.strictObject({ optionIds: z.array(key).max(10) }),
  TRUE_FALSE: z.strictObject({ value: z.boolean() }),
  SHORT_ANSWER: z.strictObject({ text: z.string().max(500) }),
  OPEN: z.strictObject({ text: z.string().max(10_000) }),
  FILL_BLANKS: z.strictObject({ blanks: z.record(key, z.string().max(200)) }),
  MATCHING: z.strictObject({ pairs: z.record(key, key) }),
  ORDERING: z.strictObject({ order: z.array(key).max(10) }),
  NUMERIC: z.strictObject({ value: z.number().finite() }),
  CODE: z.strictObject({ code: z.string().max(20_000) }),
  CASE_STUDY: z.strictObject({ text: z.string().max(20_000) }),
} as const;
export type QuestionAnswer = z.infer<(typeof answerSchemas)[QuestionType]>;

export function parseAnswer(type: QuestionType, value: unknown): QuestionAnswer | null {
  const parsed = answerSchemas[type].safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Normalisation des réponses libres : espaces réduits, casse et accents ignorés sauf demande contraire. */
export function normalizeText(value: string, caseSensitive: boolean): string {
  const compact = value.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (caseSensitive) return compact;
  return compact.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr');
}

function matches(value: string | undefined, list: string[], caseSensitive: boolean): boolean {
  if (value === undefined) return false;
  const v = normalizeText(value, caseSensitive);
  return v.length > 0 && list.some((a) => normalizeText(a, caseSensitive) === v);
}

export interface GradeResult {
  /** Part des points obtenue, entre 0 et 1 ; null si la question attend une correction manuelle. */
  fraction: number | null;
}

/**
 * Correction automatique (FR-ASM-2) : appelée seulement côté serveur, sur la définition figée dans la tentative.
 * Une réponse absente ou mal formée vaut 0. Crédit partiel selon `partialCredit` (barème configurable).
 */
export function gradeAnswer(spec: QuestionSpec, answer: unknown): GradeResult {
  if (MANUAL_TYPES.has(spec.type)) return { fraction: null };
  const a = answer === undefined || answer === null ? null : parseAnswer(spec.type, answer);
  if (!a) return { fraction: 0 };
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  switch (spec.type) {
    case 'SINGLE_CHOICE':
      return { fraction: (a as { optionId: string }).optionId === spec.correct ? 1 : 0 };
    case 'MULTIPLE_CHOICE': {
      const chosen = new Set((a as { optionIds: string[] }).optionIds);
      const right = spec.correct.filter((c) => chosen.has(c)).length;
      const wrong = [...chosen].filter((c) => !spec.correct.includes(c)).length;
      if (right === spec.correct.length && wrong === 0) return { fraction: 1 };
      return { fraction: spec.partialCredit ? clamp((right - wrong) / spec.correct.length) : 0 };
    }
    case 'TRUE_FALSE':
      return { fraction: (a as { value: boolean }).value === spec.correct ? 1 : 0 };
    case 'SHORT_ANSWER':
      return {
        fraction: matches((a as { text: string }).text, spec.accepted, spec.caseSensitive) ? 1 : 0,
      };
    case 'FILL_BLANKS': {
      const given = (a as { blanks: Record<string, string> }).blanks;
      const ok = spec.blanks.filter((b) =>
        matches(given[b.id], b.accepted, spec.caseSensitive),
      ).length;
      if (ok === spec.blanks.length) return { fraction: 1 };
      return { fraction: spec.partialCredit ? ok / spec.blanks.length : 0 };
    }
    case 'MATCHING': {
      const given = (a as { pairs: Record<string, string> }).pairs;
      const ok = spec.pairs.filter((p) => given[p.left] === p.right).length;
      if (ok === spec.pairs.length) return { fraction: 1 };
      return { fraction: spec.partialCredit ? ok / spec.pairs.length : 0 };
    }
    case 'ORDERING': {
      const order = (a as { order: string[] }).order;
      const ok = spec.items.filter((item, i) => order[i] === item.id).length;
      if (ok === spec.items.length && order.length === spec.items.length) return { fraction: 1 };
      return { fraction: spec.partialCredit ? ok / spec.items.length : 0 };
    }
    case 'NUMERIC': {
      const value = (a as { value: number }).value;
      // Tolérance absolue, avec une marge d'arrondi flottant.
      return { fraction: Math.abs(value - spec.value) <= spec.tolerance + 1e-9 ? 1 : 0 };
    }
    default:
      return { fraction: 0 };
  }
}

/** Corrigé lisible renvoyé seulement quand le quiz l'autorise (après la tentative, selon sa politique). */
export function correctAnswerOf(spec: QuestionSpec): unknown {
  switch (spec.type) {
    case 'SINGLE_CHOICE':
      return { optionId: spec.correct };
    case 'MULTIPLE_CHOICE':
      return { optionIds: spec.correct };
    case 'TRUE_FALSE':
      return { value: spec.correct };
    case 'SHORT_ANSWER':
      return { accepted: spec.accepted };
    case 'FILL_BLANKS':
      return { blanks: Object.fromEntries(spec.blanks.map((b) => [b.id, b.accepted])) };
    case 'MATCHING':
      return { pairs: Object.fromEntries(spec.pairs.map((p) => [p.left, p.right])) };
    case 'ORDERING':
      return { order: spec.items.map((i) => i.id) };
    case 'NUMERIC':
      return { value: spec.value, tolerance: spec.tolerance };
    default:
      return null;
  }
}

/** Arrondi au centième de point (scores affichés et stockés). */
export function roundPoints(value: number): number {
  return Math.round(value * 100) / 100;
}

export function scorePercent(score: number, max: number): number {
  return max > 0 ? Math.round((score / max) * 10_000) / 100 : 0;
}

/** Politique de révélation des corrigés (FR-ASM-2). */
export const REVEAL_POLICIES = ['AFTER_SUBMIT', 'AFTER_PASS_OR_LAST_ATTEMPT', 'NEVER'] as const;
export type RevealPolicy = (typeof REVEAL_POLICIES)[number];

export function canRevealAnswers(
  policy: RevealPolicy,
  state: { passed: boolean; attemptsUsed: number; maxAttempts: number | null },
): boolean {
  if (policy === 'AFTER_SUBMIT') return true;
  if (policy === 'NEVER') return false;
  return state.passed || (state.maxAttempts !== null && state.attemptsUsed >= state.maxAttempts);
}

/** Lien GitHub de soumission : https://github.com/<compte>/<dépôt>[/…], vérifié sans regex coûteuse ni requête. */
export function isGithubRepoUrl(value: string): boolean {
  if (value.length > 300) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.port !== '') return false;
  if (url.username || url.password || url.search || url.hash) return false;
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return false;
  const [owner = '', repo = ''] = parts;
  const ownerOk = owner.length <= 39 && /^[A-Za-z0-9-]+$/.test(owner) && !owner.startsWith('-');
  const repoOk =
    repo.length <= 100 && /^[A-Za-z0-9._-]+$/.test(repo) && repo !== '.' && repo !== '..';
  return ownerOk && repoOk;
}

/** Types de travaux pratiques (FR-PRJ-1, cahier des charges §5.10). */
export const ASSIGNMENT_KINDS = [
  'GUIDED_EXERCISE',
  'EXERCISE',
  'LAB',
  'MODULE_PROJECT',
  'PATH_PROJECT',
] as const;
export type AssignmentKind = (typeof ASSIGNMENT_KINDS)[number];

export const rubricSchema = z
  .array(
    z.strictObject({
      id: key,
      title: z.string().trim().min(1).max(200),
      description: z.string().max(2000).default(''),
      maxPoints: z.number().int().min(1).max(100),
    }),
  )
  .min(1)
  .max(20)
  .refine(uniqueIds, { message: 'Critères uniques' });
export type Rubric = z.infer<typeof rubricSchema>;

/** Nom sur un certificat PDF : écriture latine (polices standard PDF) ; voir ADR-0012. */
export function isCertificateName(value: string): boolean {
  const name = value.trim();
  if (name.length < 2 || name.length > 120) return false;
  // Latin de base et Latin-1 (accents français), espaces, apostrophes, tirets et points.
  return /^[A-Za-zÀ-ÖØ-öø-ÿ' .’-]+$/.test(name);
}
