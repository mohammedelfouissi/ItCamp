import { BLOCK_TYPES, type ContentBlock } from '@itcamp/content';
import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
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
    // Les blocs médias interrogent l'API au rendu : réponse « pas encore prêt » simulée.
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify({ code: 'media_not_ready' }), { status: 409 })),
      ),
    );
    for (const type of BLOCK_TYPES) {
      const block = createBlock(type);
      // Champs choisis par l'auteur avant enregistrement (médiathèque, URL de la vidéo).
      if ('mediaId' in block) block.mediaId = 'cmedia0000000000000000000';
      if (block.type === 'embed') block.videoId = 'dQw4w9WgXcQ';
      const { container, unmount } = renderBlocks(prepareBlocks([block]));
      expect(container.firstChild, type).not.toBeNull();
      unmount();
    }
    vi.unstubAllGlobals();
  });

  it('intègre YouTube sans cookie dans une iframe isolée, avec un titre', () => {
    const { container } = renderBlocks([
      { id: 'e', type: 'embed', provider: 'youtube', videoId: 'dQw4w9WgXcQ', title: 'Démo' },
    ]);
    const frame = container.querySelector('iframe');
    expect(frame?.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(frame?.getAttribute('title')).toBe('Démo');
    expect(frame?.getAttribute('sandbox')).not.toContain('allow-top-navigation');
  });

  it('demande une URL signée pour une image et garde le texte alternatif', async () => {
    const fetchMock = vi.fn<(input: string) => Promise<Response>>(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ url: 'http://localhost:8333/itcamp-media/x', width: 10, height: 5 }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { findByRole } = renderBlocks([
      { id: 'i', type: 'image', mediaId: 'cmedia0000000000000000000', alt: 'Schéma' },
    ]);
    const img = await findByRole('img', { name: 'Schéma' });
    expect(img.getAttribute('src')).toBe('http://localhost:8333/itcamp-media/x');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/media/cmedia0000000000000000000/access');
    vi.unstubAllGlobals();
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
