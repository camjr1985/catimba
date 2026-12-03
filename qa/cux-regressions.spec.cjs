'use strict';
const { test, expect } = require('@playwright/test');
const f = require('./news-fixtures.cjs');

test.beforeEach(async ({ page, browser }, info) => {
  await f.attach(info, 'environment', { scenario: info.title, browser: info.project.name, browserVersion: browser.version(),
    viewport: page.viewportSize(), sourceRef: process.env.CUX_SOURCE_REF, platform: process.platform });
});

test('@CUX07 seleção local aparece antes de 1s com fonte remota atrasada 12s', async ({ page }, info) => {
  const events = await f.install(page, { remoteDelayMs: 12000 });
  await page.addInitScript(title => {
    window.__cuxFirstHeadlineMs = null;
    const observer = new MutationObserver(() => {
      const node = [...document.querySelectorAll('.news-headline')].find(el => el.textContent.includes(title) && el.getBoundingClientRect().height);
      if (node) { window.__cuxFirstHeadlineMs = performance.now(); observer.disconnect(); }
    });
    observer.observe(document, { childList: true, subtree: true });
  }, f.TITLE);
  await f.home(page);
  const firstHeadlineMs = await page.evaluate(() => window.__cuxFirstHeadlineMs);
  const pendingRemote = events.find(event => event.source === 'remote');
  await f.attach(info, 'progressive-first-headline', { firstHeadlineMs, requirementMs: 1000, remoteDelayMs: 12000, events });
  expect.soft(firstHeadlineMs).not.toBeNull();
  expect.soft(firstHeadlineMs).toBeLessThan(1000);
  expect(pendingRemote, 'remote fixture must actually be pending during first render').toBeDefined();
  expect(pendingRemote.fulfilledAt).toBeUndefined();
  await f.openReader(page);
  await expect(f.reader(page)).toContainText(f.SUMMARY);
  // The product deadline is also 12s: an aborted late reply is valid. Do not require a successful response at that race boundary.
  await expect.poll(() => events.some(event => event.source === 'remote' && (event.fulfilledAt || event.closedBeforeFulfilment)), { timeout: 15000 }).toBe(true);
  await expect(f.reader(page)).toContainText(f.SUMMARY);
  await f.attach(info, 'progressive-after-remote', { events });
});

test('@CUX08 snapshot recente com 348 feeds vence antigo com 349', async ({ page }, info) => {
  const local = f.payload({ title: f.TITLE + ' · seleção recente', ageMs: 60000, feedCount: 348 });
  const remote = f.payload({ title: 'QA Catimba: seleção antiga não pode vencer', ageMs: 5 * 3600000, feedCount: 349 });
  const events = await f.install(page, { local, remote, remoteDelayMs: 300 });
  await f.home(page);
  await expect.poll(() => events.some(e => e.source === 'remote' && e.fulfilledAt)).toBe(true);
  await expect(page.locator('.news-room')).toHaveAttribute('aria-busy', 'false');
  await expect(f.headline(page, local.items[0].title)).toBeVisible();
  await expect(f.headline(page, remote.items[0].title)).toHaveCount(0);
  await f.attach(info, 'freshness', { local: { updatedAt: local.updatedAt, feedCount: local.clubFeeds.length }, remote: { updatedAt: remote.updatedAt, feedCount: remote.clubFeeds.length }, events });
});

test('@CUX07 cache recente permite leitura enquanto ambas as fontes aguardam', async ({ page }, info) => {
  const cached = f.payload();
  await f.install(page, { localDelayMs: 12000, remoteDelayMs: 12000, clearStorage: false });
  await page.addInitScript(value => localStorage.setItem('catimba:news:v1', JSON.stringify(value)), cached);
  const startedAt = Date.now(); await f.home(page);
  const elapsedMs = Date.now() - startedAt;
  await f.attach(info, 'cached-first-headline', { elapsedMs, delayedSourcesMs: 12000 });
  expect(elapsedMs).toBeLessThan(1000);
  await f.openReader(page); await expect(f.reader(page)).toContainText(f.SUMMARY);
});

