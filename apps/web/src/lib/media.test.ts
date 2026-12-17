import { describe, expect, it } from 'vitest';
import { formatBytes, formatClock, kindOf, parseClock } from './media';

describe('utilitaires médias', () => {
  it('lit et écrit les instants de chapitre', () => {
    expect(parseClock('1:30')).toBe(90);
    expect(parseClock('65')).toBe(65);
    expect(parseClock('1:02:03')).toBe(3723);
    expect(parseClock('1:2:3:4')).toBeNull();
    expect(parseClock('-5')).toBeNull();
    expect(parseClock('abc')).toBeNull();
    expect(formatClock(90)).toBe('1:30');
    expect(formatClock(3723)).toBe('1:02:03');
  });

  it('déduit le type de média de la liste blanche seulement', () => {
    expect(kindOf(new File(['x'], 'a.mp4', { type: 'video/mp4' }))).toBe('VIDEO');
    expect(kindOf(new File(['x'], 'a.pdf', { type: 'application/pdf' }))).toBe('DOCUMENT');
    expect(kindOf(new File(['x'], 'a.svg', { type: 'image/svg+xml' }))).toBeNull();
    expect(kindOf(new File(['x'], 'a.html', { type: 'text/html' }))).toBeNull();
  });

  it('affiche les tailles dans la langue de l’interface', () => {
    expect(formatBytes(2 * 1024 * 1024, 'en')).toBe('2 MB');
    expect(formatBytes(512, 'en')).toBe('1 kB');
  });
});
