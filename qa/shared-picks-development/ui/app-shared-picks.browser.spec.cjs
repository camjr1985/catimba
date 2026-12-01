'use strict';
// Prepared for the isolated GitHub Actions Linux runner only. These scenarios
// execute the real portal/candidate with a synthetic policy, not the fake app
// hooks in cloud-harness.js. They do not certify Google or a deployed backend.
const { test, expect } = require('@playwright/test');
const h = require('./app-shared-picks.browser-harness.cjs');
const EXPECTED_CANDIDATE_SHA256 = '2df53b2a4cad9eb6e02ee25b99a9e7c91fb5fbc31b64c4220d2cb25ff890f99d';

async function open(page, context) {
  expect(h.CANDIDATE_SHA256).toBe(EXPECTED_CANDIDATE_SHA256);
  const installed = await h.installTransport(context, page);
  const initial = await h.bootCandidate(page);
  await expect(page.locator('body')).toHaveAttribute('data-site-section', 'picks');
  await expect(page.locator('#games article')).toHaveCount(10);
  await expect(h.score(page)).toHaveValue('77');
  await expect(h.score(page, 'tiba')).toHaveValue('88');
  expect(initial.localState.predictions[h.GAME_ID]).toEqual({ carlinhos: [77, 77], tiba: [88, 88] });
  expect(initial.backupStatus).toEqual({ sharedAuthoringUnsupported: false });
  expect(initial.before).toEqual(installed.fixture.entries);
  expect(installed.transport.appRequests).toEqual([h.APP_URL]);
  return { ...installed, initial };
}

function preserved(initial, current) {
  expect(current.localEntries).toEqual(initial.before);
  expect(current.localState).toEqual(initial.localState);
}

async function requireHealthyTransport(transport) {
  expect(transport.appRequests).toEqual([h.APP_URL]);
  expect(transport.assetErrors).toEqual([]);
  expect(transport.pageErrors).toEqual([]);
  expect(transport.blocked.every(request => new URL(request.url).origin !== h.ORIGIN)).toBe(true);
  // Every request, including background services, was handled by our route;
  // none was continued to a real counter, identity service or remote API.
}

