'use strict';
// Run only through the isolated Linux config, against an immutable source SHA.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs'), path = require('node:path');
const h = require('./domain-backup-harness.cjs');
const { SOURCE_ORIGIN, SOURCE_URL, DESTINATION_ORIGIN, DESTINATION_URL, WWW_ORIGIN, WWW_URL, makeDomainBackupFixtures } = require('./domain-backup-fixtures.cjs');
test.use({ acceptDownloads: true, serviceWorkers: 'block' });
const transports = new WeakMap();
const sortedRows = rows => [...rows].sort((a, b) => String(a.id).localeCompare(String(b.id)));
const authorMap = backup => Object.fromEntries(backup.localStorage.map(row => [row.key, row.value]));
const exportCore = page => page.evaluate(() => globalThis.__domainBackupQA.service.exportBackup());
const importCore = (page, serialized, options = {}) => page.evaluate(({ serialized, options }) => globalThis.__domainBackupQA.service.importBackup(serialized, options), { serialized, options });
const unknownNames = ['catimba:unknown-qa:v1', 'catimba:<img src=x onerror=alert(1)>:' + 'registro-longo-'.repeat(35)];
const unknownValue = 'QA_PRIVATE_UNKNOWN_VALUE_DO_NOT_EXPORT';
async function setup(page, siteURL, fixture, options = {}) {
  await h.dataPage(page, siteURL); await h.seedOrigin(page, fixture);
  const runtime = await h.coreService(page, { siteURL, ...options }); expect(runtime.stateValid).toBe(true);
  expect(runtime.origin).toBe(new URL(siteURL).origin); return runtime;
}
async function sourceFile(page, fixture, options = {}) {
  await setup(page, SOURCE_URL, fixture.source, options);
  const before = await h.readOrigin(page), result = await exportCore(page);
  expect(result.ok).toBe(true); expect(result.complete).toBe(true);
  expect(await h.readOrigin(page)).toEqual(before);
  expect(authorMap(result.backup)).toEqual(fixture.source.localEntries);
  expect(result.backup.source.origin).toBe(SOURCE_ORIGIN);
  expect(sortedRows(result.backup.predictions.records.map(JSON.parse))).toEqual(sortedRows(fixture.source.snapshots));
  for (const [key, value] of Object.entries(fixture.source.unrelatedEntries)) { expect(result.serialized).not.toContain(key); expect(result.serialized).not.toContain(value); }
  return result;
}
async function attach(info, name, value) { await info.attach(name + '.json', { body: Buffer.from(JSON.stringify(value, null, 2)), contentType: 'application/json' }); }
async function UIEvidence(page, info, label, panel) {
  const directory = path.join(process.env.CUX_ARTIFACTS_DIR, 'visuals'); fs.mkdirSync(directory, { recursive: true });
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(directory, `${info.project.name}-backup-${label}.png`) });
}
test.beforeEach(async ({ context, browser }, info) => {
  const { article } = makeDomainBackupFixtures(), stamp = new Date().toISOString();
  const news = { version: 1, updatedAt: stamp, items: [{ id: article, url: article, title: 'QA: preparação do Flamengo', sourceId: 'ge', sourceName: 'ge', publishedAt: stamp, topic: 'futebol', region: 'brasil', clubIds: ['flamengo'], sourceBrief: 'Fixture de migração: esta chamada não é uma notícia real.', imageUrl: null }], clubFeeds: [{ clubId: 'flamengo', available: true }], sources: [{ id: 'ge', lastSuccessAt: stamp, error: null }] };
  const editorial = { version: 1, updatedAt: stamp, items: [{ url: article, checkedAt: 'fixture de migração', paragraphs: ['Texto artificial de QA para exercitar rascunhos e migração de dados.'] }] };
  transports.set(context, await h.installVirtualOrigins(context, { fixtures: { '/news-data.json': news, '/news-editorial-data.json': editorial } }));
  await attach(info, 'domain-backup-environment', { browser: info.project.name, version: browser.version(), platform: process.platform, sourceRef: process.env.CUX_SOURCE_REF, origins: [SOURCE_ORIGIN, DESTINATION_ORIGIN, WWW_ORIGIN], data: 'Synthetic new-profile fixtures only; no real user data, DNS or external transport.' });
});
test.afterEach(async ({ context }, info) => {
  const transport = transports.get(context);
  if (transport) await attach(info, 'domain-backup-virtual-transport', { served: transport.served, blocked: transport.blocked, externalPolicy: 'Every request is fulfilled from immutable source/declared fixtures or aborted. No continue/fallback to network.' });
});

