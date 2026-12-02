'use strict';
const fs=require('node:fs'),path=require('node:path');
const f=require('./news-context-fixtures.cjs');
const ORIGIN='http://127.0.0.1:8765';
const root=()=>fs.realpathSync(process.env.CATIMBA_SOURCE_DIR);
async function install(context,page){
 require(path.join(root(),'qa/remote-only.cjs'))();
 const data=f.build(root()),portal=fs.readFileSync(path.join(root(),'portal.js'),'utf8'),html=fs.readFileSync(path.join(root(),'index.html'),'utf8');
 const appRef=/sportsPromise\s*=\s*import\(['"]([^'"]+)['"]\)/.exec(portal)?.[1];
 const newsRef=/<script\b[^>]*\bsrc=["']([^"']*\bnews\.js\?[^"']*)["'][^>]*>/i.exec(html)?.[1];
 if(!appRef||!newsRef)throw Error('Missing actual app/news singleton URI.');
 const appURL=new URL(appRef,ORIGIN+'/portal.js').href,newsURL=new URL(newsRef,ORIGIN+'/').href;
 if(new URL(appURL).pathname!=='/app.js'||new URL(newsURL).pathname!=='/news.js')throw Error('Unexpected singleton pathname.');
 await page.clock.install({time:new Date(f.CLOCK)});
 // Freeze product deadlines while the HTTP edition waits for a deliberate user
 // interaction. Node-side expect.poll still observes real render/network work.
 await page.clock.pauseAt(new Date(Date.parse(f.CLOCK)+1000));
 const transport={appRequests:[],newsRequests:[],serviceRequests:[],freshRequests:[],pageErrors:[],assetErrors:[],blocked:[],writes:[]};
 page.on('pageerror',error=>transport.pageErrors.push(error.message));
 page.on('request',request=>{const url=new URL(request.url());if(url.origin===ORIGIN&&url.pathname==='/app.js')transport.appRequests.push(url.href);if(url.origin===ORIGIN&&url.pathname==='/news.js')transport.newsRequests.push(url.href);if(url.origin===ORIGIN&&url.pathname==='/shared-picks/shared-picks-service.js')transport.serviceRequests.push(url.href);});
 page.on('response',response=>{const url=new URL(response.url());if(url.origin===ORIGIN&&/\.(?:js|css)$/.test(url.pathname)&&response.status()>=400)transport.assetErrors.push({url:url.href,status:response.status()});});
 await context.addInitScript(({origin,entries})=>{
  if(location.origin!==origin||window.top!==window)return;
  globalThis.__integratedQAOptions={startAuth:null};
  if(sessionStorage.getItem('qa-news-context-seeded')!=='yes'){for(const[key,value]of Object.entries(entries))localStorage.setItem(key,value);sessionStorage.setItem('qa-news-context-seeded','yes');}
 },{origin:ORIGIN,entries:data.entries});
 const serviceSource=fs.readFileSync(path.join(__dirname,'news-context-fake-service.js'),'utf8');
 let release,open=false;const gate=new Promise(resolve=>{release=resolve;});
 const controls={releaseFresh(){if(open)throw Error('Fresh edition already released.');open=true;release();}};
 const image='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><rect width="640" height="360" fill="#174b37"/><path d="M0 180h640M320 0v360" stroke="#fff" stroke-width="3"/><circle cx="320" cy="180" r="60" stroke="#fff" fill="none" stroke-width="3"/><text x="320" y="75" text-anchor="middle" fill="#fff" font-size="25">Imagem sintética de QA</text></svg>';
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),same=url.origin===ORIGIN;
  if(!['GET','HEAD'].includes(request.method())){const entry={url:url.href,method:request.method(),type:request.resourceType()};transport.blocked.push(entry);transport.writes.push(entry);return route.abort('blockedbyclient');}
  if(same&&url.pathname==='/shared-picks/shared-picks-service.js')return route.fulfill({contentType:'text/javascript; charset=utf-8',body:serviceSource});
  if(url.pathname.endsWith('/news-data.json')){const row={url:url.href,held:!open,fulfilled:false};transport.freshRequests.push(row);await gate;row.fulfilled=true;return route.fulfill({json:data.fresh});}
  if(url.pathname.endsWith('/news-editorial-data.json'))return route.fulfill({json:data.editorial});
  if(url.hostname==='s2-ge.glbimg.com'&&url.pathname.startsWith('/qa-context/'))return route.fulfill({contentType:'image/svg+xml',body:image});
  if(url.hostname==='a.espncdn.com'&&/^\/i\/teamlogos\/soccer\/(?:500|500-dark)\/\d+\.png$/.test(url.pathname))return route.fulfill({contentType:'image/svg+xml',body:image});
  if(/\.espn\.com$/.test(url.hostname)&&url.pathname.endsWith('/standings'))return route.fulfill({json:data.standings});
  if(url.hostname==='site.api.espn.com'&&url.pathname.endsWith('/scoreboard'))return route.fulfill({json:data.scoreboard});
  if(url.hostname==='site.api.espn.com'&&url.pathname.endsWith('/summary'))return route.fulfill({json:{header:{},rosters:[]}});
  if(!same){transport.blocked.push({url:url.href,method:request.method(),type:request.resourceType()});return route.abort('blockedbyclient');}
  return route.fallback();
 });
 return{data,transport,appURL,newsURL,controls,serviceSha256:f.hash(serviceSource)};
}
async function boot(page,run){
 await page.goto('/?secao=news',{waitUntil:'domcontentloaded'});
 // Fetches are deliberately pending, so do not wait for networkidle/load.
 await page.locator('.news-room.news-room--ready').waitFor({state:'attached'});
 const readyDeadline=Date.now()+20000;
 while(!await page.evaluate(()=>Boolean(globalThis.__integratedServiceQA))){if(Date.now()>readyDeadline)throw Error('Guest service did not mount.');await new Promise(resolve=>setTimeout(resolve,50));}
 run.initial=await page.evaluate(async({appURL,newsURL,keys})=>{const app=await import(appURL),news=await import(newsURL);if(typeof app.getDomainMigrationHooks!=='function'||typeof news.normalizeNews!=='function')throw Error('Actual singleton hooks required.');globalThis.__newsContextQA={app,news};return{state:app.getDomainMigrationHooks().getCurrentState(),entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),service:globalThis.__integratedServiceQA.state};},{appURL:run.appURL,newsURL:run.newsURL,keys:Object.keys(run.data.preservedEntries)});
}
async function inspect(page,run){return page.evaluate(({keys,cacheKey})=>({state:globalThis.__newsContextQA.app.getDomainMigrationHooks().getCurrentState(),entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),cache:JSON.parse(localStorage.getItem(cacheKey)||'null'),service:globalThis.__integratedServiceQA.state}),{keys:Object.keys(run.data.preservedEntries),cacheKey:f.CACHE_KEY});}
async function screenshot(page,info,label,locator){const dir=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,info.project.name+'-news-context-'+label+'.png');if(locator)await locator.screenshot({path:file,animations:'disabled'});else await page.screenshot({path:file,fullPage:false,animations:'disabled'});await info.attach(label,{path:file,contentType:'image/png'});}
async function attach(info,name,value){await info.attach(name+'.json',{body:Buffer.from(JSON.stringify(value,null,2)),contentType:'application/json'});}
module.exports={ORIGIN,install,boot,inspect,screenshot,attach,...f};
