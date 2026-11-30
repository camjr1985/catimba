'use strict';
// Run only on a disposable GitHub Linux x64 runner. Never start Android or a browser on the user PC.
require('./remote-only.cjs')();
if (process.platform !== 'linux' || process.arch !== 'x64' || process.env.RUNNER_ARCH !== 'X64' || process.env.CUX_ANDROID !== '1') {
  throw Error('Android smoke requires explicit CUX_ANDROID=1 on an isolated GitHub Actions Linux/X64 runner.');
}
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawn, execFileSync } = require('node:child_process');
const target = require('./target.json');
if (target.phase !== 'after' || !/^[a-f0-9]{40}$/.test(target.sourceRef) || target.sourceRef !== process.env.CUX_SOURCE_REF || target.playwrightVersion !== '1.65.1') {
  throw Error('An exact AFTER source SHA and Playwright 1.65.1 are required.');
}
const dir = process.env.CUX_ARTIFACTS_DIR, source = process.env.CATIMBA_SOURCE_DIR;
if (!dir || !source) throw Error('Explicit artifact and separate source-checkout directories are required.');
fs.mkdirSync(dir, { recursive: true });
const resultPath = path.join(dir, 'android-smoke-result.json');
const result = {
  version: 1, status: 'unavailable', sourceRef: target.sourceRef, harnessRef: process.env.GITHUB_SHA,
  phase: 'after', startedAt: new Date().toISOString(), stage: 'preflight',
  environment: { kind: 'Android SDK emulator; not physical Android', os: os.platform(), release: os.release(), arch: os.arch(), node: process.version,
    imageOS: process.env.ImageOS, imageVersion: process.env.ImageVersion },
  fixture: { itemCount: 8, type: 'existing synthetic page-route fixtures', profile: 'fresh disposable AVD', origin: 'http://127.0.0.1:8765/' },
  cases: [], pending: ['Physical Android and Chrome on an actual device', 'WhatsApp and Instagram in-app browsers', 'VoiceOver/TalkBack and actual keyboard use', 'Mobile-network performance and field RUM'],
  limits: ['Experimental Playwright Android API.', 'One Android 35 x86_64 AVD and its installed Chrome; no claim about all Android devices.',
    'No custom APK, native Android selector API, or Playwright Android driver APK is installed.', 'DOM focus and CDP interactions do not certify physical touch, keyboard, accessibility, or network behavior.'],
};
let device, context, server, logStream, page, inTests = false;
const persist = () => fs.writeFileSync(resultPath, JSON.stringify(result, null, 2));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function shell(command) {
  return execFileSync('adb', ['-s', process.env.CUX_ANDROID_SERIAL || 'emulator-5554', 'shell', command], { encoding: 'utf8', timeout: 10000 }).trim();
}
async function until(check, timeout = 10000) {
  const started = Date.now(); let last;
  do {
    try { last = await check(); if (last) return last; } catch (error) { last = error.message; }
    await sleep(200);
  } while (Date.now() - started < timeout);
  throw Error('Timed out waiting for Android smoke condition: ' + JSON.stringify(last));
}
async function snapshot(name, currentPage = page) {
  const evidence = {};
  if (currentPage && !currentPage.isClosed()) {
    try { await currentPage.screenshot({ path: path.join(dir, name + '-page.png'), timeout: 7000 }); evidence.pageScreenshot = name + '-page.png'; }
    catch (error) { evidence.pageScreenshotError = error.message; }
    try {
      evidence.viewport = await currentPage.evaluate(() => ({ innerWidth, innerHeight, devicePixelRatio,
        screen: { width: screen.width, height: screen.height, orientation: screen.orientation?.type || null },
        visualViewport: visualViewport ? { width: visualViewport.width, height: visualViewport.height, scale: visualViewport.scale } : null,
        userAgent: navigator.userAgent }));
    } catch (error) { evidence.viewportError = error.message; }
  }
  if (device) {
    try { await device.screenshot({ path: path.join(dir, name + '-device.png') }); evidence.deviceScreenshot = name + '-device.png'; }
    catch (error) { evidence.deviceScreenshotError = error.message; }
  }
  return evidence;
}
async function scenario(name, work) {
  const entry = { name, startedAt: new Date().toISOString() };
  try {
    page = await context.newPage(); await page.bringToFront();
    page.setDefaultTimeout(10000); page.setDefaultNavigationTimeout(15000);
    entry.sourceRequests = await fixtures.install(page);
    await fixtures.home(page);
    entry.evidence = await work(page);
    entry.status = 'passed';
  } catch (error) { entry.status = 'failed'; entry.error = error.stack || error.message; }
  Object.assign(entry, await snapshot(name));
  if (!entry.pageScreenshot && !entry.deviceScreenshot) {
    entry.status = 'failed'; entry.evidenceError = 'Neither the page nor the Android device produced the required PNG evidence.';
  }
  if (page) { try { await page.close(); } catch {} page = undefined; }
  entry.finishedAt = new Date().toISOString(); result.cases.push(entry); persist();
  console.log('CUX_ANDROID_CASE ' + JSON.stringify(entry));
}
persist();
// Independent of individual API timeouts, retain a failure record before the workflow's 3-minute cap.
const watchdog = setTimeout(() => {
  result.status = inTests ? 'failed' : 'unavailable'; result.error = 'Android smoke exceeded its 170-second process deadline.';
  result.finishedAt = new Date().toISOString(); persist(); server?.kill(); process.exit(1);
}, 170000);
const { _android: android } = require('playwright');
const { expect } = require('@playwright/test');
const fixtures = require('./news-fixtures.cjs');
(async () => {
  try {
    const checkedOut = execFileSync('git', ['-C', source, 'rev-parse', 'HEAD'], { encoding: 'utf8', timeout: 10000 }).trim();
    if (checkedOut !== target.sourceRef) throw Error('Source checkout differs from the exact AFTER target SHA.');
    const installedVersion = require('@playwright/test/package.json').version;
    if (installedVersion !== '1.65.1') throw Error('Unexpected Playwright version: ' + installedVersion);
    result.playwrightVersion = installedVersion;
    result.android = { serial: process.env.CUX_ANDROID_SERIAL || 'emulator-5554', sdk: shell('getprop ro.build.version.sdk'),
      release: shell('getprop ro.build.version.release'), fingerprint: shell('getprop ro.build.fingerprint'),
      model: shell('getprop ro.product.model'), abi: shell('getprop ro.product.cpu.abi'), buildType: shell('getprop ro.build.type') };
    if (result.android.sdk !== '35' || result.android.abi !== 'x86_64') throw Error('Unexpected Android SDK or ABI: ' + JSON.stringify(result.android));
    const chromePath = shell('pm path com.android.chrome');
    if (!chromePath.startsWith('package:')) throw Error('Official system image does not contain Chrome; no replacement APK will be downloaded.');
    const chromePackage = shell('dumpsys package com.android.chrome');
    fs.writeFileSync(path.join(dir, 'chrome-package.txt'), chromePackage);
    const chromeVersion = chromePackage.match(/^\s*versionName=(\S+)/m)?.[1];
    const chromeMajor = Number.parseInt(chromeVersion, 10);
    if (!chromeVersion || !Number.isInteger(chromeMajor) || chromeMajor < 105) throw Error('Installed Chrome is absent, unidentifiable, or older than 105.');
    result.chrome = { package: 'com.android.chrome', path: chromePath, version: chromeVersion, provenance: 'preinstalled in the official Google SDK system image' };
    result.stage = 'preview-server'; persist();
    logStream = fs.createWriteStream(path.join(dir, 'preview-server.log'));
    server = spawn(process.execPath, [path.join(__dirname, 'preview-server.cjs')], { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    server.stdout.pipe(logStream); server.stderr.pipe(logStream);
    let serverError; server.on('error', error => { serverError = error; });
    await until(async () => {
      if (serverError) throw serverError;
      if (server.exitCode !== null) throw Error('Preview server exited: ' + server.exitCode);
      return (await fetch('http://127.0.0.1:8765/', { method: 'HEAD', signal: AbortSignal.timeout(1500) })).ok;
    });
    execFileSync('adb', ['-s', result.android.serial, 'reverse', 'tcp:8765', 'tcp:8765'], { timeout: 10000 });
    result.stage = 'chrome-launch'; persist();
    android.setDefaultTimeout(20000);
    const devices = await android.devices();
    device = devices.find(candidate => candidate.serial() === result.android.serial);
    if (!device) throw Error('The explicitly selected Android emulator is not attached through ADB.');
    // launchBrowser uses ADB/CDP. Avoid native Android selector/input APIs, whose driver APKs are separate.
    context = await device.launchBrowser({ pkg: 'com.android.chrome', baseURL: 'http://127.0.0.1:8765/' });
    result.browserVersion = context.browser()?.version() || null;
    result.stage = 'smoke-cases'; inTests = true; persist();
    await scenario('news-entry-and-reflow', async current => {
      await expect(fixtures.headline(current)).toHaveText(fixtures.TITLE);
      const geometry = await current.evaluate(() => {
        const headline = document.querySelector('.news-room .news-headline').getBoundingClientRect();
        return { width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth,
          viewport: { width: innerWidth, height: innerHeight }, headline: { top: headline.top, bottom: headline.bottom } };
      });
      expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.width + 1);
      expect(geometry.headline.top).toBeGreaterThanOrEqual(0);
      expect(geometry.headline.bottom).toBeLessThanOrEqual(geometry.viewport.height);
      return geometry;
    });
    await scenario('reader-url-close-focus', async current => {
      await expect(fixtures.headline(current)).toHaveAttribute('href', /[?&]noticia=/);
      await fixtures.headline(current).click(); const reader = fixtures.reader(current);
      await expect(reader).toContainText(fixtures.SUMMARY);
      await expect(reader.locator('h2')).toHaveText(fixtures.TITLE);
      await expect(reader).toHaveAttribute('data-news-id', fixtures.ARTICLE_URL);
      expect(new URL(current.url()).searchParams.get('noticia')).toBe(fixtures.ARTICLE_URL);
      const geometry = await reader.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return { x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom, width: innerWidth, height: innerHeight,
          scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
      });
      expect(geometry.x).toBeGreaterThanOrEqual(-1); expect(geometry.y).toBeGreaterThanOrEqual(-1);
      expect(geometry.right).toBeLessThanOrEqual(geometry.width + 1); expect(geometry.bottom).toBeLessThanOrEqual(geometry.height + 1);
      expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth + 1);
      const articleURL = current.url();
      await reader.getByRole('button', { name: 'Voltar às notícias', exact: true }).click();
      await expect(reader).toHaveCount(0); await expect(fixtures.headline(current)).toBeFocused();
      await expect.poll(() => new URL(current.url()).searchParams.has('noticia')).toBe(false);
      return { articleURL, geometry, restoredFocus: await current.evaluate(() => ({ tag: document.activeElement.tagName, text: document.activeElement.textContent.trim() })) };
    });
    await scenario('search-and-load-more', async current => {
      const cards = current.locator('.news-room .news-card');
      await expect(cards).toHaveCount(6);
      await current.getByRole('button', { name: 'Ver mais notícias', exact: true }).click(); await expect(cards).toHaveCount(8);
      const search = current.getByRole('searchbox', { name: 'Buscar notícia', exact: true });
      await search.fill('prepara a próxima partida'); await expect(cards).toHaveCount(1);
      await expect(fixtures.headline(current)).toHaveText(fixtures.TITLE);
      expect(new URL(current.url()).searchParams.get('busca')).toBe('prepara a próxima partida');
      await search.fill('consulta-qa-sem-correspondencia'); await expect(cards).toHaveCount(0);
      await expect(current.locator('.news-grid .empty')).toContainText('Nenhuma notícia encontrada');
      await search.fill(''); await expect(cards).toHaveCount(6);
      return { shownInitially: 6, afterLoadMore: 8, afterSearch: 1, noResults: 0, reset: 6 };
    });
    await scenario('clean-link-reload', async current => {
      const cleanURL = 'http://127.0.0.1:8765/?secao=news&noticia=' + encodeURIComponent(fixtures.ARTICLE_URL);
      await current.goto(cleanURL, { waitUntil: 'domcontentloaded' });
      await expect(fixtures.reader(current)).toHaveAttribute('data-news-id', fixtures.ARTICLE_URL);
      await expect(fixtures.reader(current)).toContainText(fixtures.SUMMARY);
      await current.reload({ waitUntil: 'domcontentloaded' });
      await expect(fixtures.reader(current)).toHaveAttribute('data-news-id', fixtures.ARTICLE_URL);
      await expect(fixtures.reader(current).locator('h2')).toHaveText(fixtures.TITLE);
      await expect(fixtures.reader(current)).toContainText(fixtures.SUMMARY);
      return { url: current.url(), production: new URL(current.url()).searchParams.has('producao') };
    });
    result.status = result.cases.length === 4 && result.cases.every(entry => entry.status === 'passed') ? 'passed' : 'failed';
  } catch (error) {
    result.status = inTests ? 'failed' : 'unavailable'; result.error = error.stack || error.message;
    if (result.stage === 'chrome-launch') result.unavailableReason = 'Installed Chrome could not accept Playwright command-line/CDP automation; required Chrome flags may be unsupported or disabled.';
    Object.assign(result, await snapshot('bootstrap-error'));
  } finally {
    try { if (context) await context.close(); } catch (error) { result.contextCleanupError = error.message; }
    try { if (device) await device.close(); } catch (error) { result.deviceCleanupError = error.message; }
    if (server) { server.kill(); await Promise.race([new Promise(resolve => server.once('exit', resolve)), sleep(1500)]); }
    if (logStream) logStream.end();
    result.finishedAt = new Date().toISOString(); persist(); clearTimeout(watchdog);
    console.log('CUX_ANDROID_RESULT ' + JSON.stringify({ status: result.status, sourceRef: result.sourceRef, chrome: result.chrome,
      android: result.android, cases: result.cases.map(entry => ({ name: entry.name, status: entry.status })), error: result.error }));
    if (result.status !== 'passed') process.exitCode = 1;
  }
})();
