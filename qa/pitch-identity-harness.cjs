'use strict';
const fs=require('node:fs'),path=require('node:path');
const f=require('./pitch-identity-fixtures.cjs');
const ORIGIN='http://127.0.0.1:8765',LAYOUT_PREFIX='catimba:table-matchday-layout:v1:';
const root=()=>fs.realpathSync(process.env.CATIMBA_SOURCE_DIR);
async function install(context,page,{clock=f.CLOCK}={}){
 require(path.join(root(),'qa/remote-only.cjs'))();
 const data=f.build(root()),portal=fs.readFileSync(path.join(root(),'portal.js'),'utf8');
 const ref=/sportsPromise\s*=\s*import\(['"]([^'"]+)['"]\)/.exec(portal)?.[1];if(!ref)throw Error('Missing actual singleton app import.');
 const appURL=new URL(ref,ORIGIN+'/portal.js').href;if(new URL(appURL).pathname!=='/app.js')throw Error('Unexpected motor URI.');
 await page.clock.install({time:new Date(clock)});
 const transport={appRequests:[],serviceRequests:[],pageErrors:[],assetErrors:[],blocked:[],summaries:[],schedules:[],probables:[],crests:[]};
 page.on('pageerror',error=>transport.pageErrors.push(error.message));
 page.on('request',request=>{const url=new URL(request.url());if(url.origin===ORIGIN&&url.pathname==='/app.js')transport.appRequests.push(url.href);if(url.origin===ORIGIN&&url.pathname==='/shared-picks/shared-picks-service.js')transport.serviceRequests.push(url.href);});
 page.on('response',response=>{const url=new URL(response.url());if(url.origin===ORIGIN&&/\.(?:js|css)$/.test(url.pathname)&&response.status()>=400)transport.assetErrors.push({url:url.href,status:response.status()});});
 await context.addInitScript(({origin,entries})=>{
  if(location.origin!==origin||window.top!==window)return;
  globalThis.__integratedQAOptions={startAuth:null};
  if(sessionStorage.getItem('qa-integrated-seeded')!=='yes'){for(const[key,value]of Object.entries(entries))localStorage.setItem(key,value);sessionStorage.setItem('qa-integrated-seeded','yes');}
  // Observational instrumentation only. Calls still use the real browser fetch;
  // route interception below blocks every external transport.
  globalThis.__tableMatchdayFetchQA=[];const original=globalThis.fetch;
  globalThis.fetch=function(input,options){
   const url=typeof input==='string'?new URL(input,location.href).href:input.url;
   const stack=new Error('QA fetch source').stack||'';
   const source=['table-matchday-data.js','live-tv-data.js','live-match-data.js','match-results.js'].find(name=>stack.includes(name))||'other';
   const entry={url,source,matchday:stack.includes('table-matchday.js')||stack.includes('table-matchday-data.js'),at:Date.now(),responseReady:false,bodyReady:false};globalThis.__tableMatchdayFetchQA.push(entry);
   const pending=original.call(this,input,options);
   pending.then(response=>{entry.responseReady=true;if(source!=='other')response.clone().text().then(()=>{entry.bodyReady=true;},()=>{});},()=>{});
   return pending;
  };
 },{origin:ORIGIN,entries:data.entries});
 const serviceSource=fs.readFileSync(path.join(__dirname,'pitch-identity-fake-service.js'),'utf8');
 const modes=new Map(),gates=new Map(),brokenCrests=new Set();let badProbables=false,revision=0;
 const controls={
  crestFailure(espnId,value=true){if(value)brokenCrests.add(String(espnId));else brokenCrests.delete(String(espnId));},
  summary(id,mode){modes.set(String(id),mode);},
  hold(id,mode='confirmed-home'){id=String(id);modes.set(id,mode);let release;const promise=new Promise(resolve=>{release=resolve;});gates.set(id,{promise,release});},
  release(id){const gate=gates.get(String(id));if(!gate)throw Error('No held summary');gate.release();gates.delete(String(id));},
  failProbables(value=true){badProbables=value;},
  revise(value){revision=value;}
 };
 const placeholder='<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect x="1" y="1" width="31" height="31" fill="#e21b2d"/><rect x="32" y="1" width="31" height="31" fill="#1457bb"/><rect x="1" y="32" width="31" height="31" fill="#168848"/><rect x="32" y="32" width="31" height="31" fill="#ffd632"/><text x="32" y="39" text-anchor="middle" font-size="22" fill="#fff" stroke="#111" stroke-width=".5">QA</text></svg>';
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),same=url.origin===ORIGIN;
  if(!['GET','HEAD'].includes(request.method())){transport.blocked.push({url:url.href,method:request.method(),type:request.resourceType()});return route.abort('blockedbyclient');}
  if(same&&url.pathname==='/shared-picks/shared-picks-service.js')return route.fulfill({contentType:'text/javascript; charset=utf-8',body:serviceSource});
  if(url.pathname.endsWith('/news-data.json'))return route.fulfill({json:data.news});
  if(url.pathname.endsWith('/news-editorial-data.json'))return route.fulfill({json:data.editorial});
  if((same&&url.pathname==='/probable-lineups-data.json')||(url.hostname==='raw.githubusercontent.com'&&url.pathname==='/camjr1985/catimba/codex/sports-lineups-feed/probable-lineups-data.json')){
   transport.probables.push({url:url.href,bad:badProbables,revision});
   if(badProbables)return route.fulfill({contentType:'application/json',body:'{"qa-malformed":'});
   const value=f.clone(data.probable);if(revision)value.matches.forEach(match=>match.teams.forEach(team=>team.notes.push('QA atualização de nota '+revision)));
   return route.fulfill({json:value});
  }
  if(url.hostname==='a.espncdn.com'&&/^\/i\/teamlogos\/soccer\/(?:500|500-dark)\/\d+\.png$/.test(url.pathname)){const id=url.pathname.match(/\/(\d+)\.png$/)[1],failed=brokenCrests.has(id);transport.crests.push({id,url:url.href,failed});return failed?route.fulfill({status:404,contentType:'text/plain',headers:{'cache-control':'no-store'},body:'QA unavailable crest'}):route.fulfill({contentType:'image/svg+xml',headers:{'cache-control':'no-store'},body:placeholder});}
  if(/\.espn\.com$/.test(url.hostname)&&url.pathname.endsWith('/standings')){const slug=url.pathname.match(/\/soccer\/([^/]+)\//)?.[1];return route.fulfill({json:slug==='bra.1'&&url.searchParams.get('season')==='2026'?data.standings:{slug,season:{year:Number(url.searchParams.get('season')||2026)},children:[]}});}
  if(url.hostname==='site.api.espn.com'&&url.pathname.endsWith('/scoreboard')){
   const slug=url.pathname.match(/\/soccer\/([^/]+)\//)?.[1],date=url.searchParams.get('dates')||'';transport.schedules.push({url:url.href,date,slug});return route.fulfill({json:data.scoreboard(date,slug)});
  }
  if(url.hostname==='site.api.espn.com'&&url.pathname.endsWith('/summary')){
   const id=url.searchParams.get('event'),mode=modes.get(id)||'probable',gate=gates.get(id);transport.summaries.push({id,mode,held:Boolean(gate)});
   const value=data.summary(id,mode);if(gate)await gate.promise;
   if(mode==='json-error'||!value)return route.fulfill({contentType:'application/json',body:'{"qa-invalid-summary":'});
   return route.fulfill({json:value});
  }
  if(!same){transport.blocked.push({url:url.href,method:request.method(),type:request.resourceType()});return route.abort('blockedbyclient');}
  return route.fallback();
 });
 return{data,transport,appURL,controls,serviceSha256:f.hash(serviceSource)};
}
async function boot(page,run,section='tables'){
 await page.goto('/?secao='+section,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>Boolean(globalThis.__integratedServiceQA));
 run.initial=await page.evaluate(async({appURL,keys})=>{const app=await import(appURL);if(typeof app.getSharedPicksHooks!=='function')throw Error('Missing actual app hooks.');globalThis.__integratedAppQA={app,hooks:app.getSharedPicksHooks()};return{state:app.getDomainMigrationHooks().getCurrentState(),entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)]))};},{appURL:run.appURL,keys:Object.keys(run.data.entries)});
}
async function inspect(page,run){return page.evaluate(keys=>({state:globalThis.__integratedAppQA.app.getDomainMigrationHooks().getCurrentState(),entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),storage:Object.fromEntries(Object.keys(localStorage).map(key=>[key,localStorage.getItem(key)])),service:globalThis.__integratedServiceQA.state,fetches:globalThis.__tableMatchdayFetchQA}),Object.keys(run.data.entries));}
async function screenshot(page,info,label,locator){const dir=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,info.project.name+'-pitch-identity-'+label+'.png');if(locator)await locator.screenshot({path:file,animations:'disabled'});else await page.screenshot({path:file,fullPage:false,animations:'disabled'});await info.attach(label,{path:file,contentType:'image/png'});}
async function attach(info,name,value){await info.attach(name+'.json',{body:Buffer.from(JSON.stringify(value,null,2)),contentType:'application/json'});}
async function calls(page){return page.evaluate(()=>globalThis.__tableMatchdayFetchQA.filter(row=>row.matchday&&['live-tv-data.js','table-matchday-data.js','live-match-data.js'].includes(row.source)));}
module.exports={ORIGIN,LAYOUT_PREFIX,install,boot,inspect,screenshot,attach,calls,...f};
