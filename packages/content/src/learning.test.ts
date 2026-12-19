import { describe, expect, it } from 'vitest';
import type { ContentBlock } from './blocks.js';
import { blocksToPlainText, completionPercent, topologicalOrder } from './learning.js';

describe('blocksToPlainText', () => {
  it('garde le texte lisible et retire la syntaxe et les identifiants', () => {
    const blocks = [
      { id: 'a', type: 'heading', level: 2, text: 'Variables' },
      {
        id: 'b',
        type: 'paragraph',
        text: 'Une **variable** [nomme](https://example.com) une valeur.',
      },
      { id: 'c', type: 'code', language: 'python', code: 'age = 20' },
      { id: 'd', type: 'faq', items: [{ question: 'Pourquoi ?', answer: 'Pour *réutiliser*.' }] },
      { id: 'e', type: 'video', mediaId: '11111111-1111-4111-8111-111111111111', caption: 'Démo' },
    ] as ContentBlock[];
    const text = blocksToPlainText(blocks);
    expect(text).toContain('Une variable nomme une valeur.');
    expect(text).toContain('age = 20');
    expect(text).toContain('Pour réutiliser.');
    expect(text).toContain('Démo');
    expect(text).not.toMatch(/\*\*|python|1111|https:/);
  });
});

describe('topologicalOrder', () => {
  it('ordonne selon les dépendances en gardant l ordre d origine sinon', () => {
    expect(topologicalOrder(['a', 'b', 'c'], [])).toEqual(['a', 'b', 'c']);
    expect(topologicalOrder(['a', 'b', 'c'], [{ from: 'c', to: 'a' }])).toEqual(['b', 'c', 'a']);
  });

  it('détecte les cycles, boucles et nœuds inconnus', () => {
    expect(
      topologicalOrder(
        ['a', 'b', 'c'],
        [
          { from: 'a', to: 'b' },
          { from: 'b', to: 'c' },
          { from: 'c', to: 'a' },
        ],
      ),
    ).toBeNull();
    expect(topologicalOrder(['a'], [{ from: 'a', to: 'a' }])).toBeNull();
    expect(topologicalOrder(['a'], [{ from: 'a', to: 'z' }])).toBeNull();
  });
});

describe('completionPercent', () => {
  it('arrondit à l entier inférieur et gère le cas vide', () => {
    expect(completionPercent(1, 3)).toBe(33);
    expect(completionPercent(3, 3)).toBe(100);
    expect(completionPercent(0, 0)).toBe(0);
  });
});
