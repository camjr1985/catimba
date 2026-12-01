'use strict';
// Executed only by the isolated Linux runner selected in playwright.config.cjs.
// All story/standings data below are explicit UI fixtures, never real reporting.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs'), path = require('node:path');
const f = require('./news-fixtures.cjs');
const ORIGIN = 'http://127.0.0.1:8765';
const catalog = () => JSON.parse(fs.readFileSync(path.join(process.env.CATIMBA_SOURCE_DIR, 'club-catalog-data.json'), 'utf8')).clubs;
function fixtureData() {
  const clubs = catalog().filter(club => (club.memberships || []).some(row => row.competition === 'brasileirao' && String(row.season || club.season) === '2026'));
  const first = ['flamengo', 'palmeiras', 'cruzeiro', 'fluminense', 'athletico-pr', 'bahia', 'santos', 'atletico-mg'];
  const ordered = [...clubs].sort((a, b) => {
    const ai = first.includes(a.id) ? first.indexOf(a.id) : 100;
    const bi = first.includes(b.id) ? first.indexOf(b.id) : 100;
    return ai - bi || a.name.localeCompare(b.name, 'pt-BR');
  });
  if (ordered.length !== 20) throw new Error('The standings fixture needs the reviewed twenty-club Serie A catalogue');
  const entries = ordered.map((club, index) => {
    const points = index ? 74 - (index - 1) * 2 : 81, wins = Math.floor(points / 3), ties = points % 3;
    const stats = { rank: index + 1, points, gamesPlayed: 37, wins, ties, losses: 37 - wins - ties,
      pointsFor: 60 - index, pointsAgainst: 20 + index, pointDifferential: 40 - index * 2 };
    return { team: { id: String(club.espnId || 90000 + index), displayName: club.name, uf: club.uf },
      stats: Object.entries(stats).map(([name, value]) => ({ name, value, displayValue: String(value) })) };
  });
  const now = Date.now(), story = (key, title, pathname, clubIds, region = 'brasil') => ({
    id: key, title, url: 'https://ge.globo.com/' + pathname + '/noticia/2026/11/30/' + key + '.ghtml',
    sourceId: 'ge', sourceName: 'ge', publishedAt: new Date(now - 1000).toISOString(), topic: 'futebol', region,
    clubIds, sourceBrief: 'Chamada sintética para verificar precisão do filtro e leitura interna. Não representa notícia real.', imageUrl: null, author: 'Fixture de QA',
  });
  const items = [
    story('qa-flamengo', 'QA Flamengo prepara a próxima partida', 'futebol/times/flamengo', ['flamengo']),
    story('qa-santos', 'QA Santos define sua preparação', 'sp/santos-e-regiao/futebol/times/santos', ['santos']),
    story('qa-vasco', 'QA Vasco da Gama apresenta preparação', 'futebol/times/vasco', ['vasco']),
    story('qa-geral', 'QA Classificação do segundo turno do futebol brasileiro', 'futebol/brasileirao-serie-a', ordered.map(club => club.id)),
    story('qa-ex-clube', 'QA João Gomes, ex-Flamengo, marca no futebol inglês', 'futebol/futebol-internacional', ['flamengo'], 'mundo'),
    story('qa-confronto', 'QA Flamengo e Santos se enfrentam pelo campeonato', 'futebol/brasileirao-serie-a', ['flamengo', 'santos']),
    story('qa-juventus', 'QA: Juventus prepara sua próxima partida', 'futebol/futebol-internacional', ['world-espn-111'], 'mundo'),
    story('qa-real-madrid', 'QA: Real Madrid apresenta sua preparação', 'futebol/futebol-internacional', ['world-espn-86'], 'mundo'),
    story('qa-barcelona', 'QA: Barcelona define sua preparação', 'futebol/futebol-internacional', ['world-espn-83'], 'mundo'),
  ];
  return { clubs: ordered, entries, items, standings: { slug: 'bra.1', name: 'Brazilian Serie A', season: { year: 2026 },
    children: [{ name: 'Tabela sintética de QA', standings: { season: 2026, entries } }] },
    news: { version: 1, updatedAt: new Date(now).toISOString(), maxItems: 1800, items,
      clubFeeds: ordered.map(club => ({ clubId: club.id, available: true })), sources: [{ id: 'ge', lastSuccessAt: new Date(now).toISOString(), error: null }] } };
}
async function install(page) {
  const data = fixtureData(), pageErrors = [], requests = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('catimba:qa:sentinel', 'untouched'); });
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), sameOrigin = url.origin === ORIGIN;
    if (url.pathname.endsWith('/news-data.json')) return route.fulfill({ json: data.news });
    if (url.pathname.endsWith('/news-editorial-data.json')) return route.fulfill({ json: {
      version: 1, updatedAt: new Date().toISOString(), items: data.items.map(item => ({ url: item.url, checkedAt: 'fixture de interface',
        paragraphs: ['Síntese própria da fixture para exercitar a leitura dentro do Catimba.',
          'Este conteúdo serve exclusivamente ao teste e não descreve fatos ou resultados de uma partida real.'] })) } });
    if (/\.espn\.com$/.test(url.hostname) && url.pathname.endsWith('/standings')) {
      requests.push({ kind: 'standings', url: url.href }); return route.fulfill({ json: data.standings });
    }
    if (!sameOrigin && ['fetch', 'xhr'].includes(request.resourceType())) {
      requests.push({ kind: 'other-api', url: url.href });
      if (url.pathname.endsWith('/scoreboard')) {
        const slug = url.pathname.match(/\/soccer\/([^/]+)\//)?.[1];
        return route.fulfill({ json: { leagues: [{ slug }], events: [] } });
      }
      return route.fulfill({ status: 503, json: { fixture: 'unavailable; external service is outside this UI test' } });
    }
    if (!sameOrigin && request.resourceType() === 'image') return route.fulfill({ contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" rx="4" fill="#ddd"/><path d="M10 10h20v20H10z" fill="#888"/></svg>' });
    if (!sameOrigin) return route.abort('blockedbyclient');
    return route.fallback();
  });
  return { ...data, pageErrors, requests };
}
async function evidence(page, info, label, data = {}) {
  const directory = path.join(process.env.CUX_ARTIFACTS_DIR, 'visuals'); fs.mkdirSync(directory, { recursive: true });
  await page.screenshot({ path: path.join(directory, `${info.project.name}-quality-${label}.png`), fullPage: !label.startsWith('reader') });
  await f.attach(info, 'quality-' + label, { sourceRef: process.env.CUX_SOURCE_REF, viewport: page.viewportSize(), ...data });
}
async function noDocumentOverflow(page) {
  const dimensions = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client + 1); return dimensions;
}
async function tables(page) {
  await page.goto('?secao=tables', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('body')).toHaveAttribute('data-site-section', 'tables');
  const table = page.locator('#standings table.standings-table').filter({ has: page.locator('tbody tr[data-team-id]') }).first();
  await expect(table.locator('tbody tr')).toHaveCount(20, { timeout: 20000 }); return table;
}
test.beforeEach(async ({ browser }, info) => {
  await f.attach(info, 'quality-environment', { browser: info.project.name, version: browser.version(), platform: process.platform,
    sourceRef: process.env.CUX_SOURCE_REF, media: 'Remote images replaced with fixed SVG placeholders; actual media appearance/availability is not certified.' });
});

