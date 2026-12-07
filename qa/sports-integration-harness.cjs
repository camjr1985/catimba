'use strict';
const fs=require('node:fs'),path=require('node:path'),f=require('./sports-integration-fixtures.cjs');
const ORIGIN='http://127.0.0.1:8765',root=()=>fs.realpathSync(process.env.CATIMBA_SOURCE_DIR);
async function install(context,page,{clock}={}){
 require(path.join(root(),'qa/remote-only.cjs'))();
 const data=f.build(root(),clock),portal=fs.readFileSync(path.join(root(),'portal.js'),'utf8');
 const ref=/sportsPromise\s*=\s*import\(['"]([^'"]+)['"]\)/.exec(portal)?.[1];if(!ref)throw Error('Missing actual lazy app import');
 const appURL=new URL(ref,ORIGIN+'/portal.js').href;
 await page.clock.install({time:new Date(clock)});
 const transport={appRequests:[],serviceRequests:[],pageErrors:[],assetErrors:[],blocked:[],summaries:[],schedules:[],probables:[]};
 page.on('pageerror',error=>transport.pageErrors.push(error.message));
 page.on('request',request=>{const url=new URL(request.url());if(url.origin===ORIGIN&&url.pathname==='/app.js')transport.appRequests.push(url.href);if(url.origin===ORIGIN&&url.pathname==='/shared-picks/shared-picks-service.js')transport.serviceRequests.push(url.href);});
 page.on('response',response=>{const url=new URL(response.url());if(url.origin===ORIGIN&&/\.(?:js|css)$/.test(url.pathname)&&response.status()>=400)transport.assetErrors.push({url:url.href,status:response.status()});});
 await context.addInitScript(({origin,entries})=>{
  if(location.origin!==origin||window.top!==window)return;
  globalThis.__integratedQAOptions={startAuth:null};
  for(const[key,value]of Object.entries(entries))localStorage.setItem(key,value);
  globalThis.__sportsFetchQA=[];const original=globalThis.fetch;
  globalThis.fetch=function(input,options){
   const url=typeof input==='string'?new URL(input,location.href).href:input.url,stack=new Error('QA source attribution').stack||'';
   const source=['table-matchday-data.js','live-tv-data.js','live-match-data.js','competition-calendar.js','match-results.js'].find(name=>stack.includes(name))||'other';
   const row={url,source,matchday:stack.includes('table-matchday.js')||stack.includes('table-matchday-data.js'),at:Date.now(),responseReady:false};globalThis.__sportsFetchQA.push(row);
   const pending=original.call(this,input,options);pending.then(()=>{row.responseReady=true;},()=>{});return pending;
  };
 },{origin:ORIGIN,entries:data.entries});
 const fakeService=fs.readFileSync(path.join(__dirname,'sports-integration-fake-service.js'),'utf8');
 const crest='<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="30" fill="#164c34"/><text x="32" y="39" text-anchor="middle" fill="white" font-size="20">QA</text></svg>';
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),same=url.origin===ORIGIN;
  if(!['GET','HEAD'].includes(request.method())){transport.blocked.push({url:url.href,method:request.method(),type:request.resourceType()});return route.abort('blockedbyclient');}
  if(same&&url.pathname==='/shared-picks/shared-picks-service.js')return route.fulfill({contentType:'text/javascript; charset=utf-8',body:fakeService});
  if(url.pathname.endsWith('/news-data.json'))return route.fulfill({json:data.news});
  if(url.pathname.endsWith('/news-editorial-data.json'))return route.fulfill({json:data.editorial});
  if(url.pathname.endsWith('/probable-lineups-data.json')){transport.probables.push(url.href);return route.fulfill({json:{version:1,updatedAt:clock,competition:'brasileirao',season:'2026',matches:[]}});}
  if(url.hostname==='a.espncdn.com'&&/^\/i\/teamlogos\/soccer\/(?:500|500-dark)\/\d+\.png$/.test(url.pathname))return route.fulfill({contentType:'image/svg+xml',body:crest});
  if(/\.espn\.com$/.test(url.hostname)&&url.pathname.endsWith('/standings')){const slug=url.pathname.match(/\/soccer\/([^/]+)\//)?.[1];return route.fulfill({json:data.standing(slug,url.searchParams.get('season'))});}
  if(url.hostname==='site.api.espn.com'&&url.pathname.endsWith('/scoreboard')){const slug=url.pathname.match(/\/soccer\/([^/]+)\//)?.[1],date=url.searchParams.get('dates')||'';transport.schedules.push({url:url.href,slug,date});return route.fulfill({json:data.scoreboard(date,slug)});}
  if(url.hostname==='site.api.espn.com'&&url.pathname.endsWith('/summary')){const id=url.searchParams.get('event');transport.summaries.push({id,url:url.href});const value=data.summary(id);return value?route.fulfill({json:value}):route.fulfill({status:404,json:{error:'No fixture exists for this event'}});}
  if(!same){transport.blocked.push({url:url.href,method:request.method(),type:request.resourceType()});return route.abort('blockedbyclient');}
  return route.fallback();
 });
 return{data,transport,appURL,serviceSha256:f.hash(fakeService)};
}
async function boot(page,run){
 await page.goto('/?secao=tables',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>Boolean(globalThis.__integratedServiceQA));
 run.initial=await page.evaluate(async({appURL,keys})=>{const app=await import(appURL);if(typeof app.getSharedPicksHooks!=='function')throw Error('Missing actual app hooks');globalThis.__sportsAppQA={app,hooks:app.getSharedPicksHooks()};return{state:app.getDomainMigrationHooks().getCurrentState(),entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)]))};},{appURL:run.appURL,keys:Object.keys(run.data.entries)});
}
async function inspect(page,run){return page.evaluate(keys=>({state:globalThis.__sportsAppQA.app.getDomainMigrationHooks().getCurrentState(),entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),storage:Object.fromEntries(Object.keys(localStorage).map(key=>[key,localStorage.getItem(key)])),service:globalThis.__integratedServiceQA.state,fetches:globalThis.__sportsFetchQA}),Object.keys(run.data.entries));}
async function screenshot(page,info,label,locator){const directory=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(directory,{recursive:true});const file=path.join(directory,info.project.name+'-sports-'+label+'.png');if(locator)await locator.screenshot({path:file,animations:'disabled'});else await page.screenshot({path:file,fullPage:false,animations:'disabled'});await info.attach(label,{path:file,contentType:'image/png'});}
async function attach(info,name,value){await info.attach(name+'.json',{body:Buffer.from(JSON.stringify(value,null,2)),contentType:'application/json'});}
async function calls(page){return page.evaluate(()=>globalThis.__sportsFetchQA.filter(row=>row.matchday&&['live-tv-data.js','table-matchday-data.js','live-match-data.js'].includes(row.source)));}
module.exports={ORIGIN,install,boot,inspect,screenshot,attach,calls,...f};