test('@CUX05 busca, URL da notícia, voltar/avançar e link limpo recarregável', async ({ page, browser }, info) => {
  await f.install(page); await f.home(page);
  await page.getByRole('searchbox', { name: 'Buscar notícia', exact: true }).fill('prepara a próxima partida');
  const filteredURL = page.url(); expect(new URL(filteredURL).searchParams.get('busca')).toBe('prepara a próxima partida');
  await f.openReader(page); const articleURL = page.url();
  expect(new URL(articleURL).searchParams.get('noticia')).toBe(f.ARTICLE_URL);
  await page.goBack(); await expect(f.reader(page)).toHaveCount(0);
  await expect(page.getByRole('searchbox', { name: 'Buscar notícia', exact: true })).toHaveValue('prepara a próxima partida');
  await expect(f.headline(page)).toBeFocused();
  await page.goForward(); await expect(f.reader(page)).toContainText(f.SUMMARY);
  const clean = new URL(articleURL); clean.searchParams.delete('producao');
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const fresh = await context.newPage(); await f.install(fresh);
    await fresh.goto(clean.href, { waitUntil: 'domcontentloaded' });
    await expect(f.reader(fresh)).toContainText(f.SUMMARY);
    await fresh.reload({ waitUntil: 'domcontentloaded' }); await expect(f.reader(fresh)).toContainText(f.SUMMARY);
    await f.attach(info, 'history-clean-link', { filteredURL, articleURL, cleanURL: clean.href, storage: 'new isolated browser context' });
  } finally { await context.close(); }
});

test('@CUX09 ausência de showModal mantém leitor inline útil e foco', async ({ page }, info) => {
  await f.install(page);
  await page.addInitScript(() => { Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { value: undefined, configurable: true }); });
  await f.home(page); await f.openReader(page);
  const reader = f.reader(page); await expect(reader).toContainText(f.SUMMARY);
  await expect(reader).toHaveAttribute('role', 'region');
  await expect(reader).not.toHaveAttribute('aria-modal', 'true');
  await expect(reader.locator('h2')).toBeFocused();
  await expect(reader.getByRole('link', { name: /publicação original/ })).toHaveAttribute('href', f.ARTICLE_URL);
  await f.attach(info, 'missing-dialog', { mode: await reader.getAttribute('data-reader-mode'), role: await reader.getAttribute('role') });
  await reader.getByRole('button', { name: 'Voltar às notícias', exact: true }).click();
  await expect(f.headline(page)).toBeFocused();
});

test('@CUX09 clipboard ausente oferece URL selecionável e pública', async ({ page }) => {
  await f.install(page);
  await page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); });
  await f.home(page, '?secao=news&producao=1'); await f.openReader(page);
  await f.reader(page).getByRole('button', { name: 'Copiar link da notícia', exact: true }).click();
  const fallback = f.reader(page).getByRole('textbox', { name: 'Link da notícia para copiar', exact: true });
  await expect(fallback).toBeVisible(); await expect(fallback).toBeFocused();
  const url = new URL(await fallback.inputValue());
  expect(url.searchParams.get('noticia')).toBe(f.ARTICLE_URL); expect(url.searchParams.has('producao')).toBe(false);
});

test('@CUX09 storage bloqueado não impede feed nem resumo', async ({ page }) => {
  await f.install(page);
  await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('QA blocked storage', 'SecurityError'); } }); });
  await f.home(page); await f.openReader(page); await expect(f.reader(page)).toContainText(f.SUMMARY);
  await f.reader(page).getByRole('button', { name: 'Voltar às notícias', exact: true }).click();
  await expect(f.headline(page)).toBeFocused();
});

test('@CUX03/CUX04 leitura pública não mostra controles ou rascunho local', async ({ page }) => {
  await f.install(page, { clearStorage: false });
  await page.addInitScript(({ id }) => {
    localStorage.setItem('catimba:news-editorial:v1', JSON.stringify({ [id]: { title: 'RASCUNHO PRIVADO QA', text: 'TEXTO PRIVADO QA', author: 'Tiba', updatedAt: new Date().toISOString() } }));
    localStorage.setItem('catimba:picks:qa-sentinel', 'preservar palpites');
  }, { id: f.ARTICLE_URL });
  await f.home(page); await f.openReader(page);
  await expect(f.reader(page)).toContainText('Resumo próprio'); await expect(f.reader(page)).toContainText('ge');
  await expect(f.reader(page)).not.toContainText('TEXTO PRIVADO QA');
  await expect(f.reader(page).getByRole('button', { name: /Editar|Destacar|Transmitir/ })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('catimba:picks:qa-sentinel'))).toBe('preservar palpites');
});

