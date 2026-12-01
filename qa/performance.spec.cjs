'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const f = require('./news-fixtures.cjs');

for (const condition of [
  { id: 'local-immediate-remote-immediate', remoteDelayMs: 0 },
  { id: 'local-immediate-remote-delayed-12000ms', remoteDelayMs: 12000 },
]) test(`@CUX11 medição isolada · ${condition.id}`, async ({ page, browser }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const events = await f.install(page, { remoteDelayMs: condition.remoteDelayMs });
  // Remote images are excluded identically in BEFORE/AFTER. Local public assets remain real.
  await page.route('**/*', route => {
    const request = route.request();
    return request.resourceType() === 'image' && new URL(request.url()).origin !== 'http://127.0.0.1:8765' ? route.abort('blockedbyclient') : route.fallback();
  });
  await page.addInitScript(title => {
    const supported = globalThis.PerformanceObserver?.supportedEntryTypes || [];
    const data = window.__cuxPerf = { firstHeadlineMs: null, lcp: { supported: supported.includes('largest-contentful-paint'), entries: [] }, cls: { supported: supported.includes('layout-shift'), value: supported.includes('layout-shift') ? 0 : null, entries: [] } };
    if (data.lcp.supported) new PerformanceObserver(list => { for (const entry of list.getEntries()) data.lcp.entries.push({ startTime: entry.startTime, size: entry.size, url: entry.url || null, element: entry.element?.tagName || null }); }).observe({ type: 'largest-contentful-paint', buffered: true });
    if (data.cls.supported) {
      let windowStart = 0, lastShift = 0, windowValue = 0;
      new PerformanceObserver(list => { for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) {
          if (!windowStart || entry.startTime - lastShift > 1000 || entry.startTime - windowStart > 5000) { windowStart = entry.startTime; windowValue = 0; }
          windowValue += entry.value; lastShift = entry.startTime; data.cls.value = Math.max(data.cls.value, windowValue);
        }
        data.cls.entries.push({ startTime: entry.startTime, value: entry.value, hadRecentInput: entry.hadRecentInput });
      } }).observe({ type: 'layout-shift', buffered: true });
    }
    const observer = new MutationObserver(() => {
      const el = [...document.querySelectorAll('.news-headline')].find(node => node.textContent.includes(title) && node.getBoundingClientRect().height);
      if (el) { data.firstHeadlineMs = performance.now(); observer.disconnect(); }
    });
    observer.observe(document, { childList: true, subtree: true });
  }, f.TITLE);
  await f.home(page);
  // Use the same navigation age even when the baseline blocks the headline for 12s.
  // A post-headline interval would unfairly compare ~14s of baseline requests with ~2s AFTER.
  const observationAtNavigationMs = 15000;
  const navigationAgeMs = await page.evaluate(() => performance.now());
  if (navigationAgeMs < observationAtNavigationMs) await page.waitForTimeout(observationAtNavigationMs - navigationAgeMs);
  const firstObservation = await page.evaluate(() => {
    const headline = document.querySelector('.news-room .news-headline'), rect = headline.getBoundingClientRect();
    const images = [...document.images].map(image => ({ src: image.currentSrc || image.src, complete: image.complete, loaded: image.complete && image.naturalWidth > 0, width: image.naturalWidth, height: image.naturalHeight, inHeader: Boolean(image.closest('header')) }));
    const resources = performance.getEntriesByType('resource').map(entry => ({ name: entry.name, initiatorType: entry.initiatorType, startTime: entry.startTime, durationMs: entry.duration, transferSize: entry.transferSize, encodedBodySize: entry.encodedBodySize, decodedBodySize: entry.decodedBodySize }));
    const navigation = performance.getEntriesByType('navigation')[0];
    return { sampledAtNavigationMs: performance.now(), metrics: window.__cuxPerf, headline: { y: rect.y, bottom: rect.bottom, viewportHeight: innerHeight }, images,
      headerImagesLoaded: images.filter(image => image.inHeader && image.loaded).length, headerImageCount: images.filter(image => image.inHeader).length,
      resources, totals: resources.reduce((sum, entry) => ({ transferBytes: sum.transferBytes + entry.transferSize, encodedBodyBytes: sum.encodedBodyBytes + entry.encodedBodySize, decodedBodyBytes: sum.decodedBodyBytes + entry.decodedBodySize }), { transferBytes: 0, encodedBodyBytes: 0, decodedBodyBytes: 0 }),
      navigation: navigation ? { durationMs: navigation.duration, domContentLoadedMs: navigation.domContentLoadedEventEnd, transferSize: navigation.transferSize, encodedBodySize: navigation.encodedBodySize } : null };
  });
  const visualDir = path.join(process.env.CUX_ARTIFACTS_DIR, 'visuals'); fs.mkdirSync(visualDir, { recursive: true });
  await page.screenshot({ path: path.join(visualDir, info.project.name + '-' + condition.id + '-entry-390x844.png') });
  // Measure input→next rendered result, labelled as an observed lab interaction only.
  await page.evaluate(() => {
    const search = document.querySelector('input[aria-label="Buscar notícia"]');
    search.addEventListener('input', () => {
      const started = performance.now();
      requestAnimationFrame(() => { window.__cuxInteraction = { inputToNextFrameMs: performance.now() - started, kind: 'search input to next animation frame; not INP or field p75' }; });
    }, { once: true });
  });
  await page.getByRole('searchbox', { name: 'Buscar notícia', exact: true }).fill('prepara a próxima partida');
  await expect(f.headline(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__cuxInteraction))).toBe(true);
  const interaction = await page.evaluate(() => window.__cuxInteraction);
  const evidence = { version: 1, sourceRef: process.env.CUX_SOURCE_REF, phase: process.env.CUX_PHASE, condition,
    browser: info.project.name, browserVersion: browser.version(), playwrightVersion: require('@playwright/test/package.json').version,
    viewport: page.viewportSize(), measurementProtocol: 'v2-fixed-navigation-age-15000ms', observationAtNavigationMs,
    fixture: { itemCount: 8, origin: 'local read-only checkout', externalImages: 'blocked in both versions', remoteFetchDelayMs: condition.remoteDelayMs, coldContext: true },
    observedAt: new Date().toISOString(), firstObservation, interaction, sourceRequests: events,
    limits: ['Synthetic lab fixture on localhost in Ubuntu runner; not a mobile-network measurement.', 'No INP/p75/field Core Web Vitals assertion.', 'Observed input-listener to next-frame time excludes handlers registered earlier on the same input.', 'Unsupported observer types remain unsupported; no zero-valued replacement.', 'RUM and physical-device performance remain pending.'] };
  const perfDir = path.join(process.env.CUX_ARTIFACTS_DIR, 'perf'); fs.mkdirSync(perfDir, { recursive: true });
  fs.writeFileSync(path.join(perfDir, info.project.name + '-' + condition.id + '.json'), JSON.stringify(evidence, null, 2));
  await f.attach(info, 'performance-' + condition.id, evidence);
  await info.attach('performance-viewport.png', { body: await page.screenshot(), contentType: 'image/png' });
  console.log('CUX_PERF ' + JSON.stringify({ browser: evidence.browser, condition: condition.id, sourceRef: evidence.sourceRef, firstHeadlineMs: firstObservation.metrics.firstHeadlineMs,
    headlineY: firstObservation.headline.y, sampledAtNavigationMs: firstObservation.sampledAtNavigationMs, measurementProtocol: evidence.measurementProtocol, resourceCount: firstObservation.resources.length, ...firstObservation.totals,
    lcpSupported: firstObservation.metrics.lcp.supported, clsSupported: firstObservation.metrics.cls.supported, interaction }));
  expect(firstObservation.metrics.firstHeadlineMs).not.toBeNull();
});
