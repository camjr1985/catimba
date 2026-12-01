'use strict';
// Published portal/app, without a candidate overlay. Linux Actions only.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ROOT = fs.realpathSync(process.env.CATIMBA_SOURCE_DIR || path.resolve(__dirname, '../../..'));
require(path.join(ROOT, 'qa/remote-only.cjs'))();
const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });
const news = require(path.join(ROOT, 'qa/news-fixtures.cjs'));
const ORIGIN = 'http://127.0.0.1:8765';
const GAME_ID = 'brasileirao:2026:cbf:371';
const MARKER = 'other-project:staging-disabled-qa';
const PUBLIC_APP_BLOB = '573bc8aa5e075e021f1ba822850e04b3a787faca';
const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const appReference = /sportsPromise\s*=\s*import\(['"]([^'"]+)['"]\)/.exec(portal)?.[1];
if (!appReference) throw Error('The actual portal singleton app reference is required.');
const APP_URL = new URL(appReference, ORIGIN + '/portal.js').href;
const stagingPath = '/' + path.relative(ROOT, __dirname).split(path.sep).join('/') + '/';
const ENTRY_URL = new URL(stagingPath + 'shared-picks-staging-entry.js', ORIGIN).href;
const CONFIG_URL = new URL(stagingPath + 'shared-picks-staging-config.json', ORIGIN).href;
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const blob = value => crypto.createHash('sha1').update('blob ' + value.length + '\0').update(value).digest('hex');
const seed = { version: 2, participants: [{ id: 'carlinhos', name: 'Carlinhos' }, { id: 'tiba', name: 'Tiba' }],
  predictions: { [GAME_ID]: { carlinhos: [77, 77], tiba: [88, 88] } }, results: {}, champions: {},
  tournamentChampions: {}, lineups: {}, teamLineups: {}, legacy: {}, updatedAt: '2026-12-01T10:00:00.000Z' };

const score = (page, participant = 'carlinhos', index = 0) =>
  page.locator(`#games input[data-match-id="${GAME_ID}"][data-participant-id="${participant}"][data-score-index="${index}"]`);
function firebaseRequest(url) {
  return /(?:^|\.)(?:firebaseapp\.com|firebaseio\.com|firebasedatabase\.app)$/.test(url.hostname)
    || /^(?:identitytoolkit|securetoken|firestore|oauth2)\.googleapis\.com$/.test(url.hostname)
    || url.hostname === 'accounts.google.com'
    || url.hostname === 'www.googleapis.com' && /identitytoolkit/.test(url.pathname)
    || /(?:^|\.)gstatic\.com$/.test(url.hostname) && /\/firebasejs\//.test(url.pathname)
    || /\/firebase\/(?:firebase-sdk-loader|firebase-adapter)\.js$/.test(url.pathname);
}
async function install(page) {
  const observed = { appRequests: [], entryRequests: [], configRequests: [], firebaseRequests: [], blocked: [], pageErrors: [], unexpectedPages: [] };
  page.context().on('page', other => { if (other !== page) { observed.unexpectedPages.push({ url: other.url() }); other.on('pageerror', error => observed.pageErrors.push(error.message)); } });
  page.on('pageerror', error => observed.pageErrors.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname === '/app.js') observed.appRequests.push(url.href);
    if (url.href === ENTRY_URL) observed.entryRequests.push(url.href);
    if (url.href === CONFIG_URL) observed.configRequests.push(url.href);
  });
  await news.install(page, { clearStorage: false });
  await page.addInitScript(({ origin, seed, marker }) => {
    if (location.origin !== origin || window.top !== window) return;
    localStorage.setItem('catimba:v2', JSON.stringify(seed));
    localStorage.setItem(marker, 'Synthetic unrelated marker: preserve exact bytes.');
  }, { origin: ORIGIN, seed, marker: MARKER });
  // Context guard also covers an unexpected popup; it can never reach Google
  // or another external service even if the disabled-entry regression fails.
  await page.context().route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (firebaseRequest(url)) { observed.firebaseRequests.push({ url: url.href, method: request.method(), resource: request.resourceType() }); return route.abort('blockedbyclient'); }
    if (url.origin !== ORIGIN) { observed.blocked.push({ url: url.href, resource: request.resourceType() }); return route.abort('blockedbyclient'); }
    return route.fallback();
  });
  await page.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (firebaseRequest(url)) {
      observed.firebaseRequests.push({ url: url.href, method: request.method(), resource: request.resourceType() });
      return route.abort('blockedbyclient');
    }
    if (url.origin === ORIGIN || /\/news(?:-editorial)?-data\.json$/.test(url.pathname)) return route.fallback();
    observed.blocked.push({ url: url.href, resource: request.resourceType() });
    return route.abort('blockedbyclient');
  });
  await page.goto('/?secao=picks&producao=1', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('body')).toHaveAttribute('data-site-section', 'picks');
  await expect(page.locator('#games > article')).toHaveCount(10);
  await expect(score(page)).toHaveValue('77');
  return observed;
}

