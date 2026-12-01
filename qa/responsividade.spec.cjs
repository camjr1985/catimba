const { test, expect } = require('@playwright/test');
const matrix = require('./matriz.json');
const TITLE = 'QA Catimba: Flamengo prepara a próxima partida';
const LONG_TITLE = 'TítuloExtremo'.repeat(20);
const ARTICLE_URL = 'https://ge.globo.com/futebol/times/flamengo/noticia/2026/11/30/qa-catimba.ghtml';

// Relógio relativo evita expirar na janela de sete dias. Conteúdo e ordem são fixos.
async function fixtures(page) {
  const now = Date.now();
  const items = Array.from({ length: 8 }, (_, i) => ({
    id: i ? `${ARTICLE_URL}?fixture=${i}` : ARTICLE_URL,
    url: i ? ARTICLE_URL.replace('qa-catimba.ghtml', `qa-catimba-${i}.ghtml`) : ARTICLE_URL,
    title: i === 0 ? TITLE : i === 1 ? LONG_TITLE : `QA Catimba: notícia esportiva ${i + 1}`,
    sourceId: 'ge', publishedAt: new Date(now - i * 60000).toISOString(),
    topic: 'futebol', region: 'brasil', clubIds: ['flamengo'],
    sourceBrief: 'Chamada curta e estável para validar leitura, busca, navegação e adaptação da interface a telas diferentes.',
    imageUrl: null, author: 'Equipe QA',
  }));
  const payload = { version: 1, updatedAt: new Date(now).toISOString(), maxItems: 1800,
    items, clubFeeds: [{ clubId: 'flamengo', available: true }],
    sources: [{ id: 'ge', lastSuccessAt: new Date(now).toISOString(), error: null }] };
  const editorial = { version: 1, updatedAt: payload.updatedAt, items: items.map(item => ({
    url: item.url, checkedAt: 'fixture de QA', paragraphs: [
      'Resumo próprio de teste: o Catimba apresenta a preparação do clube com contexto e atribuição da fonte.',
      'Este texto é uma fixture de interface e não representa uma notícia real nem depende do feed publicado.',
    ], context: 'Validar a experiência de leitura em diferentes motores e dimensões.' })) };
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.route(/\/news-data\.json(?:\?.*)?$/, route => route.fulfill({ json: payload }));
  await page.route(/\/news-editorial-data\.json(?:\?.*)?$/, route => route.fulfill({ json: editorial }));
  // Outras consultas externas não pertencem a esta suíte de notícias.
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (/\/news(?:-editorial)?-data\.json$/.test(url.pathname)) return route.fallback();
    const sameOrigin = url.origin === new URL(process.env.CATIMBA_BASE_URL || 'http://127.0.0.1:8765/').origin;
    if (!sameOrigin && ['fetch', 'xhr'].includes(request.resourceType())) return route.abort('blockedbyclient');
    return route.fallback();
  });
}

const headline = (page, title = TITLE) => page.locator('.news-room .news-headline').filter({ hasText: title }).first();
async function openReader(page, title = TITLE) {
  const link = headline(page, title);
  if (await link.evaluate(el => el.tagName) === 'A') await expect(link).toHaveAttribute('href', /[?&]noticia=/);
  await link.click();
}
async function home(page, query = '?secao=news') {
  await page.goto(query, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('body')).toHaveAttribute('data-site-section', 'news');
  await expect(headline(page)).toBeVisible();
}

async function geometry(page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return { width, scrollWidth: document.documentElement.scrollWidth,
      footerOffenders: [...document.querySelectorAll('footer *')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > width + 1 || r.left < -1); }).map(el => ({ tag: el.tagName, class: el.className, text: el.textContent.slice(0, 60), right: el.getBoundingClientRect().right })),
      offenders: [...document.querySelectorAll('main *, dialog *')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width && getComputedStyle(el).visibility !== 'hidden' && (r.right > width + 1 || r.left < -1);
      }).slice(0, 12).map(el => ({ tag: el.tagName, class: el.className, text: el.textContent.slice(0, 90) })) };
  });
}

async function evidence(page, info, name, value, failed) {
  await info.attach(`${name}.json`, { body: Buffer.from(JSON.stringify(value, null, 2)), contentType: 'application/json' });
  if (failed) await info.attach(`${name}.png`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
}

test.beforeEach(async ({ page, browser }, info) => {
  await fixtures(page);
  await info.attach('environment.json', { body: Buffer.from(JSON.stringify({ browser: info.project.name,
    browserVersion: browser.version(), viewport: page.viewportSize(), scenario: info.title,
    sourceRef: process.env.CUX_SOURCE_REF, platform: process.platform })), contentType: 'application/json' });
});

test('@aceite-futuro reflow na matriz de larguras — falha conhecida em 240px na versão auditada', async ({ page }, info) => {
  await home(page);
  for (const width of [...matrix.larguras_css_px, ...(matrix.larguras_essenciais_css_px || [])]) {
    await page.setViewportSize({ width, height: 900 });
    const result = await geometry(page), failed = result.scrollWidth > result.width + 1;
    await evidence(page, info, `overflow-${width}`, result, failed);
    expect.soft(result.scrollWidth, `documento em ${width}px; ${JSON.stringify(result.offenders)}; rodapé: ${JSON.stringify(result.footerOffenders)}`).toBeLessThanOrEqual(result.width + 1);
    await expect.soft(headline(page), `chamada em ${width}px`).toBeVisible();
  }
});

test('@regressao leitor cabe e Escape restaura foco no fluxo simples', async ({ page }, info) => {
  await home(page);
  for (const [width, height] of matrix.leitor_viewports) {
    await page.setViewportSize({ width, height });
    const opener = headline(page);
    await opener.focus(); await openReader(page);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Resumo próprio de teste');
    const result = await dialog.evaluate(el => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: innerWidth,
        height: innerHeight, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
    });
    const failed = result.x < -1 || result.y < -1 || result.right > width + 1 || result.bottom > height + 1 || result.scrollWidth > result.clientWidth + 1;
    await evidence(page, info, `leitor-${width}x${height}`, result, failed);
    expect.soft(failed, JSON.stringify(result)).toBe(false);
    if (width === 390 && height === 844) {
      const fs = require('node:fs'), path = require('node:path'), dir = path.join(process.env.CUX_ARTIFACTS_DIR, 'visuals');
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, info.project.name + '-reader-390x844.png') });
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0); await expect.soft(opener).toBeFocused();
  }
});

