'use strict';
// Browser execution belongs exclusively to the isolated Ubuntu CUX runner.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs'), path = require('node:path');
const f = require('./news-fixtures.cjs');
const ORIGIN = 'http://127.0.0.1:8765';
const read = file => JSON.parse(fs.readFileSync(path.join(process.env.CATIMBA_SOURCE_DIR, file), 'utf8'));
const compactText = text => String(text).replace(/\s+/g, ' ').trim();
const BRL = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
const number = value => new Intl.NumberFormat('pt-BR').format(value);
function snapshots({ synthetic = false, conflict = false } = {}) {
  const official = read('official-borderos-data.json'), publicReports = read('official-state-documents-data.json'), uefa = read('uefa-reports-data.json');
  if (!synthetic) return { official, publicReports, uefa, provenance: 'Public local snapshots pinned by source SHA; values are not live stadium totals.' };
  const stamp = new Date().toISOString();
  const record = (index, home, away, homeUF, awayUF, values = {}) => ({
    competition: 'brasileirao', season: '2026', cbfMatchId: String(980000 + index), home, away, homeUF, awayUF,
    matchDate: `2026-11-${String(30 - index).padStart(2, '0')}`, sourceName: 'CBF',
    sourceUrl: 'https://www.cbf.com.br/futebol-brasileiro/tabelas/campeonato-brasileiro/serie-a/2026/1993',
    documentUrl: `https://conteudo.cbf.com.br/sumulas/2026/${980000 + index}b.pdf`, fetchedAt: stamp,
    financialStatus: 'document-link-only', totalAttendance: null, paidAttendance: null, grossRevenueBRL: null, ...values,
  });
  const duplicate = publicReports.items.find(row => row.reportId === 'sport:2026-07-18:brasileirao-b');
  if (!duplicate || duplicate.totalAttendance !== 12893 || duplicate.grossRevenueBRL !== 266588) throw Error('Reviewed Sport public report fixture changed; inspect its source before changing expectations.');
  const items = [
    record(1, 'Flamengo', 'Santos', 'RJ', 'SP', { financialStatus: 'verified-official-pdf', totalAttendance: 20000, paidAttendance: 18000, grossRevenueBRL: 1000000 }),
    record(2, 'Vasco da Gama', 'Santos', 'RJ', 'SP', { financialStatus: 'parsed-official-pdf', totalAttendance: 8000 }),
    record(3, 'Palmeiras', 'Bahia', 'SP', 'BA'),
    record(4, 'Corinthians', 'São Paulo', 'SP', 'SP'),
    record(5, 'Fluminense', 'Grêmio', 'RJ', 'RS', { financialStatus: 'verified-official-pdf', totalAttendance: 0, paidAttendance: 0, grossRevenueBRL: 0 }),
    record(6, 'Cruzeiro', 'Botafogo', 'MG', 'RJ', { financialStatus: 'verified-official-pdf', totalAttendance: 3000, grossRevenueBRL: 60000 }),
    record(7, 'Remo', 'Vitória', 'PA', 'BA'),
    record(8, duplicate.home, duplicate.away, duplicate.homeUF, duplicate.awayUF, { competition: 'serie-b', matchDate: duplicate.matchDate,
      financialStatus: 'parsed-official-pdf', totalAttendance: conflict ? 88888 : duplicate.totalAttendance, grossRevenueBRL: conflict ? 888888 : duplicate.grossRevenueBRL }),
  ];
  return { official: { version: 1, updatedAt: stamp, items }, publicReports: { version: 1, updatedAt: stamp, items: [duplicate] },
    uefa: { ...uefa, items: uefa.items.filter(row => row.season === '2026').slice(0, 2) },
    provenance: `Mixed synthetic UI fixture plus one attributed Sport report. CBF fixture values are NOT real results. Eight distinct matches and nine source documents; duplicate ${conflict ? 'conflicting values must be excluded with a warning' : 'consistent values must count once'}.` };
}
async function install(page, data) {
  const pageErrors = [], news = f.payload();
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => { localStorage.clear(); });
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), sameOrigin = url.origin === ORIGIN;
    if (url.pathname.endsWith('/official-borderos-data.json')) return route.fulfill({ json: data.official });
    if (url.pathname.endsWith('/official-state-documents-data.json')) return route.fulfill({ json: data.publicReports });
    if (url.pathname.endsWith('/uefa-reports-data.json')) return route.fulfill({ json: data.uefa });
    if (url.pathname.endsWith('/news-data.json')) return route.fulfill({ json: news });
    if (url.pathname.endsWith('/news-editorial-data.json')) return route.fulfill({ json: { version: 1, updatedAt: new Date().toISOString(), items: [] } });
    if (!sameOrigin && ['fetch', 'xhr'].includes(request.resourceType())) {
      if (url.pathname.endsWith('/scoreboard')) return route.fulfill({ json: { leagues: [{ slug: 'bra.1' }], events: [] } });
      return route.fulfill({ status: 503, json: { fixture: 'external service deliberately unavailable' } });
    }
    if (!sameOrigin) return route.abort('blockedbyclient');
    return route.fallback();
  });
  return { ...data, pageErrors };
}
async function open(page) {
  await page.goto('?secao=tv', { waitUntil: 'domcontentloaded' });
  const panel = page.locator('.borderos-panel');
  await expect(panel).toBeVisible(); await expect(panel.locator('[role=status]')).not.toContainText(/Carregando|Consultando/);
  return panel;
}
async function evidence(page, info, label, panel, data = {}) {
  const directory = path.join(process.env.CUX_ARTIFACTS_DIR, 'visuals'); fs.mkdirSync(directory, { recursive: true });
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(directory, `${info.project.name}-borderos-${label}.png`), fullPage: true });
  // A real viewport capture avoids full-page stitching of offscreen fixed skip links.
  await panel.locator('.borderos-summary').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(directory, `${info.project.name}-borderos-${label}-viewport.png`) });
  await f.attach(info, 'borderos-' + label, { sourceRef: process.env.CUX_SOURCE_REF, viewport: page.viewportSize(), ...data });
}
async function responsive(page, info, panel, label, data = {}) {
  for (const [width, height] of [[320, 568], [390, 844], [1280, 900]]) {
    await page.setViewportSize({ width, height });
    const box = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    expect(box.scroll).toBeLessThanOrEqual(box.client + 1);
    await expect(panel.locator('.borderos-summary__metric')).toHaveCount(3);
    for (const card of await panel.locator('.borderos-summary__metric').all()) {
      const state = await card.evaluate(el => { const r = el.getBoundingClientRect(), value = el.querySelector('.borderos-summary__value'); return { left: r.left, right: r.right, width: r.width, font: parseFloat(getComputedStyle(value).fontSize), client: value.clientWidth, scroll: value.scrollWidth }; });
      expect(state.left).toBeGreaterThanOrEqual(0); expect(state.right).toBeLessThanOrEqual(width + 1); expect(state.width).toBeGreaterThan(0);
      expect(state.font).toBeGreaterThanOrEqual(24); expect(state.scroll).toBeLessThanOrEqual(state.client + 1);
    }
    for (const select of await panel.locator('select:visible').all()) {
      const bounds = await select.boundingBox(); expect(bounds.width).toBeGreaterThan(0); expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
    }
    await evidence(page, info, `${label}-${width}`, panel, { ...data, document: box });
  }
}
test.beforeEach(async ({ browser }, info) => f.attach(info, 'borderos-environment', { browser: info.project.name, version: browser.version(), platform: process.platform, sourceRef: process.env.CUX_SOURCE_REF }));

