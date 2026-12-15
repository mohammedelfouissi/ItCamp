import type { ContentBlock } from '@itcamp/content';
import { useTranslations } from 'next-intl';
import { InlineParagraphs, InlineText } from './inline-text';
import { EmbedVideo, MediaFile, MediaImage } from '../media/media-blocks';
import { VideoPlayer } from '../media/video-player';
import { MathFormula } from './math';
import { Tabs } from './tabs';

const CALLOUT_STYLES: Record<string, string> = {
  info: 'border-primary/50 bg-primary/5',
  tip: 'border-success/60 bg-success/5',
  success: 'border-success/60 bg-success/5',
  warning: 'border-warning/60 bg-warning/10',
  danger: 'border-error bg-error/5',
};

function Code({ code, language, filename }: { code: string; language: string; filename?: string }) {
  return (
    <figure className="overflow-hidden rounded-md border border-border">
      {filename ? (
        <figcaption className="border-b border-border bg-surface px-3 py-1 font-mono text-xs text-muted">
          {filename}
        </figcaption>
      ) : null}
      <pre dir="ltr" className="overflow-x-auto bg-surface p-3 text-sm" tabIndex={0}>
        <code data-language={language}>{code}</code>
      </pre>
    </figure>
  );
}

function List({ items, ordered }: { items: string[]; ordered?: boolean }) {
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <Tag className={`space-y-1 ps-6 ${ordered ? 'list-decimal' : 'list-disc'}`}>
      {items.map((item, i) => (
        <li key={i}>
          <InlineText text={item} />
        </li>
      ))}
    </Tag>
  );
}