test('@backup módulo transfere bytes autorais entre duas origens HTTPS sem apagar dados de outros projetos', async ({ page }) => {
  const fixture = makeDomainBackupFixtures(), exported = await sourceFile(page, fixture);
  expect(exported.summary).toMatchObject({ predictions: 3, completePredictions: 1, newsDrafts: 1, livePositions: 2, predictionSnapshots: 2 });
  await setup(page, DESTINATION_URL, fixture.destination); const before = await h.readOrigin(page);
  const result = await importCore(page, exported.serialized); expect(result).toMatchObject({ ok: true, confirmed: true, needsReview: false, reloadRequired: true });
  const after = await h.readOrigin(page); expect(after.origin).toBe(DESTINATION_ORIGIN);
  expect(after.localEntries).toEqual({ ...fixture.destination.unrelatedEntries, ...authorMap(exported.backup) });
  expect(after.predictions.rows).toEqual(sortedRows(fixture.source.snapshots)); expect(after.unrelated).toEqual(before.unrelated);
  expect(after.archives.rows).toHaveLength(2);
  const archived = JSON.parse(after.archives.rows.find(row => row.kind === 'incoming').serialized);
  expect(authorMap(archived)).toEqual(authorMap(exported.backup)); expect(archived.predictions.records).toEqual(exported.backup.predictions.records);
  const current = JSON.parse(after.localEntries['catimba:v2']); expect(current.predictions).toEqual(fixture.state.predictions); expect(current.results).toEqual(fixture.state.results);
  expect(current.teamLineups.tiba.Palmeiras.players[0]).toMatchObject({ x: 0, y: 0, row: 0 });
  await setup(page, WWW_URL, fixture.destination); const wwwBefore = await h.readOrigin(page);
  const wwwResult = await importCore(page, exported.serialized); expect(wwwResult.confirmed).toBe(true);
  const wwwAfter = await h.readOrigin(page); expect(wwwAfter.origin).toBe(WWW_ORIGIN); expect(wwwAfter.localEntries).toEqual({ ...fixture.destination.unrelatedEntries, ...authorMap(exported.backup) });
  expect(wwwAfter.predictions.rows).toEqual(sortedRows(fixture.source.snapshots)); expect(wwwAfter.unrelated).toEqual(wwwBefore.unrelated);
});

test('@backup snapshots inválidos são arquivados sem confirmação verde e colisões preservam os dois registros', async ({ page }) => {
  const fixture = makeDomainBackupFixtures({ corruptSnapshot: true }), exported = await sourceFile(page, fixture);
  fixture.destination.createPredictionDatabase = true;
  fixture.destination.snapshots = [{ ...fixture.source.snapshots[0], raw: JSON.stringify({ ...fixture.state, updatedAt: '2026-12-01T10:01:00.000Z' }) }];
  await setup(page, DESTINATION_URL, fixture.destination); const before = await h.readOrigin(page);
  const result = await importCore(page, exported.serialized); expect(result).toMatchObject({ ok: true, confirmed: false, needsReview: true, summary: { quarantined: 1 } });
  expect(result.summary.remapped).toHaveLength(1);
  const after = await h.readOrigin(page); expect(after.predictions.rows).toHaveLength(3);
  expect(after.predictions.rows).toContainEqual(fixture.destination.snapshots[0]); expect(after.unrelated).toEqual(before.unrelated);
  expect(after.predictions.rows.some(row => row.id === 'qa-domain-snapshot-corrupt')).toBe(false);
  const incoming = JSON.parse(after.archives.rows.find(row => row.kind === 'incoming').serialized);
  expect(incoming.predictions.records).toContain(JSON.stringify(fixture.source.snapshots.find(row => row.id === 'qa-domain-snapshot-corrupt')));
});

