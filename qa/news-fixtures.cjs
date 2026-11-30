'use strict';
const fs = require('node:fs');
const path = require('node:path');
const TITLE = 'QA Catimba: Flamengo prepara a próxima partida';
const ARTICLE_URL = 'https://ge.globo.com/futebol/times/flamengo/noticia/2026/11/30/qa-catimba.ghtml';
const SUMMARY = 'Resumo próprio de teste: o Catimba apresenta a preparação do clube com contexto e atribuição da fonte.';
function payload({ title = TITLE, ageMs = 0, feedCount = 1 } = {}) {
  const now = Date.now();
  const clubs = JSON.parse(fs.readFileSync(path.join(process.env.CATIMBA_SOURCE_DIR, 'club-catalog-data.json'), 'utf8')).clubs;
  return { version: 1, updatedAt: new Date(now - ageMs).toISOString(), maxItems: 1800,
    items: Array.from({ length: 8 }, (_, i) => ({ id: i ? ARTICLE_URL.replace('qa-catimba.ghtml', `qa-catimba-${i}.ghtml`) : ARTICLE_URL,
      url: i ? ARTICLE_URL.replace('qa-catimba.ghtml', `qa-catimba-${i}.ghtml`) : ARTICLE_URL,
      title: i ? `QA Catimba: notícia esportiva ${i + 1}` : title, sourceId: 'ge',
      publishedAt: new Date(now - i * 60000).toISOString(), topic: 'futebol', region: 'brasil',
      clubIds: ['flamengo'], sourceBrief: 'Chamada sintética para testar interface e atribuição, sem representar reportagem real.', imageUrl: null, author: 'Equipe QA' })),
    clubFeeds: clubs.slice(0, feedCount).map(club => ({ clubId: club.id, available: true })),
    sources: [{ id: 'ge', lastSuccessAt: new Date(now - ageMs).toISOString(), error: null }] };
}
async function install(page, { local = payload(), remote = local, remoteDelayMs = 0, localDelayMs = 0, clearStorage = true } = {}) {
  if (clearStorage) await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  const events = [];
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    const sameOrigin = url.origin === 'http://127.0.0.1:8765';
    if (/\/news-data\.json$/.test(url.pathname)) {
      const value = sameOrigin ? local : remote, delay = sameOrigin ? localDelayMs : remoteDelayMs;
      const record = { source: sameOrigin ? 'local' : 'remote', requestedAt: Date.now(), delayMs: delay, updatedAt: value?.updatedAt };
      events.push(record);
      try {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        if (value === null) await route.abort('failed'); else await route.fulfill({ json: value });
        record.fulfilledAt = Date.now();
      } catch { record.closedBeforeFulfilment = true; }
      return;
    }
    if (/\/news-editorial-data\.json$/.test(url.pathname)) {
      const articles = [...(local?.items || []), ...(remote?.items || [])];
      return route.fulfill({ json: { version: 1, updatedAt: new Date().toISOString(), items: articles.map(item => ({
        url: item.url, checkedAt: 'fixture de QA', paragraphs: [SUMMARY,
          'Este texto é uma fixture de interface e não representa uma notícia real nem depende do feed publicado.'],
        context: 'Teste isolado, sem alteração editorial ou dados reais de leitores.' })) } });
    }
    if (!sameOrigin && ['fetch', 'xhr'].includes(request.resourceType())) return route.abort('blockedbyclient');
    return route.fallback();
  });
  return events;
}
const headline = (page, title = TITLE) => page.locator('.news-room .news-headline').filter({ hasText: title }).first();
const reader = page => page.locator('.news-reader');
async function openReader(page, title = TITLE) {
  const link = headline(page, title);
  // Headlines are available before editorial summaries. Wait only for this reader-opening action, never for first-headline timing.
  if (await link.evaluate(el => el.tagName) === 'A') await require('@playwright/test').expect(link).toHaveAttribute('href', /[?&]noticia=/);
  await link.click();
}
async function home(page, query = '?secao=news') {
  await page.goto(query, { waitUntil: 'domcontentloaded' });
  // The documented baseline can block for the full 12s source deadline; measure that delay instead of hiding it behind a locator timeout.
  await headline(page).waitFor({ state: 'visible', timeout: 20000 });
}
async function attach(info, name, data) { await info.attach(name + '.json', { body: Buffer.from(JSON.stringify(data, null, 2)), contentType: 'application/json' }); }
module.exports = { TITLE, ARTICLE_URL, SUMMARY, payload, install, headline, reader, openReader, home, attach };