test('@staging-disabled entrada desativada é inerte no app publicado, inclusive após mutação externa e dispose', async ({ page, browser }, info) => {
  const appBytes = fs.readFileSync(path.join(ROOT, 'app.js'));
  expect(blob(appBytes)).toBe(PUBLIC_APP_BLOB);
  expect(appBytes.toString('utf8')).not.toContain('getSharedPicksHooks');
  const configBytes = fs.readFileSync(path.join(__dirname, 'shared-picks-staging-config.json'));
  const actualConfig = JSON.parse(configBytes);
  expect(actualConfig.enabled).toBe(false);
  expect(actualConfig.roomId).toBe('brasileirao-2026');
  expect(actualConfig.fixtureIds).toHaveLength(20);
  expect(new Set(actualConfig.fixtureIds).size).toBe(20);
  expect([...actualConfig.fixtureIds].sort()).toEqual(Array.from({ length: 20 }, (_, i) => `brasileirao:2026:cbf:${361 + i}`).sort());
  expect(Object.keys(actualConfig.firebase).sort()).toEqual(['apiKey', 'appId', 'authDomain', 'projectId']);
  const observed = await install(page);
  const result = await page.evaluate(async ({ appURL, entryURL, configURL, marker }) => {
    const app = await import(appURL); // Exact URI already loaded by portal.js.
    if ('getSharedPicksHooks' in app) throw Error('This scenario requires the published app without the feature.');
    await app.getDomainMigrationHooks().flush();
    const configResponse = await fetch(configURL, { cache: 'no-store' });
    if (!configResponse.ok) throw Error('The actual first-party disabled configuration was not served.');
    const config = await configResponse.json(), serializedConfig = JSON.stringify(config);
    const { createSharedPicksStagingEntry } = await import(entryURL);
    const container = document.createElement('section'); container.id = 'qa-staging-disabled-container';
    document.getElementById('predictions-section').prepend(container);
    const before = { raw: localStorage.getItem('catimba:v2'), marker: localStorage.getItem(marker), state: app.getDomainMigrationHooks().getCurrentState() };
    const mutations = [], observer = new MutationObserver(rows => mutations.push(...rows.map(row => row.type)));
    observer.observe(container, { attributes: true, childList: true, subtree: true });
    const calls = [], counters = { mountExperience: 0, loadFirebaseModule: 0, storageReads: 0 };
    const entry = createSharedPicksStagingEntry({ config, app, container, storage: localStorage });
    const initial = entry.getState();
    const three = async label => {
      const results = await Promise.all([entry.activate(), entry.activate(), entry.activate()]);
      calls.push({ phase: label, results }); return results;
    };
    await three('concurrent-disabled');
    calls.push({ phase: 'repeated-disabled', results: [await entry.activate(), await entry.activate()] });
    // Mutate only this caller-owned object, never the served JSON or a runtime flag.
    config.enabled = true;
    config.firebase.authDomain = 'do-not-connect.qa-disabled.invalid';
    config.firebase = { apiKey: 'QA_MUTATED_DO_NOT_CONNECT', authDomain: 'external.qa-disabled.invalid', projectId: 'qa-disabled-external', appId: 'qa-do-not-initialize' };
    await three('externally-mutated-original');
    const mutated = entry.getState(), localResult = entry.useLocalMode();
    entry.destroy(); entry.destroy();
    const afterDestroy = entry.getState(), disposedResult = await entry.activate();
    // A second instance verifies cleanup released only its registration. Traps
    // observe attempted factories/storage; they cannot make a false branch pass.
    const trapEntry = createSharedPicksStagingEntry({ config: JSON.parse(serializedConfig), app, container,
      storage: new Proxy({}, { get() { counters.storageReads++; throw Error('Disabled entry must not read storage.'); } }),
      mountExperience() { counters.mountExperience++; throw Error('Disabled entry must not mount an experience.'); },
      loadFirebaseModule() { counters.loadFirebaseModule++; throw Error('Disabled entry must not load Firebase.'); } });
    const trappedResults = await Promise.all([trapEntry.activate(), trapEntry.activate(), trapEntry.activate()]);
    trapEntry.destroy(); const trappedDisposed = await trapEntry.activate();
    await Promise.resolve(); observer.disconnect();
    const after = { raw: localStorage.getItem('catimba:v2'), marker: localStorage.getItem(marker), state: app.getDomainMigrationHooks().getCurrentState() };
    globalThis.__disabledStagingQA = { app, entry, trapEntry, before, calls, counters };
    return { before, after, initial, mutated, afterDestroy, calls, localResult, disposedResult, trappedResults, trappedDisposed, counters, mutations,
      containerChildren: container.childNodes.length, sharedPanels: document.querySelectorAll('.shared-picks,.shared-picks-experience').length,
      hasSharedHooks: 'getSharedPicksHooks' in app, origin: location.origin, enabledInOriginalAfterMutation: config.enabled };
  }, { appURL: APP_URL, entryURL: ENTRY_URL, configURL: CONFIG_URL, marker: MARKER });
  const inactive = { enabled: false, phase: 'inactive', code: 'feature-disabled', mode: 'not-started', hasExperience: false, destroyed: false };
  expect(result.initial).toEqual(inactive); expect(result.mutated).toEqual(inactive);
  expect(result.enabledInOriginalAfterMutation).toBe(true);
  for (const phase of result.calls) for (const outcome of phase.results) expect(outcome).toEqual({ ok: false, code: 'feature-disabled' });
  for (const outcome of result.trappedResults) expect(outcome).toEqual({ ok: false, code: 'feature-disabled' });
  expect(result.localResult).toEqual({ ok: false, code: 'not-active' });
  expect(result.disposedResult).toEqual({ ok: false, code: 'destroyed' });
  expect(result.trappedDisposed).toEqual({ ok: false, code: 'destroyed' });
  expect(result.afterDestroy).toEqual({ ...inactive, phase: 'destroyed', code: 'destroyed', destroyed: true });
  expect(result.counters).toEqual({ mountExperience: 0, loadFirebaseModule: 0, storageReads: 0 });
  expect(result.mutations).toEqual([]); expect(result.containerChildren).toBe(0); expect(result.sharedPanels).toBe(0); expect(result.hasSharedHooks).toBe(false);
  expect(result.after).toEqual(result.before); // Exact bytes before any intentional local edit.
  await expect(score(page)).toBeVisible(); await expect(score(page)).toBeEditable();
  await expect(score(page, 'tiba')).toBeEditable(); await expect(page.locator('#guest-form')).toBeVisible();
  await expect(page.locator('#guest-name')).toBeEditable();
  // Real user actions remain local and functional. Their deliberate writes are
  // checked separately from the zero-effect construction/activation phase.
  await score(page).fill('99'); await score(page, 'carlinhos', 1).fill('12'); await score(page, 'carlinhos', 1).press('Tab');
  await page.locator('#guest-name').fill('Convidado QA inativo');
  await page.locator('#guest-form').getByRole('button', { name: 'Adicionar convidado', exact: true }).click();
  const edited = await page.evaluate(async marker => {
    const q = globalThis.__disabledStagingQA; await q.app.getDomainMigrationHooks().flush();
    const before = { raw: localStorage.getItem('catimba:v2'), marker: localStorage.getItem(marker) };
    const inactive = await q.entry.activate(), after = { raw: localStorage.getItem('catimba:v2'), marker: localStorage.getItem(marker) };
    return { before, after, inactive, state: q.app.getDomainMigrationHooks().getCurrentState(), counters: q.counters,
      sharedPanels: document.querySelectorAll('.shared-picks,.shared-picks-experience').length };
  }, MARKER);
  expect(edited.state.predictions[GAME_ID]).toEqual({ carlinhos: [99, 12], tiba: [88, 88] });
  expect(edited.state.participants.filter(person => person.name === 'Convidado QA inativo')).toHaveLength(1);
  expect(JSON.parse(edited.before.raw).predictions[GAME_ID]).toEqual(edited.state.predictions[GAME_ID]);
  expect(edited.before.marker).toBe(result.before.marker); expect(edited.after).toEqual(edited.before);
  expect(edited.inactive).toEqual({ ok: false, code: 'destroyed' }); expect(edited.counters).toEqual(result.counters); expect(edited.sharedPanels).toBe(0);
  expect(observed.appRequests).toEqual([APP_URL]); expect(observed.entryRequests).toEqual([ENTRY_URL]); expect(observed.configRequests).toEqual([CONFIG_URL]);
  expect(observed.firebaseRequests).toEqual([]); expect(observed.pageErrors).toEqual([]); expect(observed.unexpectedPages).toEqual([]);
  await info.attach('staging-disabled-evidence.json', { body: Buffer.from(JSON.stringify({ sourceRef: process.env.CUX_SOURCE_REF,
    browser: info.project.name, browserVersion: browser.version(), platform: process.platform, origin: result.origin,
    appURL: APP_URL, appBlob: blob(appBytes), entryURL: ENTRY_URL, configURL: CONFIG_URL, configSHA256: hash(configBytes),
    configVersion: actualConfig.version, configEnabled: actualConfig.enabled, roomId: actualConfig.roomId, fixtureCount: actualConfig.fixtureIds.length,
    firebasePublicFieldNames: Object.keys(actualConfig.firebase).sort(), calls: result.calls, counters: result.counters,
    disabledState: result.initial, disposedState: result.afterDestroy, exactAuthorBytesPreservedBeforeUserEdits: result.before.raw === result.after.raw,
    markerPreserved: edited.after.marker === result.before.marker, localEditing: { score: edited.state.predictions[GAME_ID], guestAdded: true }, observed,
    scope: 'One disabled-entry scenario in each engine; published app only, no overlay, no real Auth/SDK/backend. No baseline 66 browser tests or 192 Node tests are claimed by this run.' }, null, 2)), contentType: 'application/json' });
});