test('@backup escolha explícita entre memória e salvo antecede conflito e reimportação não duplica snapshots', async ({ page }) => {
  const fixture = makeDomainBackupFixtures(), memory = structuredClone(fixture.state); memory.predictions['brasileirao:2026:cbf:363'].carlinhos = [1, 0];
  const exported = await sourceFile(page, fixture, { state: memory });
  const previous = structuredClone(fixture.state); previous.predictions['brasileirao:2026:cbf:363'].carlinhos = [0, 2];
  fixture.destination.localEntries = { 'catimba:v2': JSON.stringify(previous) };
  await setup(page, DESTINATION_URL, fixture.destination); const before = await h.readOrigin(page);
  expect(await importCore(page, exported.serialized)).toMatchObject({ ok: false, confirmed: false, reason: 'primary-choice-required' }); expect(await h.readOrigin(page)).toEqual(before);
  expect(await importCore(page, exported.serialized, { primarySource: 'memory' })).toMatchObject({ ok: false, confirmed: false, reason: 'conflicts' }); expect(await h.readOrigin(page)).toEqual(before);
  const result = await importCore(page, exported.serialized, { primarySource: 'memory', conflictPolicy: 'replace' }); expect(result.confirmed).toBe(true);
  const after = await h.readOrigin(page); expect(after.localEntries['catimba:v2']).toBe(JSON.stringify(memory));
  expect(after.unrelated).toEqual(before.unrelated); expect(after.predictions.rows).toHaveLength(2);
  const repeated = await importCore(page, exported.serialized, { primarySource: 'memory', conflictPolicy: 'replace' }); expect(repeated).toMatchObject({ ok: true, confirmed: true, summary: { importedSnapshots: 0 } });
  expect((await h.readOrigin(page)).predictions).toEqual(after.predictions);
});

test('@backup JSON truncado, versão, origem, escopo e propriedades perigosas são rejeitados antes de escrever', async ({ page }) => {
  const fixture = makeDomainBackupFixtures(), exported = await sourceFile(page, fixture);
  await setup(page, DESTINATION_URL, fixture.destination); const before = await h.readOrigin(page);
  const changed = change => { const backup = JSON.parse(exported.serialized); change(backup); return JSON.stringify(backup); };
  const invalid = [exported.serialized.slice(0, -7), changed(b => { b.version = 999; }), changed(b => { b.source.origin = 'http://catimbafutebol.com.br'; }),
    changed(b => { b.source.origin = SOURCE_ORIGIN; b.source.path = '/other-project/'; }), changed(b => { b.localStorage.push({ key: 'other-project:notes:v1', value: 'tampered' }); }),
    changed(b => { b.predictions.database = 'other-project-domain-qa'; }), changed(b => { b.sources.localStorage = 'unavailable'; b.complete = true; }),
    exported.serialized.replace('{', '{"__proto__":{"polluted":true},')];
  for (const serialized of invalid) {
    const inspected = await page.evaluate(value => globalThis.__domainBackupQA.service.inspectBackup(value), serialized); expect(inspected.ok).toBe(false);
    const result = await importCore(page, serialized); expect(result.ok).toBe(false); expect(result.confirmed).toBe(false);
    expect(await h.readOrigin(page)).toEqual(before); expect(await page.evaluate(() => ({}).polluted)).toBeUndefined();
  }
});

test('@backup fonte negada, timeout, campos pendentes ou memória inválida nunca produzem exportação completa vazia', async ({ page }) => {
  const fixture = makeDomainBackupFixtures(); await h.dataPage(page, SOURCE_URL); await h.seedOrigin(page, fixture.source); const before = await h.readOrigin(page);
  for (const fault of ['local-read', 'prediction-read', 'timeout', 'pending-fields', 'flush', 'invalid-memory']) {
    await h.coreService(page, { siteURL: SOURCE_URL, fault, timeoutMs: fault === 'timeout' ? 50 : 1000 });
    const result = await exportCore(page); expect(result.complete).not.toBe(true); expect(result.ok && result.complete).toBe(false);
    if (result.ok) { expect(result.backup.complete).toBe(false); expect(result.warnings.length).toBeGreaterThan(0); }
    expect(await h.readOrigin(page)).toEqual(before);
  }
  await page.evaluate(() => localStorage.setItem('catimba:unknown-qa:v1', 'formato futuro desconhecido'));
  await h.coreService(page, { siteURL: SOURCE_URL }); const unknown = await exportCore(page); expect(unknown.complete).toBe(false); expect(unknown.warnings).toContain('unknown-catimba-keys');
  expect(unknown.backup.unrecognizedLocalStorageKeys).toEqual(['catimba:unknown-qa:v1']);
  expect(unknown.summary.unrecognizedLocalStorageKeys).toEqual(['catimba:unknown-qa:v1']);
  expect(unknown.serialized).not.toContain('formato futuro desconhecido');
  const legacy = JSON.parse(unknown.serialized); delete legacy.unrecognizedLocalStorageKeys;
  const inspected = await page.evaluate(value => globalThis.__domainBackupQA.service.inspectBackup(value), JSON.stringify(legacy));
  expect(inspected).toMatchObject({ ok: true, complete: false });
  const beforeImport = await h.readOrigin(page);
  expect(await importCore(page, JSON.stringify(legacy))).toMatchObject({ ok: false, confirmed: false, reason: 'incomplete-backup' });
  expect(await h.readOrigin(page)).toEqual(beforeImport);
});

