import katex from 'katex';

/**
 * Formule LaTeX rendue en MathML natif (aucune police ni feuille de style externe, compatible CSP).
 * KaTeX échappe toute entrée ; `trust: false` interdit \href, \url et les commandes HTML.
 */
export function MathFormula({ latex, display }: { latex: string; display: boolean }) {
  const markup = katex.renderToString(latex, {
    output: 'mathml',
    displayMode: display,
    throwOnError: false,
    trust: false,
    strict: 'ignore',
    maxSize: 20,
    maxExpand: 500,
  });
  // Sortie produite par KaTeX à partir d'une entrée validée côté API ; jamais de HTML d'auteur.
  return (
    <span
      className={display ? 'block overflow-x-auto py-2 text-lg' : ''}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
