import { describe, expect, it } from 'vitest';
import ar from '../../messages/ar.json';
import en from '../../messages/en.json';
import fr from '../../messages/fr.json';
import { getDirection, routing } from './routing';

function flattenKeys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, value]) =>
    typeof value === 'object' && value !== null
      ? flattenKeys(value as object, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );
}

describe('routing i18n', () => {
  it('propose le français par défaut, ainsi que l anglais et l arabe', () => {
    expect(routing.defaultLocale).toBe('fr');
    expect(routing.locales).toEqual(['fr', 'en', 'ar']);
  });

  it('utilise RTL pour l arabe et LTR sinon', () => {
    expect(getDirection('ar')).toBe('rtl');
    expect(getDirection('fr')).toBe('ltr');
    expect(getDirection('en')).toBe('ltr');
  });

  it('a exactement les mêmes clés de traduction dans chaque langue', () => {
    const reference = flattenKeys(fr).sort();
    expect(flattenKeys(en).sort()).toEqual(reference);
    expect(flattenKeys(ar).sort()).toEqual(reference);
  });

  it("n'a aucune traduction vide", () => {
    for (const messages of [fr, en, ar]) {
      const flat = JSON.stringify(messages);
      expect(flat).not.toMatch(/:""/);
    }
  });
});
