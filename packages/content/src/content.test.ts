import { describe, expect, it } from 'vitest';
import {
  availableTransitions,
  BLOCK_TYPES,
  blocksToMarkdown,
  canTransition,
  contentBlockSchema,
  effectiveStatus,
  isSafeHref,
  lessonContentSchema,
  markdownToBlocks,
  parseInline,
  slugify,
} from './index.js';

describe('texte en ligne', () => {
  it('reconnaît gras, italique, code et liens sûrs', () => {
    expect(parseInline('a **b** *c* `d` [e](https://x.org/p)')).toEqual([
      { type: 'text', text: 'a ' },
      { type: 'strong', text: 'b' },
      { type: 'text', text: ' ' },
      { type: 'em', text: 'c' },
      { type: 'text', text: ' ' },
      { type: 'code', text: 'd' },
      { type: 'text', text: ' ' },
      { type: 'link', text: 'e', href: 'https://x.org/p' },
    ]);
  });

  it('laisse en texte brut les liens dangereux et le HTML', () => {
    for (const href of [
      'javascript:alert(1)',
      'data:text/html,x',
      '//evil.example',
      'http://x.org',
      'https://u:p@x.org',
    ]) {
      expect(isSafeHref(href)).toBe(false);
      expect(parseInline(`[x](${href})`)).toEqual([{ type: 'text', text: `[x](${href})` }]);
    }
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([
      { type: 'text', text: '<img src=x onerror=alert(1)>' },
    ]);
    expect(isSafeHref('/fr/catalog')).toBe(true);
  });
});

describe('blocs', () => {
  it('propose au moins 28 types de blocs, tous distincts', () => {
    expect(BLOCK_TYPES.length).toBeGreaterThanOrEqual(28);
    expect(new Set(BLOCK_TYPES).size).toBe(BLOCK_TYPES.length);
  });

  it('refuse les champs inconnus, les types inconnus et les URL non sûres', () => {
    expect(
      contentBlockSchema.safeParse({ id: 'a', type: 'paragraph', text: 'x', html: '<b>' }).success,
    ).toBe(false);
    expect(contentBlockSchema.safeParse({ id: 'a', type: 'rawHtml', html: '<b>' }).success).toBe(
      false,
    );
    expect(
      contentBlockSchema.safeParse({ id: 'a', type: 'linkCard', url: 'javascript:x', title: 't' })
        .success,
    ).toBe(false);
    expect(
      contentBlockSchema.safeParse({ id: 'a', type: 'heading', level: 1, text: 't' }).success,
    ).toBe(false);
  });

  it('refuse les identifiants de blocs dupliqués', () => {
    const result = lessonContentSchema.safeParse([
      { id: 'a', type: 'divider' },
      { id: 'a', type: 'divider' },
    ]);
    expect(result.success).toBe(false);
  });
});

describe('Markdown', () => {
  it('fait l aller-retour des blocs courants', () => {
    let n = 0;
    const id = () => `b${++n}`;
    const md =
      '## Titre\n\nUn **texte**.\n\n- a\n- b\n\n1. x\n2. y\n\n```python\nprint(1)\n```\n\n> cité\n\n---\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n- [ ] faire';
    const blocks = markdownToBlocks(md, id);
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'paragraph',
      'bulletList',
      'orderedList',
      'code',
      'quote',
      'divider',
      'table',
      'checklist',
    ]);
    expect(lessonContentSchema.safeParse(blocks).success).toBe(true);
    expect(markdownToBlocks(blocksToMarkdown(blocks), id).map((b) => b.type)).toEqual(
      blocks.map((b) => b.type),
    );
  });
});

describe('cycle de publication', () => {
  const perms = (...p: string[]) => new Set(p);
  const instructor = perms('course:create', 'course:update:own', 'course:submit:own');
  const editor = perms('course:review', 'course:approve');
  const admin = perms('course:publish', 'course:approve', 'course:submit:own');

  it('le propriétaire soumet, un relecteur tiers approuve, un publieur publie', () => {
    expect(canTransition('DRAFT', 'IN_REVIEW', { isOwner: true, permissions: instructor })).toBe(
      true,
    );
    expect(canTransition('IN_REVIEW', 'APPROVED', { isOwner: false, permissions: editor })).toBe(
      true,
    );
    expect(canTransition('APPROVED', 'PUBLISHED', { isOwner: false, permissions: admin })).toBe(
      true,
    );
  });

  it('interdit l auto-approbation, la publication sans permission et les sauts d étape', () => {
    expect(canTransition('IN_REVIEW', 'APPROVED', { isOwner: true, permissions: admin })).toBe(
      false,
    );
    expect(canTransition('APPROVED', 'PUBLISHED', { isOwner: true, permissions: instructor })).toBe(
      false,
    );
    expect(canTransition('DRAFT', 'PUBLISHED', { isOwner: false, permissions: admin })).toBe(false);
    expect(canTransition('DRAFT', 'IN_REVIEW', { isOwner: false, permissions: instructor })).toBe(
      false,
    );
    expect(availableTransitions('IN_REVIEW', { isOwner: false, permissions: editor })).toEqual([
      'DRAFT',
      'APPROVED',
    ]);
  });

  it('considère publiée une programmation échue', () => {
    const past = new Date(Date.now() - 1000);
    const future = new Date(Date.now() + 60_000);
    expect(effectiveStatus('SCHEDULED', past)).toBe('PUBLISHED');
    expect(effectiveStatus('SCHEDULED', future)).toBe('SCHEDULED');
  });
});

describe('slug', () => {
  it('produit un slug ASCII', () => {
    expect(slugify('  Python : les Fondamentaux ! ')).toBe('python-les-fondamentaux');
    expect(slugify('Élève à l’école')).toBe('eleve-a-l-ecole');
  });
});
