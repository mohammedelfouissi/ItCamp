import { describe, expect, it } from 'vitest';
import { highlightSegments } from './learning';
import { autoLayout, COLUMN_GAP, ROW_GAP } from './roadmap';

describe('autoLayout', () => {
  it('place chaque cours après ses prérequis, sur des lignes distinctes par colonne', () => {
    const layout = autoLayout(
      ['a', 'b', 'c', 'd'],
      [
        { from: 'a', to: 'c' },
        { from: 'b', to: 'c' },
        { from: 'c', to: 'd' },
      ],
    );
    expect(layout.get('a')).toEqual({ x: 0, y: 0 });
    expect(layout.get('b')).toEqual({ x: 0, y: ROW_GAP });
    expect(layout.get('c')).toEqual({ x: COLUMN_GAP, y: 0 });
    expect(layout.get('d')).toEqual({ x: 2 * COLUMN_GAP, y: 0 });
  });
});

describe('highlightSegments', () => {
  it('découpe les marqueurs de surlignage sans jamais produire de HTML', () => {
    expect(highlightSegments('a \u0001<b>x</b>\u0002 c')).toEqual([
      { text: 'a ', mark: false },
      { text: '<b>x</b>', mark: true },
      { text: ' c', mark: false },
    ]);
    expect(highlightSegments('')).toEqual([]);
  });
});