test('real candidate isolates drafts and guards score/final callbacks while realtime preserves the active IME field', async ({ page, context, browser }, info) => {
  const run = await open(page, context);
  try {
    const installed = await h.installPolicy(page);
    expect(installed).toEqual({ installed: { sharedAuthoringUnsupported: true }, checking: true });
    const checking = await page.evaluate(() => [...document.querySelectorAll('#games input')].map(input => ({
      hidden: input.hidden, disabled: input.disabled, value: input.value,
    })));
    expect(checking).toHaveLength(40);
    expect(checking.every(input => input.hidden && input.disabled && input.value === '')).toBe(true);
    await expect(h.readout(page, 'carlinhos')).toHaveText('—');
    await expect(h.readout(page, 'tiba')).toHaveText('—');

    // A verified identity without a baseline remains readonly and cannot fall
    // back to the conspicuous 77/88 legacy predictions seeded in this context.
    await h.updatePolicy(page, { status: 'verified', canEdit: false, hasServerSnapshot: false });
    await expect(h.score(page)).toBeHidden();
    await expect(h.readout(page, 'carlinhos')).toHaveText('—');
    await expect(h.readout(page, 'tiba')).toHaveText('—');
    expect((await h.inspect(page)).calls).toHaveLength(0);
    await page.locator('#games article').first().scrollIntoViewIfNeeded();
    await h.screenshot(page, info, 'readonly-baseline-390');

    await h.updatePolicy(page, { status: 'verified', canEdit: true, hasServerSnapshot: true,
      confirmedPredictions: { [h.GAME_ID]: { carlinhos: [0, 1], tiba: [2, 3] } } });
    await expect(h.score(page)).toBeVisible();
    await expect(h.score(page)).toBeEnabled();
    await expect(h.score(page)).toHaveValue('0');
    await expect(h.score(page, 'tiba')).toBeHidden();
    await expect(h.score(page, 'tiba')).toBeDisabled();
    await expect(h.readout(page, 'tiba')).toHaveText('2');

    await h.score(page).fill('4');
    await h.score(page, 'carlinhos', 1).fill('5');
    await h.score(page, 'carlinhos', 1).press('Tab');
    let current = await h.inspect(page);
    expect(current.calls.map(call => call.score)).toEqual([[4, 1], [4, 5]]);
    expect(current.calls.every(call => call.matchId === h.GAME_ID && call.participantId === 'carlinhos')).toBe(true);
    expect(current.calls.every(call => call.selection.matchIds.length === 10)).toBe(true);
    preserved(run.initial, current);

    // Disabled/hidden are presentation, not authorization. Fire the actual
    // bound event after removing those attributes and require the app guard.
    await h.score(page, 'tiba').evaluate(input => {
      input.disabled = false; input.hidden = false; input.readOnly = false;
      input.value = '9'; input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(h.score(page, 'tiba')).toBeHidden();
    await expect(h.score(page, 'tiba')).toBeDisabled();
    await expect(h.readout(page, 'tiba')).toHaveText('2');
    expect((await h.inspect(page)).calls).toHaveLength(2);

    // These controls were mounted by the real title-picks module before the
    // policy. Even a synthetic event on that hidden old control cannot write.
    const finals = await page.evaluate(() => {
      const input = document.querySelector('#title-picks input[data-fixture-id="copa-brasil:2026:final:gremio-palmeiras"][data-participant-id="tiba"]');
      const select = document.querySelector('#title-picks select[data-competition-key="copa-brasil:2026"][data-participant-id="tiba"]');
      if (!input || !select) throw Error('Real final/champion controls must exist for the callback regression');
      input.value = '9'; input.dispatchEvent(new Event('input', { bubbles: true }));
      select.value = 'Grêmio'; select.dispatchEvent(new Event('change', { bubbles: true }));
      return { hostHidden: document.getElementById('title-picks').hidden, inputFound: true, selectFound: true };
    });
    expect(finals).toEqual({ hostHidden: true, inputFound: true, selectFound: true });
    current = await h.inspect(page);
    expect(current.calls).toHaveLength(2);
    preserved(run.initial, current);

    await h.score(page).focus();
    const beforeRealtime = await h.score(page).evaluate(input => {
      const qa = globalThis.__candidateQA;
      qa.activeInput = input;
      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '4' }));
      input.value = '42'; input.setSelectionRange(1, 2);
      qa.beforeRealtime = { scrollX, scrollY, start: input.selectionStart, end: input.selectionEnd, value: input.value };
      return qa.beforeRealtime;
    });
    await h.updatePolicy(page, { confirmedPredictions: { [h.GAME_ID]: { carlinhos: [1, 1], tiba: [3, 4] } },
      ownDrafts: [{ matchId: h.GAME_ID, score: [4, 5] }] });
    const afterRealtime = await h.score(page).evaluate(input => ({
      sameNode: input === globalThis.__candidateQA.activeInput, focused: document.activeElement === input,
      value: input.value, start: input.selectionStart, end: input.selectionEnd, scrollX, scrollY,
    }));
    expect(afterRealtime).toEqual({ sameNode: true, focused: true, ...beforeRealtime });
    await expect(h.readout(page, 'tiba')).toHaveText('3');
    await expect(h.readout(page, 'tiba', 1)).toHaveText('4');
    expect((await h.inspect(page)).calls).toHaveLength(2);
    await h.screenshot(page, info, 'realtime-ime-390');

    // Privacy revocation is synchronous, including during composition. It may
    // discard the active editing visit, but no late event may revive it.
    const revocation = await page.evaluate(() => {
      const qa = globalThis.__candidateQA, input = qa.activeInput;
      qa.view = { ...qa.view, contextId: 'qa-auth-checking-2', status: 'checking', participantId: '', canEdit: false,
        hasServerSnapshot: false, ownDrafts: [{ matchId: qa.gameId, score: [9, 9] }] };
      qa.hooks.updateSharedPolicy(qa.lease, qa.view);
      const immediate = { hidden: input.hidden, disabled: input.disabled, value: input.value, calls: qa.calls.length };
      input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '42' }));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('blur'));
      return { immediate, afterLateEventCalls: qa.calls.length };
    });
    expect(revocation).toEqual({ immediate: { hidden: true, disabled: true, value: '', calls: 2 }, afterLateEventCalls: 2 });
    await expect(h.readout(page, 'carlinhos')).toHaveText('—');
    await expect(h.readout(page, 'tiba')).toHaveText('—');
    current = await h.inspect(page);
    preserved(run.initial, current);
    expect(current.backupStatus).toEqual({ sharedAuthoringUnsupported: true });
    await requireHealthyTransport(run.transport);
    await h.attachEvidence(info, run.transport, { browserVersion: browser.version(),
      authorDataPreserved: true, policyIsSynthetic: true, beforeRealtime, afterRealtime, revocation, finals,
      selection: current.selection, draftCallbackCount: current.calls.length, backupStatus: current.backupStatus });
  } catch (error) {
    await h.attachEvidence(info, run.transport, { failed: true, error: error.message, current: await h.inspect(page).catch(() => null) });
    throw error;
  }
});

