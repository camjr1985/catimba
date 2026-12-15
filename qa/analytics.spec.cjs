'use strict';
// Run only through the isolated CUX runner. All origins and GA scripts are fixtures.
require('./remote-only.cjs')();
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const harness = require('./domain-backup-harness.cjs');
const APEX = 'https://catimbafutebol.com.br/';
const CONSENT = 'catimba:measurement:consent:v1';
const CANARY = 'qa-private-person@example.test';
const sourceFile = name => fs.readFileSync(path.join(process.env.CATIMBA_SOURCE_DIR, name), 'utf8');
const events = page => page.evaluate(() => (globalThis.dataLayer || []).map(row => Array.from(row)).filter(row => row[0] === 'event').map(row => ({ name: row[1], params: row[2] })));
async function eventCount(page, name) { return (await events(page)).filter(row => row.name === name).length; }
async function install(context, { accepted = false } = {}) {
  const input = JSON.parse(sourceFile('news-pages-data.json'));
  const item = input.items[0], stamp = new Date().toISOString();
  const news = { version: 1, updatedAt: stamp, items: [{ id: item.url, url: item.url, title: item.title, sourceId: item.sourceId, sourceName: item.sourceName, publishedAt: stamp, topic: 'futebol', region: 'brasil', clubIds: item.clubIds || [], sourceBrief: 'Texto sintético exclusivo para verificar a medição de leitura.', imageUrl: null }], sources: [{ id: item.sourceId, lastSuccessAt: stamp, error: null }] };
  const editorial = { version: 1, updatedAt: stamp, items: [{ url: item.url, checkedAt: 'QA isolado', paragraphs: ['Texto sintético exclusivo para verificar a medição de leitura.'] }] };
  const transport = await harness.installVirtualOrigins(context, { fixtures: { '/news-data.json': news, '/news-editorial-data.json': editorial } });
  const tags = [];
  await context.route(/\/analytics-config\.js(?:\?|$)/, route => route.fulfill({ contentType: 'text/javascript', body: sourceFile('analytics-config.js').replace(/measurementId\s*:\s*['"][^'"]*['"]/, "measurementId:'G-CATIMBA123'").replace(/flushMs\s*:\s*15000/, 'flushMs:1000') }));
  await context.route('https://www.googletagmanager.com/**', route => { tags.push(route.request().url()); return route.fulfill({ contentType: 'text/javascript', body: '/* Isolated GA loader stub: no Google transport. */' }); });
  if (accepted) await context.addInitScript(key => localStorage.setItem(key, 'accepted'), CONSENT);
  return { item, tags, transport };
}
async function routeTo(page, patch) {
  await page.evaluate(async patch => { const route = await import(new URL('news-routing.js?v=20261201-navegacao-1', document.baseURI).href); route.navigateNews(patch); }, patch);
}
async function screenshot(page, info, label) {
  const folder = path.join(process.env.CUX_ARTIFACTS_DIR, 'visuals');
  fs.mkdirSync(folder, { recursive: true });
  await page.screenshot({ path: path.join(folder, `${info.project.name}-analytics-${label}.png`) });
}

test('@medição consentimento controla carregamento, URLs limpas e páginas virtuais sem duplicação', async ({ context, page }, info) => {
  const fixture = await install(context);
  await page.goto(APEX + '?busca=' + encodeURIComponent(CANARY) + '&token=private-qa-token&utm_source=whatsapp&utm_medium=social&utm_campaign=catimba#private-qa-fragment');
  const panel = page.locator('.catimba-measurement-panel');
  await expect(panel).toBeVisible();
  expect(fixture.tags).toHaveLength(0);
  expect(await events(page)).toEqual([]);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const bounds = await panel.boundingBox();
    expect(bounds).toBeTruthy(); expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
    await expect(page.locator('[data-measurement-accept]')).toBeVisible();
    await expect(page.locator('[data-measurement-reject]')).toBeVisible();
    await screenshot(page, info, 'consent-' + width);
  }
  await page.locator('[data-measurement-reject]').click();
  await expect(panel).toBeHidden();
  expect(fixture.tags).toHaveLength(0);
  expect(await events(page)).toEqual([]);
  await page.locator('[data-measurement-preferences]').click();
  await page.locator('[data-measurement-accept]').click();
  await expect.poll(() => eventCount(page, 'page_view')).toBe(1);
  expect(fixture.tags).toHaveLength(1);
  expect(await page.evaluate(() => globalThis.dataLayer.every(row => Object.prototype.toString.call(row) === '[object Arguments]'))).toBe(true);
  await routeTo(page, { query: CANARY });
  await routeTo(page, { query: '', clubId: 'flamengo' });
  expect(await eventCount(page, 'page_view')).toBe(1);
  await routeTo(page, { section: 'picks' });
  await expect.poll(() => eventCount(page, 'page_view')).toBe(2);
  await routeTo(page, { section: 'news' });
  await expect.poll(() => eventCount(page, 'page_view')).toBe(3);
  const data = await events(page), serialized = JSON.stringify(data);
  expect(serialized).not.toContain(CANARY); expect(serialized).not.toContain('private-qa-token'); expect(serialized).not.toContain('private-qa-fragment');
  for (const event of data) {
    const url = new URL(event.params.page_location);
    expect([...url.searchParams.keys()].every(key => key === 'secao')).toBe(true);
    expect(url.hash).toBe('');
  }
  await info.attach('analytics-virtual-pages.json', { body: Buffer.from(JSON.stringify({ tags: fixture.tags, events: data, blocked: fixture.transport.blocked }, null, 2)), contentType: 'application/json' });
});

