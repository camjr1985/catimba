'use strict';
const fs=require('node:fs'),path=require('node:path'),ORIGIN='http://127.0.0.1:8765';
const CHANNEL_ID='UC1PWCYHFa-T7z7SuWGU8ENw',CHANNEL_URL='https://www.youtube.com/@ResenhaEsportesmais',INTERVAL_MS=200;
const VIDEO_IDS=['QAFeed00001','QAFeed00002','QAFeed00003'];
const poster=id=>'https://i.ytimg.com/vi/'+id+'/mqdefault.jpg',player=id=>'https://www.youtube-nocookie.com/embed/'+id+'?rel=0',watch=id=>'https://www.youtube.com/watch?v='+id;
function makeEdition(id,label,publishedAt){return{version:1,channelId:CHANNEL_ID,channelUrl:CHANNEL_URL,video:{id,title:'Jornal do Resenha · edição sintética '+label+' com notícias do futebol brasileiro',publishedAt:new Date(publishedAt).toISOString(),watchUrl:watch(id),thumbnailUrl:poster(id)},updatedAt:new Date(publishedAt+60000).toISOString()};}
const state={version:2,participants:[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}],predictions:{},results:{},champions:{},tournamentChampions:{},lineups:{},teamLineups:{},legacy:{},updatedAt:null};
const markers={'catimba:v2':JSON.stringify(state),'qa-jornal-marker':'preserve-jornal-fixture'};
const image='<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#101f3b"/><path d="M0 150H320V180H0Z" fill="#b6ef37"/><text x="160" y="80" text-anchor="middle" fill="white" font-family="Arial" font-size="18">JORNAL · CAPA DE QA</text><text x="160" y="115" text-anchor="middle" fill="#b6ef37" font-family="Arial" font-size="15">LA5RKz6Tk0c</text></svg>';
function payload(){const now=Date.now(),clubs=['flamengo','palmeiras','cruzeiro','gremio','bahia','sport','fortaleza','santos'];return{version:1,maxItems:1800,updatedAt:new Date(now).toISOString(),items:clubs.map((id,i)=>({id:`https://ge.globo.com/futebol/times/${id}/noticia/2026/12/03/qa-jornal-${i}.ghtml`,url:`https://ge.globo.com/futebol/times/${id}/noticia/2026/12/03/qa-jornal-${i}.ghtml`,title:`QA Catimba: ${id} prepara o próximo jogo do campeonato`,sourceId:'ge',sourceName:'ge',publishedAt:new Date(now-i*60000).toISOString(),topic:'futebol',region:'brasil',clubIds:[id],imageUrl:null,sourceBrief:'Chamada sintética para testar a interface, sem representar reportagem real.'})),clubFeeds:[],sources:[{id:'ge',lastSuccessAt:new Date(now).toISOString(),error:null}]};}
async function install(context,page){
 const root=fs.realpathSync(process.env.CATIMBA_SOURCE_DIR);require(path.join(root,'qa/remote-only.cjs'))();
 const initialSeed=JSON.parse(fs.readFileSync(path.join(root,'jornal-expresso-data.json'),'utf8')),testNow=Math.max(Date.now(),Date.parse(initialSeed.video.publishedAt)+7200000);
 await page.clock.setFixedTime(new Date(testNow));
 const editions=VIDEO_IDS.map((id,i)=>makeEdition(id,String.fromCharCode(65+i),testNow-(45-i*15)*60000));
 let current=editions[0],mode='valid',held=[];
 const feed={set(edition,nextMode='valid'){current=edition;mode=nextMode;},hold(edition){current=edition;mode='held';},release(){if(!held.length)throw Error('No held remote snapshot');const releases=held;held=[];mode='valid';for(const release of releases)release();}};
 const news=payload(),editorial={version:1,updatedAt:news.updatedAt,items:news.items.map(item=>({url:item.url,checkedAt:'03/12/2026',paragraphs:['Resumo sintético para conferir o destaque do Jornal Expresso junto das notícias.','Este conteúdo existe somente no teste de interface e não altera as publicações.'],context:'Resenha sintética de QA, sem atribuição aos apresentadores.'}))};
 const service=fs.readFileSync(path.join(__dirname,'jornal-automatico-fake-service.js'),'utf8'),transport={pageErrors:[],assetErrors:[],writes:[],blocked:[],external:[],playerRequests:[],posterRequests:[],authRequests:[],jornalModules:[],newsModules:[],appModules:[],dataModules:[],feedRequests:[],feedResponses:[]};
 page.on('pageerror',error=>transport.pageErrors.push(error.message));
 page.on('request',request=>{const u=new URL(request.url());if(u.origin!==ORIGIN)return;for(const[file,key]of [['jornal-expresso.js','jornalModules'],['news.js','newsModules'],['app.js','appModules'],['jornal-expresso-data.js','dataModules']])if(u.pathname==='/'+file)transport[key].push(u.href);});
 page.on('response',response=>{const u=new URL(response.url());if(u.origin===ORIGIN&&/\.(?:js|css)$/.test(u.pathname)&&response.status()>=400)transport.assetErrors.push({path:u.pathname,status:response.status()});});
 await context.addInitScript(({origin,entries})=>{if(location.origin!==origin||window.top!==window)return;window.__integratedQAOptions={startAuth:null};if(sessionStorage.getItem('qa-jornal-seeded')!=='yes'){for(const[key,value]of Object.entries(entries))localStorage.setItem(key,value);sessionStorage.setItem('qa-jornal-seeded','yes');}},{origin:ORIGIN,entries:markers});
 await context.route('**/*',async route=>{
  const request=route.request(),u=new URL(request.url()),same=u.origin===ORIGIN;
  if(!['GET','HEAD'].includes(request.method())){transport.writes.push({host:u.hostname,path:u.pathname,method:request.method()});return route.abort('blockedbyclient');}
  if(same&&u.pathname==='/shared-picks/shared-picks-service.js')return route.fulfill({contentType:'text/javascript; charset=utf-8',body:service});
  if(u.pathname.endsWith('/jornal-expresso-data.json')){
   const remote=u.origin!==ORIGIN,row={kind:remote?'remote':'seed',mode:remote?mode:'seed',id:remote?current.video.id:editions[0].video.id};transport.feedRequests.push(row);
   const responseMode=row.mode,body=remote?JSON.parse(JSON.stringify(current)):editions[0];
   if(remote&&responseMode==='held')await new Promise(resolve=>{held.push(resolve);});
   try{
    if(remote&&responseMode==='error'){await route.fulfill({status:503,body:'QA unavailable'});transport.feedResponses.push({...row,status:503});return;}
    if(remote&&responseMode==='invalid')body.video.watchUrl='javascript:invalid';
    if(remote&&responseMode==='other-channel')body.channelId='UCx-W-a8cwn3ejV_BtELyABQ';
    await route.fulfill({headers:{'access-control-allow-origin':'*','cache-control':'no-store'},json:body});transport.feedResponses.push({...row,status:200});return;
   }catch(error){transport.feedResponses.push({...row,aborted:true});return;}
  }
  if(u.pathname.endsWith('/news-data.json'))return route.fulfill({json:news});
  if(u.pathname.endsWith('/news-editorial-data.json'))return route.fulfill({json:editorial});
  if(u.hostname==='i.ytimg.com'&&/^\/vi\/[A-Za-z0-9_-]{11}\/mqdefault\.jpg$/.test(u.pathname)){transport.posterRequests.push({url:u.href,method:request.method()});return route.fulfill({status:200,contentType:'image/svg+xml',body:image});}
  if(u.hostname==='www.youtube-nocookie.com'&&/^\/embed\/[A-Za-z0-9_-]{11}$/.test(u.pathname)){transport.playerRequests.push({url:u.href,method:request.method(),type:request.resourceType()});return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:'<!doctype html><html lang="pt-BR"><title>Reprodutor simulado em QA</title><body style="margin:0;background:#101f3b;color:white;display:grid;place-items:center;min-height:100vh;font:16px Arial"><p>Player YouTube simulado · somente teste do Catimba</p></body></html>'});}
  if(u.hostname==='counterapi.com')return route.fulfill({json:{ns:'camjr1985.github.io',action:'view',key:'catimba-visits-since-20261130',value:0}});
  if(u.pathname.endsWith('/audience-data.json'))return route.fulfill({json:{version:1,updatedAt:new Date().toISOString(),channels:[{handle:'resenhaesportesmais',channelId:'UC1PWCYHFa-T7z7SuWGU8ENw',sourceUrl:'https://www.youtube.com/@resenhaesportesmais',checkedAt:new Date().toISOString(),subscriberCountText:'100 QA',approximate:true},{handle:'tibacast',channelId:'UCx-W-a8cwn3ejV_BtELyABQ',sourceUrl:'https://www.youtube.com/@tibacast',checkedAt:new Date().toISOString(),subscriberCountText:'100 QA',approximate:true}]}});
  if(u.hostname==='site.api.espn.com'&&u.pathname.endsWith('/standings'))return route.fulfill({json:{slug:'bra.1',name:'Synthetic transport only',season:{year:2026},children:[]}});
  if(u.hostname==='site.api.espn.com'&&u.pathname.endsWith('/scoreboard'))return route.fulfill({json:{leagues:[{slug:'bra.1'}],events:[]}});
  if(u.hostname==='site.api.espn.com'&&u.pathname.endsWith('/summary'))return route.fulfill({json:{header:{},rosters:[]}});
  if(!same){transport.external.push({host:u.hostname,path:u.pathname,type:request.resourceType()});if(/firebase|googleapis|gstatic|identitytoolkit|securetoken/.test(u.hostname))transport.authRequests.push({host:u.hostname,path:u.pathname});if(request.resourceType()==='image')return route.fulfill({status:200,contentType:'image/svg+xml',body:image});transport.blocked.push({host:u.hostname,path:u.pathname,type:request.resourceType()});return route.abort('blockedbyclient');}
  return route.fallback();
 });
 return{transport,markers,news,feed,editions,testNow};
}
async function capture(page,info,label){const dir=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,info.project.name+'-'+label+'.png');await page.screenshot({path:file,fullPage:false,animations:'disabled'});await info.attach(label,{path:file,contentType:'image/png'});}
async function attach(info,label,data){await info.attach(label+'.json',{body:Buffer.from(JSON.stringify(data,null,2)),contentType:'application/json'});}
async function inspect(page){return page.evaluate(keys=>({section:document.body.dataset.siteSection,entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),service:window.__integratedServiceQA?.state||null,iframeCount:document.querySelectorAll('#jornal-expresso iframe').length}),Object.keys(markers));}
async function geometry(page){return page.evaluate(()=>{const section=document.getElementById('jornal-expresso'),poster=section?.querySelector('img'),play=section?.querySelector('[data-jornal-expresso-play]'),r=section?.getBoundingClientRect(),p=poster?.getBoundingClientRect(),b=play?.getBoundingClientRect(),h=document.querySelector('.news-headline')?.getBoundingClientRect(),viewport=document.documentElement.clientWidth;return{viewport,scrollWidth:document.documentElement.scrollWidth,section:r?{x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom}:null,poster:p?{width:p.width,height:p.height,fit:getComputedStyle(poster).objectFit,naturalWidth:poster.naturalWidth,naturalHeight:poster.naturalHeight}:null,play:b?{width:b.width,height:b.height}:null,firstHeadline:h?{x:h.x,y:h.y,bottom:h.bottom}:null};});}
module.exports={install,capture,attach,inspect,geometry,ORIGIN,CHANNEL_ID,CHANNEL_URL,INTERVAL_MS,poster,player,watch};
