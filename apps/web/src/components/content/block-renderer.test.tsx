import { BLOCK_TYPES, type ContentBlock } from '@itcamp/content';
import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import fr from '../../../messages/fr.json';
import { createBlock } from '../studio/block-fields';
import { prepareBlocks } from '../studio/lesson-editor';
import { BlockRenderer } from './block-renderer';

function renderBlocks(blocks: ContentBlock[]) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <BlockRenderer blocks={blocks} />
    </NextIntlClientProvider>,
  );
}

describe('rendu des blocs de contenu', () => {
  it('ne produit jamais de HTML à partir du texte des auteurs', () => {
    const { container } = renderBlocks([
      { id: 'p1', type: 'paragraph', text: '<img src=x onerror=alert(1)> **gras**' },
      {
        id: 'p2',
        type: 'paragraph',
        text: '[piège](javascript:alert(1)) et [ok](https://example.com)',
      },
    ]);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(container.querySelector('strong')?.textContent).toBe('gras');
    const links = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['https://example.com']);
  });

  it('rend les formules en MathML sans exécuter de commandes LaTeX dangereuses', () => {
    const { container } = renderBlocks([
      {
        id: 'm1',
        type: 'math',
        latex: '\\href{javascript:alert(1)}{x} + \\frac{a}{b}',
        display: true,
      },
    ]);
    expect(container.querySelector('math')).not.toBeNull();
    // `\href` est refusé (trust: false) : la source n'apparaît que comme texte, sans lien ni attribut actif.
    expect(container.querySelector('script, a, [href]')).toBeNull();
    expect(container.querySelector('mfrac')).not.toBeNull();
  });

  it('sait afficher chacun des types de blocs créés par l’éditeur', () => {
    for (const type of BLOCK_TYPES) {
      const { container, unmount } = renderBlocks(prepareBlocks([createBlock(type)]));
      expect(container.firstChild, type).not.toBeNull();
      unmount();
    }
  });
});

describe('prepareBlocks (nettoyage avant enregistrement)', () => {
  it('retire les éléments de liste et lignes vides, et les champs facultatifs vides', () => {
    const blocks = prepareBlocks([
      { id: 'l', type: 'bulletList', items: ['a', '  ', 'b'] },
      { id: 'c', type: 'callout', tone: 'info', title: '', text: 'x' },
      {
        id: 't',
        type: 'table',
        header: ['A', 'B'],
        rows: [
          ['1', '2'],
          [' ', ''],
        ],
      },
    ] as ContentBlock[]);
    expect(blocks[0]).toEqual({ id: 'l', type: 'bulletList', items: ['a', 'b'] });
    expect(blocks[1]).not.toHaveProperty('title');
    expect(blocks[2]).toMatchObject({ rows: [['1', '2']] });
  });

  it('conserve les éléments objets (faq, chronologie)', () => {
    const faq = { id: 'f', type: 'faq', items: [{ question: 'Q', answer: 'R' }] } as ContentBlock;
    expect(prepareBlocks([faq])).toEqual([faq]);
  });
});