for (const factor of [2, 4]) test(`@CUX10 CSS zoom ${factor * 100}% — não equivale a zoom real`, async ({ page }, info) => {
  await f.install(page); await f.home(page); await page.setViewportSize({ width: 1280, height: 900 });
  await f.openReader(page); const reader = f.reader(page); await expect(reader).toContainText(f.SUMMARY);
  await page.evaluate(value => { document.documentElement.style.zoom = String(value); }, factor);
  const geometry = await reader.evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, viewportWidth: innerWidth, viewportHeight: innerHeight, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, documentWidth: document.documentElement.clientWidth, documentScrollWidth: document.documentElement.scrollWidth,
    overflow: [...document.querySelectorAll('body *')].filter(node => { const box = node.getBoundingClientRect(); return box.width && (box.right > innerWidth + 1 || box.left < -1); }).slice(0, 15).map(node => ({ tag: node.tagName, class: node.className, text: node.textContent.slice(0, 70), width: node.getBoundingClientRect().width })) }; });
  await f.attach(info, 'css-zoom-' + factor * 100, { kind: 'CSS zoom simulation, not real browser zoom', factor, geometry });
  expect.soft(geometry.documentScrollWidth).toBeLessThanOrEqual(geometry.documentWidth + 1);
  expect.soft(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth + 1);
  expect.soft(geometry.x).toBeGreaterThanOrEqual(-1);
  expect.soft(geometry.y).toBeGreaterThanOrEqual(-1);
  expect.soft(geometry.right).toBeLessThanOrEqual(geometry.viewportWidth + 1);
  expect.soft(geometry.bottom).toBeLessThanOrEqual(geometry.viewportHeight + 1);
  const fs = require('node:fs'), path = require('node:path'), visualDir = path.join(process.env.CUX_ARTIFACTS_DIR, 'visuals');
  fs.mkdirSync(visualDir, { recursive: true });
  await page.screenshot({ path: path.join(visualDir, info.project.name + '-css-zoom-' + factor * 100 + '.png') });
  await page.keyboard.press('Escape'); await expect(f.headline(page)).toBeFocused();
});

test('@CUX10 texto ampliado a 200% continua legível e sem overflow', async ({ page }, info) => {
  await f.install(page); await page.setViewportSize({ width: 390, height: 844 });
  for (const production of [false, true]) {
    await f.home(page, '?secao=news' + (production ? '&producao=1' : ''));
    const mobileFields = await page.locator('.news-room input, .news-room select').evaluateAll(nodes => nodes.filter(el => el.getBoundingClientRect().width && el.getBoundingClientRect().height).map(el => ({ label: el.getAttribute('aria-label') || el.name || el.tagName, fontSize: parseFloat(getComputedStyle(el).fontSize) })));
    await f.openReader(page);
    if (production) await f.reader(page).getByRole('button', { name: 'Editar rascunho local', exact: true }).click();
    const readerFields = await f.reader(page).locator('input, select, textarea').evaluateAll(nodes => nodes.filter(el => el.getBoundingClientRect().width && el.getBoundingClientRect().height).map(el => ({ label: el.getAttribute('aria-label') || el.name || el.tagName, fontSize: parseFloat(getComputedStyle(el).fontSize) })));
    const controls = await f.reader(page).locator('button, a[href]').evaluateAll(nodes => nodes.filter(el => el.getBoundingClientRect().width && el.getBoundingClientRect().height).map(el => { const r = el.getBoundingClientRect(); return { label: el.getAttribute('aria-label') || el.textContent.trim(), width: r.width, height: r.height }; }));
    await f.attach(info, production ? 'mobile-production-fields-and-targets' : 'mobile-public-fields-and-targets', { viewport: page.viewportSize(), mobileFields, readerFields, controls });
    for (const field of [...mobileFields, ...readerFields]) expect.soft(field.fontSize, field.label).toBeGreaterThanOrEqual(16);
    for (const control of controls) { expect.soft(control.label).not.toBe(''); expect.soft(control.width, control.label).toBeGreaterThanOrEqual(44); expect.soft(control.height, control.label).toBeGreaterThanOrEqual(44); }
  }
  await f.home(page);
  await f.openReader(page);
  await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('.news-room *, .news-reader *')];
    const sizes = nodes.map(el => parseFloat(getComputedStyle(el).fontSize));
    nodes.forEach((el, i) => { if (Number.isFinite(sizes[i])) el.style.fontSize = sizes[i] * 2 + 'px'; });
  });
  const geometry = await f.reader(page).evaluate(el => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, documentScrollWidth: document.documentElement.scrollWidth, documentWidth: document.documentElement.clientWidth, paragraphFontSize: getComputedStyle(el.querySelector('.news-reader-body p')).fontSize }));
  await f.attach(info, 'text-200', { kind: 'font-size 200%, not real browser zoom', geometry });
  expect.soft(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth + 1);
  expect.soft(geometry.documentScrollWidth).toBeLessThanOrEqual(geometry.documentWidth + 1);
  await expect(f.reader(page)).toContainText(f.SUMMARY);
  await f.reader(page).getByRole('button', { name: 'Voltar às notícias', exact: true }).click(); await expect(f.headline(page)).toBeFocused();
});

