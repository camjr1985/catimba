'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const builder = require('./scripts/build-reading-edition.cjs');
const publication = require('./scripts/github-publication.cjs');
const {buildEdition, validateNews, validateEditorial, serialize} = builder;
const root = __dirname, tests = [];
const test = (label, run) => tests.push({label, run});
const clone = value => JSON.parse(JSON.stringify(value));
const ownURL = 'https://ge.globo.com/futebol/noticia/2026/12/02/propria.ghtml';
const newURL = 'https://ge.globo.com/futebol/noticia/2026/12/02/nova.ghtml';
const story = (url = newURL, extra = {}) => ({url, title:'Notícia pública de futebol', sourceId:'ge', publishedAt:'2026-12-02T18:00:00Z', sourceBrief:'O clube divulgou a programação dos treinos.', ...extra});
const news = (items = [story()]) => ({version:1, updatedAt:'2026-12-02T18:00:00Z', maxItems:1800, items});
const own = () => ({url:ownURL, checkedAt:'02/12/2026', paragraphs:['Texto próprio escrito e conferido.'], context:'Contexto editorial preservado.', custom:{reviewed:true}});
const editorial = (items = [own()]) => ({version:1, updatedAt:'2026-12-02T17:00:00Z', items});
const generated = (extra = {}) => ({url:newURL, kind:builder.KIND, generatedBy:builder.GENERATOR, excerpt:'Extrato anterior.', ...extra});
const blobSha = value => {const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value); return createHash('sha1').update(Buffer.from(`blob ${bytes.length}\0`)).update(bytes).digest('hex');};

