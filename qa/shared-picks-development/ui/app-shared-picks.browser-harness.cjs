'use strict';
// Cloud-only transport for the real portal/candidate instance. No SDK, backend,
// production storage, real CounterAPI request or alternate app bootstrap is used.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = fs.realpathSync(process.env.CATIMBA_SOURCE_DIR || path.resolve(__dirname, '../../..'));
const ORIGIN = 'http://127.0.0.1:8765';
const GAME_ID = 'brasileirao:2026:cbf:371';
const candidatePath = path.join(__dirname, 'app-shared-picks.candidate.js');
const candidate = fs.readFileSync(candidatePath);
const CANDIDATE_SHA256 = crypto.createHash('sha256').update(candidate).digest('hex');
const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const appImport = portal.match(/sportsPromise\s*=\s*import\(['"]([^'"]+)['"]\)/)?.[1];
if (!appImport) throw Error('The portal app import must be derived from its real source');
const APP_URL = new URL(appImport, ORIGIN + '/portal.js').href;
if (new URL(APP_URL).pathname !== '/app.js') throw Error('Unexpected portal app entry');
const AUTHOR_KEYS = ['catimba:v2', 'catimba:news-editorial:v1', 'other-project:shared-picks-qa'];
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8' };

function makeFixture({includeGuest=false}={}) {
  const { makeDomainBackupFixtures } = require(path.join(ROOT, 'qa/domain-backup-fixtures.cjs'));
  const existing = makeDomainBackupFixtures();
  const state = JSON.parse(existing.source.localEntries['catimba:v2']);
  state.legacy = {};
  state.predictions[GAME_ID] = { carlinhos: [77, 77], tiba: [88, 88] };
  if(includeGuest){state.participants.push({id:'guest-qa-local',name:'Convidado QA'});state.predictions[GAME_ID]['guest-qa-local']=[66,66];}
  const entries = {
    'catimba:v2': JSON.stringify(state),
    'catimba:news-editorial:v1': existing.source.localEntries['catimba:news-editorial:v1'],
    'other-project:shared-picks-qa': 'Synthetic unrelated project data: preserve exact bytes.',
  };
  const now = new Date().toISOString();
  const articleURL = 'https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/01/qa-shared-candidate.ghtml';
  const news = { version: 1, updatedAt: now, maxItems: 1800, items: [{ id: articleURL, url: articleURL,
    title: 'QA isolado: preparação sintética do Flamengo', sourceId: 'ge', sourceName: 'ge', publishedAt: now,
    topic: 'futebol', region: 'brasil', clubIds: ['flamengo'], imageUrl: null,
    sourceBrief: 'Fixture de interface. Não representa uma notícia real.', author: 'QA sintético' }],
    clubFeeds: [{ clubId: 'flamengo', available: true }], sources: [{ id: 'ge', lastSuccessAt: now, error: null }] };
  const editorial = { version: 1, updatedAt: now, items: [{ url: articleURL, checkedAt: 'fixture de QA',
    paragraphs: ['Conteúdo sintético exclusivo para o teste do portal real. Nenhuma reportagem ou dado privado é publicado.'] }] };
  return { entries, state, news, editorial };
}

async function installTransport(context, page, options={}) {
  require(path.join(ROOT, 'qa/remote-only.cjs'))();
  const fixture = makeFixture(options);
  const transport = { appRequests: [], served: [], blocked: [], assetErrors: [], pageErrors: [], consoleErrors: [] };
  page.on('pageerror', error => transport.pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') transport.consoleErrors.push(message.text()); });
  await context.addInitScript(({ origin, entries }) => {
    if (location.origin !== origin || window.top !== window) return;
    if (sessionStorage.getItem('shared-candidate-qa-seeded') === 'yes') return;
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
    sessionStorage.setItem('shared-candidate-qa-seeded', 'yes');
  }, { origin: ORIGIN, entries: fixture.entries });
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== ORIGIN || !['GET', 'HEAD'].includes(request.method())) {
      transport.blocked.push({ url: url.href, method: request.method(), resourceType: request.resourceType() });
      return route.abort('blockedbyclient');
    }
    if (url.pathname === '/app.js') {
      transport.appRequests.push(url.href);
      return route.fulfill({ contentType: mime['.js'], body: candidate });
    }
    if (url.pathname === '/news-data.json') return route.fulfill({ json: fixture.news });
    if (url.pathname === '/news-editorial-data.json') return route.fulfill({ json: fixture.editorial });
    try {
      const decoded = decodeURIComponent(url.pathname);
      if (decoded.includes('\0') || /(?:^|\/)\.(?:git|aws|codex|agents)(?:\/|$)/i.test(decoded)) throw Error('Forbidden path');
      let filename = path.resolve(ROOT, '.' + decoded);
      if (filename !== ROOT && !filename.startsWith(ROOT + path.sep)) throw Error('Path escaped source root');
      if (fs.statSync(filename).isDirectory()) filename = path.join(filename, 'index.html');
      filename = fs.realpathSync(filename);
      if (!filename.startsWith(ROOT + path.sep) || !mime[path.extname(filename).toLowerCase()]) throw Error('Unsupported asset');
      const body = fs.readFileSync(filename);
      transport.served.push(url.pathname);
      return route.fulfill({ contentType: mime[path.extname(filename).toLowerCase()], body });
    } catch (error) {
      transport.assetErrors.push({ pathname: url.pathname, reason: error.code || error.message });
      return route.fulfill({ status: 404, contentType: 'text/plain', body: 'Synthetic QA: unavailable local asset' });
    }
  });
  return { fixture, transport };
}