test('real candidate keeps full canonical round through search and selection changes and fits narrow/wide screens', async ({ page, context, browser }, info) => {
  const run = await open(page, context);
  try {
    await h.installPolicy(page, { verified: true });
    const initialSelection = (await h.inspect(page)).selection;
    expect(initialSelection.matchIds).toEqual(Array.from({ length: 10 }, (_, index) => `brasileirao:2026:cbf:${371 + index}`));
    await page.locator('#search').fill('Flamengo');
    await expect(page.locator('#games article')).toHaveCount(1);
    const searched = await h.inspect(page);
    expect(searched.selection).toEqual(initialSelection);
    expect(searched.events).toHaveLength(1);
    await page.locator('#search').fill('');
    await expect(page.locator('#games article')).toHaveCount(10);

    // The real app moves its original filter elements into this disclosure.
    await page.locator('#central-navigation details > summary').click();
    await expect(page.locator('#round')).toBeVisible();
    await page.locator('#round').selectOption('37');
    const round37 = (await h.inspect(page)).selection;
    expect(round37.round).toBe('37');
    expect(round37.matchIds).toHaveLength(10);
    expect([...round37.matchIds].sort()).toEqual(Array.from({ length: 10 }, (_, index) => `brasileirao:2026:cbf:${361 + index}`));
    expect(round37.revision).toBeGreaterThan(initialSelection.revision);
    await page.locator('#round').selectOption('38');
    const round38 = (await h.inspect(page)).selection;
    expect(round38.matchIds).toEqual(initialSelection.matchIds);
    expect(round38.revision).toBeGreaterThan(round37.revision);
    const events = (await h.inspect(page)).events;
    expect(events).toHaveLength(3);
    expect(events.map(event => event.round)).toEqual(['38', '37', '38']);

    const layouts = [];
    for (const width of [180, 320, 390, 1280]) {
      await page.setViewportSize({ width, height: width === 1280 ? 900 : 844 });
      await page.locator('#central-navigation').scrollIntoViewIfNeeded();
      const layout = await page.evaluate(() => {
        const fields = ['competition-area', 'competition', 'season', 'round', 'search'].map(id => {
          const element = document.getElementById(id), bounds = element.getBoundingClientRect();
          return { id, left: bounds.left, right: bounds.right, width: bounds.width, height: bounds.height,
            clientWidth: element.clientWidth, scrollWidth: element.scrollWidth,
            visible: Boolean(element.getClientRects().length) };
        });
        const scores = [...document.querySelectorAll('#games input:not([hidden])')].map(element => {
          const bounds = element.getBoundingClientRect();
          return { left: bounds.left, right: bounds.right, width: bounds.width, height: bounds.height };
        });
        return { width: innerWidth, client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth, fields, scores };
      });
      layouts.push(layout);
      // Capture before asserting, so a genuine narrow-screen regression retains
      // evidence instead of disappearing behind a green broader-screen case.
      await h.screenshot(page, info, `filters-${width}`);
      expect(layout.scroll, `Document overflow at ${width}px`).toBeLessThanOrEqual(layout.client + 1);
      for (const field of layout.fields) {
        expect(field.visible, `${field.id} is exposed at ${width}px`).toBe(true);
        expect(field.left, `${field.id} left at ${width}px`).toBeGreaterThanOrEqual(-1);
        expect(field.right, `${field.id} right at ${width}px`).toBeLessThanOrEqual(layout.client + 1);
        expect(field.width, `${field.id} has usable width at ${width}px`).toBeGreaterThan(0);
        expect(field.height, `${field.id} touch height at ${width}px`).toBeGreaterThanOrEqual(44);
      }
      expect(layout.scores).toHaveLength(20);
      for (const input of layout.scores) {
        expect(input.left, `Score left at ${width}px`).toBeGreaterThanOrEqual(-1);
        expect(input.right, `Score right at ${width}px`).toBeLessThanOrEqual(layout.client + 1);
        expect(input.width, `Score touch width at ${width}px`).toBeGreaterThanOrEqual(44);
        expect(input.height, `Score touch height at ${width}px`).toBeGreaterThanOrEqual(44);
      }
      if (width === 390 || width === 1280) {
        await page.locator('#games article').first().scrollIntoViewIfNeeded();
        await h.screenshot(page, info, `scores-${width}`);
      }
    }

    const removed = await page.evaluate(() => {
      const qa = globalThis.__candidateQA;
      qa.hooks.updateSharedPolicy(qa.lease, { contextId: 'qa-logout', status: 'signed-out', canEdit: false });
      const stickyAfterLogout = qa.hooks.getBackupStatus();
      return { stickyAfterLogout, removed: qa.hooks.removeSharedPolicy(qa.lease), stickyAfterRemove: qa.hooks.getBackupStatus() };
    });
    expect(removed).toEqual({ stickyAfterLogout: { sharedAuthoringUnsupported: true }, removed: true,
      stickyAfterRemove: { sharedAuthoringUnsupported: true } });
    await expect(h.score(page)).toHaveValue('77');
    await expect(h.score(page, 'tiba')).toHaveValue('88');
    await expect(h.score(page, 'tiba')).toBeVisible();
    await expect(page.locator('#status')).toContainText('Modo local');
    const current = await h.inspect(page);
    expect(current.calls).toHaveLength(0);
    preserved(run.initial, current);
    await requireHealthyTransport(run.transport);
    await h.attachEvidence(info, run.transport, { browserVersion: browser.version(), authorDataPreserved: true,
      policyIsSynthetic: true, initialSelection, round37, round38, layouts, localModeRestored: true, removed });
  } catch (error) {
    await h.attachEvidence(info, run.transport, { failed: true, error: error.message, current: await h.inspect(page).catch(() => null) });
    throw error;
  }
});

