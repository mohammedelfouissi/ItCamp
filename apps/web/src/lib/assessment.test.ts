import { describe, expect, it } from 'vitest';
import { questionSpecSchema, QUESTION_TYPES } from '@itcamp/content';
import {
  describeCorrect,
  formatRemaining,
  isAnswered,
  SPEC_TEMPLATES,
  splitBlanks,
} from './assessment';

describe('assessment helpers', () => {
  it('formate le temps restant sans jamais devenir négatif', () => {
    expect(formatRemaining(61_000)).toBe('1:01');
    expect(formatRemaining(3_600_000 + 5_000)).toBe('1:00:05');
    expect(formatRemaining(-5_000)).toBe('0:00');
    expect(formatRemaining(400)).toBe('0:01');
  });

  it('découpe un texte à trous et numérote les trous', () => {
    expect(splitBlanks('Python est [[a]] et [[b]].')).toEqual([
      { text: 'Python est ' },
      { blank: 'a', n: 1 },
      { text: ' et ' },
      { blank: 'b', n: 2 },
      { text: '.' },
    ]);
  });

  it('détecte une réponse renseignée', () => {
    expect(isAnswered(null)).toBe(false);
    expect(isAnswered({ text: '   ' })).toBe(false);
    expect(isAnswered({ optionIds: [] })).toBe(false);
    expect(isAnswered({ blanks: { b1: '' } })).toBe(false);
    expect(isAnswered({ value: false })).toBe(true);
    expect(isAnswered({ value: 0 })).toBe(true);
    expect(isAnswered({ optionId: 'a' })).toBe(true);
  });

  it('chaque modèle de question proposé dans l’atelier est valide pour le serveur', () => {
    for (const type of QUESTION_TYPES) {
      expect(questionSpecSchema.safeParse({ ...SPEC_TEMPLATES[type], type }).success, type).toBe(
        true,
      );
    }
  });

  it('décrit une bonne réponse avec les libellés et non les identifiants', () => {
    const options = [
      { id: 'a', text: 'Liste' },
      { id: 'b', text: 'Tuple' },
    ];
    expect(
      describeCorrect({ view: { type: 'SINGLE_CHOICE', options }, correct: { optionId: 'b' } }),
    ).toBe('Tuple');
    expect(
      describeCorrect({
        view: { type: 'ORDERING', items: options },
        correct: { order: ['b', 'a'] },
      }),
    ).toBe('Tuple → Liste');
    expect(
      describeCorrect({
        view: { type: 'NUMERIC', unit: null },
        correct: { value: 3, tolerance: 0.5 },
      }),
    ).toBe('3 ± 0.5');
  });
});