test('@CUX02/CUX10 leitura em mobile landscape e mudança de orientação', async ({ page }, info) => {
  await f.install(page); await f.home(page); await f.openReader(page);
  for (const [width, height] of [[844, 390], [568, 320], [390, 844]]) {
    await page.setViewportSize({ width, height }); await expect(f.reader(page)).toContainText(f.SUMMARY);
    const geometry = await f.reader(page).evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }; });
    await f.attach(info, `landscape-${width}x${height}`, geometry);
    expect.soft(geometry.x).toBeGreaterThanOrEqual(-1); expect.soft(geometry.y).toBeGreaterThanOrEqual(-1);
    expect.soft(geometry.right).toBeLessThanOrEqual(width + 1); expect.soft(geometry.bottom).toBeLessThanOrEqual(height + 1);
    expect.soft(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth + 1);
  }
  await page.keyboard.press('Escape'); await expect(f.headline(page)).toBeFocused();
});

test('@CUX10 primeiro Tab oferece salto ao conteúdo e transfere foco', async ({ page }) => {
  await f.install(page); await f.home(page);
  await page.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: /pular|saltar/i }).first();
  await expect(skip).toBeVisible(); await expect(skip).toBeFocused();
  const href = await skip.getAttribute('href'); expect(href).toMatch(/^#[A-Za-z]/);
  await page.keyboard.press('Enter');
  await expect(page.locator(href)).toBeFocused();
});

test('@CUX12 relacionadas são links internos reais de outros artigos', async ({ page }) => {
  await f.install(page); await f.home(page); await f.openReader(page);
  const links = f.reader(page).getByRole('navigation', { name: 'Notícias relacionadas', exact: true }).getByRole('link');
  expect(await links.count()).toBeGreaterThan(0); expect(await links.count()).toBeLessThanOrEqual(3);
  const hrefs = await links.evaluateAll(nodes => nodes.map(node => node.href));
  expect(new Set(hrefs).size).toBe(hrefs.length);
  for (const link of await links.all()) {
    const url = new URL(await link.getAttribute('href'));
    expect(url.origin).toBe('http://127.0.0.1:8765'); expect(url.searchParams.get('noticia')).not.toBe(f.ARTICLE_URL);
    expect(url.searchParams.get('noticia')).toMatch(/^https:\/\/ge\.globo\.com\//);
  }
  const nextURL = await links.first().getAttribute('href'), nextTitle = await links.first().textContent();
  const nextId = new URL(nextURL).searchParams.get('noticia'); await links.first().click();
  await expect(page).toHaveURL(nextURL);
  await expect(f.reader(page)).toHaveAttribute('data-news-id', nextId);
  await expect(f.reader(page).getByRole('heading', { name: nextTitle, exact: true })).toBeVisible();
  await expect(f.reader(page).getByRole('link', { name: /publicação original/ })).toHaveAttribute('href', nextId);
  await expect(f.reader(page)).toContainText(f.SUMMARY);
});

test('@CUX09 sem JavaScript oferece navegação ou fonte útil', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage(); await page.goto('http://127.0.0.1:8765/', { waitUntil: 'domcontentloaded' });
    const useful = page.locator('noscript a[href]:visible, main a[href^="https://ge.globo.com"]:visible, main a[href*="secao="]:visible');
    expect(await useful.count()).toBeGreaterThan(0); await expect(useful.first()).toBeVisible();
  } finally { await context.close(); }
});