test('@aceite-futuro foco após destacar — falha conhecida: retorna para BODY', async ({ page }, info) => {
  // Public readers have no editorial controls; exercise the same highlight/focus behavior in production mode.
  await home(page, '?secao=news&producao=1');
  await openReader(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Destacar notícia', exact: true }).click();
  await page.keyboard.press('Escape');
  const active = await page.evaluate(() => ({ tag: document.activeElement.tagName, text: document.activeElement.textContent.trim() }));
  await evidence(page, info, 'foco-apos-destacar', active, active.tag === 'BODY');
  expect(active.tag).not.toBe('BODY');
  expect(active.text).toBe(TITLE);
});

test('@aceite-futuro notícia cedo e URL recarregável — falhas conhecidas', async ({ page }, info) => {
  await home(page);
  for (const [width, height] of matrix.entrada_viewports) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, 0));
    const result = await page.locator('.news-room .news-headline').first().evaluate(el => {
      const rect = el.getBoundingClientRect();
      return { headlineY: rect.top, headlineBottom: rect.bottom, viewportHeight: innerHeight };
    });
    const failed = result.headlineY < 0 || result.headlineBottom > height;
    await evidence(page, info, `primeira-manchete-${width}x${height}`, result, failed);
    expect.soft(result.headlineY, `título começa dentro da primeira viewport ${width}x${height}`).toBeGreaterThanOrEqual(0);
    expect.soft(result.headlineBottom, `título completo dentro da primeira viewport ${width}x${height}`).toBeLessThanOrEqual(height);
  }
  const before = page.url();
  await openReader(page);
  const articleUrl = page.url();
  expect.soft(articleUrl, 'abrir uma notícia precisa gerar endereço interno próprio').not.toBe(before);
  if (articleUrl === before) {
    await evidence(page, info, 'url-ausente', { before, articleUrl, reload: 'não executado: falta rota de notícia' }, false);
    return;
  }
  // Página nova tem storage limpo: prova que a URL transporta o estado.
  const other = await page.context().newPage();
  await fixtures(other); await other.goto(articleUrl, { waitUntil: 'domcontentloaded' });
  await expect(other.locator('.news-reader').getByRole('heading', { name: TITLE, exact: true })).toBeVisible();
  await other.reload({ waitUntil: 'domcontentloaded' });
  await expect(other.locator('.news-reader').getByRole('heading', { name: TITLE, exact: true })).toBeVisible();
  await other.close();
});

test('@aceite-futuro feed e leitura funcionam sem AbortSignal.timeout', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(AbortSignal, 'timeout', { value: undefined, configurable: true }); });
  await home(page);
  await openReader(page);
  await expect(page.getByRole('dialog')).toContainText('Resumo próprio de teste');
});

test('@aceite-futuro título extremo não alarga o leitor', async ({ page }, info) => {
  await home(page);
  await openReader(page, LONG_TITLE);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Resumo próprio de teste');
  const result = await dialog.evaluate(el => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
  await evidence(page, info, 'titulo-extremo', result, result.scrollWidth > result.clientWidth + 1);
  expect(result.scrollWidth).toBeLessThanOrEqual(result.clientWidth + 1);
});

test('@regressao buscar, zerar resultados e carregar mais com dados fixos', async ({ page }) => {
  await home(page);
  const cards = page.locator('.news-room .news-card');
  const uniqueTitles = async () => new Set(await cards.locator('.news-headline').allTextContents()).size;
  const search = page.locator('.news-toolbar input[aria-label="Buscar notícia"]');
  const more = page.getByRole('button', { name: 'Ver mais notícias', exact: true });
  await expect.poll(uniqueTitles).toBe(6);
  await more.click();
  await expect.poll(uniqueTitles).toBe(8);
  await expect(more).toBeHidden();
  await search.fill('prepara a próxima partida');
  await expect.poll(uniqueTitles).toBe(1);
  await expect(headline(page)).toBeVisible();
  await search.fill('consulta-qa-sem-correspondencia');
  await expect.poll(uniqueTitles).toBe(0);
  await expect(page.locator('.news-grid .empty')).toContainText('Nenhuma notícia encontrada');
  await search.fill('');
  await expect.poll(uniqueTitles).toBe(6);
  await expect(more).toBeVisible();
});
