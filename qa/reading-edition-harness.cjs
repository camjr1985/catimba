'use strict';
const fs=require('node:fs'),path=require('node:path'),f=require('./reading-edition-fixtures.cjs');
const ORIGIN='http://127.0.0.1:8765',root=()=>fs.realpathSync(process.env.CATIMBA_SOURCE_DIR);
async function install(context,page){
 require(path.join(root(),'qa/remote-only.cjs'))();
 const data=f.build(),portal=fs.readFileSync(path.join(root(),'portal.js'),'utf8'),html=fs.readFileSync(path.join(root(),'index.html'),'utf8'),news=fs.readFileSync(path.join(root(),'news.js'),'utf8');
 const appRef=/sportsPromise\s*=\s*import\(['"]([^'"]+)['"]\)/.exec(portal)?.[1],newsRef=/<script\b[^>]*\bsrc=["']([^"']*\bnews\.js\?[^"']*)["'][^>]*>/i.exec(html)?.[1],readerRef=/from\s+['"]([^'"]*\/news-reader\.js\?[^'"]+)['"]/.exec(news)?.[1];
 if(!appRef||!newsRef||!readerRef)throw Error('Missing actual app/news/reader singleton URI.');
 const appURL=new URL(appRef,ORIGIN+'/portal.js').href,newsURL=new URL(newsRef,ORIGIN+'/').href,readerURL=new URL(readerRef,newsURL).href;
 await page.clock.install({time:new Date(f.CLOCK)});await page.clock.pauseAt(new Date(Date.parse(f.CLOCK)+1000));
 const transport={appRequests:[],newsRequests:[],readerRequests:[],serviceRequests:[],editorialRequests:[],pageErrors:[],assetErrors:[],blocked:[],writes:[]};
 page.on('pageerror',error=>transport.pageErrors.push(error.message));
 page.on('request',request=>{const u=new URL(request.url());if(u.origin!==ORIGIN)return;for(const[file,key]of [['app.js','appRequests'],['news.js','newsRequests'],['news-reader.js','readerRequests'],['shared-picks/shared-picks-service.js','serviceRequests']])if(u.pathname==='/'+file)transport[key].push(u.href);});
 page.on('response',response=>{const u=new URL(response.url());if(u.origin===ORIGIN&&/\.(?:js|css)$/.test(u.pathname)&&response.status()>=400)transport.assetErrors.push({url:u.href,status:response.status()});});
 await context.addInitScript(({origin,entries})=>{if(location.origin!==origin||window.top!==window)return;globalThis.__integratedQAOptions={startAuth:null};for(const[key,value]of Object.entries(entries))localStorage.setItem(key,value);},{origin:ORIGIN,entries:data.entries});
 const serviceSource=fs.readFileSync(path.join(__dirname,'reading-edition-fake-service.js'),'utf8');
 let release,open=false;const gate=new Promise(resolve=>{release=resolve;});
 const controls={releaseEditorial(){if(open)throw Error('Editorial already released.');open=true;release();}};
 const image='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><rect width="640" height="360" fill="#174b37"/><path d="M0 180h640M320 0v360" stroke="#fff" stroke-width="3"/><circle cx="320" cy="180" r="60" stroke="#fff" fill="none" stroke-width="3"/><text x="320" y="75" text-anchor="middle" fill="#fff" font-size="25">Imagem sintética de QA</text></svg>';
 await context.route('**/*',async route=>{
  const request=route.request(),u=new URL(request.url()),same=u.origin===ORIGIN;
  if(!['GET','HEAD'].includes(request.method())){const row={url:u.href,method:request.method(),type:request.resourceType()};transport.blocked.push(row);transport.writes.push(row);return route.abort('blockedbyclient');}
  if(same&&u.pathname==='/shared-picks/shared-picks-service.js')return route.fulfill({contentType:'text/javascript; charset=utf-8',body:serviceSource});
  if(u.pathname.endsWith('/news-data.json'))return route.fulfill({json:data.news});
  if(u.pathname.endsWith('/news-editorial-data.json')){const row={url:u.href,held:!same,fulfilled:false};transport.editorialRequests.push(row);if(!same)await gate;row.fulfilled=true;return route.fulfill({json:same?data.editorial:data.newer});}
  if(u.hostname==='s2-ge.glbimg.com'&&u.pathname.startsWith('/qa-reading/'))return route.fulfill({contentType:'image/svg+xml',body:image});
  if(u.hostname==='a.espncdn.com'&&/^\/i\/teamlogos\/soccer\/(?:500|500-dark)\/\d+\.png$/.test(u.pathname))return route.fulfill({contentType:'image/svg+xml',body:image});
  if(/\.espn\.com$/.test(u.hostname)&&u.pathname.endsWith('/standings'))return route.fulfill({json:data.standings});
  if(u.hostname==='site.api.espn.com'&&u.pathname.endsWith('/scoreboard'))return route.fulfill({json:data.scoreboard});
  if(u.hostname==='site.api.espn.com'&&u.pathname.endsWith('/summary'))return route.fulfill({json:{header:{},rosters:[]}});
  if(!same){transport.blocked.push({url:u.href,method:request.method(),type:request.resourceType()});return route.abort('blockedbyclient');}
  return route.fallback();
 });
 return{data,transport,appURL,newsURL,readerURL,controls,serviceSha256:f.hash(serviceSource)};
}
async function boot(page,run){
 await page.goto('/?secao=news&clube=flamengo&producao=1',{waitUntil:'domcontentloaded'});await page.locator('.news-room.news-room--ready').waitFor({state:'attached'});
 const until=Date.now()+20000;while(!await page.evaluate(()=>Boolean(globalThis.__integratedServiceQA))){if(Date.now()>until)throw Error('Guest service did not mount.');await new Promise(r=>setTimeout(r,50));}
 run.initial=await page.evaluate(async({appURL,readerURL,keys})=>{const app=await import(appURL),reader=await import(readerURL);globalThis.__readingEditionQA={app,reader};return{state:app.getDomainMigrationHooks().getCurrentState(),entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),service:globalThis.__integratedServiceQA.state};},{appURL:run.appURL,readerURL:run.readerURL,keys:Object.keys(run.data.preservedEntries)});
}
async function inspect(page,run){return page.evaluate(({keys})=>({state:globalThis.__readingEditionQA.app.getDomainMigrationHooks().getCurrentState(),entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),service:globalThis.__integratedServiceQA.state}),{keys:Object.keys(run.data.preservedEntries)});}
async function screenshot(page,info,label){const dir=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,info.project.name+'-reading-'+label+'.png');await page.screenshot({path:file,fullPage:false,animations:'disabled'});await info.attach(label,{path:file,contentType:'image/png'});}
async function attach(info,name,value){await info.attach(name+'.json',{body:Buffer.from(JSON.stringify(value,null,2)),contentType:'application/json'});}
module.exports={ORIGIN,install,boot,inspect,screenshot,attach,...f};
