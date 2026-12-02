'use strict';
// Cloud-only virtual HTTPS smoke test. Every request is fulfilled or aborted by
// the existing harness; no real DNS, CounterAPI, feeds or user profile is used.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs'), path = require('node:path');
const h = require('./domain-backup-harness.cjs');
const { SOURCE_URL, DESTINATION_URL, WWW_URL, makeDomainBackupFixtures } = require('./domain-backup-fixtures.cjs');
const APEX = 'https://catimbafutebol.com.br/';
const TITLE = 'QA de domínio: Flamengo prepara a próxima partida';
const SUMMARY = 'Texto sintético para testar a navegação no domínio do Catimba, sem publicação editorial ou dados reais.';
const sourceFile = name => fs.readFileSync(path.join(process.env.CATIMBA_SOURCE_DIR, name), 'utf8');
function moduleReference(source, name) {
  const found = new RegExp(`["'](\\./${name.replace(/\./g, '\\.')}\\?[^"']+)["']`).exec(source)?.[1];
  if (!found) throw Error('Missing actual entry graph reference: ' + name);
  return found;
}
async function attach(info, name, data) { await info.attach(name + '.json', { body: Buffer.from(JSON.stringify(data, null, 2)), contentType: 'application/json' }); }
async function screenshot(page, info, label) {
  const dir = path.join(process.env.CUX_ARTIFACTS_DIR, 'visuals'); fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${info.project.name}-metadata-${label}.png`) });
}
async function publicAssets(page, base) {
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('link[rel="stylesheet"]')].every(link => Boolean(link.sheet)))).toBe(true);
  const assets = await page.evaluate(() => [...document.querySelectorAll('link[rel="stylesheet"]')].map(link => ({ href: link.href, loaded: Boolean(link.sheet) })));
  expect(assets.length).toBeGreaterThan(0);
  for (const asset of assets) { const url = new URL(asset.href); expect(url.origin).toBe(new URL(base).origin); expect(url.pathname.startsWith(new URL(base).pathname)).toBe(true); expect(asset.loaded, asset.href).toBe(true); }
  return assets.map(asset => asset.href);
}

test('@domínio notícias, leitor, compartilhamento e artigo direto funcionam na origem antiga, apex e www sem transporte externo', async ({ context, page, browser }, info) => {
  const input = JSON.parse(sourceFile('news-pages-data.json'));
  expect(input.siteBase).toBe(APEX);
  const entry = input.items.find(item => item.clubIds.includes('flamengo')); expect(entry).toBeTruthy();
  const paths = JSON.parse(/Object\.freeze\((\{[\s\S]*?\})\);/.exec(sourceFile('news-page-index.js'))[1]);
  const articlePath = paths[entry.url]; expect(articlePath).toMatch(/^noticias\/[^/]+\/$/);
  const portal = sourceFile('portal.js'), appRef = moduleReference(portal, 'app.js'), routingRef = moduleReference(sourceFile(appRef.slice(2).split('?')[0]), 'news-routing.js'), audienceRef = moduleReference(portal, 'audience.js');
  await attach(info, 'domain-metadata-environment', { browser: info.project.name, version: browser.version(), platform: process.platform, sourceRef: process.env.CUX_SOURCE_REF, appRef, routingRef });
  const stamp = new Date().toISOString();
  const news = { version: 1, updatedAt: stamp, items: [{ id: entry.url, url: entry.url, title: TITLE, sourceId: entry.sourceId, sourceName: entry.sourceName, publishedAt: stamp, topic: 'futebol', region: 'brasil', clubIds: ['flamengo'], sourceBrief: SUMMARY, imageUrl: null }], clubFeeds: [{ clubId: 'flamengo', available: true }], sources: [{ id: entry.sourceId, lastSuccessAt: stamp, error: null }] };
  const editorial = { version: 1, updatedAt: stamp, items: [{ url: entry.url, checkedAt: 'QA isolado de domínio', paragraphs: [SUMMARY] }] };
  const transport = await h.installVirtualOrigins(context, { fixtures: { '/news-data.json': news, '/news-editorial-data.json': editorial } });
  const counterRows = () => transport.blocked.filter(row => new URL(row.url).hostname === 'counterapi.com');
  const increments = rows => rows.filter(row => new URL(row.url).searchParams.get('readOnly') !== 'true');
  await context.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async value => { globalThis.__metadataCopiedURL = value; } } }); });
  const moduleRequests = [], assetErrors = [];
  page.on('request', request => { const url = new URL(request.url()); if (/\/(?:app|news-routing)\.js$/.test(url.pathname)) moduleRequests.push(url.href); });
  page.on('response', response => { const url = new URL(response.url()); if (/\.(?:js|css)$/.test(url.pathname) && response.status() >= 400) assetErrors.push({ url: url.href, status: response.status() }); });
  const observations = [];
  for (const [label, base] of [['old', SOURCE_URL], ['apex', DESTINATION_URL], ['www', WWW_URL]]) {
    const fixture = makeDomainBackupFixtures().source;
    // Keep only current, valid author data. Reading news must not change it.
    fixture.localEntries = Object.fromEntries(Object.entries(fixture.localEntries).filter(([key]) => ['catimba:v2', 'catimba:news-editorial:v1', 'catimba:news-club:v1'].includes(key)));
    fixture.snapshots = [fixture.snapshots[0]];
    await h.dataPage(page, base); await h.seedOrigin(page, fixture);
    const before = await h.readOrigin(page), home = base + '?secao=news&clube=flamengo#metadados', counterStart = counterRows().length;
    await page.goto(home, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.news-room .news-headline').first()).toHaveText(TITLE);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', APEX);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', APEX);
    const assets = await publicAssets(page, base);
    await h.appState(page, base); // Derives the motor URI from the actual portal singleton.
    // Visit counting and three public cards start before the explanatory
    // disclosure is opened. Every attempted request is intercepted and aborted.
    // Every attempted request is intercepted and aborted before real transport.
    const audience = page.locator('.portal-audience'), explanation = page.locator('#audience-disclosure');
    await expect(explanation).not.toHaveAttribute('open', '');
    await expect(page.locator('#audience-room')).toHaveCount(1);
    await expect(audience.locator('.audience-card')).toHaveCount(3);
    for (const card of await audience.locator('.audience-card').all()) await expect(card).toBeVisible();
    await expect(explanation.locator('.audience-card')).toHaveCount(0);
    await expect.poll(() => counterRows().length).toBeGreaterThan(counterStart);
    expect(increments(counterRows().slice(counterStart))).toHaveLength(1);
    await expect(audience.locator('.audience-card--visits .audience-value')).toHaveText('Indisponível');
    const requestsBeforeExplanation = counterRows().length;
    await screenshot(page, info, label + '-audience-visible-390');
    await explanation.locator(':scope > summary').click(); await expect(explanation).toHaveAttribute('open', '');
    await expect(explanation).toContainText('não representa pessoas únicas');
    await expect(explanation.getByRole('link', { name: 'Ver visitas e inscritos dos canais', exact: true })).toHaveAttribute('href', '#audience-room');
    await expect(audience.locator('.audience-card')).toHaveCount(3);
    expect(increments(counterRows().slice(counterStart))).toHaveLength(1);
    await explanation.locator(':scope > summary').click();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(counterRows()).toHaveLength(requestsBeforeExplanation);
    await expect(audience.locator('.audience-card')).toHaveCount(3);
    const routeURL = new URL(routingRef, base).href;
    await page.evaluate(async ({ routeURL, article }) => {
      const routes = await import(routeURL); globalThis.__metadataRoutes = routes; globalThis.__metadataRouteEvents = [];
      routes.subscribeNewsRoute(route => globalThis.__metadataRouteEvents.push({ article: route.article, section: route.section }), { immediate: false });
      routes.navigateNews({ section: 'news', article, clubId: 'flamengo' });
    }, { routeURL, article: entry.url });
    const reader = page.locator('.news-reader--page');
    await expect(reader).toBeVisible(); await expect(reader.getByRole('heading', { name: TITLE, exact: true })).toBeVisible();
    await expect(reader.locator('.news-reader-body')).toContainText(SUMMARY);
    expect(new URL(page.url()).pathname).toBe(new URL(articlePath, base).pathname);
    await reader.getByRole('button', { name: 'Copiar link da notícia', exact: true }).click();
    await expect.poll(() => page.evaluate(() => globalThis.__metadataCopiedURL)).toBeTruthy();
    const shared = new URL(await page.evaluate(() => globalThis.__metadataCopiedURL));
    expect(shared.origin).toBe(new URL(base).origin); expect(shared.pathname).toBe(new URL(articlePath, base).pathname); expect(shared.searchParams.get('noticia')).toBe(entry.url);
    if (label !== 'old') expect(shared.pathname.startsWith('/catimba/')).toBe(false);
    await screenshot(page, info, label + '-reader-390');
    await reader.getByRole('button', { name: 'Voltar às notícias', exact: true }).click();
    await expect(reader).toHaveCount(0); await expect.poll(() => page.url()).toBe(home);
    expect(await page.evaluate(() => globalThis.__metadataRouteEvents)).toEqual([{ article: entry.url, section: 'news' }, { article: '', section: 'news' }]);
    // The real routing URI must also drive portal/motor navigation, without a second app instance.
    await page.evaluate(() => globalThis.__metadataRoutes.navigateArea('picks'));
    await expect(page.locator('body')).toHaveAttribute('data-site-section', 'picks'); await h.appState(page, base);
    await expect(page.locator('#guest-name')).toHaveCount(1);
    await page.evaluate(() => globalThis.__metadataRoutes.navigateArea('news'));
    await expect(page.locator('body')).toHaveAttribute('data-site-section', 'news');
    await expect(page.locator('.news-room .news-headline').first()).toHaveText(TITLE);
    const afterReader = await h.readOrigin(page);
    for (const [key, value] of Object.entries({ ...fixture.localEntries, ...fixture.unrelatedEntries })) expect(afterReader.localEntries[key], key).toBe(value);
    expect(afterReader.predictions).toEqual(before.predictions); expect(afterReader.archives).toEqual(before.archives); expect(afterReader.unrelated).toEqual(before.unrelated);
    expect(Object.keys(afterReader.localEntries).filter(key => !Object.hasOwn(before.localEntries, key) && /^catimba:(?:autosave:|before-import:|before-recovery:|recovery:|live-pitch-positions:)/.test(key))).toEqual([]);

    // Direct standalone HTML must be usable independently of the SPA and retain ../../ links.
    const directURL = new URL(articlePath, base).href, direct = await page.goto(directURL, { waitUntil: 'domcontentloaded' }); expect(direct.status()).toBe(200);
    await expect(page.locator('article.article h1')).toHaveText(entry.title);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new URL(articlePath, APEX).href);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', new URL(articlePath, APEX).href);
    await publicAssets(page, base);
    const wordmark = await page.locator('.brand-mark').evaluate(node => { const bounds = node.getBoundingClientRect(), style = getComputedStyle(node); return { text: node.textContent, height: bounds.height, lineHeight: parseFloat(style.lineHeight), left: bounds.left, right: bounds.right }; });
    expect(wordmark.text).toBe('CATIMBA'); expect(wordmark.height).toBeLessThanOrEqual(wordmark.lineHeight + 1);
    expect(wordmark.left).toBeGreaterThanOrEqual(0); expect(wordmark.right).toBeLessThanOrEqual(page.viewportSize().width);
    const links = await page.locator('.primary-nav a, .site-footer a').evaluateAll(nodes => nodes.map(node => ({ href: node.href, raw: node.getAttribute('href') })));
    for (const link of links) {
      if(link.href==='https://digitalagiletechnology.com/'){
        expect(link.raw).toBe('https://digitalagiletechnology.com/');
        const credit=page.locator('.site-credit a');await expect(credit).toHaveAttribute('target','_blank');await expect(credit).toHaveAttribute('rel',/noopener/);await expect(credit).toHaveAttribute('rel',/noreferrer/);
      }else{expect(link.raw.startsWith('../../')).toBe(true);expect(new URL(link.href).origin).toBe(new URL(base).origin);expect(new URL(link.href).pathname).toBe(new URL(base).pathname);}
    }
    await screenshot(page, info, label + '-article-390');
    await page.locator('.site-footer').getByRole('link', { name: 'Voltar às notícias', exact: true }).click();
    await expect(page.locator('.news-room .news-headline').first()).toHaveText(TITLE);
    await expect.poll(() => counterRows().slice(counterStart).some(row => new URL(row.url).searchParams.get('readOnly') === 'true')).toBe(true);
    expect(increments(counterRows().slice(counterStart))).toHaveLength(1);
    const final = await h.readOrigin(page);
    for (const [key, value] of Object.entries({ ...fixture.localEntries, ...fixture.unrelatedEntries })) expect(final.localEntries[key], key).toBe(value);
    expect(final.predictions).toEqual(before.predictions); expect(final.archives).toEqual(before.archives); expect(final.unrelated).toEqual(before.unrelated);
    const singletonURIs = Object.fromEntries(['app.js', 'news-routing.js'].map(name => [name, [...new Set(moduleRequests.filter(value => new URL(value).origin === new URL(base).origin && new URL(value).pathname.endsWith('/' + name)))]]));
    expect(singletonURIs['app.js']).toEqual([new URL(appRef, base).href]); expect(singletonURIs['news-routing.js']).toEqual([routeURL]);
    observations.push({ label, origin: new URL(base).origin, canonical: APEX, shareURL: shared.href, directURL, assets, singletonURIs, privateDataUnchanged: true, initialVisibleAudienceCards: 3, closedExplanationCountStarted: true, explanationDidNotRemountCounter: true, abortedCounterValue: 'Indisponível', sessionIncrements: increments(counterRows().slice(counterStart)).length });
  }
  const beforeBroadcast = counterRows().length;
  await page.goto(WWW_URL + '?secao=news&transmissao=1', { waitUntil: 'domcontentloaded' }); await h.appState(page, WWW_URL);
  const guards = await page.evaluate(async url => { const { isAudienceProduction } = await import(url); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); return { broadcast: isAudienceProduction(location), preview: isAudienceProduction(new URL('http://127.0.0.1:8765/')) }; }, new URL(audienceRef, WWW_URL).href);
  expect(guards).toEqual({ broadcast: false, preview: false });
  // The visible audience mounts immediately. Broadcast may read the public
  // counter, but must never increment it or switch its historical namespace.
  const broadcastRequests=counterRows().slice(beforeBroadcast);
  expect(increments(broadcastRequests)).toHaveLength(0);
  for(const request of broadcastRequests)expect(new URL(request.url).searchParams.get('readOnly')).toBe('true');
  expect(assetErrors).toEqual([]);
  const counterRequests = transport.blocked.filter(row => new URL(row.url).hostname === 'counterapi.com'); expect(counterRequests.length).toBeGreaterThan(0);
  for (const request of counterRequests) expect(new URL(request.url).pathname).toBe('/api/camjr1985.github.io/view/catimba-visits-since-20261130');
  await attach(info, 'domain-metadata-virtual-origins', { observations, blockedExternalRequests: transport.blocked, assetErrors, policy: 'Immutable-source fulfill or abort only; no continue/fallback, actual DNS, CounterAPI transport or real profile data.' });
});