const metric = (panel, key) => panel.locator(`.borderos-summary__metric[data-metric="${key}"]`);
async function assertMetric(panel, key, value, coverage) {
  await expect(metric(panel, key).locator('.borderos-summary__value')).toHaveText(value);
  if (coverage) await expect(metric(panel, key).locator('.borderos-summary__coverage')).toContainText(coverage);
}
async function openReports(panel) {
  const disclosure = panel.locator('details.borderos-reports');
  await expect(disclosure).not.toHaveAttribute('open', '');
  await disclosure.locator(':scope > summary').focus(); await disclosure.locator(':scope > summary').press('Enter');
  await expect(disclosure).toHaveAttribute('open', ''); return disclosure;
}

test('@borderos Big Numbers usa cinco relatórios locais atribuídos, informa cobertura e mantém fontes recolhidas', async ({ page }, info) => {
  const data = await install(page, snapshots()), panel = await open(page);
  const reviewed = data.publicReports.items.filter(row => row.competition === 'pernambucano' && row.season === '2026');
  expect(reviewed).toHaveLength(5); expect(reviewed.reduce((sum, row) => sum + row.totalAttendance, 0)).toBe(74960);
  expect(reviewed.reduce((sum, row) => sum + row.grossRevenueBRL, 0)).toBe(2999385);
  await panel.getByLabel('Região do clube', { exact: true }).selectOption('nordeste');
  await panel.getByLabel('Estado do clube', { exact: true }).selectOption('PE');
  await panel.getByLabel('Campeonato', { exact: true }).selectOption('pernambucano');
  await assertMetric(panel, 'games', '5', '5 documentos');
  await assertMetric(panel, 'attendance', number(74960), '5/5'); await assertMetric(panel, 'revenue', BRL(2999385), '5/5');
  await expect(panel.locator('.borderos-summary__note')).toContainText('não o campeonato completo');
  await expect(panel.locator('.borderos-panel__card').first()).toBeHidden();
  await responsive(page, info, panel, 'pernambuco-public-local', { provenance: data.provenance, records: reviewed.map(row => ({ reportId: row.reportId, documentUrl: row.documentUrl, totalAttendance: row.totalAttendance, grossRevenueBRL: row.grossRevenueBRL })), expected: { matches: 5, attendance: 74960, revenue: 2999385 } });
  const disclosure = await openReports(panel); await expect(disclosure.locator('.borderos-panel__card')).toHaveCount(5);
  await expect(disclosure.getByRole('link', { name: 'Abrir borderô / relatório oficial', exact: true }).first()).toHaveAttribute('href', reviewed[0].documentUrl);
  for (const link of await disclosure.locator('.borderos-panel__links a').all()) { await expect(link).toHaveAttribute('rel', 'noopener noreferrer'); await expect(link).toHaveAttribute('target', '_blank'); }
  await expect(disclosure.getByRole('button', { name: 'Mostrar mais documentos', exact: true })).toBeHidden();
  expect(data.pageErrors).toEqual([]);
});

