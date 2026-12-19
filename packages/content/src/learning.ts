import type { ContentBlock } from './blocks.js';
import { inlineToPlain } from './inline.js';

/** Champs techniques (identifiants, langages, réglages) jamais indexés comme texte. */
const SKIPPED_KEYS = new Set([
  'id',
  'type',
  'mediaId',
  'provider',
  'videoId',
  'language',
  'level',
  'tone',
  'display',
]);
/** Champs en texte riche en ligne : la syntaxe Markdown est retirée. */
const INLINE_KEYS = new Set(['text', 'answer', 'solution', 'prompt']);

function collect(value: unknown, key: string, out: string[]): void {
  if (SKIPPED_KEYS.has(key)) return;
  if (typeof value === 'string') {
    const text = INLINE_KEYS.has(key) ? inlineToPlain(value) : value;
    if (text.trim()) out.push(text.trim());
  } else if (Array.isArray(value)) {
    for (const item of value) collect(item, key, out);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) collect(v, k, out);
  }
}

/** Texte brut d'une leçon (recherche plein texte) : contenu lisible seulement, sans syntaxe ni identifiants. */
export function blocksToPlainText(blocks: readonly ContentBlock[], maxLength = 200_000): string {
  const out: string[] = [];
  for (const block of blocks) collect(block, '', out);
  return out.join('\n').slice(0, maxLength);
}

export interface RoadmapEdgeRef {
  from: string;
  to: string;
}

/**
 * Tri topologique stable (algorithme de Kahn) : à dépendances égales, l'ordre d'origine est conservé.
 * Renvoie `null` si le graphe contient un cycle (FR-LRN-5) ou une arête vers un nœud inconnu.
 */
export function topologicalOrder(
  nodes: readonly string[],
  edges: readonly RoadmapEdgeRef[],
): string[] | null {
  const index = new Map(nodes.map((n, i) => [n, i]));
  const indegree = new Map(nodes.map((n) => [n, 0]));
  const next = new Map<string, string[]>(nodes.map((n) => [n, []]));
  for (const { from, to } of edges) {
    if (!index.has(from) || !index.has(to) || from === to) return null;
    next.get(from)?.push(to);
    indegree.set(to, (indegree.get(to) ?? 0) + 1);
  }
  const ready = nodes.filter((n) => indegree.get(n) === 0);
  const order: string[] = [];
  while (ready.length > 0) {
    ready.sort((a, b) => (index.get(a) ?? 0) - (index.get(b) ?? 0));
    const node = ready.shift() as string;
    order.push(node);
    for (const target of next.get(node) ?? []) {
      const remaining = (indegree.get(target) ?? 0) - 1;
      indegree.set(target, remaining);
      if (remaining === 0) ready.push(target);
    }
  }
  return order.length === nodes.length ? order : null;
}

/** Pourcentage entier de leçons terminées (0 si le cours n'a aucune leçon). */
export function completionPercent(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.floor((completed / total) * 100));
}