test('@backup quota injetada desfaz escritas tentadas e conserva arquivos de recuperação e dados independentes', async ({ page }) => {
  const fixture = makeDomainBackupFixtures(), exported = await sourceFile(page, fixture);
  await setup(page, DESTINATION_URL, fixture.destination, { fault: 'quota' }); const before = await h.readOrigin(page);
  const result = await importCore(page, exported.serialized); expect(result).toMatchObject({ ok: false, confirmed: false, needsReview: true, rolledBack: true });
  const after = await h.readOrigin(page); expect(after.localEntries).toEqual(before.localEntries); expect(after.predictions.rows).toEqual(before.predictions.rows); expect(after.unrelated).toEqual(before.unrelated);
  expect(after.archives.rows).toHaveLength(2); expect(after.archives.rows.map(row => row.kind).sort()).toEqual(['before-import', 'incoming']);
});

test('@backup falhas IDB e alteração concorrente não são confirmadas nem desfazem a edição de outra aba', async ({ page }) => {
  const fixture = makeDomainBackupFixtures(), exported = await sourceFile(page, fixture);
  await setup(page, DESTINATION_URL, fixture.destination, { fault: 'archive-write' }); const before = await h.readOrigin(page);
  const archiveFailure = await importCore(page, exported.serialized); expect(archiveFailure).toMatchObject({ ok: false, confirmed: false, reason: 'archive-write-failed' }); expect(await h.readOrigin(page)).toEqual(before);
  await h.coreService(page, { siteURL: DESTINATION_URL, fault: 'prediction-write' });
  const replicaFailure = await importCore(page, exported.serialized); expect(replicaFailure.ok).toBe(false); expect(replicaFailure.confirmed).toBe(false);
  const failed = await h.readOrigin(page); expect(failed.localEntries).toEqual(before.localEntries); expect(failed.predictions.rows).toEqual(before.predictions.rows); expect(failed.unrelated).toEqual(before.unrelated);
  await h.coreService(page, { siteURL: DESTINATION_URL, fault: 'concurrent' });
  const concurrent = await importCore(page, exported.serialized); expect(concurrent).toMatchObject({ ok: false, confirmed: false, reason: 'concurrent-change' });
  const after = await h.readOrigin(page); expect(JSON.parse(after.localEntries['catimba:v2']).updatedAt).toBe('2026-12-01T10:01:00.000Z'); expect(after.unrelated).toEqual(before.unrelated); expect(after.predictions.rows).toEqual(before.predictions.rows);
});