test('@borderos resumo conta a partida duplicada uma vez, preserva zero e distingue valores parciais dos lotes de documentos', async ({ page }, info) => {
  const data = await install(page, snapshots({ synthetic: true })), panel = await open(page);
  await assertMetric(panel, 'games', '8', '9 documentos');
  await assertMetric(panel, 'attendance', number(43893), '5/8'); await assertMetric(panel, 'revenue', BRL(1326588), '4/8');
  await expect(panel.locator('.borderos-summary__note')).toContainText('Valores parciais');
  const before = compactText(await panel.locator('.borderos-summary').innerText());
  const disclosure = await openReports(panel); await expect(disclosure.locator('.borderos-panel__card')).toHaveCount(6);
  await disclosure.getByRole('button', { name: 'Mostrar mais documentos', exact: true }).click();
  await expect(disclosure.locator('.borderos-panel__card')).toHaveCount(9);
  expect(compactText(await panel.locator('.borderos-summary').innerText())).toBe(before);
  await expect(disclosure.getByRole('button', { name: 'Mostrar mais documentos', exact: true })).toBeHidden();
  await panel.getByLabel('Clube', { exact: true }).selectOption('fluminense');
  await assertMetric(panel, 'games', '1'); await assertMetric(panel, 'attendance', '0', '1/1'); await assertMetric(panel, 'revenue', BRL(0), '1/1');
  await expect(disclosure.locator('.borderos-panel__card')).toHaveCount(1);
  await panel.getByLabel('Clube', { exact: true }).selectOption('palmeiras');
  await assertMetric(panel, 'games', '1'); await assertMetric(panel, 'attendance', 'Indisponível', '0/1'); await assertMetric(panel, 'revenue', 'Indisponível', '0/1');
  await panel.getByLabel('Clube', { exact: true }).selectOption('');
  await expect(disclosure.locator('.borderos-panel__card')).toHaveCount(6);
  await disclosure.locator(':scope > summary').click();
  await responsive(page, info, panel, 'controlled-partial-and-dedup', { provenance: data.provenance, expected: { games: 8, documents: 9, attendance: 43893, attendanceCoverage: '5/8', revenue: 1326588, revenueCoverage: '4/8' } });
  expect(data.pageErrors).toEqual([]);
});

