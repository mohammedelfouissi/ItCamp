import { expect, test } from '@playwright/test';

/**
 * NFR-1 en laboratoire : LCP, CLS et réactivité sur un téléphone moyen simulé (processeur ralenti 4 fois, réseau
 * « 4G lente » de Lighthouse : 1,6 Mbit/s, 150 ms). Ce n'est pas une mesure d'utilisateurs réels.
 * Chaque page est chargée 3 fois, cache vide ; la médiane est comparée à l'objectif.
 */
const PAGES = (process.env.PERF_PAGES ?? '/fr,/fr/catalog,/fr/login,/ar').split(',');

declare global {
  interface Window {
    vitals: { lcp: number; cls: number; event: number };
  }
}

test('performance des pages : LCP ≤ 2,5 s, CLS ≤ 0,1, interaction ≤ 200 ms', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'simulation de réseau disponible dans Chromium seulement');
  test.setTimeout(300_000);
  const failures: string[] = [];
  for (const path of PAGES) {
    const runs: { lcp: number; cls: number; event: number; kb: number }[] = [];
    for (let i = 0; i < 3; i++) {
      const context = await browser.newContext({
        viewport: { width: 412, height: 823 },
        deviceScaleFactor: 1.75,
        isMobile: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 150,
        downloadThroughput: (1.6 * 1024 * 1024) / 8,
        uploadThroughput: (750 * 1024) / 8,
      });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      let bytes = 0;
      cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength));
      await page.addInitScript(() => {
        window.vitals = { lcp: 0, cls: 0, event: 0 };
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) window.vitals.lcp = entry.startTime;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & {
            value: number;
            hadRecentInput: boolean;
          })[])
            if (!entry.hadRecentInput) window.vitals.cls += entry.value;
        }).observe({ type: 'layout-shift', buffered: true });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries())
            window.vitals.event = Math.max(window.vitals.event, entry.duration);
        }).observe({
          type: 'event',
          buffered: true,
          durationThreshold: 16,
        } as PerformanceObserverInit);
      });
      await page.goto(path, { waitUntil: 'networkidle' });
      const { lcp, cls } = await page.evaluate(() => window.vitals);
      // Interactions : le champ de recherche de l'en-tête, présent sur toutes les pages, sinon le premier champ.
      const field = page.locator('input:visible').first();
      if (await field.count()) {
        await field.tap();
        await page.keyboard.type('python');
      }
      await page.waitForTimeout(300);
      const { event } = await page.evaluate(() => window.vitals);
      runs.push({ lcp, cls, event, kb: bytes / 1024 });
      await context.close();
    }
    const median = (key: keyof (typeof runs)[number]) =>
      runs.map((r) => r[key]).sort((a, b) => a - b)[1] ?? Infinity;
    const result = `${path} LCP ${median('lcp').toFixed(0)} ms, CLS ${median('cls').toFixed(3)}, interaction ${median('event')} ms, ${median('kb').toFixed(0)} Ko`;
    // eslint-disable-next-line no-console -- mesures à reporter dans docs/reports/PERFORMANCE.md
    console.log(result);
    if (median('lcp') > 2500 || median('cls') > 0.1 || median('event') > 200) failures.push(result);
  }
  expect(failures).toEqual([]);
});
