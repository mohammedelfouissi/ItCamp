import { describe, expect, it } from 'vitest';
import { isSlugParam } from './courses.controller';

describe('isSlugParam', () => {
  it('accepte les slugs valides', () => {
    for (const ok of ['python', 'python-101', 'a', 'a-b-c', '2026-intro']) {
      expect(isSlugParam(ok), ok).toBe(true);
    }
  });

  it('refuse le reste, y compris les entrées longues, en temps linéaire', () => {
    for (const bad of [
      '',
      '-a',
      'a-',
      'a--b',
      'Python',
      'a_b',
      'a b',
      '../x',
      'é',
      'a'.repeat(81),
    ]) {
      expect(isSlugParam(bad), bad).toBe(false);
    }
    const started = performance.now();
    expect(isSlugParam(`${'a-'.repeat(50_000)}!`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(50);
  });
});
