import { describe, expect, it } from 'vitest';
import type { CourseSnapshot } from './snapshot';
import { SnapshotCache, deepFreeze } from './snapshot-cache';

const snap = (slug: string) => ({ course: { slug } }) as unknown as CourseSnapshot;

describe('SnapshotCache', () => {
  it('respecte sa taille maximale et retire le moins récemment utilisé', () => {
    const cache = new SnapshotCache(100);
    for (const id of ['a', 'b', 'c', 'd']) cache.set(id, snap(id), 25);
    expect(cache.get('a')).toEqual(snap('a'));
    cache.set('e', snap('e'), 25);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBeDefined();
    expect(cache.get('e')).toBeDefined();
  });

  it('ignore un instantané trop gros au lieu de vider le cache', () => {
    const cache = new SnapshotCache(100);
    cache.set('a', snap('a'), 10);
    cache.set('géant', snap('géant'), 26);
    expect(cache.get('géant')).toBeUndefined();
    expect(cache.get('a')).toBeDefined();
  });

  it('interdit de modifier un instantané partagé, en profondeur', () => {
    const frozen = deepFreeze({ modules: [{ lessons: [{ title: 'x' }] }] });
    expect(() => frozen.modules.push({ lessons: [] })).toThrow(TypeError);
    expect(() => {
      (frozen.modules[0]?.lessons[0] as { title: string }).title = 'y';
    }).toThrow(TypeError);
  });
});