test('preserva objetos próprios integralmente e não altera as entradas', () => {
  const raw = news(), input = editorial(), before = JSON.stringify({raw, input});
  const output = buildEdition(raw, input);
  assert.equal(output.items[0], input.items[0]);
  assert.deepEqual(output.items[0], own());
  assert.equal(JSON.stringify({raw, input}), before);
});
test('reconstitui somente a proveniência automática exata', () => {
  const result = buildEdition(news(), editorial([own(), generated()]));
  assert.deepEqual(result.items[1], {url:newURL, kind:builder.KIND, generatedBy:builder.GENERATOR, excerpt:'O clube divulgou a programação dos treinos.'});
  assert.equal(result.items.length, 2);
});
test('o texto próprio prevalece sobre o extrato do mesmo URL', () => {
  const result = buildEdition(news([story(ownURL)]), editorial());
  assert.deepEqual(result.items, [own()]);
});
test('ausência de extrato não cria texto ou atribuição humana', () => {
  const result = buildEdition(news([story(newURL, {sourceBrief:null})]), editorial());
  assert.equal(result.items.length, 1);
  const auto = buildEdition(news(), editorial()).items[1];
  assert.deepEqual(Object.keys(auto).sort(), ['excerpt', 'generatedBy', 'kind', 'url']);
});
test('preserva frase completa até25 palavras e omite fragmento sem reescrever título, URL ou foto', () => {
  const fragment = Array.from({length:35}, (_, index) => `palavra${index}`).join(' '),brief='O clube confirmou a contratação do atacante. '+fragment;
  const item = story(`${newURL}?origem=teste`, {sourceBrief:brief, imageUrl:'https://s2-ge.glbimg.com/foto.jpg'}), original = clone(item);
  const output = buildEdition(news([item]), editorial()).items[1];
  assert.equal(output.excerpt, 'O clube confirmou a contratação do atacante.');
  assert.equal(buildEdition(news([story(newURL,{sourceBrief:fragment})]),editorial()).items.length,1);
  assert.equal(output.url, item.url);
  assert.deepEqual(item, original);
});
test('recusa proveniência parcial, desconhecida e campos humanos em automático', () => {
  for (const bad of [generated({kind:'own'}), generated({generatedBy:'other'}), {...own(), kind:'source-excerpt'}, {...own(), generatedBy:builder.GENERATOR}, generated({checkedAt:'02/12/2026'}), generated({context:'inventado'}), generated({author:'Carlinhos'}), generated({kind:null})]) {
    assert.throws(() => buildEdition(news(), editorial([bad])), /Proveniência/);
  }
});
test('recusa automático malformado em vez de promovê-lo a próprio', () => {
  assert.throws(() => validateEditorial(editorial([generated({paragraphs:['a', 'b']})])), /Proveniência/);
  for (const excerpt of [Array(26).fill('a').join(' '), '', null, ['texto'], 'x'.repeat(501), '<script>texto</script>', 'x\u0000y']) assert.throws(() => validateEditorial(editorial([generated({excerpt})])), /Proveniência/);
  const oldGenerated = {url:newURL, kind:builder.KIND, generatedBy:builder.GENERATOR, paragraphs:['Formato não publicado.']};
  assert.throws(() => validateEditorial(editorial([oldGenerated])), /Proveniência/);
});
test('reader legado ignora extratos novos e conserva os textos próprios', () => {
  // Compatibility fixture: the published reader at main2005 accepted only
  // nonempty paragraphs[] and ignored kind/generatedBy entirely. Keep that
  // legacy admission rule here; do not make it aware of the new provenance.
  const legacyRead = payload => payload.items.filter(raw => Array.isArray(raw.paragraphs) && raw.paragraphs.length > 0 && raw.paragraphs.length <= 6 && raw.paragraphs.every(paragraph => typeof paragraph === 'string' && paragraph.trim() && paragraph.length <= 2000));
  const output = buildEdition(news(), editorial());
  assert.equal(output.items.length, 2);
  assert.deepEqual(legacyRead(output), [own()]);
  assert.equal(Object.hasOwn(output.items[1], 'paragraphs'), false);
  assert.equal(legacyRead(editorial([generated()])).length, 0);
});
test('datas vêm das edições e nunca do relógio ou da data conferida de um texto', () => {
  const input = editorial([{...own(), checkedAt:'31/12/2099'}]);
  assert.equal(buildEdition(news(), input).updatedAt, '2026-12-02T18:00:00.000Z');
  input.updatedAt = '2026-12-03T08:01:02.321Z';
  assert.equal(buildEdition(news(), input).updatedAt, input.updatedAt);
});
test('geração é determinística e idempotente', () => {
  const first = buildEdition(news(), editorial());
  assert.equal(serialize(first), serialize(buildEdition(news(), editorial())));
  assert.equal(serialize(first), serialize(buildEdition(news(), first)));
});
test('datas impossíveis, formatos locais e versões incorretas falham', () => {
  for (const stamp of ['2026-02-31T12:00:00Z', '02/12/2026', '', null]) assert.throws(() => buildEdition({...news(), updatedAt:stamp}, editorial()), /data/);
  assert.throws(() => buildEdition({...news(), version:2}, editorial()), /inválida/);
  assert.throws(() => buildEdition(news(), {...editorial(), version:2}), /inválida/);
});
test('URLs e identidades de publicador são restritas e não ambíguas', () => {
  for (const url of ['http://ge.globo.com/a', 'https://ge.globo.com.evil.test/a', 'https://user@ge.globo.com/a', 'https://ge.globo.com:444/a', 'javascript:alert(1)', `https://ge.globo.com/${'x'.repeat(2001)}`, 'https://ge.globo.com/a\nb']) assert.throws(() => buildEdition(news([story(url)]), editorial()), /URL|Caminho/);
  assert.throws(() => buildEdition(news([story(newURL, {sourceId:'palmeiras'})]), editorial()), /URL/);
  assert.throws(() => buildEdition(news([story('https://ge.globo.com/arquivo')]), editorial()), /Caminho/);
  const palm = story('https://palmeiras.com.br/noticias/treino/', {sourceId:'palmeiras'});
  assert.equal(buildEdition(news([palm]), editorial()).items[1].url, palm.url);
});
test('URLs equivalentes não geram duplicatas e duplicatas de origem falham', () => {
  assert.equal(buildEdition(news([story(`${ownURL}?a=1#fim`)]), editorial()).items.length, 1);
  assert.throws(() => buildEdition(news([story(), story(`${newURL}?a=1`)]), editorial()), /duplicada/);
  assert.throws(() => validateEditorial(editorial([own(), {...own(), url:`${ownURL}#fim`}])), /duplicado/);
});
test('entrada malformada, HTML ou controle inesperado no extrato falham', () => {
  for (const brief of [{text:'a'}, '<script>alert(1)</script>', 'x\u0000y', 'x'.repeat(501)]) assert.throws(() => buildEdition(news([story(newURL, {sourceBrief:brief})]), editorial()), /Extrato/);
  assert.throws(() => buildEdition(news([null]), editorial()), /Notícia/);
  assert.throws(() => validateEditorial(editorial([{...own(), paragraphs:[]}])));
});
test('respeita 1800 notícias, 1000 leituras e preserva todos os próprios primeiro', () => {
  const items = Array.from({length:1800}, (_, index) => story(`https://ge.globo.com/futebol/noticia/2026/12/02/${index}.ghtml`));
  const result = buildEdition(news(items), editorial());
  assert.equal(result.items.length, 1000);
  assert.deepEqual(result.items[0], own());
  assert.throws(() => validateNews(news([...items, story('https://ge.globo.com/futebol/noticia/2026/12/02/excesso.ghtml')])));
  assert.throws(() => validateEditorial(editorial(Array(1001).fill(own()))));
});
test('limites em bytes se aplicam a ambos os objetos de entrada', () => {
  assert.throws(() => buildEdition({...news(), padding:'x'.repeat(4_000_000)}, editorial()), /excessiva/);
  assert.throws(() => buildEdition(news(), {...editorial(), padding:'x'.repeat(4_000_000)}), /excessiva/);
});
test('CLI escreve edição e --check é somente leitura e detecta saída desatualizada', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'catimba-reading-'));
  try {
    const raw = path.join(temp, 'news.json'), input = path.join(temp, 'own.json'), output = path.join(temp, 'reading.json');
    fs.writeFileSync(raw, serialize(news())); fs.writeFileSync(input, serialize(editorial()));
    const args = [path.join(root, 'scripts/build-reading-edition.cjs'), '--news', raw, '--editorial', input, '--output', output];
    assert.equal(spawnSync(process.execPath, args, {encoding:'utf8'}).status, 0);
    const before = fs.readFileSync(output), mtime = fs.statSync(output).mtimeMs;
    assert.equal(spawnSync(process.execPath, [...args, '--check'], {encoding:'utf8'}).status, 0);
    assert.deepEqual(fs.readFileSync(output), before); assert.equal(fs.statSync(output).mtimeMs, mtime);
    fs.writeFileSync(output, '{}\n');
    assert.equal(spawnSync(process.execPath, [...args, '--check'], {encoding:'utf8'}).status, 1);
    assert.equal(fs.readFileSync(output, 'utf8'), '{}\n');
    assert.equal(spawnSync(process.execPath, [...args, '--unknown'], {encoding:'utf8'}).status, 1);
    assert.equal(spawnSync(process.execPath, [args[0], '--news', raw, '--editorial', input, '--output', raw], {encoding:'utf8'}).status, 1);
  } finally {
    if (path.dirname(path.resolve(temp)) !== path.resolve(os.tmpdir()) || !path.basename(temp).startsWith('catimba-reading-')) throw Error('Caminho temporário inesperado.');
    fs.rmSync(temp, {recursive:true, force:true});
  }
});
test('leitura de arquivo recusa bytes inválidos ou excesso antes de JSON', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'catimba-reading-'));
  try {
    const file = path.join(temp, 'bad.json'); fs.writeFileSync(file, Buffer.from([0xff]));
    assert.throws(() => builder.readJSON(file));
    fs.writeFileSync(file, Buffer.alloc(4_000_001, 32)); assert.throws(() => builder.readJSON(file), /excessivo/);
  } finally {
    if (path.dirname(path.resolve(temp)) !== path.resolve(os.tmpdir()) || !path.basename(temp).startsWith('catimba-reading-')) throw Error('Caminho temporário inesperado.');
    fs.rmSync(temp, {recursive:true, force:true});
  }
});

