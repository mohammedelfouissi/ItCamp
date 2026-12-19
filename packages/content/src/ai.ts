import { z } from 'zod';
import type { ContentBlock } from './blocks.js';
import { questionSpecSchema, type QuestionSpec, type QuestionType } from './assessment.js';
import { inlineToPlain } from './inline.js';
import { blocksToPlainText } from './learning.js';

/** Taille maximale d'un passage indexé : assez long pour garder le contexte, assez court pour cibler la source. */
export const CHUNK_MAX_CHARS = 1500;

export interface LessonChunk {
  /** Titre de section (bloc `heading`) sous lequel se trouve le passage, sinon `null`. */
  heading: string | null;
  /** Bloc de début de section : ancre `#block-<id>` de la page de la leçon. */
  blockId: string | null;
  text: string;
}

/** Coupe un texte trop long, de préférence à une fin de ligne, de phrase ou de mot. */
function splitLong(text: string, max: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const cut = [
      window.lastIndexOf('\n'),
      window.lastIndexOf('. ') + 1,
      window.lastIndexOf(' '),
    ].find((i) => i > max / 2);
    out.push(rest.slice(0, cut ?? max).trim());
    rest = rest.slice(cut ?? max).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/**
 * Segmente une leçon pour la recherche sémantique (FR-AI-1) : les blocs d'une même section sont regroupés jusqu'à
 * `max` caractères, sans jamais mélanger deux sections. Seul le texte lisible est gardé.
 */
export function chunkLesson(
  blocks: readonly ContentBlock[],
  max: number = CHUNK_MAX_CHARS,
): LessonChunk[] {
  const chunks: LessonChunk[] = [];
  let heading: string | null = null;
  let blockId: string | null = null;
  let buffer = '';
  const flush = () => {
    if (buffer.trim()) chunks.push({ heading, blockId, text: buffer.trim() });
    buffer = '';
  };
  for (const block of blocks) {
    if (block.type === 'heading') {
      flush();
      heading = inlineToPlain(block.text);
      blockId = block.id;
      continue;
    }
    const text = blocksToPlainText([block]);
    if (!text.trim()) continue;
    if (buffer && buffer.length + text.length + 1 > max) flush();
    const parts = splitLong(text, max);
    parts.forEach((part, i) => {
      buffer = buffer ? `${buffer}\n${part}` : part;
      if (i < parts.length - 1) flush();
    });
  }
  flush();
  return chunks;
}

export const AI_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export type AiLevel = (typeof AI_LEVELS)[number];
export const AI_LANGUAGES = ['fr', 'en', 'ar'] as const;
export type AiLanguage = (typeof AI_LANGUAGES)[number];

/** Types de questions que l'assistant peut proposer : correction automatique et vérification rapide. */
export const AI_QUESTION_TYPES = ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE'] as const;

/** Question telle que renvoyée par le service IA ; convertie puis revalidée avant tout enregistrement. */
export const aiQuestionSchema = z.object({
  type: z.enum(AI_QUESTION_TYPES),
  prompt: z.string().trim().min(1).max(2000),
  options: z.array(z.string()).max(6),
  correct: z.array(z.number().int().min(0)).min(1).max(6),
  explanation: z.string().max(2000),
});
export type AiQuestion = z.infer<typeof aiQuestionSchema>;

export const aiFlashcardSchema = z.object({
  front: z.string().trim().min(1).max(1000),
  back: z.string().trim().min(1).max(2000),
});

export interface QuestionDraft {
  type: QuestionType;
  prompt: string;
  explanation: string;
  spec: QuestionSpec;
}

/** Convertit une proposition du modèle en question de la banque ; `null` si elle est incohérente. */
export function aiQuestionToDraft(raw: unknown): QuestionDraft | null {
  const parsed = aiQuestionSchema.safeParse(raw);
  if (!parsed.success) return null;
  const q = parsed.data;
  const id = (i: number) => `o${i + 1}`;
  const options = q.options.map((text, i) => ({ id: id(i), text }));
  const spec =
    q.type === 'TRUE_FALSE'
      ? { type: q.type, correct: q.correct[0] === 1 }
      : q.type === 'SINGLE_CHOICE'
        ? { type: q.type, options, correct: id(q.correct[0] ?? -1) }
        : { type: q.type, options, correct: q.correct.map(id) };
  const checked = questionSpecSchema.safeParse(spec);
  if (!checked.success) return null;
  return { type: q.type, prompt: q.prompt, explanation: q.explanation.trim(), spec: checked.data };
}

const MARKDOWN_LINK = /!?\[([^\]\n]*)\]\([^)\n]*\)/g;

/**
 * Retire les liens et images d'une réponse générée (LLM05) : un extrait malveillant ne peut pas faire afficher un
 * lien d'hameçonnage ni faire fuiter du texte dans une URL. Les blocs de code ne sont pas modifiés.
 */
export function stripLinks(markdown: string): string {
  return markdown
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/)
    .map((part, i) => (i % 2 ? part : part.replace(MARKDOWN_LINK, '$1')))
    .join('');
}
