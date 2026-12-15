import { parseInline } from '@itcamp/content';

/** Texte enrichi en ligne rendu en éléments React : aucun HTML n'est jamais interprété. */
export function InlineText({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((token, index) => {
        switch (token.type) {
          case 'strong':
            return <strong key={index}>{token.text}</strong>;
          case 'em':
            return <em key={index}>{token.text}</em>;
          case 'code':
            return (
              <code key={index} className="rounded bg-border/60 px-1 py-0.5 font-mono text-[0.9em]">
                {token.text}
              </code>
            );
          case 'link': {
            const external = token.href.startsWith('https:');
            return (
              <a
                key={index}
                href={token.href}
                className="text-primary underline underline-offset-2"
                {...(external ? { rel: 'noopener noreferrer nofollow', target: '_blank' } : {})}
              >
                {token.text}
              </a>
            );
          }
          default:
            return <span key={index}>{token.text}</span>;
        }
      })}
    </>
  );
}

/** Plusieurs paragraphes séparés par une ligne vide. */
export function InlineParagraphs({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\n{2,}/)
        .filter((p) => p.trim() !== '')
        .map((p, i) => (
          <p key={i} className="whitespace-pre-line">
            <InlineText text={p} />
          </p>
        ))}
    </>
  );
}