// Execute the actual workflow programs against an in-memory Git/FS model.
// No token, network request, fixture upload, or real GitHub write occurs.
const workflow = fs.readFileSync(path.join(root, '.github/workflows/news.yml'), 'utf8');
const scripts = [...workflow.matchAll(/^          script: \|\r?\n((?: {12}[^\n]*\r?\n|\r?\n)+)/gm)].map(match => match[1].split(/\r?\n/).map(line => line.startsWith('            ') ? line.slice(12) : line).join('\n'));
assert.equal(scripts.length, 2);
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const [recover, publish] = scripts.map(script => new AsyncFunction('require', 'github', 'context', 'core', script));
function rig(options = {}) {
  const H = '1'.repeat(40), T = '2'.repeat(40), C = '3'.repeat(40), U = '4'.repeat(40), changed = '5'.repeat(40);
  let head = options.cold ? null : H, postWriteReads = 0;
  const remoteNews = news(), remoteEditorial = editorial();
  if (options.large) remoteNews.padding = 'x'.repeat(1_100_000);
  const remote = new Map([['news-data.json', serialize(remoteNews)], ['news-editorial-data.json', serialize(remoteEditorial)]]);
  const files = new Map(), calls = [], blobs = new Map(), waits = [], infos = [];
  const mockFS = {
    mkdirSync:() => {},
    writeFileSync:(file, value) => files.set(file, Buffer.isBuffer(value) ? value.toString('utf8') : value),
    readFileSync:file => {if (!files.has(file)) throw Error(`Missing fixture ${file}`); return files.get(file);},
    existsSync:file => files.has(file)
  };
  const rejected = () => Object.assign(Error('Missing'), {status:404});
  const github = {rest:{repos:{getContent:async arg => {
    calls.push(['read', arg]); assert.equal(arg.ref, H);
    if (options.missingEditorial && arg.path === 'news-editorial-data.json') throw rejected();
    const text = remote.get(arg.path), sha = blobSha(text); blobs.set(sha, text);
    return {data:{type:'file', size:Buffer.byteLength(text), sha:options.corruptHash ? changed : sha, encoding:options.large ? 'none' : 'base64', content:options.large ? '' : Buffer.from(text).toString('base64')}};
  }},git:{
    getRef:async arg => {calls.push(['ref', arg]); if (!head) throw rejected(); let observed=head;if(head===C&&options.postWriteRefs){const sequence=options.postWriteRefs;observed=sequence[Math.min(postWriteReads++,sequence.length-1)];if(observed instanceof Error)throw observed;}return {data:{object:{sha:observed}}};},
    getCommit:async arg => {calls.push(['commit-read', arg]); assert.equal(arg.commit_sha, H); return {data:{sha:H, tree:{sha:T}}};},
    getBlob:async arg => {calls.push(['blob-read', arg]); const text = blobs.get(arg.file_sha); return {data:{encoding:'base64', size:Buffer.byteLength(text), content:Buffer.from(text).toString('base64')}};},
    createBlob:async arg => {calls.push(['blob', arg]); assert.equal(arg.encoding, 'base64'); return {data:{sha:blobSha(Buffer.from(arg.content, 'base64'))}};},
    createTree:async arg => {calls.push(['tree', arg]); assert.equal(arg.base_tree, T); assert.deepEqual(arg.tree.map(row => row.path), ['news-data.json', 'news-editorial-data.json']); return {data:{sha:U}};},
    createCommit:async arg => {calls.push(['commit', arg]); assert.deepEqual(arg.parents, [H]); if (options.raceAfterCommit) head = changed; return {data:{sha:C, tree:{sha:U}, parents:[{sha:H}]}};},
    updateRef:async arg => {calls.push(['update', arg]); assert.equal(arg.force, false); assert.equal(arg.ref, 'heads/codex/news-feed'); if (options.rejectUpdate) throw Object.assign(Error('Non-fast-forward'), {status:422}); head = arg.sha; return {data:{}};},
    createRef:async arg => {calls.push(['create-ref', arg]); assert.equal(head, null); assert.equal(arg.ref, 'refs/heads/codex/news-feed'); head = arg.sha; return {data:{}};}
  }}};
  const requireMock = name => name === 'node:fs' ? mockFS : path.basename(name) === 'build-reading-edition.cjs' ? {...builder, readJSON:file => JSON.parse(mockFS.readFileSync(file))} : path.basename(name) === 'github-publication.cjs' ? {...publication,confirmPublishedRef:args=>publication.confirmPublishedRef({...args,sleep:async ms=>waits.push(ms)})} : require(name);
  const context = {repo:{owner:'fixture', repo:'fixture'}, sha:H}, core = {info:value => infos.push(value)};
  return {
    calls, files, remote, waits, infos, H, C,
    setHead:value => {head = value;},
    recover:() => recover(requireMock, github, context, core),
    prepare:() => {
      const current = JSON.parse(files.get('news-data.json'));
      current.updatedAt = '2026-12-02T20:00:00Z';
      files.set('news-data.json', serialize(current));
      files.set('news-editorial-data.json', serialize(buildEdition(current, JSON.parse(files.get('news-editorial-data.json')))));
    },
    publish:() => publish(requireMock, github, context, core)
  };
}
test('workflow mantém cron20min, branch/main guard e concorrência sem cancelamento', () => {
  const scheduleWorkflow=fs.readFileSync(path.join(root,'.github/workflows/news-schedule.yml'),'utf8').replace(/\r\n/g,'\n');
  assert.equal(scheduleWorkflow.match(/^on:\n([\s\S]*?)\n\npermissions:/m)?.[1],"  schedule:\n    - cron: '17,37,57 * * * *'");
  assert.equal(((workflow+'\n'+scheduleWorkflow).match(/^\s*-\s*cron:/gm)||[]).length,1);
  assert.doesNotMatch(workflow,/^\s*schedule:/m);
  assert.match(workflow,/^  workflow_call:\s*$/m);
  assert.ok(workflow.includes("      - '.github/workflows/news-schedule.yml'"));
  assert.match(scheduleWorkflow,/^permissions:\n  contents: read$/m);
  assert.match(scheduleWorkflow,/^jobs:\n  update:\n    if: github\.ref == 'refs\/heads\/main'\n    permissions:\n      contents: write\n    uses: \.\/\.github\/workflows\/news\.yml\n?$/m);
  assert.equal((scheduleWorkflow.match(/^\s*uses:/gm)||[]).length,1);
  assert.doesNotMatch(scheduleWorkflow,/^\s*(?:push|workflow_dispatch|workflow_call|steps|concurrency|secrets):/m);
  assert.equal((workflow.match(/^concurrency:/gm)||[]).length,1);
  assert.match(workflow, /if: github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /group: catimba-news-feed\s+cancel-in-progress: false/);
  assert.doesNotMatch(workflow, /models:|OPENAI|ANTHROPIC|force:true|createOrUpdateFileContents/);
});
test('workflow lê ambos os arquivos pelo mesmo SHA imutável', async () => {
  const run = rig(); await run.recover();
  const reads = run.calls.filter(([kind]) => kind === 'read');
  assert.equal(reads.length, 2); assert.ok(reads.every(([, arg]) => arg.ref === run.H));
  const base = JSON.parse(run.files.get('output/news-feed-baseline/baseline.json'));
  assert.equal(base.head, run.H); assert.deepEqual(Object.keys(base.files), ['news-data.json', 'news-editorial-data.json']);
});
test('workflow usa Git blob para Contents maior que1MB e confere hash/bytes', async () => {
  const run = rig({large:true}); await run.recover();
  assert.equal(run.calls.filter(([kind]) => kind === 'blob-read').length, 2);
  const corrupt = rig({corruptHash:true}); await assert.rejects(() => corrupt.recover(), /Hash/);
});
test('arquivo editorial remoto ausente falha fechado sem substituir pelo seed', async () => {
  const run = rig({missingEditorial:true}); await assert.rejects(() => run.recover(), /Missing/);
  assert.equal(run.calls.filter(([kind]) => kind === 'create-ref').length, 0);
});
test('publicação é um único commit com os dois paths, paiH e force:false', async () => {
  const run = rig(); await run.recover(); run.prepare(); await run.publish();
  assert.equal(run.calls.filter(([kind]) => kind === 'tree').length, 1);
  assert.equal(run.calls.filter(([kind]) => kind === 'commit').length, 1);
  assert.equal(run.calls.filter(([kind]) => kind === 'update').length, 1);
  assert.equal(run.calls.filter(([kind]) => kind === 'create-ref').length, 0);
});
test('branch fria é criada somente com a edição completa e pai da main inicial', async () => {
  const run = rig({cold:true}); await run.recover(); run.prepare(); await run.publish();
  assert.equal(run.calls.filter(([kind]) => kind === 'create-ref').length, 1);
  assert.equal(run.calls.filter(([kind]) => kind === 'update').length, 0);
});
test('mudança do HEAD antes de publicar impede inclusive blobs', async () => {
  const run = rig(); await run.recover(); run.prepare(); run.setHead('9'.repeat(40));
  await assert.rejects(() => run.publish(), /mudou/);
  assert.equal(run.calls.filter(([kind]) => ['blob', 'tree', 'commit', 'update'].includes(kind)).length, 0);
});
test('corrida depois do commit cancela troca do ref sem retry', async () => {
  const run = rig({raceAfterCommit:true}); await run.recover(); run.prepare();
  await assert.rejects(() => run.publish(), /mudou/);
  assert.equal(run.calls.filter(([kind]) => kind === 'update').length, 0);
});
test('CAS recusado pelo GitHub não usa force nem repete tentativa', async () => {
  const run = rig({rejectUpdate:true}); await run.recover(); run.prepare();
  await assert.rejects(() => run.publish(), /Non-fast-forward/);
  assert.equal(run.calls.filter(([kind]) => kind === 'update').length, 1);
  assert.deepEqual(run.waits, []);
});
test('publicação recusa alteração ou perda de objeto próprio após coleta', async () => {
  const run = rig(); await run.recover(); run.prepare();
  const payload = JSON.parse(run.files.get('news-editorial-data.json')); payload.items[0].paragraphs = ['Texto alterado indevidamente.'];
  run.files.set('news-editorial-data.json', serialize(payload));
  await assert.rejects(() => run.publish(), /preserva/);
  assert.equal(run.calls.filter(([kind]) => kind === 'update').length, 0);
});
test('edição idêntica retorna sem criar commit ou ref', async () => {
  const run = rig();
  const raw = JSON.parse(run.remote.get('news-data.json')), ownEdition = JSON.parse(run.remote.get('news-editorial-data.json'));
  run.remote.set('news-editorial-data.json', serialize(buildEdition(raw, ownEdition)));
  await run.recover(); await run.publish();
  assert.equal(run.calls.filter(([kind]) => ['blob', 'tree', 'commit', 'update', 'create-ref'].includes(kind)).length, 0);
});

