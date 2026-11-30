'use strict';
// Never execute on the user PC. This file speaks W3C WebDriver only to a disposable macOS Actions runner.
require('./remote-only.cjs')({ platform: 'macOS' });
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawn, execFileSync } = require('node:child_process');
const { TITLE, ARTICLE_URL, SUMMARY } = require('./news-fixtures.cjs');
const dir = process.env.CUX_ARTIFACTS_DIR;
if (!dir || process.env.CUX_REAL_SAFARI !== '1') throw new Error('Explicit Safari runner configuration is required.');
fs.mkdirSync(dir, { recursive: true });
const result = { version: 1, status: 'unavailable', sourceRef: process.env.CUX_SOURCE_REF, harnessRef: process.env.GITHUB_SHA,
  startedAt: new Date().toISOString(), runner: { os: os.platform(), release: os.release(), node: process.version },
  fixture: { itemCount: 8, type: 'HTTP-only inline fetch fixture; original source files are unchanged', profile: 'new Safari WebDriver automation session' },
  cases: [], pending: ['Safari on physical iOS/iPadOS', 'Physical Android', 'WhatsApp/Instagram browsers', 'Real browser zoom and field RUM'] };
const children = [], streams = [];
let session;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function request(method, endpoint, body) {
  const response = await fetch('http://127.0.0.1:4444' + endpoint, { method, headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(25000) });
  const payload = await response.json();
  if (!response.ok || payload.value?.error) throw Error(JSON.stringify({ endpoint, status: response.status, error: payload.value }));
  return payload.value;
}
const command = (method, endpoint, body) => request(method, '/session/' + session + endpoint, body);
const execute = (script, args = []) => command('POST', '/execute/sync', { script, args });
async function until(check, timeout = 12000) {
  const start = Date.now(); let last;
  do { try { last = await check(); if (last) return last; } catch (error) { last = error.message; } await sleep(200); } while (Date.now() - start < timeout);
  throw Error('Timed out waiting for Safari condition: ' + JSON.stringify(last));
}
async function click(selector) {
  const element = await command('POST', '/element', { using: 'css selector', value: selector });
  const id = element['element-6066-11e4-a52e-4f735466cecf'];
  await command('POST', '/element/' + id + '/click', {}); return id;
}
async function screenshot(name) { const image = await command('GET', '/screenshot'); fs.writeFileSync(path.join(dir, name + '.png'), Buffer.from(image, 'base64')); }
async function scenario(name, work) {
  const entry = { name, startedAt: new Date().toISOString() };
  try {
    await command('POST', '/url', { url: 'http://127.0.0.1:8765/?secao=news' });
    await until(() => execute('return !document.querySelector(".news-reader") && [...document.querySelectorAll(".news-room .news-headline")].some(el=>el.textContent.includes(arguments[0]));', [TITLE]));
    entry.evidence = await work(); entry.status = 'passed';
  }
  catch (error) { entry.status = 'failed'; entry.error = error.message; }
  try { await screenshot(name); } catch (error) { entry.screenshotError = error.message; }
  result.cases.push(entry); console.log('CUX_REAL_SAFARI ' + JSON.stringify(entry));
}
function launch(program, args, name, env = process.env) {
  const output = fs.createWriteStream(path.join(dir, name + '.log')); streams.push(output);
  const child = spawn(program, args, { env, stdio: ['ignore', 'pipe', 'pipe'] }); children.push(child);
  child.stdout.pipe(output); child.stderr.pipe(output);
  child.on('error', error => output.write(error.stack + '\n')); return child;
}
(async () => {
  try {
    result.safariDriverVersion = execFileSync('/usr/bin/safaridriver', ['--version'], { encoding: 'utf8' }).trim();
    result.macOS = execFileSync('sw_vers', [], { encoding: 'utf8' }).trim();
    launch(process.execPath, [path.join(__dirname, 'preview-server.cjs')], 'preview');
    launch('/usr/bin/safaridriver', ['-p', '4444'], 'safaridriver');
    await until(async () => (await fetch('http://127.0.0.1:8765/', { method: 'HEAD', signal: AbortSignal.timeout(2000) })).ok);
    await until(async () => Boolean(await request('GET', '/status')));
    const created = await request('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } });
    session = created.sessionId; if (!session) throw Error('Safari did not create an automation session.');
    result.capabilities = created.capabilities;
    await command('POST', '/timeouts', { implicit: 0, pageLoad: 20000, script: 10000 });
    await command('POST', '/window/rect', { width: 1000, height: 900 });
    await command('POST', '/url', { url: 'http://127.0.0.1:8765/?secao=news' });
    await until(() => execute('return [...document.querySelectorAll(".news-room .news-headline")].some(el=>el.textContent.includes(arguments[0]));', [TITLE]));
    await scenario('news-entry-and-reflow', async () => {
      const samples = [];
      for (const width of [600, 1000]) {
        await command('POST', '/window/rect', { width, height: 900 });
        const geometry = await execute('const el=document.querySelector(".news-room .news-headline"),r=el.getBoundingClientRect();return {requestedWindowWidth:arguments[0],actualViewport:{width:innerWidth,height:innerHeight},documentWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,headlineY:r.y,headlineBottom:r.bottom};', [width]);
        if (geometry.scrollWidth > geometry.documentWidth + 1) throw Error('Safari document overflows: ' + JSON.stringify(geometry));
        if (geometry.headlineY < 0 || geometry.headlineBottom > geometry.actualViewport.height) throw Error('Safari headline is outside the first viewport: ' + JSON.stringify(geometry)); samples.push(geometry);
      }
      return samples;
    });
    await scenario('reader-url-escape-focus', async () => {
      await click('.news-room .news-headline');
      await until(() => execute('return document.querySelector(".news-reader")?.textContent.includes(arguments[0]);', [SUMMARY]));
      const url = await command('GET', '/url'); if (new URL(url).searchParams.get('noticia') !== ARTICLE_URL) throw Error('Article URL missing: ' + url);
      await command('POST', '/actions', { actions: [{ type: 'key', id: 'qa-keyboard', actions: [{ type: 'keyDown', value: '\uE00C' }, { type: 'keyUp', value: '\uE00C' }] }] });
      await until(() => execute('return !document.querySelector(".news-reader");'));
      const active = await execute('return {tag:document.activeElement.tagName,text:document.activeElement.textContent.trim()};');
      if (active.tag === 'BODY' || active.text !== TITLE) throw Error('Focus not restored: ' + JSON.stringify(active)); return { url, active };
    });
    await scenario('search-and-load-more', async () => {
      await until(() => execute('return [...document.querySelectorAll(".news-room .news-card")].length===6;'));
      await click('.news-more'); await until(() => execute('return [...document.querySelectorAll(".news-room .news-card")].length===8;'));
      const element = await command('POST', '/element', { using: 'css selector', value: 'input[aria-label="Buscar notícia"]' });
      await command('POST', '/element/' + element['element-6066-11e4-a52e-4f735466cecf'] + '/value', { text: 'prepara a próxima partida' });
      await until(() => execute('return [...document.querySelectorAll(".news-room .news-card")].length===1;'));
      return execute('return {url:location.href,count:document.querySelectorAll(".news-room .news-card").length};');
    });
    await scenario('clean-link-reload', async () => {
      const url = 'http://127.0.0.1:8765/?secao=news&noticia=' + encodeURIComponent(ARTICLE_URL);
      await command('POST', '/url', { url });
      await until(() => execute('return document.querySelector(".news-reader")?.textContent.includes(arguments[0]);', [SUMMARY]));
      await command('POST', '/refresh', {});
      await until(() => execute('return document.querySelector(".news-reader")?.textContent.includes(arguments[0]);', [SUMMARY]));
      return { url: await command('GET', '/url'), actualViewport: await execute('return {width:innerWidth,height:innerHeight};') };
    });
    result.status = result.cases.every(entry => entry.status === 'passed') ? 'passed' : 'failed';
  } catch (error) { result.error = error.stack; result.status = session ? 'failed' : 'unavailable'; }
  finally {
    if (session) try { await request('DELETE', '/session/' + session); } catch {}
    for (const child of children) child.kill(); for (const stream of streams) stream.end();
    result.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(dir, 'safari-real-result.json'), JSON.stringify(result, null, 2));
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Actual Safari / isolated macOS\n\n**${result.status}** · ${result.cases.filter(c=>c.status==='passed').length}/${result.cases.length} core scenarios passed.\n\n${result.error ? 'Unavailable/error evidence is retained in the artifact; this is not a Safari pass.' : 'Safari desktop automation is distinct from Linux WebKit and physical iOS.'}\n\nPhysical Android/WhatsApp/Instagram and actual browser zoom remain untested.\n`);
    console.log('CUX_REAL_SAFARI_RESULT ' + JSON.stringify({ status: result.status, sourceRef: result.sourceRef, capabilities: result.capabilities, error: result.error, cases: result.cases.map(c=>({name:c.name,status:c.status})) }));
    if (result.status !== 'passed') process.exitCode = 1;
  }
})();

