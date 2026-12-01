'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DATA_PAGE, SOURCE_ORIGIN, DESTINATION_ORIGIN, WWW_ORIGIN, PREDICTION_DATABASE, MIGRATION_DATABASE, UNRELATED_DATABASE } = require('./domain-backup-fixtures.cjs');

function realValidatorSource() {
  const app = fs.readFileSync(path.join(process.env.CATIMBA_SOURCE_DIR, 'app.js'), 'utf8');
  const start = app.indexOf('const blankState ='), end = app.indexOf('function recoverWarning');
  if (start < 0 || end <= start) throw Error('The real application validator extraction boundary changed.');
  const catalog = JSON.parse(fs.readFileSync(path.join(process.env.CATIMBA_SOURCE_DIR, 'club-catalog-data.json'), 'utf8')).clubs;
  const teams = catalog.filter(club => club.memberships.some(row => row.competition === 'brasileirao' && String(row.season || club.season) === '2026')).map(club => club.name);
  return { source: app.slice(start, end), teams };
}
async function coreService(page, { siteURL, state = null, fault = '', timeoutMs = 1000 } = {}) {
  const validator = realValidatorSource(), moduleURL = new URL('domain-backup.js', siteURL).href;
  return page.evaluate(async ({ validator, moduleURL, state, fault, timeoutMs }) => {
    const api = await import(moduleURL);
    const validate = new Function('brazilTeams2026', validator.source + ';return {validateState,blankState};')(validator.teams);
    const native = localStorage, stores = api.createDomainBackupStores(indexedDB, { timeoutMs });
    let quotaThrown = false, writes = 0, prepareCalls = 0;
    const storage = {
      get length() { if (fault === 'local-read') throw new DOMException('Injected read denial', 'SecurityError'); return native.length; },
      key: index => native.key(index), getItem: key => native.getItem(key), removeItem: key => native.removeItem(key),
      setItem(key, value) { if (fault === 'quota' && ++writes === 3 && !quotaThrown) { quotaThrown = true; throw new DOMException('Injected quota failure', 'QuotaExceededError'); } native.setItem(key, value); },
    };
    if (fault === 'prediction-read') stores.predictions.read = async () => ({ ok: false, reason: 'injected-read-denial' });
    if (fault === 'prediction-write') stores.predictions.append = async () => ({ ok: false, reason: 'injected-transaction-failure' });
    if (fault === 'archive-write') stores.archives.append = async () => ({ ok: false, reason: 'injected-archive-failure' });
    if (fault === 'timeout') stores.predictions.read = () => new Promise(() => {});
    if (fault === 'concurrent') {
      const append = stores.archives.append;
      stores.archives.append = async rows => { const result = await append(rows); native.setItem('catimba:v2', JSON.stringify({ ...validate.blankState(), updatedAt: '2026-12-01T10:01:00.000Z' })); return result; };
    }
    globalThis.__domainBackupQA = {
      api, validate,
      service: api.createDomainBackup({ storage, stores, origin: location.href, timeoutMs,
        prepare: () => fault === 'delayed-prepare' || fault === 'delayed-second-prepare' && ++prepareCalls > 1 ? new Promise(resolve => { globalThis.__domainBackupPrepareRelease = () => resolve({ ok: true, pending: false }); }) : Promise.resolve({ ok: true, pending: fault === 'pending-fields' }),
        flush: async () => { if (fault === 'flush') throw Error('Injected flush denial'); },
        getCurrentState: () => fault === 'invalid-memory' ? {} : state || (() => { const raw = native.getItem('catimba:v2'); return raw ? JSON.parse(raw) : validate.blankState(); })(),
        validateState: validate.validateState }),
    };
    const exportBackup = globalThis.__domainBackupQA.service.exportBackup;
    globalThis.__domainBackupQA.service.exportBackup = () => { const result = exportBackup(); globalThis.__domainBackupLastExport = result; return result; };
    return { origin: location.origin, stateValid: state === null || validate.validateState(state) };
  }, { validator, moduleURL, state, fault, timeoutMs });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.cjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2' };
const DATA_HTML = '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Catimba · dados isolados de QA</title><body><main><h1>Dados isolados de QA</h1><p>Página virtual do harness, sem scripts do app e sem transporte externo.</p></main></body></html>';
async function installVirtualOrigins(context, { fixtures = {} } = {}) {
  const root = fs.realpathSync(process.env.CATIMBA_SOURCE_DIR), served = [], blocked = [];
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    const prefix = url.origin === SOURCE_ORIGIN ? '/catimba' : [DESTINATION_ORIGIN, WWW_ORIGIN].includes(url.origin) ? '' : null;
    if (prefix === null || !['GET', 'HEAD'].includes(request.method()) || prefix && url.pathname !== prefix && !url.pathname.startsWith(prefix + '/')) {
      blocked.push({ method: request.method(), url: url.href, resource: request.resourceType() }); return route.abort('blockedbyclient');
    }
    const headers = { 'cache-control': 'no-store' };
    try {
      if (prefix && url.pathname === prefix) return route.fulfill({ status: 301, headers: { ...headers, location: url.origin + prefix + '/' + url.search }, body: '' });
      const pathname = decodeURIComponent(url.pathname.slice(prefix.length) || '/');
      if (pathname === DATA_PAGE) return route.fulfill({ status: 200, contentType: MIME['.html'], headers, body: request.method() === 'HEAD' ? '' : DATA_HTML });
      const parts = pathname.split('/');
      if (parts.some(part => part.startsWith('.')) || ['qa', 'output', 'node_modules', 'scripts', 'docs'].includes(parts[1])) throw Error('Not a public application file');
      if (Object.hasOwn(fixtures, pathname)) return route.fulfill({ status: 200, contentType: MIME['.json'], headers, body: request.method() === 'HEAD' ? '' : JSON.stringify(fixtures[pathname]) });
      const requested = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
      let file = fs.realpathSync(requested); if (fs.statSync(file).isDirectory()) file = fs.realpathSync(path.join(file, 'index.html'));
      if (!file.startsWith(root + path.sep) || !MIME[path.extname(file)] || !fs.statSync(file).isFile()) throw Error('Outside immutable public application source');
      const body = fs.readFileSync(file);
      served.push({ origin: url.origin, path: pathname, bytes: body.length, sha256: crypto.createHash('sha256').update(body).digest('hex') });
      return route.fulfill({ status: 200, contentType: MIME[path.extname(file)], headers, body: request.method() === 'HEAD' ? Buffer.alloc(0) : body });
    } catch { return route.fulfill({ status: 404, contentType: 'text/plain', headers, body: 'Not found in immutable public application source' }); }
  });
  return { served, blocked };
}

