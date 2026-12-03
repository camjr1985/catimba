'use strict';
const fs=require('node:fs'),path=require('node:path'),f=require('./context-news-fixtures.cjs');
const ORIGIN='http://127.0.0.1:8765',root=()=>fs.realpathSync(process.env.CATIMBA_SOURCE_DIR),imageCache=new Map();
async function install(context,page){
 require(path.join(root(),'qa/remote-only.cjs'))();
 const data=await f.build(root()),portal=fs.readFileSync(path.join(root(),'portal.js'),'utf8'),html=fs.readFileSync(path.join(root(),'index.html'),'utf8'),newsSource=fs.readFileSync(path.join(root(),'news.js'),'utf8'),homeSource=fs.readFileSync(path.join(root(),'news-home.js'),'utf8');
 const appRef=/sportsPromise\s*=\s*import\(['"]([^'"]+)['"]\)/.exec(portal)?.[1],newsRef=/<script\b[^>]*\bsrc=["']([^"']*\bnews\.js\?[^"']*)["'][^>]*>/i.exec(html)?.[1],readerRef=/from\s+['"]([^'"]*\/news-reader\.js\?[^'"]+)['"]/.exec(newsSource)?.[1],impactRef=/from\s+['"]([^'"]*\/news-impact\.js\?[^'"]+)['"]/.exec(homeSource)?.[1];
 if(!appRef||!newsRef||!readerRef||!impactRef)throw Error('Missing actual app/news/reader/impact singleton URI.');
 const appURL=new URL(appRef,ORIGIN+'/portal.js').href,newsURL=new URL(newsRef,ORIGIN+'/').href,readerURL=new URL(readerRef,newsURL).href,impactURL=new URL(impactRef,ORIGIN+'/news-home.js').href;
 const timeRef=/from\s+['"]([^'"]*\/news-time\.js\?[^'"]+)['"]/.exec(newsSource)?.[1];if(!timeRef)throw Error('Missing actual publication-time singleton URI.');const timeURL=new URL(timeRef,newsURL).href;
 await page.clock.install({time:new Date(data.clock)});await page.clock.pauseAt(new Date(Date.parse(data.clock)+1000));
 const transport={appRequests:[],newsRequests:[],readerRequests:[],serviceRequests:[],dataRequests:[],images:[],imageFailures:[],pageErrors:[],assetErrors:[],blocked:[],writes:[]};
 page.on('pageerror',error=>transport.pageErrors.push(error.message));page.on('request',request=>{const u=new URL(request.url());if(u.origin!==ORIGIN)return;for(const[file,name]of [['app.js','appRequests'],['news.js','newsRequests'],['news-reader.js','readerRequests'],['shared-picks/shared-picks-service.js','serviceRequests']])if(u.pathname==='/'+file)transport[name].push(u.href);});
 page.on('response',response=>{const u=new URL(response.url());if(u.origin===ORIGIN&&/\.(?:js|css)$/.test(u.pathname)&&response.status()>=400)transport.assetErrors.push({url:u.href,status:response.status()});});
 await context.addInitScript(({origin,entries})=>{if(location.origin!==origin||window.top!==window)return;globalThis.__integratedQAOptions={startAuth:null};globalThis.__contextNewsClipboard=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{globalThis.__contextNewsClipboard.push(text);}}});if(sessionStorage.getItem('qa-context-news-seeded-once')!=='yes'){for(const[key,value]of Object.entries(entries))localStorage.setItem(key,value);sessionStorage.setItem('qa-context-news-seeded-once','yes');}},{origin:ORIGIN,entries:data.entries});
 const serviceSource=fs.readFileSync(path.join(__dirname,'context-news-fake-service.js'),'utf8');
 await context.route('**/*',async route=>{
  const request=route.request(),u=new URL(request.url()),same=u.origin===ORIGIN;
  if(!['GET','HEAD'].includes(request.method())){const row={url:u.href,method:request.method(),type:request.resourceType()};transport.blocked.push(row);transport.writes.push(row);return route.abort('blockedbyclient');}
  if(same&&u.pathname==='/shared-picks/shared-picks-service.js')return route.fulfill({contentType:'text/javascript; charset=utf-8',body:serviceSource});
  if(u.pathname.endsWith('/news-data.json')){transport.dataRequests.push({url:u.href,edition:'news'});return route.fulfill({json:data.news});}
  if(u.pathname.endsWith('/news-editorial-data.json')){transport.dataRequests.push({url:u.href,edition:'editorial'});return route.fulfill({json:data.editorial});}
  const realImage=request.method()==='GET'&&request.resourceType()==='image'&&u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['s2-ge.glbimg.com','a.espncdn.com'].includes(u.hostname);
  if(realImage){
   const headers=await request.allHeaders(),row={url:u.href,method:'GET',type:'image',hadCookie:Boolean(headers.cookie),hadAuthorization:Boolean(headers.authorization)};transport.images.push(row);
   if(row.hadCookie||row.hadAuthorization){transport.imageFailures.push({...row,error:'Credential-bearing image request rejected'});return route.abort('blockedbyclient');}
   try{if(!imageCache.has(u.href))imageCache.set(u.href,(async()=>{const response=await route.fetch({method:'GET',headers:{accept:'image/avif,image/webp,image/*,*/*;q=0.8'},timeout:25000,maxRedirects:0}),contentType=response.headers()['content-type']||'',body=await response.body();if(response.status()!==200||!contentType.startsWith('image/')||!body.length||body.length>12000000)throw Error('Invalid real source image response');return{body,contentType,status:response.status(),sha256:f.hash(body),bytes:body.length};})());const asset=await imageCache.get(u.href);Object.assign(row,{status:asset.status,contentType:asset.contentType,bytes:asset.bytes,sha256:asset.sha256});return route.fulfill({status:200,contentType:asset.contentType,body:asset.body});}catch(error){transport.imageFailures.push({url:u.href,error:String(error.message).slice(0,200)});return route.abort('failed');}
  }
  if(/\.espn\.com$/.test(u.hostname)&&u.pathname.endsWith('/standings'))return route.fulfill({json:data.standings});
  if(u.hostname==='site.api.espn.com'&&u.pathname.endsWith('/scoreboard'))return route.fulfill({json:data.scoreboard});
  if(u.hostname==='site.api.espn.com'&&u.pathname.endsWith('/summary'))return route.fulfill({json:{header:{},rosters:[]}});
  if(!same){transport.blocked.push({url:u.href,method:request.method(),type:request.resourceType()});return route.abort('blockedbyclient');}return route.fallback();
 });
 return{data,transport,appURL,newsURL,readerURL,impactURL,timeURL,serviceSha256:f.hash(serviceSource)};
}
async function boot(page,run){
 await page.goto('/?secao=news',{waitUntil:'domcontentloaded'});await page.locator('.news-room.news-room--ready').waitFor({state:'attached'});const until=Date.now()+20000;while(!await page.evaluate(()=>Boolean(globalThis.__integratedServiceQA))){if(Date.now()>until)throw Error('Guest service did not mount.');await new Promise(r=>setTimeout(r,50));}
 run.initial=await page.evaluate(async({appURL,newsURL,readerURL,impactURL,timeURL,keys,seed})=>{const app=await import(appURL),news=await import(newsURL),reader=await import(readerURL),impact=await import(impactURL),time=await import(timeURL);globalThis.__contextNewsQA={app,news,reader,impact,time,items:news.normalizeNews(seed).items};return{state:app.getDomainMigrationHooks().getCurrentState(),entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),service:globalThis.__integratedServiceQA.state};},{appURL:run.appURL,newsURL:run.newsURL,readerURL:run.readerURL,impactURL:run.impactURL,timeURL:run.timeURL,keys:Object.keys(run.data.preservedEntries),seed:run.data.news});
}
async function inspect(page,run){return page.evaluate(({keys})=>({state:globalThis.__contextNewsQA.app.getDomainMigrationHooks().getCurrentState(),entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),service:globalThis.__integratedServiceQA.state,clipboard:globalThis.__contextNewsClipboard}),{keys:Object.keys(run.data.preservedEntries)});}
async function screenshot(page,info,label,locator){const dir=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,info.project.name+'-frontpage-'+label+'.png');if(locator)await locator.screenshot({path:file,animations:'disabled'});else await page.screenshot({path:file,fullPage:false,animations:'disabled'});await info.attach(label,{path:file,contentType:'image/png'});}
async function attach(info,name,value){await info.attach(name+'.json',{body:Buffer.from(JSON.stringify(value,null,2)),contentType:'application/json'});}
module.exports={ORIGIN,install,boot,inspect,screenshot,attach,...f};