test('workflow confirma a publicação após leituras atrasadas deH sem duplicar commit ou PATCH', async () => {
  const run=rig({postWriteRefs:['1'.repeat(40),'1'.repeat(40),'3'.repeat(40)]});await run.recover();run.prepare();await run.publish();
  assert.equal(run.calls.filter(([kind])=>kind==='commit').length,1);assert.equal(run.calls.filter(([kind])=>kind==='update').length,1);assert.deepEqual(run.waits,[1000,2000]);assert.equal(run.infos.length,1);assert.match(run.infos[0],/publicadas juntas/);
});
test('workflow mantém falha de confirmação permanente mesmo se a escrita do commit passou', async () => {
  const run=rig({postWriteRefs:['1'.repeat(40)]});await run.recover();run.prepare();await assert.rejects(run.publish,/published-ref-mismatch/);
  assert.equal(run.calls.filter(([kind])=>kind==='commit').length,1);assert.equal(run.calls.filter(([kind])=>kind==='update').length,1);assert.deepEqual(run.waits,[1000,2000,4000,8000]);assert.equal(run.infos.length,0);
});
test('workflow não repete403 ou429 após a escrita nem anuncia confirmação', async () => {
  for(const status of [403,429]){const error=Object.assign(new Error('mock HTTP '+status),{status,response:{headers:{'retry-after':'60'}}}),run=rig({postWriteRefs:[error,'3'.repeat(40)]});await run.recover();run.prepare();await assert.rejects(run.publish,e=>e===error);assert.equal(run.calls.filter(([kind])=>kind==='update').length,1);assert.deepEqual(run.waits,[]);assert.equal(run.infos.length,0);}
});
test('workflow recusa uma observação de outroSHA sem reescrever a referência', async () => {
  const run=rig({postWriteRefs:['9'.repeat(40),'3'.repeat(40)]});await run.recover();run.prepare();await assert.rejects(run.publish,/published-ref-mismatch/);assert.equal(run.calls.filter(([kind])=>kind==='update').length,1);assert.deepEqual(run.waits,[]);assert.equal(run.infos.length,0);
});
test('workflow espera referência fria visível sem repetir createRef', async () => {
  const error=Object.assign(new Error('not propagated yet'),{status:404}),run=rig({cold:true,postWriteRefs:[error,'3'.repeat(40)]});await run.recover();run.prepare();await run.publish();assert.equal(run.calls.filter(([kind])=>kind==='create-ref').length,1);assert.equal(run.calls.filter(([kind])=>kind==='update').length,0);assert.deepEqual(run.waits,[1000]);assert.match(run.infos.at(-1),/publicadas juntas/);
});

(async () => {
  let failed = 0;
  for (const {label, run} of tests) {
    try {await run(); console.log(`PASS ${label}`);} catch (error) {failed++; console.error(`FAIL ${label}\n${error.stack}`);}
  }
  console.log(`${tests.length - failed}/${tests.length} reading-edition checks passed. Workflow uses synthetic Git/FS; real Actions publication is separate.`);
  process.exitCode = failed ? 1 : 0;
})();