test('@CUX12 páginas HTML próprias têm conteúdo e metadados sem JavaScript', async ({ browser }, info) => {
  const path = require('node:path'), { pathToFileURL } = require('node:url');
  const manifest = await import(pathToFileURL(path.join(process.env.CATIMBA_SOURCE_DIR, 'news-page-index.js')).href);
  const entries = Object.entries(manifest.NEWS_PAGE_PATHS);
  expect(entries.length).toBeGreaterThan(0);
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const results = [];
  try {
    const page = await context.newPage();
    for (const [sourceURL, articlePath] of entries) {
      const response = await page.goto('http://127.0.0.1:8765/' + articlePath, { waitUntil: 'domcontentloaded' });
      expect(response.status()).toBe(200);
      await expect(page.locator('h1')).toBeVisible();
      expect(await page.locator('.summary p').count()).toBeGreaterThanOrEqual(2);
      await expect(page.locator('.source-link')).toHaveAttribute('href', sourceURL);
      // Reading remains independent of JavaScript. Only the optional,
      // consent-controlled measurement module may accompany the static page.
      const scripts = page.locator('script');
      await expect(scripts).toHaveCount(1);
      await expect(scripts).toHaveAttribute('type', 'module');
      await expect(scripts).toHaveAttribute('src', '../../analytics.js?v=20261203-medicao-2');
      expect(await scripts.textContent()).toBe('');
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      expect(canonical).toBe('https://catimbafutebol.com.br/' + articlePath);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical);
      const geometry = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
      expect.soft(geometry.scrollWidth).toBeLessThanOrEqual(geometry.width + 1);
      results.push({ sourceURL, articlePath, canonical, status: response.status(), geometry });
    }
    await f.attach(info, 'standalone-html-no-javascript', { pageCount: results.length, results });
    await info.attach('standalone-html-no-javascript.png', { body: await page.screenshot(), contentType: 'image/png' });
  } finally { await context.close(); }
});

test('@CUX05 fechar e clicar imediatamente em outro artigo preserva o destino', async ({ page }, info) => {
  await f.install(page); await f.home(page); await f.openReader(page);
  await expect(f.reader(page)).toHaveAttribute('data-news-id', f.ARTICLE_URL);
  const destination = await page.evaluate(currentId => {
    const next = [...document.querySelectorAll('.news-room .news-headline')].find(el => el.getAttribute('data-news-id') !== currentId);
    if (!next) throw Error('Fixture requires a different destination article.');
    const wanted = { id: next.getAttribute('data-news-id'), title: next.textContent.trim(), href: next.href };
    // Same turn exercises the pending history transition without waiting for the old popstate.
    document.querySelector('.news-reader-close').click();
    const liveNext = [...document.querySelectorAll('.news-room .news-headline')].find(el => el.getAttribute('data-news-id') === wanted.id);
    liveNext.click(); return wanted;
  }, f.ARTICLE_URL);
  await expect(f.reader(page)).toHaveAttribute('data-news-id', destination.id);
  // Check again after a pending popstate has had time to run, so a transient correct reader cannot pass.
  await page.waitForTimeout(300);
  expect(new URL(page.url()).searchParams.get('noticia')).toBe(destination.id);
  await expect(f.reader(page)).toHaveAttribute('data-news-id', destination.id);
  await expect(f.reader(page).getByRole('heading', { name: destination.title, exact: true })).toBeVisible();
  await f.attach(info, 'immediate-close-navigation', { destination, finalURL: page.url() });
});

test('@CUX04/CUX09 SECTION produção→público remove o editor no mesmo artigo', async ({ page }) => {
  await f.install(page);
  await page.addInitScript(() => { Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { value: undefined, configurable: true }); });
  await f.home(page, '?secao=news&producao=1'); await f.openReader(page);
  await expect(f.reader(page)).toHaveAttribute('role', 'region');
  await f.reader(page).getByRole('button', { name: 'Editar rascunho local', exact: true }).click();
  await expect(f.reader(page).getByRole('textbox', { name: 'Rascunho local do Catimba', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Voltar à leitura pública', exact: true }).click();
  expect(new URL(page.url()).searchParams.has('producao')).toBe(false);
  expect(new URL(page.url()).searchParams.get('noticia')).toBe(f.ARTICLE_URL);
  await expect(f.reader(page)).toHaveAttribute('data-news-id', f.ARTICLE_URL);
  await expect(f.reader(page)).toContainText(f.SUMMARY);
  await expect(f.reader(page).getByRole('button', { name: /Editar|Destacar|Transmitir|Salvar rascunho/ })).toHaveCount(0);
  await expect(f.reader(page).locator('form')).toHaveCount(0);
});
