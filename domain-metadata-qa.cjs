'use strict';
// Node-only migration contracts. No browser, DNS, production counter or filesystem writes.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const ROOT=__dirname,VERSION='20261201-dominio-1',BASE='https://catimbafutebol.com.br/';
const read=name=>fs.readFileSync(path.join(ROOT,name),'utf8');
const attr=(tag,name)=>new RegExp(`(?:^|\\s)${name}=["']([^"']*)["']`).exec(tag)?.[1]||'';
const tags=(html,name)=>[...html.matchAll(new RegExp(`<${name}\\b[^>]*>`,'g'))].map(match=>match[0]);
const meta=(html,name)=>attr(tags(html,'meta').find(tag=>attr(tag,'property')===name||attr(tag,'name')===name)||'','content');
const canonical=html=>attr(tags(html,'link').find(tag=>attr(tag,'rel')==='canonical')||'','href');
function reference(source,name){const escaped=name.replace(/\./g,'\\.');const found=new RegExp(`["'](\\./${escaped}(?:\\?[^"']*)?)["']`).exec(source)?.[1];assert.ok(found,`Missing real module reference: ${name}`);return found;}
const moduleURL=relative=>new URL(relative,pathToFileURL(path.join(ROOT,'index.html'))).href;
const input=JSON.parse(read('news-pages-data.json'));
(async()=>{
 const release=JSON.parse(read('site-version.json'));assert.equal(input.siteBase,BASE);assert.equal(release.appVersion||release.version,VERSION);assert.match(release.version,/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/);const cssVersion=release.cssVersion||release.version;assert.match(cssVersion,/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/);
 assert.match(read('CNAME'),/^catimbafutebol\.com\.br\n?$/,'Pages hostname matches the tested production origin');
 const index=read('index.html');assert.equal(meta(index,'catimba:version'),release.version);
 const releaseStyles=new Set(['news.css','news-reader.css','portal.css','site-theme.css']);
 for(const name of ['portal.js','news.js','site-update.js','site-update.css',...releaseStyles]){const expected=releaseStyles.has(name)?cssVersion:release.moduleVersions?.[name]||VERSION;assert.ok(index.includes(`${name}?v=${expected}`),`${name} has a coherent application or CSS release URL`);}
 const topPages=[['index.html',''],['cronica-carlinhos.html','cronica-carlinhos.html'],['cronica-tiba.html','cronica-tiba.html']];
 for(const [name,relative]of topPages){const html=read(name),url=new URL(relative,BASE).href;assert.equal(canonical(html),url);assert.equal(meta(html,'og:url'),url);const image=meta(html,'og:image');if(image){assert.equal(new URL(image).origin,new URL(BASE).origin);assert.ok(new URL(image).pathname.startsWith('/assets/'));}}
 const {buildSnapshot}=require('./scripts/build-news-pages.cjs'),snapshot=buildSnapshot(input);assert.equal(snapshot.pages.length,26);
 for(const page of snapshot.pages){const html=read(page.path+'index.html');assert.equal(html,page.html);assert.equal(canonical(html),new URL(page.path,BASE).href);assert.equal(meta(html,'og:url'),canonical(html));assert.equal(meta(html,'twitter:card'),'summary');for(const style of tags(html,'link').filter(tag=>attr(tag,'rel')==='stylesheet')){const resolved=new URL(attr(style,'href'),new URL(page.path,BASE));assert.equal(resolved.origin,new URL(BASE).origin);assert.ok(!resolved.pathname.startsWith('/catimba/'));assert.ok(fs.existsSync(path.join(ROOT,resolved.pathname.slice(1))),`Article stylesheet exists: ${resolved.pathname}`);}}
 assert.equal(read('news-page-index.js'),snapshot.indexSource);assert.equal(read('news-article.css'),snapshot.articleCSS);
 console.log('PASS 29 canonical/OG pages, 26 reproducible articles, Twitter card and root asset paths.');

 // Read identifiers from the actual entry graph, never invent a second app/routing query.
 const portalRef=attr(tags(index,'script').find(tag=>attr(tag,'src').startsWith('portal.js?'))||'','src');
 const newsRef=attr(tags(index,'script').find(tag=>attr(tag,'src').startsWith('news.js?'))||'','src');
 const portal=read(portalRef.split('?')[0]),appRef=reference(portal,'app.js'),app=read(appRef.slice(2).split('?')[0]);
 const routeRef=reference(app,'news-routing.js'),news=read(newsRef.split('?')[0]),readerRef=reference(news,'news-reader.js'),reader=read(readerRef.slice(2).split('?')[0]);
 const moduleVersion=name=>release.moduleVersions?.[name]||VERSION;
 assert.equal(appRef,`./app.js?v=${moduleVersion('app.js')}`);assert.equal(routeRef,`./news-routing.js?v=${moduleVersion('news-routing.js')}`);
 for(const source of [portal,news,reader])assert.equal(reference(source,'news-routing.js'),routeRef);
 assert.equal(readerRef,`./news-reader.js?v=${moduleVersion('news-reader.js')}`);assert.equal(reference(app,'live-tv.js'),`./live-tv.js?v=${moduleVersion('live-tv.js')}`);assert.equal(reference(portal,'audience.js'),`./audience.js?v=${release.moduleVersions?.['audience.js']||'a87'}`);
 const adapterRef=reference(portal,'domain-migration-adapter.js'),adapter=read(adapterRef.slice(2).split('?')[0]);assert.equal(adapterRef,`./domain-migration-adapter.js?v=${moduleVersion('domain-migration-adapter.js')}`);assert.equal(reference(adapter,'domain-backup.js'),'./domain-backup.js?v=20261201-migracao-backup-2');assert.equal(reference(adapter,'domain-migration-ui.js'),'./domain-migration-ui.js?v=20261201-migracao-backup-2');
 const routes=await import(moduleURL(routeRef));for(const source of [portal,news,reader])assert.equal(await import(moduleURL(reference(source,'news-routing.js'))),routes,'All callers resolve the exact same routing singleton');
 const backupHarness=path.join(ROOT,'qa/domain-backup-harness.cjs');if(fs.existsSync(backupHarness)){const harness=fs.readFileSync(backupHarness,'utf8');assert.ok(harness.includes('sportsPromise=import'),'Backup harness derives the portal app singleton');assert.ok(!/app\.js\?v=/.test(harness),'Backup harness does not hardcode a competing app query');}
 console.log(`PASS entry graph: ${appRef}; one routing singleton ${routeRef}.`);

 const {fixture,flush,byClass}=require('./club-selection-qa.cjs');
 const article=input.items.find(item=>item.clubIds.includes('flamengo'))||input.items[0],articlePath=snapshot.pages.find(page=>page.url===article.url).path;
 const origins=['https://camjr1985.github.io/catimba/',BASE,'https://www.catimbafutebol.com.br/','http://127.0.0.1:8765/preview/'];
 for(const base of origins){
  const env=fixture(base+'?secao=news&clube=flamengo&busca=gol#ultima');let changes=0;const stop=routes.subscribeNewsRoute(()=>changes++,{view:env.view,immediate:false});
  const target=new URL(routes.newsHref({section:'news',article:article.url},{view:env.view}));assert.equal(target.origin,new URL(base).origin);assert.equal(target.pathname,new URL(articlePath,base).pathname);assert.equal(target.searchParams.get('clube'),'flamengo');assert.equal(target.searchParams.get('busca'),'gol');assert.equal(target.hash,'#ultima');
  routes.navigateNews({section:'news',article:article.url},{view:env.view});assert.equal(routes.getNewsRoute(env.view).article,article.url);assert.equal(changes,1);await routes.closeNewsRoute({view:env.view});assert.equal(env.view.location.href,base+'?secao=news&clube=flamengo&busca=gol#ultima');assert.equal(changes,2);
  const direct=fixture(new URL(articlePath,base).href+'?noticia='+encodeURIComponent(article.url)+'&clube=flamengo#texto');await routes.closeNewsRoute({view:direct.view});assert.equal(direct.view.location.pathname,new URL(base).pathname);assert.equal(direct.view.location.searchParams.get('clube'),'flamengo');assert.equal(direct.view.location.hash,'#texto');
  for(const name of ['portal.js','news.js','news-data.json','site-version.json','assets/ui/brand.js'])assert.equal(new URL(name,base).pathname,new URL(base).pathname+name);
  stop();
 }
 console.log('PASS old subpath, new apex, www and preview: share/open/back/direct close preserve source, filters, hash and asset base.');

 // Functional mounted-news check on the entry module, using the routing module parsed from app.
 const newsAPI=await import(moduleURL(newsRef)),saved={fetch:global.fetch,document:global.document,setInterval:global.setInterval,clearInterval:global.clearInterval,storage:Object.getOwnPropertyDescriptor(global,'localStorage')};
 const store=new Map([['catimba:v2','private-picks']]),controllers=[];
 try{
  Object.defineProperty(global,'localStorage',{configurable:true,value:{getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)}});global.setInterval=()=>1;global.clearInterval=()=>{};
  const now=new Date().toISOString(),payload={version:1,updatedAt:now,items:[{url:'https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/01/domain-fixture.ghtml',title:'Flamengo prepara confronto na fixture de domínio',sourceId:'ge',publishedAt:now,region:'sudeste',topic:'futebol',clubIds:['flamengo']}],sources:[]};
  global.fetch=async value=>({ok:true,json:async()=>String(value).includes('news-editorial')?{version:1,updatedAt:now,items:[]}:payload});
  for(const base of origins.slice(0,3)){const env=fixture(base+'?secao=news&clube=flamengo');global.document=env.doc;controllers.push(newsAPI.mountNews(env.container,{clubContainer:env.directory}));await flush();assert.match(byClass(env.directory,'news-selected-club').textContent,/Flamengo/);routes.navigateNews({clubId:'vasco'},{view:env.view});assert.match(byClass(env.directory,'news-selected-club').textContent,/Vasco/,'The exact app routing instance drives the entry news UI');}
  assert.equal(store.get('catimba:v2'),'private-picks');
 }finally{controllers.forEach(controller=>controller.destroy());global.fetch=saved.fetch;global.document=saved.document;global.setInterval=saved.setInterval;global.clearInterval=saved.clearInterval;if(saved.storage)Object.defineProperty(global,'localStorage',saved.storage);else delete global.localStorage;}
 console.log('PASS mounted news reacts to the shared app routing instance on three production origins; private picks untouched.');

 const audience=await import(moduleURL(reference(portal,'audience.js'))),location=value=>new URL(value);
 for(const base of origins.slice(0,3))for(const suffix of ['',articlePath])assert.equal(audience.isAudienceProduction(location(base+suffix)),true);
 for(const url of ['http://catimbafutebol.com.br/','https://catimbafutebol.com.br.evil.test/','https://preview.catimbafutebol.com.br/','https://camjr1985.github.io/','https://camjr1985.github.io/catimba-fake/','http://127.0.0.1:8765/'])assert.equal(audience.isAudienceProduction(location(url)),false,url);
 for(const base of origins.slice(0,3))assert.equal(audience.isAudienceProduction(location(base+'?transmissao=1')),false);
 const calls=[],session=new Map(),storage={getItem:key=>session.get(key),setItem:(key,value)=>session.set(key,value)};
 const {PUBLIC_VISITS,parsePublicVisitCount}=await import(moduleURL('./audience-counter-config.js')),counter={key:PUBLIC_VISITS.key,value:'42'};const fetcher=async url=>{calls.push(url);return{ok:true,json:async()=>counter};};
 assert.equal(await audience.readPublicVisits({fetcher,location:location(BASE),storage}),42);assert.equal(await audience.readPublicVisits({fetcher,location:location(BASE),storage}),42);assert.deepEqual(calls,[PUBLIC_VISITS.incrementUrl,PUBLIC_VISITS.readUrl]);
 assert.throws(()=>parsePublicVisitCount({key:'wrong',value:42}));assert.equal(PUBLIC_VISITS.legacy.counter,'https://counterapi.com/api/camjr1985.github.io/view/catimba-visits-since-20261130');assert.ok(read('audience.js').includes('https://raw.githubusercontent.com/camjr1985/catimba/codex/audience-feed/audience-data.json'));
 console.log('PASS audience legacy/apex/www, HTTPS and preview/broadcast guards; original counter identity preserved separately from the free counter started16/12.');
 console.log('Domain metadata QA passed. DNS, HTTPS, redirects, real backup and visual browser validation remain outside this Node-only preparation.');
})().catch(error=>{console.error(error);process.exitCode=1;});

