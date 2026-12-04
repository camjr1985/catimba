'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const ORIGIN='http://127.0.0.1:8765',FEED_COMMIT='bc227d14745b0ae3e158ce20a1dfcc26562975a3',VIDEO='53imTgdBpf4';
const TITLE='Flamengo 2027: o que muda com as saídas de Boto e Jardim',PUBLICATION='2026-12-04T11:00:06.000Z';
const POSTER='https://i.ytimg.com/vi/'+VIDEO+'/mqdefault.jpg',WATCH='https://www.youtube.com/watch?v='+VIDEO,EMBED='https://www.youtube-nocookie.com/embed/'+VIDEO+'?rel=0';
const FIXTURES=[
 {file:'news-data.json',url:'https://raw.githubusercontent.com/camjr1985/catimba/'+FEED_COMMIT+'/news-data.json',sha256:'6844b0d2572c967b7b1326c4107c7e062ecf631ebdc7995d080acaab9366ac74',gitBlob:'6aa526a939c0e7e4074df685b3d2d4d1d1362c17',limit:2000000,json:true},
 {file:'news-editorial-data.json',url:'https://raw.githubusercontent.com/camjr1985/catimba/'+FEED_COMMIT+'/news-editorial-data.json',sha256:'e7f2514980f1da030d9937f1c11704f7dce01be7e217f94993cc71dd56eb4ffa',gitBlob:'e2d569a2f441be78937b40732fef750cd9f645e2',limit:2000000,json:true},
 {file:'jornal-'+VIDEO+'.jpg',url:POSTER,limit:2000000,json:false}
];
const OLD_JORNAL={version:1,channelId:'UC1PWCYHFa-T7z7SuWGU8ENw',channelUrl:'https://www.youtube.com/@ResenhaEsportesmais',updatedAt:'2026-12-03T17:26:51.337Z',video:{id:'LA5RKz6Tk0c',title:'Flamengo confirma: Boto e Jardim não ficam para 2027 | Jornal do Resenha',publishedAt:'2026-12-03T16:40:00.000Z',watchUrl:'https://www.youtube.com/watch?v=LA5RKz6Tk0c',thumbnailUrl:'https://i.ytimg.com/vi/LA5RKz6Tk0c/mqdefault.jpg'}};
const state={version:2,participants:[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}],predictions:{},results:{},champions:{},tournamentChampions:{},lineups:{},teamLineups:{},legacy:{},updatedAt:null};
const markers={'catimba:v2':JSON.stringify(state),'qa-news-refresh-marker':'preserve-real-news-fixture'};
const placeholder='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#101f3b"/><text x="320" y="185" text-anchor="middle" fill="white" font-family="Arial" font-size="24">Fotografia substituída somente na QA</text></svg>';
const sha256=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const blob=bytes=>crypto.createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
// Playwright transforms dynamic imports in test files. Keep the product's native
// ESM/query imports in a clean, bounded Node subprocess, outside those hooks.
const PROJECTION_SCRIPT=[
 "import fs from 'node:fs';",
 "import path from 'node:path';",
 "import {pathToFileURL} from 'node:url';",
 "const [root,newsPath,editorialPath,clock]=process.argv.slice(1),now=Number(clock);",
 "const product=await import(pathToFileURL(path.join(root,'news.js')).href);",
 "const home=await import(pathToFileURL(path.join(root,'news-home.js')).href);",
 "const impact=await import(pathToFileURL(path.join(root,'news-impact.js')).href);",
 "const news=JSON.parse(fs.readFileSync(newsPath,'utf8')),editorial=JSON.parse(fs.readFileSync(editorialPath,'utf8'));",
 "const normalized=product.normalizeNews(news,{now}),editorialUrls=new Set(editorial.items.filter(x=>Array.isArray(x.paragraphs)).map(x=>x.url));",
 "const edition=home.selectHomeEdition(normalized.items,{now,limit:4,editorialUrls});",
 "const expected=edition.highlights.map(item=>({id:item.id,url:item.url,title:item.title,publishedAt:item.publishedAt,impact:impact.getNewsImpact(item,{now}),hold:impact.validateImpactHold(item,{now,activeOnly:true})}));",
 "process.stdout.write(JSON.stringify({expected,nodeVersion:process.versions.node}));"
].join('\n');
function projectEdition(root,fixtures,testNow){
 const childEnv={...process.env};delete childEnv.NODE_OPTIONS;
 const result=spawnSync(process.execPath,['--input-type=module','-e',PROJECTION_SCRIPT,root,path.join(fixtures,'news-data.json'),path.join(fixtures,'news-editorial-data.json'),String(testNow)],{encoding:'utf8',env:childEnv,timeout:15000,maxBuffer:1000000});
 if(result.status!==0)throw Error('Native read-only projection failed: '+(result.stderr||result.error?.message||result.status));
 const projection=JSON.parse(result.stdout);if(!Array.isArray(projection.expected)||projection.nodeVersion!==process.versions.node)throw Error('Invalid native projection result');
 return projection.expected;
}
function rootAndArtifacts(){
 if(!process.env.CATIMBA_SOURCE_DIR||!process.env.CUX_ARTIFACTS_DIR)throw Error('Explicit source and artifacts required.');
 const root=fs.realpathSync(process.env.CATIMBA_SOURCE_DIR),artifacts=fs.realpathSync(process.env.CUX_ARTIFACTS_DIR);
 require(path.join(root,'qa/remote-only.cjs'))();
 if(artifacts!==path.join(root,'NewsRefreshArtifacts'))throw Error('Unexpected artifact boundary');
 return{root,artifacts,fixtures:path.join(artifacts,'fixtures')};
}
async function prepareFixtures(){
 const env=rootAndArtifacts();fs.mkdirSync(env.fixtures,{recursive:true});
 const records=await Promise.all(FIXTURES.map(async spec=>{
  const startedAt=new Date().toISOString(),response=await fetch(spec.url,{signal:AbortSignal.timeout(15000),redirect:'error',credentials:'omit'});
  if(response.status!==200||response.url!==spec.url||Number(response.headers.get('content-length'))>spec.limit)throw Error('Fixture unavailable or oversized: '+spec.file);
  const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.length;if(size>spec.limit)throw Error('Fixture stream exceeds limit: '+spec.file);chunks.push(Buffer.from(chunk));}
  const bytes=Buffer.concat(chunks),mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(spec.json){if(sha256(bytes)!==spec.sha256||blob(bytes)!==spec.gitBlob)throw Error('Immutable fixture hash mismatch: '+spec.file);JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
  else if(mime!=='image/jpeg'||bytes.length<100||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)throw Error('Official poster must be a bounded JPEG');
  fs.writeFileSync(path.join(env.fixtures,spec.file),bytes,{flag:'wx'});
  return{file:spec.file,url:spec.url,status:response.status,mime,bytes:bytes.length,sha256:sha256(bytes),gitBlob:blob(bytes),startedAt,finishedAt:new Date().toISOString()};
 }));
 const manifest={fixtureCommit:FEED_COMMIT,checkedAt:new Date().toISOString(),records,browserNetwork:false,newsImages:'Fixed 640x360 placeholders in browser only; official Jornal poster is real.'};
 fs.writeFileSync(path.join(env.fixtures,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 process.stdout.write(JSON.stringify(manifest)+'\n');
}
async function install(context,page){
 const env=rootAndArtifacts(),meta=JSON.parse(fs.readFileSync(path.join(env.fixtures,'manifest.json'),'utf8'));
 const files={};for(const spec of FIXTURES){const bytes=fs.readFileSync(path.join(env.fixtures,spec.file)),record=meta.records.find(x=>x.file===spec.file);if(!record||sha256(bytes)!==record.sha256||spec.sha256&&sha256(bytes)!==spec.sha256)throw Error('Fixture changed after download');files[spec.file]=bytes;}
 const news=JSON.parse(files['news-data.json']),editorial=JSON.parse(files['news-editorial-data.json']);
 const jornalRaw=fs.readFileSync(path.join(env.root,'jornal-expresso-data.json')),jornal=JSON.parse(jornalRaw),audience=fs.readFileSync(path.join(env.root,'audience-data.json'));
 assert.equal(jornal.video.id,VIDEO);assert.equal(jornal.video.title,TITLE);assert.equal(jornal.video.publishedAt,PUBLICATION);assert.equal(jornal.video.watchUrl,WATCH);assert.equal(jornal.video.thumbnailUrl,POSTER);
 const testNow=Math.max(Date.parse(news.updatedAt),Date.parse(jornal.updatedAt))+1000;if(!Number.isFinite(testNow)||Date.parse(jornal.video.publishedAt)>testNow)throw Error('A deterministic valid fixture clock is required');
 await page.clock.setFixedTime(new Date(testNow));
 const expected=projectEdition(env.root,env.fixtures,testNow);
 assert.equal(expected.length,4);for(const row of expected.slice(0,3)){const at=Date.parse(row.publishedAt);assert(at>=testNow-12*3600000&&at<=testNow);}
 assert(Date.parse(expected[3].publishedAt)<testNow-12*3600000&&Date.parse(expected[3].publishedAt)>=testNow-48*3600000);assert(expected[3].impact.current&&!expected[3].impact.lowPriority&&expected[3].impact.importance>=80);
 const service=fs.readFileSync(path.join(__dirname,'news-refresh-fake-service.js'),'utf8');
 const transport={pageErrors:[],assetErrors:[],writes:[],blocked:[],external:[],playerRequests:[],counterRequests:[],authRequests:[],newsRequests:[],editorialRequests:[],jornalRequests:[],jornalResponses:[],posterRequests:[],modules:{news:[],home:[],jornal:[],jornalData:[],app:[]}};
 page.on('pageerror',error=>transport.pageErrors.push(error.message));
 page.on('request',request=>{const u=new URL(request.url());if(u.origin!==ORIGIN)return;for(const[file,key]of[['news.js','news'],['news-home.js','home'],['jornal-expresso.js','jornal'],['jornal-expresso-data.js','jornalData'],['app.js','app']])if(u.pathname==='/'+file)transport.modules[key].push(u.href);});
 page.on('response',async response=>{const u=new URL(response.url());if(u.origin===ORIGIN&&/\.(?:js|css)$/.test(u.pathname)&&response.status()>=400)transport.assetErrors.push({path:u.pathname,status:response.status()});if(u.pathname.endsWith('/jornal-expresso-data.json')){try{const body=await response.json();transport.jornalResponses.push({kind:u.origin===ORIGIN?'local':'remote',status:response.status(),id:body.video?.id,publishedAt:body.video?.publishedAt,updatedAt:body.updatedAt});}catch{transport.jornalResponses.push({kind:u.origin===ORIGIN?'local':'remote',status:response.status(),invalid:true});}}});
 await context.addInitScript(({origin,entries})=>{if(location.origin!==origin||window.top!==window)return;window.__integratedQAOptions={startAuth:null};if(sessionStorage.getItem('qa-news-refresh-seeded')!=='yes'){for(const[key,value]of Object.entries(entries))localStorage.setItem(key,value);sessionStorage.setItem('catimba:audience:visit-session:v1','qa-read-only-session');sessionStorage.setItem('qa-news-refresh-seeded','yes');}},{origin:ORIGIN,entries:markers});
 await context.route('**/*',async route=>{
  const request=route.request(),u=new URL(request.url()),same=u.origin===ORIGIN;
  if(!['GET','HEAD'].includes(request.method())){transport.writes.push({host:u.hostname,path:u.pathname,method:request.method()});return route.abort('blockedbyclient');}
  if(same&&u.pathname==='/shared-picks/shared-picks-service.js')return route.fulfill({contentType:'text/javascript; charset=utf-8',body:service});
  if(u.pathname.endsWith('/news-data.json')){transport.newsRequests.push({url:u.href,fixtureCommit:FEED_COMMIT});return route.fulfill({headers:{'access-control-allow-origin':'*','cache-control':'no-store'},contentType:'application/json; charset=utf-8',body:files['news-data.json']});}
  if(u.pathname.endsWith('/news-editorial-data.json')){transport.editorialRequests.push({url:u.href,fixtureCommit:FEED_COMMIT});return route.fulfill({headers:{'access-control-allow-origin':'*','cache-control':'no-store'},contentType:'application/json; charset=utf-8',body:files['news-editorial-data.json']});}
  if(u.pathname.endsWith('/jornal-expresso-data.json')){transport.jornalRequests.push({kind:same?'local':'remote',url:u.href});if(same)return route.fallback();return route.fulfill({headers:{'access-control-allow-origin':'*'},json:OLD_JORNAL});}
  if(u.href===POSTER){transport.posterRequests.push({url:u.href,sha256:sha256(files['jornal-'+VIDEO+'.jpg']),bytes:files['jornal-'+VIDEO+'.jpg'].length});return route.fulfill({contentType:'image/jpeg',body:files['jornal-'+VIDEO+'.jpg']});}
  if(u.pathname.endsWith('/catimba-live-data.json'))return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{version:1,checkedAt:new Date(testNow).toISOString(),channels:[['UC1PWCYHFa-T7z7SuWGU8ENw','ResenhaEsportesmais'],['UCx-W-a8cwn3ejV_BtELyABQ','tibacast']].map(([channelId,handle])=>({channelId,channelUrl:'https://www.youtube.com/@'+handle,checkedAt:new Date(testNow).toISOString(),status:'unknown',video:null}))}});
  if(u.hostname==='www.youtube-nocookie.com'||u.hostname==='www.youtube.com'){transport.playerRequests.push({url:u.href,host:u.hostname,path:u.pathname,type:request.resourceType()});if(u.href===EMBED&&request.resourceType()==='document')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><title>Player simulado da QA</title><p>Documento simulado; nenhum vídeo ou serviço externo foi carregado.</p>'});return route.abort('blockedbyclient');}
  if(u.hostname==='counterapi.com'){transport.counterRequests.push({url:u.href,method:request.method(),readOnly:u.searchParams.get('readOnly')});return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{ns:'camjr1985.github.io',action:'view',key:'catimba-visits-since-20261130',value:123}});}
  if(u.pathname.endsWith('/audience-data.json'))return route.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'application/json; charset=utf-8',body:audience});
  if(u.hostname==='site.api.espn.com'&&u.pathname.endsWith('/standings'))return route.fulfill({json:{slug:'bra.1',name:'Synthetic transport only',season:{year:2026},children:[]}});
  if(u.hostname==='site.api.espn.com'&&u.pathname.endsWith('/scoreboard'))return route.fulfill({json:{leagues:[{slug:'bra.1'}],events:[]}});
  if(u.hostname==='site.api.espn.com'&&u.pathname.endsWith('/summary'))return route.fulfill({json:{header:{},rosters:[]}});
  if(!same){transport.external.push({host:u.hostname,path:u.pathname,type:request.resourceType()});if(/firebase|googleapis|gstatic|identitytoolkit|securetoken/.test(u.hostname))transport.authRequests.push({host:u.hostname,path:u.pathname});if(request.resourceType()==='image')return route.fulfill({contentType:'image/svg+xml',body:placeholder});transport.blocked.push({host:u.hostname,path:u.pathname,type:request.resourceType()});return route.abort('blockedbyclient');}
  return route.fallback();
 });
 return{transport,markers,news,editorial,jornal,oldJornal:OLD_JORNAL,testNow,expected,fixtureManifest:meta,sourceClock:{mode:'Playwright page.clock.setFixedTime; normal timers',now:new Date(testNow).toISOString(),newsUpdatedAt:news.updatedAt,jornalUpdatedAt:jornal.updatedAt,fixtureCommit:FEED_COMMIT,selectorBlob:blob(fs.readFileSync(path.join(env.root,'news-home.js')))}};
}
async function capture(page,info,label){const dir=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,info.project.name+'-'+label+'.png');await page.screenshot({path:file,fullPage:false,animations:'disabled'});await info.attach(label,{path:file,contentType:'image/png'});}
async function attach(info,label,data){await info.attach(label+'.json',{body:Buffer.from(JSON.stringify(data,null,2)),contentType:'application/json'});}
async function inspect(page){return page.evaluate(keys=>({section:document.body.dataset.siteSection,now:Date.now(),entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),service:window.__integratedServiceQA?.state||null,iframeCount:document.querySelectorAll('iframe').length}),Object.keys(markers));}
module.exports={install,capture,attach,inspect,prepareFixtures,PROJECTION_SCRIPT,FEED_COMMIT,VIDEO,TITLE,PUBLICATION,POSTER,WATCH,EMBED,ORIGIN};
if(require.main===module){if(process.argv.length!==3||process.argv[2]!=='--prepare-fixtures')throw Error('Only --prepare-fixtures is supported.');prepareFixtures().catch(error=>{console.error(error);process.exitCode=1;});}