test('@qualidade tabela de vinte clubes é compacta, sem cartões pretos e com rolagem somente local', async ({ page }, info) => {
  const data = await install(page); const table = await tables(page);
  await expect(page.locator('.central-navigation-disclosure')).not.toHaveAttribute('open', '');
  await expect(page.locator('.standings-options')).not.toHaveAttribute('open', '');
  const entry = await table.locator('thead').evaluate(el => el.getBoundingClientRect().top);
  expect(entry, 'A classificação deve aparecer sem percorrer um painel extenso de atalhos').toBeLessThan(900);
  for (const [width, height] of [[240, 900], [320, 568], [390, 844], [768, 900], [1280, 900]]) {
    await page.setViewportSize({ width, height });
    await table.scrollIntoViewIfNeeded();
    const state = await table.evaluate(el => {
      const wrapper = el.closest('.standings-scroll'), s = getComputedStyle(el);
      return { tableFont: parseFloat(s.fontSize), wrapper: wrapper && { client: wrapper.clientWidth, scroll: wrapper.scrollWidth, overflow: getComputedStyle(wrapper).overflowX },
        rows: [...el.querySelectorAll('tbody tr')].map(row => { const button = row.querySelector('.team-news-link'), cs = button && getComputedStyle(button), r = row.getBoundingClientRect();
          const hint = button?.querySelector(':scope > small');
          return { height: r.height, text: row.textContent, button: cs && { background: cs.backgroundColor, fontSize: parseFloat(cs.fontSize), minHeight: parseFloat(cs.minHeight),
            hintHidden: !hint || getComputedStyle(hint).display === 'none' }, points: row.querySelector('.standings-points')?.textContent?.trim() }; }) };
    });
    expect(state.rows).toHaveLength(20); expect(state.tableFont).toBeGreaterThanOrEqual(14);
    expect(state.wrapper).not.toBeNull(); expect(state.wrapper.overflow).toMatch(/auto|scroll/);
    for (const row of state.rows) {
      expect.soft(row.height, row.text).toBeLessThanOrEqual(72);
      expect.soft(row.text).not.toContain('Copa do Brasil 2027');
      expect.soft(row.text).not.toContain('Projeção pela posição atual');
      if (row.button) { expect.soft(row.button.background).toMatch(/^(?:transparent|rgba\(0, 0, 0, 0\))$/); expect.soft(row.button.hintHidden).toBe(true); expect.soft(row.button.minHeight).toBeGreaterThanOrEqual(44); }
    }
    expect(state.rows[0].points).toBe('81');
    if (width < 700) expect(state.wrapper.scroll).toBeGreaterThan(state.wrapper.client);
    await noDocumentOverflow(page); await evidence(page, info, `table-${width}x${height}`, state);
  }
  expect(data.pageErrors).toEqual([]);
});

