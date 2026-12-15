import { describe, expect, it } from 'vitest';
import { contentBlockSchema, embedUrl, mediaIdsOf, parseEmbedUrl } from './index.js';

const ID = '3f1c2b9e-8a4d-4e2f-9b1a-2c3d4e5f6a7b';

describe('blocs médias', () => {
  it('acceptent un identifiant de média UUID et refusent le reste', () => {
    expect(contentBlockSchema.safeParse({ id: 'v', type: 'video', mediaId: ID }).success).toBe(
      true,
    );
    expect(contentBlockSchema.safeParse({ id: 'v', type: 'video', mediaId: '../x' }).success).toBe(
      false,
    );
    expect(
      contentBlockSchema.safeParse({ id: 'i', type: 'image', mediaId: ID, alt: '' }).success,
    ).toBe(false);
  });

  it('valident l’identifiant d’intégration selon le fournisseur', () => {
    const ok = { id: 'e', type: 'embed', provider: 'youtube', videoId: 'dQw4w9WgXcQ', title: 'T' };
    expect(contentBlockSchema.safeParse(ok).success).toBe(true);
    expect(contentBlockSchema.safeParse({ ...ok, videoId: 'x"onload=1' }).success).toBe(false);
    expect(contentBlockSchema.safeParse({ ...ok, provider: 'vimeo' }).success).toBe(false);
    expect(contentBlockSchema.safeParse({ ...ok, provider: 'dailymotion' }).success).toBe(false);
  });

  it('listent les médias référencés sans doublon', () => {
    expect(
      mediaIdsOf([
        { id: 'a', type: 'video', mediaId: ID },
        { id: 'b', type: 'file', mediaId: ID, label: 'PDF' },
        { id: 'c', type: 'paragraph', text: 'x' },
      ]),
    ).toEqual([ID]);
  });
});

describe('parseEmbedUrl (analyse locale, liste blanche)', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 'youtube', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ', 'youtube', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'youtube', 'dQw4w9WgXcQ'],
    ['https://vimeo.com/76979871', 'vimeo', '76979871'],
    ['https://player.vimeo.com/video/76979871', 'vimeo', '76979871'],
  ])('%s', (url, provider, videoId) => {
    expect(parseEmbedUrl(url)).toEqual({ provider, videoId });
  });

  it.each([
    'http://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ',
    'https://user:pw@youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=bad',
    'javascript:alert(1)',
    'https://example.com/video/123456',
  ])('refuse %s', (url) => {
    expect(parseEmbedUrl(url)).toBeNull();
  });

  it('reconstruit l’URL vers un domaine fixe', () => {
    expect(embedUrl('youtube', 'dQw4w9WgXcQ')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    );
    expect(() => embedUrl('vimeo', '../../x')).toThrow();
  });
});
