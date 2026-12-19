import { describe, expect, it } from 'vitest';
import {
  blankIds,
  canRevealAnswers,
  gradeAnswer,
  isCertificateName,
  isGithubRepoUrl,
  normalizeText,
  publicView,
  questionSpecSchema,
  rubricSchema,
  type QuestionSpec,
} from './assessment.js';

const spec = (value: unknown) => questionSpecSchema.parse(value);
const same = <T>(list: T[]) => list;
const reversed = <T>(list: T[]) => [...list].reverse();
const opts = [
  { id: 'a', text: 'A' },
  { id: 'b', text: 'B' },
  { id: 'c', text: 'C' },
];

describe('définitions de questions', () => {
  it('refuse une bonne réponse absente des options et un trou sans définition', () => {
    expect(
      questionSpecSchema.safeParse({ type: 'SINGLE_CHOICE', options: opts, correct: 'z' }).success,
    ).toBe(false);
    expect(
      questionSpecSchema.safeParse({
        type: 'FILL_BLANKS',
        text: 'Le [[x]] et le [[y]]',
        blanks: [{ id: 'x', accepted: ['chat'] }],
      }).success,
    ).toBe(false);
    expect(blankIds('a [[x]] b [[y-2]]')).toEqual(['x', 'y-2']);
  });

  it('refuse les champs inconnus (pas de HTML ni de clé cachée ajoutée)', () => {
    expect(
      questionSpecSchema.safeParse({ type: 'TRUE_FALSE', correct: true, html: '<b>' }).success,
    ).toBe(false);
  });
});

describe('vue publique', () => {
  it('ne contient jamais la clé de correction', () => {
    const all: QuestionSpec[] = [
      spec({ type: 'SINGLE_CHOICE', options: opts, correct: 'b' }),
      spec({ type: 'MULTIPLE_CHOICE', options: opts, correct: ['a', 'c'] }),
      spec({ type: 'TRUE_FALSE', correct: false }),
      spec({ type: 'SHORT_ANSWER', accepted: ['secret'] }),
      spec({ type: 'OPEN', graderNotes: 'secret' }),
      spec({ type: 'FILL_BLANKS', text: 'x [[1]]', blanks: [{ id: '1', accepted: ['secret'] }] }),
      spec({ type: 'NUMERIC', value: 42, tolerance: 1 }),
      spec({ type: 'CODE', language: 'python', graderNotes: 'secret' }),
      spec({ type: 'CASE_STUDY', scenario: 'Contexte', graderNotes: 'secret' }),
    ];
    for (const s of all) {
      const json = JSON.stringify(publicView(s, same, false));
      expect(json).not.toMatch(/correct|accepted|secret|graderNotes|"value"|tolerance/);
    }
  });

  it("présente toujours un classement dans un ordre différent de l'ordre correct", () => {
    const s = spec({ type: 'ORDERING', items: opts });
    const view = publicView(s, same, false) as { items: { id: string }[] };
    expect(view.items.map((i) => i.id)).not.toEqual(['a', 'b', 'c']);
  });

  it('mélange les options seulement si le quiz le demande', () => {
    const s = spec({ type: 'SINGLE_CHOICE', options: opts, correct: 'a' });
    expect((publicView(s, reversed, false) as { options: { id: string }[] }).options[0]?.id).toBe(
      'a',
    );
    expect((publicView(s, reversed, true) as { options: { id: string }[] }).options[0]?.id).toBe(
      'c',
    );
  });
});