async function appPanel(page, siteURL) {
  await page.goto(siteURL + '?secao=picks&producao=1#domain-migration', { waitUntil: 'domcontentloaded' });
  const panel = page.locator('#domain-migration-room .domain-migration');
  await expect(panel).toBeVisible(); await expect(panel).toHaveAttribute('open', ''); await h.appState(page, siteURL);
  await expect(page.locator('.news-room article.news-card')).toHaveCount(1); await visibleAfterFrames(page, panel); return panel;
}
const twoFrames = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function visibleAfterFrames(page, panel) {
  await twoFrames(page); const bounds = await panel.locator(':scope > summary').boundingBox(), viewport = page.viewportSize();
  expect(bounds).not.toBeNull(); expect(bounds.y).toBeGreaterThanOrEqual(-1); expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height + 1);
}
async function footerIntent(page, panel) {
  const news = page.locator('.portal-header .site-sections-links').getByRole('link', { name: 'Notícias do seu clube', exact: true });
  await news.click(); await expect(panel).toBeHidden(); await twoFrames(page);
  await page.locator('[data-domain-migration-link]').click(); await expect(panel).toBeVisible(); await visibleAfterFrames(page, panel);
  await panel.locator(':scope > summary').click(); await expect(panel).not.toHaveAttribute('open', '');
  await news.click(); await twoFrames(page);
  await page.evaluate(() => {
    const news = document.querySelector('.portal-header a[aria-label="Notícias do seu clube"]'); news.focus();
    document.querySelector('[data-domain-migration-link]').click(); news.click();
  });
  await twoFrames(page); await expect(page.locator('body')).toHaveAttribute('data-site-section', 'news'); await expect(news).toBeFocused();
  await expect(panel).not.toHaveAttribute('open', ''); await expect(panel).toBeHidden();
  await page.locator('[data-domain-migration-link]').click(); await expect(panel).toBeVisible(); await visibleAfterFrames(page, panel);
}
async function prepareUI(panel) {
  await panel.getByRole('button', { name: 'Preparar backup deste navegador', exact: true }).click();
  await expect(panel).toHaveAttribute('aria-busy', 'false');
}
async function downloadUI(page, panel, info, label, name = 'Baixar backup') {
  const pending = page.waitForEvent('download'); await panel.getByRole('button', { name, exact: true }).click();
  return h.saveActualDownload(await pending, info, label);
}
async function uploadUI(panel, file) {
  await panel.getByLabel('Selecionar backup de migração', { exact: true }).setInputFiles(file);
  await expect(panel).toHaveAttribute('aria-busy', 'false'); await expect(panel.locator('.domain-migration__import .domain-migration__preview')).toBeVisible();
}
async function checkPostImportLock(page, panel) {
  const url = page.url();
  await page.evaluate(() => {
    globalThis.__outsideBackupClicks = 0;
    for (const [id, tag] of [['qa-backup-late-button', 'button'], ['qa-backup-late-navigation', 'a']]) {
      const element = document.createElement(tag); element.id = id; element.textContent = 'Controle externo recriado';
      if (tag === 'a') element.href = '?secao=news'; element.addEventListener('click', () => { globalThis.__outsideBackupClicks++; }); document.body.append(element);
    }
  });
  for (const id of ['qa-backup-late-button', 'qa-backup-late-navigation']) {
    const external = page.locator('#' + id);
    await expect.poll(() => external.evaluate(el => Boolean(el.disabled || el.closest('[inert]')))).toBe(true);
    await external.evaluate(el => { el.focus(); el.click(); });
  }
  expect(page.url()).toBe(url); expect(await page.evaluate(() => globalThis.__outsideBackupClicks)).toBe(0);
  expect(await page.evaluate(() => document.activeElement?.id?.startsWith('qa-backup-late-'))).toBe(false);
  await expect(panel.getByLabel('Selecionar backup de migração', { exact: true })).toBeDisabled();
  await expect(panel.getByRole('button', { name: 'Preparar backup deste navegador', exact: true })).toBeDisabled();
}

