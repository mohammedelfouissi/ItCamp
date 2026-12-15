import { watchUrl } from './media.js';
import type { ContentBlock } from './blocks.js';

/**
 * Export et import Markdown (FR-CMS-9). L'export couvre tous les types de blocs ; l'import reconnaît le
 * sous-ensemble courant (titres, paragraphes, listes, cases à cocher, citations, code, séparateurs, tableaux).
 * Le résultat de l'import est ensuite validé par `lessonContentSchema` comme toute écriture.
 */
const fence = (code: string) => (code.includes('```') ? '~~~~' : '```');
const quoteLines = (text: string) =>
  text
    .split('\n')
    .map((l) => `> ${l}`)
    .join('\n');
const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');

function blockToMarkdown(b: ContentBlock): string {
  switch (b.type) {
    case 'paragraph':
    case 'summary':
      return b.text;
    case 'heading':
      return `${'#'.repeat(b.level)} ${b.text}`;
    case 'bulletList':
    case 'objectives':
    case 'prerequisites':
    case 'keyTakeaways':
      return b.items.map((i) => `- ${i}`).join('\n');
    case 'orderedList':
      return b.items.map((i, n) => `${n + 1}. ${i}`).join('\n');
    case 'checklist':
      return b.items.map((i) => `- [ ] ${i}`).join('\n');
    case 'quote':
      return quoteLines(b.cite ? `${b.text}\n— ${b.cite}` : b.text);
    case 'callout':
      return quoteLines(`**${b.title ?? b.tone.toUpperCase()}** ${b.text}`);
    case 'code': {
      const f = fence(b.code);
      return `${f}${b.language}\n${b.code}\n${f}`;
    }
    case 'codeTabs':
      return b.tabs
        .map((t) => `**${t.label}**\n\n${fence(t.code)}${t.language}\n${t.code}\n${fence(t.code)}`)
        .join('\n\n');
    case 'terminal': {
      const body = b.commands.map((c) => `$ ${c}`).join('\n') + (b.output ? `\n${b.output}` : '');
      return `${fence(body)}console\n${body}\n${fence(body)}`;
    }
    case 'diff':
      return `${fence(b.before + b.after)}diff\n${b.before
        .split('\n')
        .map((l) => `- ${l}`)
        .join('\n')}\n${b.after
        .split('\n')
        .map((l) => `+ ${l}`)
        .join('\n')}\n${fence(b.before + b.after)}`;
    case 'fileTree':
      return `${fence(b.tree)}text\n${b.tree}\n${fence(b.tree)}`;
    case 'divider':
      return '---';
    case 'table': {
      const head = `| ${b.header.map(cell).join(' | ')} |`;
      const sep = `| ${b.header.map(() => '---').join(' | ')} |`;
      const rows = b.rows.map((r) => `| ${r.map(cell).join(' | ')} |`);
      return [b.caption ? `*${b.caption}*\n` : '', head, sep, ...rows].filter(Boolean).join('\n');
    }
    case 'math':
      return b.display ? `$$\n${b.latex}\n$$` : `$${b.latex}$`;
    case 'toggle':
      return `**${b.summary}**\n\n${b.text}`;
    case 'tabs':
      return b.tabs.map((t) => `**${t.label}**\n\n${t.text}`).join('\n\n');
    case 'steps':
      return b.steps.map((s, n) => `${n + 1}. **${s.title}** ${s.text}`).join('\n');
    case 'definition':
      return `**${b.term}** : ${b.text}`;
    case 'glossary':
      return b.terms.map((t) => `- **${t.term}** : ${t.text}`).join('\n');
    case 'exercise':
      return [
        `**Exercice.** ${b.prompt}`,
        ...b.hints.map((h, n) => `*Indice ${n + 1}.* ${h}`),
        b.solution ? `*Solution.* ${b.solution}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');
    case 'faq':
      return b.items.map((i) => `**${i.question}**\n\n${i.answer}`).join('\n\n');
    case 'prosCons':
      return [
        '**Avantages**',
        ...b.pros.map((p) => `- ${p}`),
        '',
        '**Inconvénients**',
        ...b.cons.map((c) => `- ${c}`),
      ].join('\n');
    case 'timeline':
      return b.items.map((i) => `- **${i.label}** ${i.text}`).join('\n');
    case 'linkCard':
      return `[${b.title}](${b.url})${b.description ? ` — ${b.description}` : ''}`;
    case 'keyboard':
      return `${b.keys.map((k) => `\`${k}\``).join(' + ')} : ${b.description}`;
    // Les médias internes ne sont pas exportables en Markdown autonome : on garde une trace lisible.
    case 'video':
      return `> Vidéo (média ${b.mediaId})${b.caption ? ` — ${b.caption}` : ''}`;
    case 'image':
      return `> Image (média ${b.mediaId}) — ${b.alt}`;
    case 'file':
      return `> Fichier (média ${b.mediaId}) — ${b.label}`;
    case 'embed':
      return `[${b.title}](${watchUrl(b.provider, b.videoId)})`;
  }
}

export function blocksToMarkdown(blocks: readonly ContentBlock[], title?: string): string {
  const parts = blocks.map(blockToMarkdown);
  return `${title ? `# ${title}\n\n` : ''}${parts.join('\n\n')}\n`;
}

/** Fabrique d'identifiants de blocs (injectable pour les tests). */
export type IdFactory = () => string;

const defaultId: IdFactory = () => {
  // Source aléatoire cryptographique (Web Crypto, disponible dans Node et les navigateurs).
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(8));
  return `b${Array.from(bytes, (b) => b.toString(36).padStart(2, '0'))
    .join('')
    .slice(0, 12)}`;
};

export function markdownToBlocks(markdown: string, newId: IdFactory = defaultId): ContentBlock[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ContentBlock[] = [];
  let i = 0;
  const at = (n: number) => lines[n] ?? '';
  while (i < lines.length) {
    const current = at(i);
    if (current.trim() === '') {
      i++;
      continue;
    }
    const fenceMatch = /^(```|~~~~)\s*([a-z0-9+#-]*)\s*$/.exec(current);
    if (fenceMatch) {
      const [, marker, lang] = fenceMatch;
      const body: string[] = [];
      i++;
      while (i < lines.length && at(i).trim() !== marker) body.push(at(i++));
      i++;
      blocks.push({ id: newId(), type: 'code', language: lang || 'text', code: body.join('\n') });
      continue;
    }
    const heading = /^(#{1,4})\s+(.+)$/.exec(current);
    if (heading) {
      const level = Math.min(4, Math.max(2, heading[1]!.length)) as 2 | 3 | 4;
      blocks.push({ id: newId(), type: 'heading', level, text: heading[2]!.trim() });
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,})\s*$/.test(current)) {
      blocks.push({ id: newId(), type: 'divider' });
      i++;
      continue;
    }
    if (current.startsWith('>')) {
      const body: string[] = [];
      while (i < lines.length && at(i).startsWith('>')) body.push(at(i++).replace(/^>\s?/, ''));
      blocks.push({ id: newId(), type: 'quote', text: body.join('\n') });
      continue;
    }
    if (/^\|.*\|\s*$/.test(current) && /^\|(\s*:?-{3,}:?\s*\|)+\s*$/.test(at(i + 1))) {
      const split = (l: string) =>
        l
          .trim()
          .replace(/^\||\|$/g, '')
          .split(/(?<!\\)\|/)
          .map((c) => c.trim().replace(/\\\|/g, '|'));
      const header = split(current);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(at(i))) rows.push(split(at(i++)));
      blocks.push({ id: newId(), type: 'table', header, rows });
      continue;
    }
    if (/^- \[[ xX]\] /.test(current)) {
      const items: string[] = [];
      while (i < lines.length && /^- \[[ xX]\] /.test(at(i))) items.push(at(i++).slice(6));
      blocks.push({ id: newId(), type: 'checklist', items });
      continue;
    }
    if (/^[-*+] /.test(current)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+] /.test(at(i))) items.push(at(i++).slice(2).trim());
      blocks.push({ id: newId(), type: 'bulletList', items });
      continue;
    }
    if (/^\d+[.)] /.test(current)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)] /.test(at(i)))
        items.push(
          at(i++)
            .replace(/^\d+[.)] /, '')
            .trim(),
        );
      blocks.push({ id: newId(), type: 'orderedList', items });
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      at(i).trim() !== '' &&
      !/^(#{1,4}\s|```|~~~~|>|[-*+] |\d+[.)] |\|)/.test(at(i))
    )
      para.push(at(i++).trim());
    if (para.length === 0) para.push(at(i++).trim());
    blocks.push({ id: newId(), type: 'paragraph', text: para.join(' ') });
  }
  return blocks;
}