async function bootCandidate(page) {
  await page.goto('/?secao=picks&producao=1', { waitUntil: 'domcontentloaded' });
  // This imports the exact URL already requested by ensureSports, so module
  // caching reuses that app. Importing the staging candidate path is forbidden.
  return page.evaluate(async ({ appURL, gameId, keys }) => {
    const app = await import(appURL);
    if (typeof app.getSharedPicksHooks !== 'function') throw Error('The real portal did not load the candidate hooks');
    await app.getDomainMigrationHooks().flush();
    const hooks = app.getSharedPicksHooks();
    const localState = app.getDomainMigrationHooks().getCurrentState();
    const before = Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)]));
    const qa = { app, hooks, gameId, before, localState, calls: [], allowed: true, drafts: new Map(), events: [] };
    qa.stop = hooks.subscribeSelection(selection => qa.events.push(structuredClone(selection)));
    globalThis.__candidateQA = qa;
    return { before, localState, selection: hooks.getSelection(), backupStatus: hooks.getBackupStatus(), appURL };
  }, { appURL: APP_URL, gameId: GAME_ID, keys: AUTHOR_KEYS });
}

async function installPolicy(page, { verified = false } = {}) {
  return page.evaluate(({ verified }) => {
    const qa = globalThis.__candidateQA;
    qa.view = { contextId: 'qa-auth-c1/selection-1', status: 'verified', participantId: 'carlinhos',
      canEdit: verified, hasServerSnapshot: verified,
      confirmedPredictions: verified ? { [qa.gameId]: { carlinhos: [0, 1], tiba: [2, 3] } } : {}, ownDrafts: [] };
    qa.lease = qa.hooks.installSharedPolicy({
      fixtureIds: qa.hooks.getCanonicalFixtures({ competition: 'brasileirao', season: '2026' }).map(game => game.id),
      canEdit: () => qa.allowed,
      onDraft: payload => {
        qa.calls.push(structuredClone(payload));
        qa.drafts.set(payload.matchId, [...payload.score]);
        qa.view = { ...qa.view, ownDrafts: [...qa.drafts].map(([matchId, score]) => ({ matchId, score })) };
        qa.hooks.updateSharedPolicy(qa.lease, qa.view);
        return { ok: true }; // Only a local draft acknowledgement, never online.
      },
    });
    const installed = qa.hooks.getBackupStatus();
    if (!verified) return { installed, checking: true };
    return { installed, updated: qa.hooks.updateSharedPolicy(qa.lease, qa.view) };
  }, { verified });
}

async function updatePolicy(page, patch) {
  return page.evaluate(patch => {
    const qa = globalThis.__candidateQA;
    qa.view = { ...qa.view, ...patch };
    return qa.hooks.updateSharedPolicy(qa.lease, qa.view);
  }, patch);
}

async function inspect(page) {
  return page.evaluate(keys => {
    const qa = globalThis.__candidateQA;
    return { localEntries: Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])),
      localState: qa.app.getDomainMigrationHooks().getCurrentState(), calls: structuredClone(qa.calls),
      selection: qa.hooks.getSelection(), events: structuredClone(qa.events), backupStatus: qa.hooks.getBackupStatus() };
  }, AUTHOR_KEYS);
}

const score = (page, participant = 'carlinhos', index = 0, matchId = GAME_ID) =>
  page.locator(`#games input[data-match-id="${matchId}"][data-participant-id="${participant}"][data-score-index="${index}"]`);
const readout = (page, participant = 'tiba', index = 0, matchId = GAME_ID) =>
  score(page, participant, index, matchId).locator('..').locator('output');

async function screenshot(page, info, label) {
  const directory = path.join(process.env.CUX_ARTIFACTS_DIR || info.outputDir, 'visuals');
  fs.mkdirSync(directory, { recursive: true });
  const filename = path.join(directory, `${info.project.name}-candidate-${label}.png`);
  await page.screenshot({ path: filename, fullPage: false });
  await info.attach(`candidate-${label}`, { path: filename, contentType: 'image/png' });
}

async function attachEvidence(info, transport, details) {
  const evidence = { sourceRef: process.env.CUX_SOURCE_REF || null, project: info.project.name,
    candidateSHA256: CANDIDATE_SHA256, appURL: APP_URL,
    scope: 'Real portal and candidate hooks with a manually installed synthetic policy. No real Auth/core/backend.',
    limitations: ['IME events are simulated; no physical keyboard or native composition engine.',
      'Google popup, Firestore Rules, online ACKs and backup adapter integration are outside this scenario.'],
    ...details, transport };
  const body = Buffer.from(JSON.stringify(evidence, null, 2));
  await info.attach('real-candidate-evidence', { body, contentType: 'application/json' });
  const directory = path.join(process.env.CUX_ARTIFACTS_DIR || info.outputDir, 'candidate-evidence');
  fs.mkdirSync(directory, { recursive: true });
  const variant=details.storageMode?'-'+String(details.storageMode).replace(/[^a-z0-9]+/gi,'-'):'';
  fs.writeFileSync(path.join(directory, `${info.project.name}-${info.title.replace(/[^a-z0-9]+/gi, '-').slice(0, 100)}${variant}.json`), body);
}

module.exports = { ORIGIN, GAME_ID, APP_URL, CANDIDATE_SHA256, installTransport, bootCandidate,
  installPolicy, updatePolicy, inspect, score, readout, screenshot, attachEvidence };