test('@borderos divergência fica fora da soma, UEFA não inventa renda e clube sem relatório conserva estado honesto', async ({ page }, info) => {
  const data = await install(page, snapshots({ synthetic: true, conflict: true })), panel = await open(page);
  await assertMetric(panel, 'games', '8', '9 documentos');
  await assertMetric(panel, 'attendance', number(31000), '4/8'); await assertMetric(panel, 'revenue', BRL(1060000), '3/8');
  await expect(panel.locator('.borderos-summary__note')).toContainText('valores divergentes');
  await evidence(page, info, 'controlled-conflict', panel, { provenance: data.provenance, expected: { excludedGamesPerMetric: 1, attendance: 31000, revenue: 1060000 } });
  await panel.getByLabel('Escopo dos documentos', { exact: true }).selectOption('champions');
  expect(data.uefa.items).toHaveLength(2);
  const attendance = data.uefa.items.reduce((sum, row) => sum + row.totalAttendance, 0);
  await assertMetric(panel, 'games', '2'); await assertMetric(panel, 'attendance', number(attendance), '2/2');
  await assertMetric(panel, 'revenue', 'Indisponível', '0/2');
  await expect(panel.getByLabel('Região do clube', { exact: true })).toBeHidden(); await expect(panel.getByLabel('Estado do clube', { exact: true })).toBeHidden();
  const disclosure = await openReports(panel); await expect(disclosure.locator('.borderos-panel__card')).toHaveCount(2);
  await expect(disclosure.locator('.borderos-panel__card').first()).toContainText('Não publicada pela UEFA');
  const sourceLinks = await disclosure.getByRole('link', { name: 'Fonte: UEFA · partida/documentos', exact: true }).evaluateAll(links => links.map(link => link.href));
  expect(new Set(sourceLinks)).toEqual(new Set(data.uefa.items.map(row => row.sourceUrl)));
  await disclosure.locator(':scope > summary').click();
  await responsive(page, info, panel, 'uefa-attendance-only', { provenance: 'Pinned UEFA local public data; revenue is unavailable in this source.', expected: { games: 2, attendance, revenue: null }, sourceUrls: data.uefa.items.map(row => row.sourceUrl) });
  await panel.getByLabel('Escopo dos documentos', { exact: true }).selectOption('brasil');
  await panel.getByLabel('Região do clube', { exact: true }).selectOption('nordeste');
  await panel.getByLabel('Estado do clube', { exact: true }).selectOption('PE');
  const maguary = read('club-catalog-data.json').clubs.find(row => row.name === 'Maguary' && row.uf === 'PE');
  expect(maguary).toBeTruthy(); await panel.getByLabel('Clube', { exact: true }).selectOption(maguary.id);
  await assertMetric(panel, 'games', '0'); await assertMetric(panel, 'attendance', 'Indisponível', '0/0'); await assertMetric(panel, 'revenue', 'Indisponível', '0/0');
  await openReports(panel); await expect(panel).toContainText('ausência nesta consulta não significa que o documento não exista');
  await expect(panel.locator('a[href="https://www.fpf-pe.com.br/pt/competicoes"]').first()).toBeVisible();
  expect(data.pageErrors).toEqual([]);
});