describe('correction automatique', () => {
  it('choix unique, vrai/faux, numérique avec tolérance', () => {
    expect(
      gradeAnswer(spec({ type: 'SINGLE_CHOICE', options: opts, correct: 'b' }), { optionId: 'b' })
        .fraction,
    ).toBe(1);
    expect(
      gradeAnswer(spec({ type: 'TRUE_FALSE', correct: false }), { value: true }).fraction,
    ).toBe(0);
    const num = spec({ type: 'NUMERIC', value: 3.14, tolerance: 0.01 });
    expect(gradeAnswer(num, { value: 3.15 }).fraction).toBe(1);
    expect(gradeAnswer(num, { value: 3.2 }).fraction).toBe(0);
  });

  it('choix multiples : crédit partiel pénalisant les mauvaises cases, ou tout ou rien', () => {
    const partial = spec({ type: 'MULTIPLE_CHOICE', options: opts, correct: ['a', 'b'] });
    expect(gradeAnswer(partial, { optionIds: ['a', 'b'] }).fraction).toBe(1);
    expect(gradeAnswer(partial, { optionIds: ['a'] }).fraction).toBe(0.5);
    expect(gradeAnswer(partial, { optionIds: ['a', 'c'] }).fraction).toBe(0);
    expect(gradeAnswer(partial, { optionIds: ['a', 'b', 'c'] }).fraction).toBe(0.5);
    const strict = spec({
      type: 'MULTIPLE_CHOICE',
      options: opts,
      correct: ['a', 'b'],
      partialCredit: false,
    });
    expect(gradeAnswer(strict, { optionIds: ['a'] }).fraction).toBe(0);
  });

  it('réponse courte et texte à trous : casse, accents et espaces ignorés par défaut', () => {
    expect(normalizeText('  Élève   Modèle ', false)).toBe('eleve modele');
    const short = spec({ type: 'SHORT_ANSWER', accepted: ['Paris'] });
    expect(gradeAnswer(short, { text: ' paris ' }).fraction).toBe(1);
    expect(gradeAnswer(short, { text: '' }).fraction).toBe(0);
    const fill = spec({
      type: 'FILL_BLANKS',
      text: '[[a]] et [[b]]',
      blanks: [
        { id: 'a', accepted: ['été'] },
        { id: 'b', accepted: ['hiver'] },
      ],
    });
    expect(gradeAnswer(fill, { blanks: { a: 'ETE', b: 'printemps' } }).fraction).toBe(0.5);
  });

  it('association et classement avec crédit partiel', () => {
    const m = spec({
      type: 'MATCHING',
      left: opts.slice(0, 2),
      right: [
        { id: 'x', text: 'X' },
        { id: 'y', text: 'Y' },
        { id: 'z', text: 'leurre' },
      ],
      pairs: [
        { left: 'a', right: 'x' },
        { left: 'b', right: 'y' },
      ],
    });
    expect(gradeAnswer(m, { pairs: { a: 'x', b: 'z' } }).fraction).toBe(0.5);
    const o = spec({ type: 'ORDERING', items: opts });
    expect(gradeAnswer(o, { order: ['a', 'b', 'c'] }).fraction).toBe(1);
    expect(gradeAnswer(o, { order: ['a', 'c', 'b'] }).fraction).toBeCloseTo(1 / 3);
  });

  it('les questions ouvertes, de code et les études de cas attendent un correcteur ; une réponse mal formée vaut 0', () => {
    expect(
      gradeAnswer(spec({ type: 'CODE', language: 'python' }), { code: 'print(1)' }).fraction,
    ).toBeNull();
    expect(
      gradeAnswer(spec({ type: 'TRUE_FALSE', correct: true }), { value: 'true' }).fraction,
    ).toBe(0);
    expect(gradeAnswer(spec({ type: 'TRUE_FALSE', correct: true }), undefined).fraction).toBe(0);
  });
});

describe('règles diverses', () => {
  it('révélation des corrigés selon la politique', () => {
    const state = { passed: false, attemptsUsed: 1, maxAttempts: 3 };
    expect(canRevealAnswers('AFTER_SUBMIT', state)).toBe(true);
    expect(canRevealAnswers('NEVER', { ...state, passed: true })).toBe(false);
    expect(canRevealAnswers('AFTER_PASS_OR_LAST_ATTEMPT', state)).toBe(false);
    expect(canRevealAnswers('AFTER_PASS_OR_LAST_ATTEMPT', { ...state, attemptsUsed: 3 })).toBe(
      true,
    );
    expect(canRevealAnswers('AFTER_PASS_OR_LAST_ATTEMPT', { ...state, maxAttempts: null })).toBe(
      false,
    );
  });

  it('liens GitHub : seulement des dépôts https://github.com, sans identifiants ni autre hôte', () => {
    expect(isGithubRepoUrl('https://github.com/itcamp/projet-final')).toBe(true);
    expect(isGithubRepoUrl('https://github.com/itcamp/projet/tree/main/src')).toBe(true);
    for (const bad of [
      'http://github.com/a/b',
      'https://github.com/a',
      'https://github.com.evil.test/a/b',
      'https://user:pw@github.com/a/b',
      'https://github.com:8443/a/b',
      'https://github.com/a/b?x=1',
      'javascript:alert(1)',
    ])
      expect(isGithubRepoUrl(bad)).toBe(false);
  });

  it('grille et nom de certificat', () => {
    expect(rubricSchema.safeParse([{ id: 'c', title: 'Qualité', maxPoints: 10 }]).success).toBe(
      true,
    );
    expect(rubricSchema.safeParse([]).success).toBe(false);
    expect(isCertificateName('Zoé N’Diaye-Martin')).toBe(true);
    expect(isCertificateName('محمد')).toBe(false);
    expect(isCertificateName('<script>')).toBe(false);
  });
});