test('@qualidade detalhes da classificação abrem fora da tabela e devolvem foco sem alterar clube ou valores', async ({ page }, info) => {
  const data = await install(page); await page.setViewportSize({ width: 1280, height: 900 }); const table = await tables(page);
  // Compare stable identity and statistics. A logo may finish loading and hide its
  // fallback monogram while the detail panel is open; that is not a data change.
  const snapshot = () => table.locator('tbody tr').evaluateAll(rows => rows.map(row => ({
    id: row.dataset.teamId, name: row.dataset.teamName,
    values: [...row.querySelectorAll('td')].map(cell => cell.textContent.trim()),
  })));
  const opener = table.locator('.standing-details-button').first(), before = await snapshot(), url = page.url();
  await opener.click(); const panel = page.locator('#standings .standing-details-panel').filter({ has: page.getByRole('button', { name: 'Voltar à tabela', exact: true }) });
  await expect(panel).toBeVisible(); await expect(panel).toBeFocused(); await expect(opener).toHaveAttribute('aria-expanded', 'true');
  expect(await panel.evaluate(el => el.closest('.standings-scroll') === null)).toBe(true);
  await expect(panel).toContainText('Flamengo'); await evidence(page, info, 'table-detail', { url, text: await panel.innerText() });
  await panel.getByRole('button', { name: 'Voltar à tabela', exact: true }).click();
  await expect(panel).toBeHidden(); await expect(opener).toBeFocused(); await expect(opener).toHaveAttribute('aria-expanded', 'false');
  expect(await snapshot()).toEqual(before); expect(page.url()).toBe(url); expect(data.pageErrors).toEqual([]);
});