test('@medição leitor antigo não substitui a rota de uma notícia indisponível', async ({context,page})=>{
  const fixture=await install(context,{accepted:true});
  // The regional fixture is intentionally opened in its club coverage, where it
  // remains eligible even when the general homepage prioritizes other clubs.
  expect(fixture.item.clubIds?.[0]).toBeTruthy();
  await page.goto(APEX+'?clube='+encodeURIComponent(fixture.item.clubIds[0]));
  await expect(page.locator('.news-room .news-headline').first()).toBeVisible();
  await expect(page.locator('.news-room .news-headline').first()).toHaveText(fixture.item.title);
  await expect.poll(()=>eventCount(page,'page_view')).toBe(1);
  await routeTo(page,{section:'news',article:fixture.item.url});
  await expect(page.locator('.news-reader--page')).toBeVisible();
  await expect.poll(()=>eventCount(page,'article_view')).toBe(1);
  const original=(await events(page)).filter(row=>row.name==='page_view').at(-1).params.page_location;
  await routeTo(page,{article:'https://ge.globo.com/qa/noticia/2026/12/03/indisponivel.ghtml'});
  await expect.poll(()=>eventCount(page,'page_view')).toBe(3);
  const rows=await events(page);
  expect(rows.filter(row=>row.name==='page_view').at(-1).params.page_location).not.toBe(original);
  expect(rows.filter(row=>row.name==='article_view')).toHaveLength(1);
});

test('@medição artigo direto recebe leitura ativa; crônica em construção não vira artigo', async ({ context, page }, info) => {
  const fixture = await install(context, { accepted: true });
  const articlePath = `noticias/${crypto.createHash('sha256').update(fixture.item.url).digest('hex').slice(0,16)}/`;
  await page.goto(new URL(articlePath, APEX).href);
  await expect.poll(() => eventCount(page, 'page_view')).toBe(1);
  await expect.poll(() => eventCount(page, 'article_view')).toBe(1);
  await expect.poll(() => eventCount(page, 'article_read_time'), { timeout: 8000 }).toBeGreaterThan(0);
  const readings = (await events(page)).filter(row => row.name === 'article_read_time');
  expect(readings.every(row => row.params.active_time_seconds > 0)).toBe(true);
  expect((await events(page)).find(row => row.name === 'article_view').params.article_id).toMatch(/^[a-f0-9]{16}$/);
  await screenshot(page, info, 'direct-article');
  await page.goto(APEX + 'cronica-carlinhos.html');
  await expect.poll(() => eventCount(page, 'page_view')).toBe(1);
  expect(await eventCount(page, 'article_view')).toBe(0);
  await page.locator('a[href="https://www.youtube.com/@resenhaesportesmais"]').click();
  await expect.poll(() => eventCount(page, 'resenha_click')).toBe(1);
  const clicks = (await events(page)).filter(row => row.name === 'resenha_click');
  expect(clicks[0].params.outbound_destination).toBe('resenha_youtube');
  expect(JSON.stringify(clicks)).not.toContain('youtube.com');
});

for (const [pathname, title] of [['noticias/', 'Catimba · Arquivo de resumos'], ['mercado-da-bola.html', 'Catimba · Mercado da Bola']]) {
  test(`@medição ${pathname} mantém consentimento e identidade própria de página`, async ({ context, page }, info) => {
    const fixture = await install(context);
    await page.goto(APEX + pathname + '?utm_source=youtube&utm_medium=social&utm_campaign=resenha-shorts&utm_content=short-x7oOZf-PN-g&busca=' + encodeURIComponent(CANARY));
    await expect(page.locator('.catimba-measurement-panel')).toBeVisible();
    expect(fixture.tags).toHaveLength(0);
    expect(await events(page)).toEqual([]);
    await page.locator('[data-measurement-accept]').click();
    await expect.poll(() => eventCount(page, 'page_view')).toBe(1);
    const row = (await events(page)).find(row => row.name === 'page_view');
    expect(row.params.page_location).toBe(APEX + pathname);
    expect(row.params.page_title).toBe(title);
    expect(await eventCount(page, 'article_view')).toBe(0);
    expect(JSON.stringify(await events(page))).not.toContain(CANARY);
    expect(await page.evaluate(() => Array.from(globalThis.dataLayer.find(row => row[0] === 'config'))[2].campaign_content)).toBe('short-x7oOZf-PN-g');
    await screenshot(page, info, pathname.startsWith('noticias') ? 'archive' : 'market');
  });
}

for (const query of ['medicao=equipe', 'producao=1', 'transmissao=1', 'cena=noticias', 'preview=1']) {
  test(`@medição exclusão ${query} não carrega GA mesmo com consentimento`, async ({ context, page }) => {
    const fixture = await install(context, { accepted: true });
    await page.goto(APEX + '?' + query);
    // Import resolves only after the actual optional bootstrap has executed.
    await page.evaluate(() => import(new URL('analytics.js?v=s1512', document.baseURI).href));
    expect(fixture.tags).toHaveLength(0);
    expect(await events(page)).toEqual([]);
  });
}
