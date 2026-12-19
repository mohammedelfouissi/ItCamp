import { describe, expect, it } from 'vitest';
import { aiQuestionToDraft, chunkLesson, stripLinks } from './ai.js';
import type { ContentBlock } from './blocks.js';

const p = (id: string, text: string): ContentBlock => ({ id, type: 'paragraph', text });
const h = (id: string, text: string): ContentBlock => ({ id, type: 'heading', level: 2, text });

describe('chunkLesson', () => {
  it('regroupe par section et garde l’ancre du titre', () => {
    const chunks = chunkLesson([
      p('a', 'Intro **forte**.'),
      h('h1', 'Listes'),
      p('b', 'Un.'),
      p('c', 'Deux.'),
    ]);
    expect(chunks).toEqual([
      { heading: null, blockId: null, text: 'Intro forte.' },
      { heading: 'Listes', blockId: 'h1', text: 'Un.\nDeux.' },
    ]);
  });

  it('respecte la taille maximale sans perdre de mots', () => {
    const words = Array.from({ length: 400 }, (_, i) => `mot${i}`);
    const chunks = chunkLesson([p('a', words.join(' ')), p('b', 'fin')], 200);
    expect(chunks.every((c) => c.text.length <= 200)).toBe(true);
    expect(chunks.flatMap((c) => c.text.split(/\s+/))).toEqual([...words, 'fin']);
  });

  it('coupe un texte sans espace et ignore les leçons vides', () => {
    expect(chunkLesson([p('a', 'x'.repeat(450))], 200).map((c) => c.text.length)).toEqual([
      200, 200, 50,
    ]);
    expect(chunkLesson([h('h1', 'Seul'), { id: 'd', type: 'divider' }])).toEqual([]);
  });
});

describe('aiQuestionToDraft', () => {
  const base = { prompt: 'Q ?', explanation: 'Parce que.', options: ['a', 'b', 'c'] };

  it('convertit les trois types permis', () => {
    expect(aiQuestionToDraft({ ...base, type: 'SINGLE_CHOICE', correct: [1] })?.spec).toMatchObject(
      {
        correct: 'o2',
      },
    );
    expect(
      aiQuestionToDraft({ ...base, type: 'MULTIPLE_CHOICE', correct: [0, 2] })?.spec,
    ).toMatchObject({ correct: ['o1', 'o3'] });
    expect(
      aiQuestionToDraft({ ...base, type: 'TRUE_FALSE', options: [], correct: [0] })?.spec,
    ).toEqual({ type: 'TRUE_FALSE', correct: false });
  });

  it('refuse une proposition incohérente', () => {
    expect(aiQuestionToDraft({ ...base, type: 'SINGLE_CHOICE', correct: [7] })).toBeNull();
    expect(aiQuestionToDraft({ ...base, type: 'CODE', correct: [0] })).toBeNull();
    expect(aiQuestionToDraft('texte')).toBeNull();
  });
});

describe('stripLinks', () => {
  it('garde le texte, retire les adresses, préserve le code', () => {
    expect(
      stripLinks('Voir [ici](https://evil.test?d=secret) ![x](https://evil.test/p.png) [1]'),
    ).toBe('Voir ici x [1]');
    expect(stripLinks('`a[b](c)`\n```\n[x](y)\n```')).toBe('`a[b](c)`\n```\n[x](y)\n```');
  });
});