async function dataPage(page, siteURL) {
  const url = new URL(DATA_PAGE.slice(1), siteURL);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  if (new URL(page.url()).origin !== new URL(siteURL).origin) throw Error('Backup QA data page changed origin.');
}
async function seedOrigin(page, fixture) {
  await page.evaluate(async ({ fixture, prediction, unrelated }) => {
    // A new test context owns these origins. Never call localStorage.clear().
    for (const [key, value] of Object.entries({ ...fixture.localEntries, ...fixture.unrelatedEntries })) localStorage.setItem(key, value);
    const write = (schema, rows) => new Promise((resolve, reject) => {
      const request = indexedDB.open(schema.name, schema.version);
      request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(schema.store)) request.result.createObjectStore(schema.store, { keyPath: schema.keyPath }); };
      request.onerror = () => reject(request.error || Error('Fixture database open failed'));
      request.onblocked = () => reject(Error('Fixture database unexpectedly blocked'));
      request.onsuccess = () => {
        const db = request.result, transaction = db.transaction(schema.store, 'readwrite');
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = transaction.onerror = () => { db.close(); reject(transaction.error || Error('Fixture write failed')); };
        for (const row of rows) transaction.objectStore(schema.store).put(row);
      };
    });
    if (fixture.createPredictionDatabase !== false) await write(prediction, fixture.snapshots);
    await write(unrelated, fixture.unrelatedRows);
  }, { fixture, prediction: PREDICTION_DATABASE, unrelated: UNRELATED_DATABASE });
}
async function readOrigin(page) {
  return page.evaluate(async ({ prediction, migration, unrelated }) => {
    const localEntries = Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).sort().map(key => [key, localStorage.getItem(key)]));
    const read = schema => new Promise((resolve, reject) => {
      const request = indexedDB.open(schema.name, schema.version); let absent = false;
      request.onupgradeneeded = () => { absent = true; request.transaction.abort(); };
      request.onerror = () => absent ? resolve({ exists: false, rows: [] }) : reject(request.error || Error('Readback database failed'));
      request.onblocked = () => reject(Error('Readback database blocked'));
      request.onsuccess = () => {
        const db = request.result; if (!db.objectStoreNames.contains(schema.store)) { db.close(); reject(Error('Readback store missing')); return; }
        const transaction = db.transaction(schema.store, 'readonly'), get = transaction.objectStore(schema.store).getAll(); let rows;
        get.onsuccess = () => { rows = get.result; };
        transaction.oncomplete = () => { db.close(); resolve({ exists: true, rows: rows.sort((a, b) => String(a.id).localeCompare(String(b.id))) }); };
        transaction.onabort = transaction.onerror = () => { db.close(); reject(transaction.error || Error('Readback transaction failed')); };
      };
    });
    return { origin: location.origin, localEntries, predictions: await read(prediction), archives: await read(migration), unrelated: await read(unrelated) };
  }, { prediction: PREDICTION_DATABASE, migration: MIGRATION_DATABASE, unrelated: UNRELATED_DATABASE });
}
async function saveActualDownload(download, info, label) {
  const directory = path.join(process.env.CUX_ARTIFACTS_DIR, 'backup-downloads'); fs.mkdirSync(directory, { recursive: true });
  const suggested = download.suggestedFilename(), extension = path.extname(suggested).replace(/[^.a-zA-Z0-9]/g, '') || '.bin';
  const file = path.join(directory, `${info.project.name}-${info.testId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-80)}-${label}${extension}`);
  await download.saveAs(file); const failure = await download.failure(); if (failure) throw Error('Actual backup download failed: ' + failure);
  const bytes = fs.readFileSync(file); if (!bytes.length) throw Error('The downloaded backup file is empty.');
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  await info.attach(label + '-download.json', { body: Buffer.from(JSON.stringify({ file, suggestedFilename: suggested, bytes: bytes.length, sha256 })), contentType: 'application/json' });
  return { file, bytes, sha256, suggestedFilename: suggested };
}
async function mountIsolatedUI(page, siteURL) {
  const index = fs.readFileSync(path.join(process.env.CATIMBA_SOURCE_DIR, 'index.html'), 'utf8');
  const styles = [...index.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi)].map(match => /href=["']([^"']+)["']/.exec(match[0])?.[1]).filter(Boolean).map(href => new URL(href, siteURL).href);
  const moduleURL = new URL('domain-migration-ui.js', siteURL).href;
  await page.evaluate(async ({ styles, moduleURL }) => {
    await Promise.all(styles.map(href => new Promise(resolve => { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = href; link.onload = link.onerror = resolve; document.head.append(link); })));
    const { mountDomainMigration } = await import(moduleURL), host = document.createElement('section'); host.id = 'qa-domain-migration-host';
    let main = document.getElementById('main-content'); if (!main) { main = document.createElement('main'); main.id = 'main-content'; document.body.append(main); }
    document.body.dataset.siteSection = 'picks'; main.append(host);
    globalThis.__domainMigrationUI = mountDomainMigration(host, { createService: () => globalThis.__domainBackupQA.service });
    globalThis.__domainMigrationUI.element.open = true;
  }, { styles, moduleURL });
  return page.locator('.domain-migration');
}
async function appState(page, siteURL) {
  const portal = fs.readFileSync(path.join(process.env.CATIMBA_SOURCE_DIR, 'portal.js'), 'utf8');
  const reference = /sportsPromise=import\(['"]([^'"]+)['"]\)/.exec(portal)?.[1];
  if (!reference) throw Error('The portal motor singleton reference changed.');
  return page.evaluate(async url => { const app = await import(url), hooks = app.getDomainMigrationHooks(); await hooks.flush(); return hooks.getCurrentState(); }, new URL(reference, siteURL).href);
}
module.exports = { realValidatorSource, installVirtualOrigins, dataPage, seedOrigin, readOrigin, coreService, saveActualDownload, mountIsolatedUI, appState };