test('real candidate hooks integrate with bridge core draft store and panel without confirming a stale account ACK', async ({ page, context, browser }, info) => {
  const run = await open(page, context);
  const bridgeView = () => page.evaluate(() => globalThis.__realBridgeQA.bridge.getView());
  try {
    await page.addStyleTag({ url: '/qa/shared-picks-development/ui/shared-picks-ui.css' });
    const mounted = await page.evaluate(async () => {
      const { mountIsolatedSharedQA } = await import('/qa/shared-picks-development/ui/cloud-harness.js?factory=1');
      const hooks = globalThis.__candidateQA.hooks;
      const fixtures = hooks.getCanonicalFixtures({ competition: 'brasileirao', season: '2026' })
        .filter(row => /^brasileirao:2026:(?:cbf|espn):\d+$/.test(row.id));
      const container = document.createElement('div'); container.id = 'real-shared-panel';
      document.getElementById('predictions-section').prepend(container);
      const qa = await mountIsolatedSharedQA({ appHooks: hooks, container, fixtures });
      globalThis.__realBridgeQA = qa;
      return { ready: qa.ready, fixtureIds: [...qa.fixtureIds], gameIndex: qa.fixtureIds.indexOf(globalThis.__candidateQA.gameId) };
    });
    expect(mounted.ready).toBe(true);
    expect(mounted.gameIndex).toBeGreaterThanOrEqual(0);
    expect(mounted.fixtureIds).toHaveLength(20);
    await expect(h.score(page)).toBeHidden();
    await expect(h.score(page)).toHaveValue('');
    await expect(h.readout(page, 'carlinhos')).toHaveText('—');
    await expect(h.readout(page, 'tiba')).toHaveText('—');
    const panel = page.locator('#real-shared-panel');
    const status = panel.locator('.shared-picks__status');
    const save = panel.getByRole('button', { name: 'Salvar meus palpites', exact: true });

    await page.evaluate(() => globalThis.__realBridgeQA.auth('ready', 'carlinhos'));
    await expect(h.score(page)).toBeVisible();
    await expect(h.score(page)).toBeEnabled();
    await expect(h.score(page)).toHaveValue('');
    await expect(h.score(page, 'tiba')).toBeHidden();
    await expect(h.score(page, 'tiba')).toBeDisabled();
    await page.evaluate(index => globalThis.__realBridgeQA.remote('tiba', index, [2, 3]), mounted.gameIndex);
    await expect(h.readout(page, 'tiba')).toHaveText('2');
    await expect(h.readout(page, 'tiba', 1)).toHaveText('3');

    await h.score(page).fill('7');
    await h.score(page, 'carlinhos', 1).fill('2');
    await h.score(page, 'carlinhos', 1).press('Tab');
    const drafted = await bridgeView();
    expect(drafted.auth.identity.participantId).toBe('carlinhos');
    expect(drafted.core.draftPersistence).toBe('persisted');
    expect(drafted.core.drafts.map(row => ({ matchId: row.matchId, score: row.score }))).toEqual([{ matchId: h.GAME_ID, score: [7, 2] }]);
    expect(drafted.core.predictions[h.GAME_ID]?.carlinhos).toBeUndefined();
    expect(await page.evaluate(() => globalThis.__realBridgeQA.calls.length)).toBe(0);
    await expect(status).not.toHaveAttribute('data-state', 'confirmed');
    const storedDraft = await page.evaluate(async () => {
      const { sharedDraftStorageKey } = await import('/qa/shared-picks-development/ui/shared-picks-draft-store.js');
      const view = globalThis.__realBridgeQA.bridge.getView();
      const scope = { ...view.auth.identity, roomId: view.core.roomId };
      const key = sharedDraftStorageKey(scope);
      return { key, bucket: JSON.parse(localStorage.getItem(key)) };
    });
    expect(storedDraft.key).toBe('catimba:shared-picks:drafts:v1:qa-carlinhos:qa-shared:carlinhos');
    expect(storedDraft.bucket.uid).toBe('qa-carlinhos');
    expect(storedDraft.bucket.participantId).toBe('carlinhos');
    expect(storedDraft.bucket.pending).toBeNull();
    expect(storedDraft.bucket.drafts.map(row => ({ matchId: row.matchId, score: row.score }))).toEqual([{ matchId: h.GAME_ID, score: [7, 2] }]);
    preserved(run.initial, await h.inspect(page));

    await page.evaluate(() => globalThis.__realBridgeQA.hold());
    await save.click();
    await expect.poll(() => page.evaluate(() => globalThis.__realBridgeQA.calls.length)).toBe(1);
    const awaitingACK = await bridgeView();
    expect(awaitingACK.core.pending.inFlight).toBe(true);
    expect(awaitingACK.core.predictions[h.GAME_ID]?.carlinhos).toBeUndefined();
    expect(await page.evaluate(() => globalThis.__realBridgeQA.records.filter(row => row.participantId === 'carlinhos').length)).toBe(0);
    await expect(status).not.toHaveAttribute('data-state', 'confirmed');
    await panel.scrollIntoViewIfNeeded();
    await h.screenshot(page, info, 'real-bridge-pending-390');
    await page.evaluate(() => globalThis.__realBridgeQA.release());
    await expect(status).toHaveAttribute('data-state', 'confirmed');
    const confirmed = await bridgeView();
    expect(confirmed.core.saveStatus).toBe('saved');
    expect(confirmed.core.predictions[h.GAME_ID].carlinhos).toEqual([7, 2]);
    expect(confirmed.core.drafts).toEqual([]);
    expect(await page.evaluate(() => globalThis.__realBridgeQA.calls[0].patches.map(row => ({ matchId: row.matchId, score: row.score })))).toEqual([{ matchId: h.GAME_ID, score: [7, 2] }]);
    await h.screenshot(page, info, 'real-bridge-confirmed-390');

    // A second operation is held while Auth changes. The old server response
    // may become public room data, but cannot acknowledge Tiba's new session.
    await h.score(page).fill('8');
    await h.score(page, 'carlinhos', 1).fill('4');
    await h.score(page, 'carlinhos', 1).press('Tab');
    await expect(status).not.toHaveAttribute('data-state', 'confirmed');
    await page.evaluate(() => globalThis.__realBridgeQA.hold());
    await save.click();
    await expect.poll(() => page.evaluate(() => globalThis.__realBridgeQA.calls.length)).toBe(2);
    const checking = await page.evaluate(() => {
      globalThis.__realBridgeQA.auth('checking');
      const input = document.querySelector('#games input[data-match-id="brasileirao:2026:cbf:371"][data-participant-id="carlinhos"][data-score-index="0"]');
      const privatePanel = document.querySelector('#real-shared-panel .shared-picks__private');
      return { hidden: input.hidden, disabled: input.disabled, value: input.value, privateHidden: privatePanel.hidden };
    });
    expect(checking).toEqual({ hidden: true, disabled: true, value: '', privateHidden: true });
    await page.evaluate(() => globalThis.__realBridgeQA.auth('ready', 'tiba'));
    await expect(h.score(page, 'tiba')).toBeVisible();
    await expect(h.score(page, 'tiba')).toBeEnabled();
    await expect(h.score(page, 'tiba')).toHaveValue('2');
    await expect(h.score(page, 'carlinhos')).toBeHidden();
    await expect(h.score(page, 'carlinhos')).toBeDisabled();
    await expect(status).not.toHaveAttribute('data-state', 'confirmed');
    await page.evaluate(() => globalThis.__realBridgeQA.release());
    await expect.poll(() => page.evaluate(gameId => globalThis.__realBridgeQA.records
      .find(row => row.participantId === 'carlinhos' && row.matchId === gameId)?.score, h.GAME_ID)).toEqual([8, 4]);
    const switched = await bridgeView();
    expect(switched.auth.identity.participantId).toBe('tiba');
    expect(switched.core.identity.participantId).toBe('tiba');
    expect(switched.core.drafts).toEqual([]);
    expect(switched.core.pending).toBeNull();
    expect(switched.core.saveStatus).not.toBe('saved');
    await expect(status).not.toHaveAttribute('data-state', 'confirmed');
    await expect(h.score(page, 'tiba')).toHaveValue('2');
    await panel.scrollIntoViewIfNeeded();
    await h.screenshot(page, info, 'real-bridge-tiba-after-old-ack-390');
    preserved(run.initial, await h.inspect(page));
    await requireHealthyTransport(run.transport);
    await h.attachEvidence(info, run.transport, { browserVersion: browser.version(), authorDataPreserved: true,
      integration: 'Real app hooks + real bridge/core/draft store/presenter/panel; synthetic Auth and server provider.',
      policyIsSynthetic: false, authAndServerAreSynthetic: true, mounted,
      drafted: { identity: drafted.core.identity, drafts: drafted.core.drafts, persistence: drafted.core.draftPersistence },
      storedDraft, awaitingACK: { status: awaitingACK.core.saveStatus, pending: awaitingACK.core.pending },
      confirmed: { status: confirmed.core.saveStatus, predictions: confirmed.core.predictions }, checking,
      switched: { identity: switched.core.identity, status: switched.core.saveStatus, drafts: switched.core.drafts },
      serverCalls: await page.evaluate(() => globalThis.__realBridgeQA.calls) });
  } catch (error) {
    await h.attachEvidence(info, run.transport, { failed: true, error: error.message,
      current: await h.inspect(page).catch(() => null), bridge: await bridgeView().catch(() => null) });
    throw error;
  }
});
