/**
 * Lighthouse (téléphone simulé) sur les pages publiques d'un site déjà démarré. Échec si l'accessibilité est sous
 * 95 (NFR-6). La note de performance est seulement affichée : elle varie trop d'une machine de CI à l'autre ; les
 * seuils LCP, CLS et interaction sont dans apps/web/e2e/performance.spec.ts.
 *
 * Usage : CHROME_PATH=… node tests/lighthouse/run.mjs [http://localhost:3000]
 */
import { execFileSync } from 'node:child_process';

const VERSION = '13.9.1';
const base = process.argv[2] ?? 'http://localhost:3000';
let failed = false;
for (const path of ['/fr', '/ar', '/fr/catalog', '/fr/paths', '/fr/login', '/fr/register']) {
  const report = JSON.parse(
    execFileSync(
      'npx',
      [
        '--yes',
        `lighthouse@${VERSION}`,
        `${base}${path}`,
        '--only-categories=performance,accessibility,best-practices,seo',
        '--output=json',
        '--quiet',
        '--chrome-flags=--headless=new',
      ],
      { maxBuffer: 100 * 1024 * 1024, encoding: 'utf8' },
    ),
  );
  const score = (key) => Math.round((report.categories[key].score ?? 0) * 100);
  console.log(
    `${path} : performance ${score('performance')}, accessibilité ${score('accessibility')}, ` +
      `bonnes pratiques ${score('best-practices')}, SEO ${score('seo')}, ` +
      `LCP ${report.audits['largest-contentful-paint'].displayValue}`,
  );
  if (score('accessibility') < 95) failed = true;
}
if (failed) {
  console.error('Accessibilité sous 95.');
  process.exit(1);
}