test('@backup UI real baixa arquivo e restaura na segunda origem com readback após recarga e bloqueio de edição', async ({ page }, info) => {
  const fixture = makeDomainBackupFixtures(); await h.dataPage(page, SOURCE_URL); await h.seedOrigin(page, fixture.source);
  let panel = await appPanel(page, SOURCE_URL);
  await footerIntent(page, panel);
  const initialState = await h.appState(page, SOURCE_URL);
  for (const key of ['predictions', 'results', 'champions', 'tournamentChampions', 'lineups', 'teamLineups', 'legacy']) expect(initialState[key]).toMatchObject(fixture.state[key]);
  await prepareUI(panel); await expect(panel.getByRole('button', { name: 'Baixar backup', exact: true })).toBeVisible();
  await expect(panel.locator('.domain-migration__export [data-metric="predictions"] dd')).toHaveText('3');
  await expect(panel.locator('.domain-migration__export [data-metric="newsDrafts"] dd')).toHaveText('1');
  for (const [width, height] of [[320, 568], [390, 844], [1280, 900]]) {
    await page.setViewportSize({ width, height });
    const dimensions = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client + 1);
    await UIEvidence(page, info, 'prepared-' + width, panel);
  }
  const downloaded = await downloadUI(page, panel, info, 'ui-source');
  const backup = JSON.parse(downloaded.bytes.toString('utf8')), captured = await h.readOrigin(page), memory = await h.appState(page, SOURCE_URL);
  expect(backup.complete).toBe(true); expect(backup.source.origin).toBe(SOURCE_ORIGIN); expect(JSON.parse(backup.memoryState.raw)).toEqual(memory);
  for (const row of backup.localStorage) expect(captured.localEntries[row.key]).toBe(row.value);
  expect(sortedRows(backup.predictions.records.map(JSON.parse))).toEqual(captured.predictions.rows);
  for (const [key, value] of Object.entries(fixture.source.unrelatedEntries)) { expect(captured.localEntries[key]).toBe(value); expect(downloaded.bytes.toString('utf8')).not.toContain(value); }
  const destinationDraft = JSON.stringify({ [fixture.article]: { author: 'Carlinhos', title: 'Rascunho anterior do destino', text: 'Preservar esta versão no arquivo before-import antes da substituição explícita.', updatedAt: '2026-12-01T10:01:00.000Z' } });
  fixture.destination.localEntries['catimba:news-editorial:v1'] = destinationDraft;
  await h.dataPage(page, DESTINATION_URL); await h.seedOrigin(page, fixture.destination); panel = await appPanel(page, DESTINATION_URL);
  const before = await h.readOrigin(page); await uploadUI(panel, downloaded.file);
  expect(await h.readOrigin(page)).toEqual(before);
  const primary = panel.getByLabel('Estado principal a restaurar', { exact: true }); if (await primary.isVisible()) await primary.selectOption('memory');
  await panel.getByRole('button', { name: 'Restaurar neste navegador', exact: true }).click();
  await expect(panel.locator('.domain-migration__status')).toHaveAttribute('data-state', 'warning');
  const replace = panel.getByLabel('Autorizar substituição dos dados em conflito', { exact: true }); await expect(replace).toBeVisible();
  expect(await h.readOrigin(page)).toEqual(before); await replace.check();
  await panel.getByRole('button', { name: 'Confirmar substituição', exact: true }).click();
  await expect(panel.locator('.domain-migration__status')).toHaveAttribute('data-state', 'success');
  const restored = await h.readOrigin(page);
  for (const row of backup.localStorage) expect(restored.localEntries[row.key]).toBe(row.key === 'catimba:v2' ? backup.memoryState.raw : row.value);
  const beforeImport = JSON.parse(restored.archives.rows.find(row => row.kind === 'before-import').serialized); expect(authorMap(beforeImport)['catimba:news-editorial:v1']).toBe(destinationDraft);
  expect(restored.predictions.rows).toEqual(captured.predictions.rows); expect(restored.unrelated).toEqual(before.unrelated);
  await checkPostImportLock(page, panel); await UIEvidence(page, info, 'confirmed-before-reload', panel);
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), panel.getByRole('button', { name: 'Recarregar com os dados importados', exact: true }).click()]);
  const reloaded = await h.appState(page, DESTINATION_URL); expect(reloaded.predictions).toEqual(memory.predictions); expect(reloaded.results).toEqual(memory.results);
  const afterReload = await h.readOrigin(page); expect(afterReload.localEntries['catimba:news-editorial:v1']).toBe(fixture.source.localEntries['catimba:news-editorial:v1']); expect(afterReload.unrelated).toEqual(before.unrelated);
  await attach(info, 'domain-backup-ui-roundtrip', { downloadSHA256: downloaded.sha256, source: SOURCE_ORIGIN, destination: DESTINATION_ORIGIN, records: { localKeys: backup.localStorage.length, snapshots: backup.predictions.records.length }, data: 'Synthetic fixture; bytes saved by a real browser download and imported from that same file.' });
});

test('@backup adapter real não dá completude a campos de convidado ou composição IME ainda pendentes', async ({ page }, info) => {
  await page.addInitScript(() => { if (typeof HTMLDialogElement !== 'undefined') Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { value: undefined, configurable: true }); });
  const fixture = makeDomainBackupFixtures(); await h.dataPage(page, SOURCE_URL); await h.seedOrigin(page, fixture.source);
  const panel = await appPanel(page, SOURCE_URL), guest = page.locator('#guest-name'); await expect(guest).toHaveCount(1);
  await guest.evaluate(el => { el.value = 'Convidado ainda não aplicado'; }); await prepareUI(panel);
  await expect(panel.locator('.domain-migration__status')).toHaveAttribute('data-state', 'warning');
  await expect(panel.getByRole('button', { name: 'Baixar cópia parcial', exact: true })).toBeVisible();
  await guest.evaluate(el => { el.value = ''; el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })); });
  await prepareUI(panel); await expect(panel.getByRole('button', { name: 'Baixar cópia parcial', exact: true })).toBeVisible();
  await guest.evaluate(el => el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
  await prepareUI(panel); await expect(panel.getByRole('button', { name: 'Baixar backup', exact: true })).toBeVisible();
  await expect(panel.locator('.domain-migration__status')).not.toHaveAttribute('data-state', 'success');
  await UIEvidence(page, info, 'pending-fields-cleared', panel);
  await page.locator('.portal-header .site-sections-links').getByRole('link', { name: 'Notícias do seu clube', exact: true }).click();
  await page.locator('.news-room .news-headline').first().click();
  const reader = page.locator('.news-reader--inline'); await expect(reader).toBeVisible();
  await reader.getByRole('button', { name: 'Editar rascunho local', exact: true }).click();
  const draft = reader.getByLabel('Rascunho local do Catimba', { exact: true }), unsaved = 'Rascunho ainda aberto: preservar texto e zeros0.'; await draft.fill(unsaved);
  const url = page.url(), saved = await page.evaluate(() => localStorage.getItem('catimba:news-editorial:v1'));
  await page.locator('[data-domain-migration-link]').click(); await twoFrames(page);
  expect(page.url()).toBe(url); await expect(draft).toHaveValue(unsaved); await expect(reader).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('catimba:news-editorial:v1'))).toBe(saved);
});