test('@qualidade Flamengo, Santos e Vasco excluem chamada geral e menção ex-clube e preservam confronto pertinente', async ({ page }, info) => {
  const data = await install(page); await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('?secao=news', { waitUntil: 'domcontentloaded' });
  const expected = { flamengo: ['qa-flamengo', 'qa-confronto'], santos: ['qa-santos', 'qa-confronto'], vasco: ['qa-vasco'] };
  for (const [id, keys] of Object.entries(expected)) {
    const club = data.clubs.find(row => row.id === id);
    await page.locator('.news-club-shortcuts-links').getByRole('link', { name: `Notícias do ${club.name}`, exact: true }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('clube')).toBe(id);
    const cards = page.locator('.news-room article.news-card'); await expect(cards).toHaveCount(keys.length);
    const urls = await cards.evaluateAll(nodes => nodes.map(node => node.dataset.newsId).sort());
    expect(urls).toEqual(data.items.filter(item => keys.includes(item.id)).map(item => item.url).sort());
    const text = (await cards.allTextContents()).join(' '); expect(text).not.toContain('Classificação do segundo turno'); expect(text).not.toContain('ex-Flamengo');
    await noDocumentOverflow(page); await evidence(page, info, 'club-only-' + id, { ids: urls, club: id });
  }
  await page.locator('.news-coverage').getByRole('link', { name: 'Destaques', exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.has('clube')).toBe(false);
  await expect(page.locator('.news-room article.news-card').filter({ hasText: 'Classificação do segundo turno' })).toBeVisible();
  expect(data.pageErrors).toEqual([]);
});

test('@qualidade seis áreas e leitura mantêm superfície utilizável, ocultação correta e links das crônicas', async ({ page }, info) => {
  const data = await install(page);
  for (const section of ['news', 'tables', 'picks', 'tv', 'players', 'pitches']) {
    await page.setViewportSize({ width: 390, height: 844 }); await page.goto(`?secao=${section}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toHaveAttribute('data-site-section', section, { timeout: 20000 });
    if (section !== 'news') await expect(page.locator('#central-navigation .central-navigation')).toHaveCount(1, { timeout: 20000 });
    if (section === 'tables') await expect(page.locator('#standings .standings-table tbody tr')).toHaveCount(20, { timeout: 20000 });
    const visibility = await page.locator('[data-site-sections]').evaluateAll((nodes, selected) => nodes.map(node => ({ expected: !node.dataset.siteSections.split(' ').includes(selected), hidden: node.hidden })), section);
    expect(visibility.every(node => node.hidden === node.expected)).toBe(true);
    await noDocumentOverflow(page); await evidence(page, info, 'area-' + section + '-390');
    if (['news', 'tables', 'picks', 'tv'].includes(section)) {
      await page.setViewportSize({ width: 1280, height: 900 }); await noDocumentOverflow(page); await evidence(page, info, 'area-' + section + '-1280');
    }
  }
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('?secao=news', { waitUntil: 'domcontentloaded' });
  await page.locator('.news-room .news-read').first().click(); const reader = page.locator('.news-reader--page'); await expect(reader).toBeVisible();
  const reading = await reader.evaluate(el => { const r = el.getBoundingClientRect(), body = el.querySelector('.news-reader-body'), source = el.querySelector('.news-reader-attribution'); return { x: r.x, y: r.y, width: r.width, height: r.height, viewport: { width: innerWidth, height: innerHeight }, font: parseFloat(getComputedStyle(body).fontSize), attributionAfterBody: !!(body.compareDocumentPosition(source) & Node.DOCUMENT_POSITION_FOLLOWING) }; });
  expect(reading.x).toBeGreaterThanOrEqual(-1); expect(reading.width).toBeGreaterThanOrEqual(reading.viewport.width - 2); expect(reading.height).toBeLessThanOrEqual(reading.viewport.height + 1); expect(reading.font).toBeGreaterThanOrEqual(18); expect(reading.attributionAfterBody).toBe(true);
  await evidence(page, info, 'reader-390', reading); await reader.getByRole('button', { name: 'Voltar às notícias', exact: true }).click(); await expect(reader).toHaveCount(0);
  for (const name of ['carlinhos', 'tiba']) {
    await page.goto(`cronica-${name}.html`, { waitUntil: 'domcontentloaded' }); await expect(page.locator('main')).toContainText(/construção/i); await noDocumentOverflow(page); await evidence(page, info, 'chronicle-' + name);
  }
  expect(data.pageErrors).toEqual([]);
});

test('@qualidade busca Brasil e Mundo distingue Juventus e permite clubes europeus com identidade e notícias corretas', async ({ page }, info) => {
  const data = await install(page); await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('?secao=news', { waitUntil: 'domcontentloaded' });
  const panel = page.locator('#club-selection');
  const open = async () => {
    if (!(await panel.evaluate(el => el.open))) await panel.locator(':scope > summary').click();
    await expect(panel.getByRole('searchbox', { name: 'Buscar clube', exact: true })).toBeVisible();
  };
  await open();
  const search = panel.getByRole('searchbox', { name: 'Buscar clube', exact: true });
  const worldTab = panel.locator('.club-finder__tabs [data-finder-scope="mundo"]');
  const tiles = panel.locator('.news-club-button');
  await expect(panel.locator('[data-finder-scope="serie-a"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(tiles).toHaveCount(20);
  await search.fill('Juventus'); await expect(tiles).toHaveCount(3);
  const initialIds = await tiles.locator('[data-club-logo]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-club-logo')).sort());
  expect(initialIds).toEqual(['ge-2588', 'ge-301', 'world-espn-111']);
  await evidence(page, info, 'juventus-brasil-and-world', { ids: initialIds });
  await worldTab.click(); await expect(worldTab).toHaveAttribute('aria-pressed', 'true');
  await expect(search).toHaveValue(''); await expect(tiles).toHaveCount(20);
  await search.fill('Juventus Itália'); await expect(tiles).toHaveCount(1);
  await expect(tiles.locator('[data-club-logo="world-espn-111"]')).toHaveCount(1);
  await expect(tiles.locator('img')).toHaveAttribute('src', /^https:\/\/a\.espncdn\.com\/i\/teamlogos\/soccer\/500\/111\.png(?:\?.*)?$/);
  await panel.getByRole('button', { name: 'Notícias do Juventus', exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('clube')).toBe('world-espn-111');
  expect(new URL(page.url()).searchParams.get('regiao')).toBe('mundo');
  const cards = page.locator('.news-room article.news-card'); await expect(cards).toHaveCount(1);
  expect(await cards.getAttribute('data-news-id')).toBe(data.items.find(item => item.id === 'qa-juventus').url);
  await evidence(page, info, 'juventus-world-only', { url: page.url(), title: await cards.innerText(), remoteLogo: 'src metadata verified; rendered image is an SVG test placeholder' });
  for (const [query, name, id, key] of [
    ['Real Madrid', 'Real Madrid', 'world-espn-86', 'qa-real-madrid'],
    ['Barça', 'Barcelona', 'world-espn-83', 'qa-barcelona'],
  ]) {
    await open(); expect(new URL(page.url()).searchParams.get('regiao')).toBe('mundo');
    await expect(panel.locator('.club-finder')).toHaveAttribute('data-finder-view', 'world'); await search.fill(query);
    const choice = panel.getByRole('button', { name: `Notícias do ${name}`, exact: true });
    await expect(choice).toBeVisible(); await expect(choice.locator(`[data-club-logo="${id}"]`)).toHaveCount(1);
    await choice.click(); await expect.poll(() => new URL(page.url()).searchParams.get('clube')).toBe(id);
    await expect(cards).toHaveCount(1); expect(await cards.getAttribute('data-news-id')).toBe(data.items.find(item => item.id === key).url);
    await noDocumentOverflow(page); await evidence(page, info, 'world-club-' + id, { query, id, url: page.url() });
  }
  expect(await page.evaluate(() => localStorage.getItem('catimba:qa:sentinel'))).toBe('untouched');
  expect(data.pageErrors).toEqual([]);
});

test('@qualidade publicidade conserva hidratação e interação depois dos destaques e ao trocar de área', async ({ page }, info) => {
  const data = await install(page), hydrationErrors = [];
  page.on('console', message => { if (message.type() === 'error' && /hydrat|Minified React error|ReactDOM|server rendered/i.test(message.text())) hydrationErrors.push(message.text()); });
  await page.goto('?secao=news', { waitUntil: 'domcontentloaded' });
  // Keep branding in this existing interaction case: no additional test count,
  const brandLinks=page.locator('#brand-hub a.brand-channel, #brand-hub a.brand-chronicle');
  expect(await brandLinks.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('href')))).toEqual(['https://www.youtube.com/@resenhaesportesmais','https://www.youtube.com/@tibacast','./cronica-carlinhos.html','./cronica-tiba.html']);
  await brandLinks.first().focus();for(let index=0;index<4;index++){await expect(brandLinks.nth(index)).toBeFocused();if(index<3)await page.keyboard.press('Tab');}
  // no remote media placeholders for the checked local channel/host assets.
  const inspectMedia = locator => locator.evaluateAll(images => images.map(image => {
    const rect = image.getBoundingClientRect(), ancestors = [];
    for (let node = image; node; node = node.parentElement) ancestors.push({ tag: node.tagName, className: node.getAttribute('class') || '', filter: getComputedStyle(node).filter });
    return { src: image.currentSrc || image.src, complete: image.complete, naturalWidth: image.naturalWidth,
      width: rect.width, height: rect.height, objectFit: getComputedStyle(image).objectFit, ancestors };
  }));
  for (const [width, height] of [[390, 844], [1280, 900]]) {
    await page.setViewportSize({ width, height });
    const logos = page.locator('#brand-hub .brand-channel-logo img'), portraits = page.locator('#brand-hub .brand-chronicle img');
    await expect(logos).toHaveCount(2); await expect(portraits).toHaveCount(2);
    await expect.poll(async () => [...await inspectMedia(logos), ...await inspectMedia(portraits)].every(image => image.complete && image.naturalWidth > 0)).toBe(true);
    const media = { logos: await inspectMedia(logos), portraits: await inspectMedia(portraits) };
    for (const image of [...media.logos, ...media.portraits]) {
      expect(new URL(image.src).origin).toBe(ORIGIN); expect(new URL(image.src).pathname).toMatch(/^\/assets\/hosts\/[^/]+\.webp$/);
      expect(image.width).toBeGreaterThan(0); expect(image.height).toBeGreaterThan(0);
      for (const ancestor of image.ancestors) expect(ancestor.filter, `${image.src}: ${ancestor.tag}.${ancestor.className}`).toBe('none');
    }
    for (const image of media.logos) expect(image.objectFit).toBe('contain');
    const intro = page.locator('.portal-live-intro'); await expect(intro).toBeVisible();
    await expect(intro).toContainText('Quartas e sextas'); await expect(intro).toContainText('18h15 do Brasa'); await expect(intro).toContainText('22h15 de Portugal');
    await expect(page.locator('#brand-hub .brand-chronicle')).toHaveCount(2);
    for (const card of await page.locator('#brand-hub .brand-chronicle').all()) expect(await card.textContent()).not.toMatch(/Em breve|Em construção/i);
    const byline = page.locator('.portal-header .portal-byline'), eyebrow = page.locator('.portal-header .portal-eyebrow');
    await expect(byline).toBeVisible(); await expect(eyebrow).toBeVisible(); await expect(byline).toContainText('CARLINHOS E TIBA');
    const masthead = await page.locator('.portal-header').evaluate(header => {
      const byline = header.querySelector('.portal-byline'), eyebrow = header.querySelector('.portal-eyebrow');
      return { namesBottom: byline.getBoundingClientRect().bottom, eyebrowTop: eyebrow.getBoundingClientRect().top,
        namesFirst: !!(byline.compareDocumentPosition(eyebrow) & Node.DOCUMENT_POSITION_FOLLOWING) };
    });
    expect(masthead.namesFirst).toBe(true); expect(masthead.namesBottom).toBeLessThanOrEqual(masthead.eyebrowTop + 1);
    const symbol = page.locator('.portal-header img.portal-symbol'); await expect(symbol).toBeVisible();
    await expect.poll(() => symbol.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
    await noDocumentOverflow(page); await evidence(page, info, `branding-colors-${width}`, { ...media, masthead, schedule: await intro.innerText(), times: 'Literal user-confirmed display values; no timezone conversion performed.' });
  }
  const slot = page.locator('#brand-ad-slot'), ad = slot.locator('.brand-ad');
  await expect(slot).toHaveCount(1); await expect(slot).toBeVisible();
  expect(await slot.evaluate(el => !!(el.compareDocumentPosition(document.querySelector('.news-featured')) & Node.DOCUMENT_POSITION_PRECEDING))).toBe(true);
  await page.evaluate(() => { window.__qaAdSlot = document.getElementById('brand-ad-slot'); window.__qaAdDetails = window.__qaAdSlot.querySelector('details'); });
  await ad.locator('summary').click(); await expect(ad.locator('.brand-ad-action')).toHaveText('Fechar formatos');
  await expect(ad.locator('.brand-ad-formats')).toBeVisible();
  await ad.locator('summary').click(); await expect(ad.locator('.brand-ad-action')).toHaveText('Ver formatos');
  await page.locator('.portal-header .site-sections-links').getByRole('link', { name: 'Tabelas', exact: true }).click();
  await expect(slot).toBeHidden();
  await page.locator('.portal-header .site-sections-links').getByRole('link', { name: 'Notícias', exact: true }).click();
  await expect(slot).toBeVisible();
  expect(await page.evaluate(() => window.__qaAdSlot === document.getElementById('brand-ad-slot') && window.__qaAdDetails === window.__qaAdSlot.querySelector('details'))).toBe(true);
  await ad.locator('summary').click(); await expect(ad.locator('.brand-ad-action')).toHaveText('Fechar formatos');
  await noDocumentOverflow(page); await evidence(page, info, 'advertising-after-highlights', { hydrationErrors });
  for (const name of ['carlinhos', 'tiba']) {
    await page.goto(`cronica-${name}.html`, { waitUntil: 'domcontentloaded' });
    const portrait = page.locator('.chronicle-author-photo'); await expect(portrait).toHaveCount(1);
    await expect.poll(() => portrait.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
    for (const [width, height] of [[390, 844], [1280, 900]]) {
      await page.setViewportSize({ width, height }); const media = await inspectMedia(portrait);
      expect(media).toHaveLength(1); expect(new URL(media[0].src).origin).toBe(ORIGIN); expect(media[0].width).toBeGreaterThan(0);
      for (const ancestor of media[0].ancestors) expect(ancestor.filter, `${name}: ${ancestor.tag}.${ancestor.className}`).toBe('none');
      await noDocumentOverflow(page); await evidence(page, info, `branding-chronicle-${name}-${width}`, { media });
    }
  }
  expect(hydrationErrors).toEqual([]); expect(data.pageErrors).toEqual([]);
});

test('@qualidade Mundo expõe país e liga e o atalho Champions troca o recorte anterior pelos trinta e seis participantes', async ({ page }, info) => {
  const data = await install(page); await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('?secao=news', { waitUntil: 'domcontentloaded' });
  const panel = page.locator('#club-selection');
  const open = async () => { if (!(await panel.evaluate(el => el.open))) await panel.locator(':scope > summary').click(); };
  await open();
  const worldTab = panel.locator('.club-finder__tabs [data-finder-scope="mundo"]');
  const search = panel.getByRole('searchbox', { name: 'Buscar clube', exact: true });
  await worldTab.click(); await expect(worldTab).toHaveAttribute('aria-pressed', 'true');
  const advanced = panel.locator('.news-club-filter-details');
  await advanced.getByText('Mais filtros', { exact: true }).click();
  await expect(advanced).toHaveJSProperty('open', true);
  const country = panel.getByRole('combobox', { name: 'País das ligas dos clubes', exact: true });
  const league = panel.getByRole('combobox', { name: 'Liga ou competição internacional', exact: true });
  await expect(country).toBeVisible(); await expect(league).toBeVisible();
  expect(await country.evaluate(el => !!el.closest('.news-club-filter-details[open]'))).toBe(true);
  expect(await league.evaluate(el => !!el.closest('.news-club-filter-details[open]'))).toBe(true);
  const countries = await country.locator('option').evaluateAll(nodes => nodes.map(node => node.value));
  for (const value of ['world:italy', 'world:england', 'world:spain', 'world:international']) expect(countries).toContain(value);
  // The text search intentionally spans the complete catalogue. The qualified
  // name distinguishes Italy from the two Brazilian homonyms verified above.
  await search.fill('Juventus Itália'); await country.selectOption('world:italy'); await expect(search).toHaveValue('Juventus Itália');
  await league.selectOption('serie-a-italiana'); await expect(search).toHaveValue('Juventus Itália');
  const tiles = panel.locator('.news-club-button'); await expect(tiles).toHaveCount(1);
  await expect(tiles.locator('[data-club-logo="world-espn-111"]')).toHaveCount(1);
  await panel.getByRole('button', { name: 'Notícias do Juventus', exact: true }).click();
  const clubURL = new URL(page.url()); expect(clubURL.searchParams.get('clube')).toBe('world-espn-111');
  expect(clubURL.searchParams.get('uf')).toBe('world:italy'); expect(clubURL.searchParams.get('competicao')).toBe('serie-a-italiana');
  const cards = page.locator('.news-room article.news-card'); await expect(cards).toHaveCount(1);
  expect(await cards.getAttribute('data-news-id')).toBe(data.items.find(item => item.id === 'qa-juventus').url);
  await open(); await expect(country).toHaveValue('world:italy'); await expect(league).toHaveValue('serie-a-italiana');
  await panel.locator('.news-world-champions').click();
  await expect(worldTab).toHaveAttribute('aria-pressed', 'true'); await expect(country).toHaveValue('');
  await expect(league).toHaveValue('champions-league'); await expect(search).toHaveValue('');
  await expect(panel.locator('.news-club-summary')).toContainText('36 clubes nesta seleção');
  const world = JSON.parse(fs.readFileSync(path.join(process.env.CATIMBA_SOURCE_DIR, 'world-clubs-data.json'), 'utf8'));
  const expected = world.clubs.filter(club => (club.competitions || []).includes('champions-league')).map(club => club.id).sort();
  expect(expected).toHaveLength(36);
  await expect(tiles).toHaveCount(20); await expect(panel.locator('.news-club-pager')).toContainText('20 de 36');
  const firstTwenty = await tiles.locator('[data-club-logo]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-club-logo')));
  await panel.getByRole('button', { name: 'Mostrar mais clubes', exact: true }).click();
  await expect(tiles).toHaveCount(36); await expect(panel.locator('.news-club-pager')).toContainText('36 de 36');
  await expect(panel.getByRole('button', { name: 'Mostrar mais clubes', exact: true })).toBeDisabled();
  const observed = await tiles.locator('[data-club-logo]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-club-logo')));
  expect(observed.slice(0,20)).toEqual(firstTwenty); expect([...observed].sort()).toEqual(expected); expect(new Set(observed).size).toBe(36);
  for (const [width, height] of [[240, 900], [320, 568], [390, 844], [768, 900], [1280, 900]]) {
    await page.setViewportSize({ width, height }); await country.scrollIntoViewIfNeeded();
    for (const field of [country, league]) {
      await expect(field).toBeVisible();
      const rect = await field.evaluate(el => { const r = el.getBoundingClientRect(), style = getComputedStyle(el); return { x: r.x, right: r.right, height: r.height, font: parseFloat(style.fontSize) }; });
      expect(rect.x).toBeGreaterThanOrEqual(-1); expect(rect.right).toBeLessThanOrEqual(width + 1);
      expect(rect.height).toBeGreaterThanOrEqual(44); expect(rect.font).toBeGreaterThanOrEqual(16);
    }
    await noDocumentOverflow(page); await evidence(page, info, `world-country-league-champions-${width}`, { countryGroupMeaning: 'Country of the league, not a claimed nationality of every club', participantIds: observed, url: page.url() });
  }
  expect(data.pageErrors).toEqual([]);
});