function Titled({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 rounded-md border border-border bg-surface p-4">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Block({ block }: { block: ContentBlock }) {
  const t = useTranslations('Blocks');
  switch (block.type) {
    case 'paragraph':
      return <InlineParagraphs text={block.text} />;
    case 'heading': {
      const Tag: 'h2' | 'h3' | 'h4' = `h${block.level}`;
      const size = { 2: 'text-2xl', 3: 'text-xl', 4: 'text-lg' }[block.level];
      return (
        <Tag
          id={`block-${block.id}`}
          className={`${size} scroll-mt-4 pt-2 font-bold tracking-tight`}
        >
          <InlineText text={block.text} />
        </Tag>
      );
    }
    case 'bulletList':
      return <List items={block.items} />;
    case 'orderedList':
      return <List items={block.items} ordered />;
    case 'checklist':
      return (
        <ul className="space-y-1">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-2">
              <span aria-hidden="true">☐</span>
              <InlineText text={item} />
            </li>
          ))}
        </ul>
      );
    case 'quote':
      return (
        <blockquote className="border-s-4 border-border ps-4 italic">
          <InlineParagraphs text={block.text} />
          {block.cite ? (
            <footer className="mt-1 text-sm not-italic text-muted">— {block.cite}</footer>
          ) : null}
        </blockquote>
      );
    case 'callout':
      return (
        <aside
          role="note"
          aria-label={block.title ?? t(`tone.${block.tone}`)}
          className={`space-y-1 rounded-md border-s-4 p-4 ${CALLOUT_STYLES[block.tone]}`}
        >
          <p className="font-semibold">{block.title ?? t(`tone.${block.tone}`)}</p>
          <InlineParagraphs text={block.text} />
        </aside>
      );
    case 'code':
      return <Code code={block.code} language={block.language} filename={block.filename} />;
    case 'codeTabs':
      return (
        <Tabs
          tabs={block.tabs.map((tab) => ({
            label: tab.label,
            content: <Code code={tab.code} language={tab.language} />,
          }))}
        />
      );
    case 'terminal':
      return (
        <figure aria-label={t('terminal')}>
          <pre
            dir="ltr"
            tabIndex={0}
            className="overflow-x-auto rounded-md bg-gray-950 p-3 text-sm text-gray-100"
          >
            {block.commands.map((c, i) => (
              <div key={i}>
                <span aria-hidden="true" className="text-green-400 select-none">
                  ${' '}
                </span>
                {c}
              </div>
            ))}
            {block.output ? <div className="mt-2 text-gray-300">{block.output}</div> : null}
          </pre>
        </figure>
      );
    case 'diff':
      return (
        <div className="grid gap-2 md:grid-cols-2">
          <div>
            <p className="mb-1 text-sm font-semibold text-muted">{t('before')}</p>
            <Code code={block.before} language={block.language} />
          </div>
          <div>
            <p className="mb-1 text-sm font-semibold text-muted">{t('after')}</p>
            <Code code={block.after} language={block.language} />
          </div>
        </div>
      );
    case 'fileTree':
      return <Code code={block.tree} language="text" />;
    case 'divider':
      return <hr className="border-border" />;
    case 'table':
      return (
        <div className="overflow-x-auto" tabIndex={0}>
          <table className="w-full border-collapse text-sm">
            {block.caption ? (
              <caption className="mb-2 text-start text-muted">{block.caption}</caption>
            ) : null}
            <thead>
              <tr>
                {block.header.map((h, i) => (
                  <th
                    key={i}
                    scope="col"
                    className="border border-border bg-surface px-3 py-2 text-start"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} className="border border-border px-3 py-2">
                      <InlineText text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'math':
      return <MathFormula latex={block.latex} display={block.display} />;
    case 'toggle':
      return (
        <details className="rounded-md border border-border p-3">
          <summary className="cursor-pointer font-semibold">{block.summary}</summary>
          <div className="mt-2 space-y-2">
            <InlineParagraphs text={block.text} />
          </div>
        </details>
      );
    case 'tabs':
      return (
        <Tabs
          tabs={block.tabs.map((tab) => ({
            label: tab.label,
            content: <InlineParagraphs text={tab.text} />,
          }))}
        />
      );
    case 'steps':
      return (
        <ol className="space-y-3">
          {block.steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span
                aria-hidden="true"
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-button text-sm font-bold text-primary-foreground"
              >
                {i + 1}
              </span>
              <div>
                <p className="font-semibold">{s.title}</p>
                <InlineParagraphs text={s.text} />
              </div>
            </li>
          ))}
        </ol>
      );
    case 'objectives':
      return (
        <Titled title={t('objectives')}>
          <List items={block.items} />
        </Titled>
      );
    case 'prerequisites':
      return (
        <Titled title={t('prerequisites')}>
          <List items={block.items} />
        </Titled>
      );
    case 'keyTakeaways':
      return (
        <Titled title={t('keyTakeaways')}>
          <List items={block.items} />
        </Titled>
      );
    case 'summary':
      return (
        <Titled title={t('summary')}>
          <InlineParagraphs text={block.text} />
        </Titled>
      );
    case 'definition':
      return (
        <dl className="rounded-md border border-border p-4">
          <dt className="font-semibold">{block.term}</dt>
          <dd className="mt-1">
            <InlineText text={block.text} />
          </dd>
        </dl>
      );
    case 'glossary':
      return (
        <Titled title={t('glossary')}>
          <dl className="space-y-2">
            {block.terms.map((term, i) => (
              <div key={i}>
                <dt className="font-semibold">{term.term}</dt>
                <dd>
                  <InlineText text={term.text} />
                </dd>
              </div>
            ))}
          </dl>
        </Titled>
      );
    case 'exercise':
      return (
        <Titled title={t('exercise')}>
          <InlineParagraphs text={block.prompt} />
          {block.hints.map((hint, i) => (
            <details key={i} className="rounded border border-border p-2">
              <summary className="cursor-pointer text-sm font-medium">
                {t('hint', { n: i + 1 })}
              </summary>
              <InlineParagraphs text={hint} />
            </details>
          ))}
          {block.solution ? (
            <details className="rounded border border-border p-2">
              <summary className="cursor-pointer text-sm font-medium">{t('solution')}</summary>
              <InlineParagraphs text={block.solution} />
            </details>
          ) : null}
        </Titled>
      );
    case 'faq':
      return (
        <div className="space-y-2">
          {block.items.map((item, i) => (
            <details key={i} className="rounded-md border border-border p-3">
              <summary className="cursor-pointer font-semibold">{item.question}</summary>
              <div className="mt-2">
                <InlineParagraphs text={item.answer} />
              </div>
            </details>
          ))}
        </div>
      );
    case 'prosCons':
      return (
        <div className="grid gap-3 md:grid-cols-2">
          <Titled title={t('pros')}>
            <List items={block.pros} />
          </Titled>
          <Titled title={t('cons')}>
            <List items={block.cons} />
          </Titled>
        </div>
      );
    case 'timeline':
      return (
        <ol className="space-y-3 border-s-2 border-border ps-4">
          {block.items.map((item, i) => (
            <li key={i}>
              <p className="font-semibold">{item.label}</p>
              <InlineText text={item.text} />
            </li>
          ))}
        </ol>
      );
    case 'linkCard': {
      const external = block.url.startsWith('https:');
      return (
        <a
          href={block.url}
          className="block rounded-md border border-border p-4 hover:bg-surface"
          {...(external ? { rel: 'noopener noreferrer nofollow', target: '_blank' } : {})}
        >
          <span className="font-semibold text-primary">{block.title}</span>
          {block.description ? (
            <span className="mt-1 block text-sm text-muted">{block.description}</span>
          ) : null}
          <span dir="ltr" className="mt-1 block truncate text-xs text-muted">
            {block.url}
          </span>
        </a>
      );
    }
    case 'keyboard':
      return (
        <p className="flex flex-wrap items-center gap-2">
          <span dir="ltr" className="flex gap-1">
            {block.keys.map((k, i) => (
              <kbd
                key={i}
                className="rounded border border-border bg-surface px-2 py-0.5 font-mono text-sm"
              >
                {k}
              </kbd>
            ))}
          </span>
          <span>{block.description}</span>
        </p>
      );
    case 'video':
      return <VideoPlayer mediaId={block.mediaId} caption={block.caption} />;
    case 'image':
      return <MediaImage mediaId={block.mediaId} alt={block.alt} caption={block.caption} />;
    case 'file':
      return <MediaFile mediaId={block.mediaId} label={block.label} />;
    case 'embed':
      return <EmbedVideo provider={block.provider} videoId={block.videoId} title={block.title} />;
  }
}

/** Rendu d'une leçon : un composant par type de bloc, sans HTML brut. */
export function BlockRenderer({ blocks }: { blocks: ContentBlock[] }) {
  return (
    <div className="space-y-4 leading-relaxed">
      {blocks.map((block) => (
        <Block key={block.id} block={block} />
      ))}
    </div>
  );
}
