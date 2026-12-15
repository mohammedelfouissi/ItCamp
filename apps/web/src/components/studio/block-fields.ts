import { CALLOUT_TONES, type BlockType, type ContentBlock } from '@itcamp/content';

/**
 * Description des champs éditables de chaque type de bloc. L'éditeur générique s'en sert pour produire
 * un formulaire accessible ; la validation fait foi côté API (schéma partagé @itcamp/content).
 */
export type FieldSpec =
  | { name: string; kind: 'inline' | 'text' | 'code' | 'short' | 'list' | 'url' }
  | { name: string; kind: 'select'; options: readonly (string | number)[]; numeric?: boolean }
  | { name: string; kind: 'boolean' }
  | { name: string; kind: 'rows' }
  | { name: string; kind: 'objects'; fields: readonly FieldSpec[] }
  | { name: string; kind: 'media'; mediaKind: 'VIDEO' | 'IMAGE' | 'DOCUMENT' }
  /** Fournisseur + identifiant saisis ensemble à partir d'une URL YouTube/Vimeo collée. */
  | { name: string; kind: 'embed' };

const lang = { name: 'language', kind: 'short' } as const;

export const BLOCK_FIELDS: Record<BlockType, readonly FieldSpec[]> = {
  paragraph: [{ name: 'text', kind: 'inline' }],
  heading: [
    { name: 'level', kind: 'select', options: [2, 3, 4], numeric: true },
    { name: 'text', kind: 'short' },
  ],
  bulletList: [{ name: 'items', kind: 'list' }],
  orderedList: [{ name: 'items', kind: 'list' }],
  checklist: [{ name: 'items', kind: 'list' }],
  quote: [
    { name: 'text', kind: 'inline' },
    { name: 'cite', kind: 'short' },
  ],
  callout: [
    { name: 'tone', kind: 'select', options: CALLOUT_TONES },
    { name: 'title', kind: 'short' },
    { name: 'text', kind: 'inline' },
  ],
  code: [lang, { name: 'filename', kind: 'short' }, { name: 'code', kind: 'code' }],
  codeTabs: [
    {
      name: 'tabs',
      kind: 'objects',
      fields: [{ name: 'label', kind: 'short' }, lang, { name: 'code', kind: 'code' }],
    },
  ],
  terminal: [
    { name: 'commands', kind: 'list' },
    { name: 'output', kind: 'code' },
  ],
  diff: [lang, { name: 'before', kind: 'code' }, { name: 'after', kind: 'code' }],
  fileTree: [{ name: 'tree', kind: 'code' }],
  divider: [],
  table: [
    { name: 'caption', kind: 'short' },
    { name: 'header', kind: 'list' },
    { name: 'rows', kind: 'rows' },
  ],
  math: [
    { name: 'latex', kind: 'code' },
    { name: 'display', kind: 'boolean' },
  ],
  toggle: [
    { name: 'summary', kind: 'short' },
    { name: 'text', kind: 'inline' },
  ],
  tabs: [
    {
      name: 'tabs',
      kind: 'objects',
      fields: [
        { name: 'label', kind: 'short' },
        { name: 'text', kind: 'inline' },
      ],
    },
  ],
  steps: [
    {
      name: 'steps',
      kind: 'objects',
      fields: [
        { name: 'title', kind: 'short' },
        { name: 'text', kind: 'inline' },
      ],
    },
  ],
  objectives: [{ name: 'items', kind: 'list' }],
  prerequisites: [{ name: 'items', kind: 'list' }],
  keyTakeaways: [{ name: 'items', kind: 'list' }],
  summary: [{ name: 'text', kind: 'inline' }],
  definition: [
    { name: 'term', kind: 'short' },
    { name: 'text', kind: 'inline' },
  ],
  glossary: [
    {
      name: 'terms',
      kind: 'objects',
      fields: [
        { name: 'term', kind: 'short' },
        { name: 'text', kind: 'inline' },
      ],
    },
  ],
  exercise: [
    { name: 'prompt', kind: 'inline' },
    { name: 'hints', kind: 'list' },
    { name: 'solution', kind: 'inline' },
  ],
  faq: [
    {
      name: 'items',
      kind: 'objects',
      fields: [
        { name: 'question', kind: 'short' },
        { name: 'answer', kind: 'inline' },
      ],
    },
  ],
  prosCons: [
    { name: 'pros', kind: 'list' },
    { name: 'cons', kind: 'list' },
  ],
  timeline: [
    {
      name: 'items',
      kind: 'objects',
      fields: [
        { name: 'label', kind: 'short' },
        { name: 'text', kind: 'inline' },
      ],
    },
  ],
  linkCard: [
    { name: 'url', kind: 'url' },
    { name: 'title', kind: 'short' },
    { name: 'description', kind: 'short' },
  ],
  keyboard: [
    { name: 'keys', kind: 'list' },
    { name: 'description', kind: 'short' },
  ],
  video: [
    { name: 'mediaId', kind: 'media', mediaKind: 'VIDEO' },
    { name: 'caption', kind: 'short' },
  ],
  image: [
    { name: 'mediaId', kind: 'media', mediaKind: 'IMAGE' },
    { name: 'alt', kind: 'short' },
    { name: 'caption', kind: 'short' },
  ],
  file: [
    { name: 'mediaId', kind: 'media', mediaKind: 'DOCUMENT' },
    { name: 'label', kind: 'short' },
  ],
  embed: [
    { name: 'videoId', kind: 'embed' },
    { name: 'title', kind: 'short' },
  ],
};

/** Valeurs initiales d'un nouveau bloc (complétées par l'auteur avant enregistrement). */
const DEFAULTS: { [K in BlockType]: Omit<Extract<ContentBlock, { type: K }>, 'id' | 'type'> } = {
  paragraph: { text: '' },
  heading: { level: 2, text: '' },
  bulletList: { items: [''] },
  orderedList: { items: [''] },
  checklist: { items: [''] },
  quote: { text: '' },
  callout: { tone: 'info', text: '' },
  code: { language: 'python', code: '' },
  codeTabs: { tabs: [{ label: 'Python', language: 'python', code: '' }] },
  terminal: { commands: [''] },
  diff: { language: 'python', before: '', after: '' },
  fileTree: { tree: '' },
  divider: {},
  table: { header: ['', ''], rows: [['', '']] },
  math: { latex: '', display: true },
  toggle: { summary: '', text: '' },
  tabs: { tabs: [{ label: '', text: '' }] },
  steps: { steps: [{ title: '', text: '' }] },
  objectives: { items: [''] },
  prerequisites: { items: [''] },
  keyTakeaways: { items: [''] },
  summary: { text: '' },
  definition: { term: '', text: '' },
  glossary: { terms: [{ term: '', text: '' }] },
  exercise: { prompt: '', hints: [] },
  faq: { items: [{ question: '', answer: '' }] },
  prosCons: { pros: [''], cons: [''] },
  timeline: { items: [{ label: '', text: '' }] },
  linkCard: { url: 'https://', title: '' },
  keyboard: { keys: ['Ctrl', 'C'], description: '' },
  video: { mediaId: '' },
  image: { mediaId: '', alt: '' },
  file: { mediaId: '', label: '' },
  embed: { provider: 'youtube', videoId: '', title: '' },
};

export function newBlockId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return `b${Array.from(bytes, (b) => b.toString(36).padStart(2, '0'))
    .join('')
    .slice(0, 14)}`;
}

export function createBlock(type: BlockType): ContentBlock {
  return { id: newBlockId(), type, ...structuredClone(DEFAULTS[type]) } as ContentBlock;
}