test('@backup UI recaptura edição antes de baixar e exige nova ação quando a fonte passa a incompleta', async ({ page }, info) => {
  const fixture = makeDomainBackupFixtures(); await setup(page, SOURCE_URL, fixture.source);
  const panel = await h.mountIsolatedUI(page, SOURCE_URL), downloads = []; page.on('download', download => downloads.push(download));
  await prepareUI(panel);
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('catimba:v2')); state.predictions['brasileirao:2026:cbf:363'].tiba = [0, 0]; localStorage.setItem('catimba:v2', JSON.stringify(state));
    const key = 'catimba:news-editorial:v1', notes = JSON.parse(localStorage.getItem(key)); Object.values(notes)[0].text = 'Rascunho alterado depois de preparar.'; localStorage.setItem(key, JSON.stringify(notes));
  });
  const fresh = await downloadUI(page, panel, info, 'fresh-after-edit'), parsed = JSON.parse(fresh.bytes.toString('utf8'));
  expect(JSON.parse(authorMap(parsed)['catimba:v2']).predictions['brasileirao:2026:cbf:363'].tiba).toEqual([0, 0]); expect(authorMap(parsed)['catimba:news-editorial:v1']).toContain('Rascunho alterado depois de preparar.');
  await prepareUI(panel); await page.evaluate(({ names, value }) => { for (const name of names) localStorage.setItem(name, value); }, { names: unknownNames, value: unknownValue });
  await panel.getByRole('button', { name: 'Baixar backup', exact: true }).click(); await page.evaluate(() => globalThis.__domainBackupLastExport);
  await expect(panel.getByRole('button', { name: 'Baixar cópia parcial', exact: true })).toBeVisible(); expect(downloads).toHaveLength(1);
  await expect(panel.locator('.domain-migration__status')).toHaveAttribute('data-state', 'warning');
  const exportReview = panel.locator('.domain-migration__export .domain-migration__review-keys');
  await exportReview.locator(':scope > summary').click();
  await expect(exportReview.locator('code')).toHaveText([...unknownNames].sort());
  await expect(exportReview.locator('img')).toHaveCount(0);
  const partial = await downloadUI(page, panel, info, 'explicit-partial', 'Baixar cópia parcial');
  const partialBackup = JSON.parse(partial.bytes.toString('utf8')); expect(partialBackup.complete).toBe(false);
  expect(partialBackup.unrecognizedLocalStorageKeys).toEqual([...unknownNames].sort());
  expect(partial.bytes.toString('utf8')).not.toContain(unknownValue);
  const beforePartialImport = await h.readOrigin(page);
  await uploadUI(panel, { name: 'catimba-' + 'arquivo-com-nome-muito-longo-'.repeat(12) + '.json', mimeType: 'application/json', buffer: partial.bytes });
  const importReview = panel.locator('.domain-migration__import .domain-migration__review-keys');
  await importReview.locator(':scope > summary').click();
  await expect(importReview.locator('code')).toHaveText([...unknownNames].sort());
  await expect(importReview.locator('img')).toHaveCount(0);
  expect(await h.readOrigin(page)).toEqual(beforePartialImport);
  await expect(panel.getByRole('button', { name: 'Restaurar neste navegador', exact: true })).toBeDisabled();
  await expect(panel.locator('.domain-migration__status')).not.toHaveAttribute('data-state', 'success');
  await page.setViewportSize({ width: 180, height: 900 });
  const narrow = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  expect(narrow.scroll).toBeLessThanOrEqual(narrow.client + 1);
  for (const field of await panel.locator('input:visible,select:visible,button:visible').all()) { const r = await field.boundingBox(); expect(r.x).toBeGreaterThanOrEqual(-1); expect(r.x + r.width).toBeLessThanOrEqual(181); }
  await UIEvidence(page, info, 'partial-long-filename-180', panel);
  for (const code of await importReview.locator('code').all()) { const r = await code.boundingBox(); expect(r.x).toBeGreaterThanOrEqual(-1); expect(r.x + r.width).toBeLessThanOrEqual(181); }
  const longName = importReview.locator('code').filter({ hasText: unknownNames[1] });
  await longName.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(process.env.CUX_ARTIFACTS_DIR, 'visuals', `${info.project.name}-backup-unrecognized-names-180.png`) });
  delete partialBackup.unrecognizedLocalStorageKeys;
  await uploadUI(panel, { name: 'partial-v1-without-diagnostics.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(partialBackup)) });
  await expect(panel.locator('.domain-migration__import .domain-migration__review-keys')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Restaurar neste navegador', exact: true })).toBeDisabled();
  expect(await h.readOrigin(page)).toEqual(beforePartialImport);
});

test('@backup cancelamento não libera download tardio e perfil vazio não é apresentado como resgate confirmado', async ({ page }) => {
  const fixture = makeDomainBackupFixtures(); await setup(page, SOURCE_URL, fixture.destination, { fault: 'delayed-second-prepare', timeoutMs: 5000 });
  let panel = await h.mountIsolatedUI(page, SOURCE_URL); const downloads = []; page.on('download', download => downloads.push(download));
  const before = await h.readOrigin(page); await prepareUI(panel);
  await panel.getByRole('button', { name: 'Baixar backup', exact: true }).click();
  await expect.poll(() => page.evaluate(() => typeof globalThis.__domainBackupPrepareRelease)).toBe('function');
  await panel.getByRole('button', { name: 'Cancelar seleção', exact: true }).click();
  await page.evaluate(() => { globalThis.__domainBackupPrepareRelease(); return globalThis.__domainBackupLastExport; });
  await expect(panel.getByRole('button', { name: 'Baixar backup', exact: true })).toBeHidden(); expect(downloads).toHaveLength(0); expect(await h.readOrigin(page)).toEqual(before);
  await page.evaluate(() => globalThis.__domainMigrationUI.destroy()); await h.coreService(page, { siteURL: SOURCE_URL }); panel = await h.mountIsolatedUI(page, SOURCE_URL); await prepareUI(panel);
  await expect(panel.locator('.domain-migration__export [data-metric="predictions"] dd')).toHaveText('0');
  await expect(panel.locator('.domain-migration__export')).toContainText('Isso não comprova resgate dos dados de outro perfil');
  await expect(panel.locator('.domain-migration__status')).not.toHaveAttribute('data-state', 'success'); expect(downloads).toHaveLength(0);
});

test('@backup UI mantém quarentena em aviso com cópia original e bloqueia edição enquanto aguarda conferência', async ({ page }, info) => {
  const fixture = makeDomainBackupFixtures({ corruptSnapshot: true }), exported = await sourceFile(page, fixture);
  await setup(page, DESTINATION_URL, fixture.destination); const panel = await h.mountIsolatedUI(page, DESTINATION_URL);
  await uploadUI(panel, { name: 'qa-corrupt-snapshot.json', mimeType: 'application/json', buffer: Buffer.from(exported.serialized) });
  await panel.getByRole('button', { name: 'Restaurar neste navegador', exact: true }).click();
  await expect(panel.locator('.domain-migration__status')).toHaveAttribute('data-state', 'warning');
  await expect(panel.locator('.domain-migration__status')).toContainText('migração não está confirmada');
  await expect(panel.getByRole('button', { name: 'Recarregar para conferir', exact: true })).toBeVisible(); await expect(panel.getByRole('button', { name: 'Recarregar com os dados importados', exact: true })).toBeHidden();
  const after = await h.readOrigin(page); expect(after.predictions.rows).toHaveLength(2);
  const incoming = JSON.parse(after.archives.rows.find(row => row.kind === 'incoming').serialized); expect(incoming.predictions.records).toEqual(exported.backup.predictions.records);
  await checkPostImportLock(page, panel); await UIEvidence(page, info, 'quarantined-warning', panel);
});
