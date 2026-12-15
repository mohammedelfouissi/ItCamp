/**
 * Texte enrichi en ligne : sous-ensemble minimal de Markdown, jamais de HTML.
 * Le rendu se fait à partir des jetons (éléments React), sans `dangerouslySetInnerHTML`.
 *
 * Syntaxe : **gras**, *italique*, `code`, [texte](https://exemple.org) ou [texte](/chemin).
 */
export type InlineToken =
  | { type: 'text'; text: string }
  | { type: 'strong'; text: string }
  | { type: 'em'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string };

const PATTERN = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`|\[([^\]\n]+)\]\(([^)\s]+)\)/g;

/** URL autorisée dans un lien : https absolu ou chemin interne (pas de `//`, pas de schéma). */
export function isSafeHref(href: string): boolean {
  if (href.startsWith('/')) return !href.startsWith('//') && !href.includes('\\');
  try {
    const url = new URL(href);
    return url.protocol === 'https:' && url.username === '' && url.password === '';
  } catch {
    return false;
  }
}

export function parseInline(source: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let last = 0;
  const push = (token: InlineToken) => {
    const prev = tokens[tokens.length - 1];
    if (token.type === 'text' && prev?.type === 'text') prev.text += token.text;
    else tokens.push(token);
  };
  for (const match of source.matchAll(PATTERN)) {
    const index = match.index;
    if (index > last) push({ type: 'text', text: source.slice(last, index) });
    const [whole, strong, em, code, linkText, href] = match;
    if (strong !== undefined) push({ type: 'strong', text: strong });
    else if (em !== undefined) push({ type: 'em', text: em });
    else if (code !== undefined) push({ type: 'code', text: code });
    else if (linkText !== undefined && href !== undefined && isSafeHref(href))
      push({ type: 'link', text: linkText, href });
    else push({ type: 'text', text: whole });
    last = index + whole.length;
  }
  if (last < source.length) push({ type: 'text', text: source.slice(last) });
  return tokens;
}

/** Texte brut (recherche, export, lecteurs d'écran). */
export function inlineToPlain(source: string): string {
  return parseInline(source)
    .map((t) => t.text)
    .join('');
}
