'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ORIGIN='http://127.0.0.1:8765',ROOT=()=>fs.realpathSync(process.env.CATIMBA_SOURCE_DIR),GAME='brasileirao:2026:cbf:371',DRAFT_PREFIX='catimba:shared-picks:drafts:v1:';
const copy=value=>JSON.parse(JSON.stringify(value));
function makeData(){
 const clubs=JSON.parse(fs.readFileSync(path.join(ROOT(),'club-catalog-data.json'),'utf8')).clubs.filter(row=>(row.memberships||[]).some(m=>m.competition==='brasileirao'&&String(m.season||row.season)==='2026')).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 if(clubs.length!==20)throw Error('Expected the actual twenty-club SerieA catalogue.');
 const entries=clubs.map((club,i)=>({team:{id:String(club.espnId||99000+i),displayName:club.name,uf:club.uf},stats:Object.entries({rank:i+1,points:80-i*2,gamesPlayed:37,wins:20-i%4,ties:8+i%4,losses:9,pointsFor:60-i,pointsAgainst:30+i,pointDifferential:30-i*2}).map(([name,value])=>({name,value,displayValue:String(value)}))}));
 const stamp=new Date().toISOString(),url='https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/02/qa-integrated.ghtml';
 const story={id:url,url,title:'QA integrado: preparação sintética do Flamengo',sourceId:'ge',sourceName:'ge',publishedAt:stamp,topic:'futebol',region:'brasil',clubIds:['flamengo'],imageUrl:null,sourceBrief:'Fixture sintética de interface; não representa notícia real.'};
 const state={version:2,participants:[{id:'carlinhos',name:'LEGACY_PRIVATE_CARLOS'},{id:'tiba',name:'LEGACY_PRIVATE_TIBA'},{id:'guest-qa-local',name:'LEGACY_PRIVATE_GUEST'}],predictions:{[GAME]:{carlinhos:[77,77],tiba:[88,88],'guest-qa-local':[66,66]}},results:{},champions:{},tournamentChampions:{},lineups:{},teamLineups:{},legacy:{},updatedAt:null};
 return{entries:{'catimba:v2':JSON.stringify(state),'other-project:integrated-qa':'KEEP_EXACT_UNRELATED_BYTES'},state,news:{version:1,updatedAt:stamp,maxItems:1800,items:[story],clubFeeds:[{clubId:'flamengo',available:true}],sources:[{id:'ge',lastSuccessAt:stamp,error:null}]},editorial:{version:1,updatedAt:stamp,items:[{url,checkedAt:'QA sintética',paragraphs:['Síntese artificial exclusiva para testar o portal integrado.']}]},standings:{slug:'bra.1',name:'Brasileirão QA',season:{year:2026},children:[{name:'Tabela QA',standings:{season:2026,entries}}]}};
}
async function install(context,page,options={}){
 require(path.join(ROOT(),'qa/remote-only.cjs'))();
 const data=makeData(),portal=fs.readFileSync(path.join(ROOT(),'portal.js'),'utf8'),ref=/sportsPromise\s*=\s*import\(['"]([^'"]+)['"]\)/.exec(portal)?.[1];if(!ref)throw Error('Derive the singleton app URI from the real portal.');
 const appURL=new URL(ref,ORIGIN+'/portal.js').href;if(new URL(appURL).pathname!=='/app.js')throw Error('Unexpected motor path.');
 const transport={appRequests:[],serviceRequests:[],blocked:[],assetErrors:[],pageErrors:[]};
 page.on('pageerror',err=>transport.pageErrors.push(err.message));
 page.on('request',req=>{const u=new URL(req.url());if(u.origin===ORIGIN&&u.pathname==='/app.js')transport.appRequests.push(u.href);if(u.origin===ORIGIN&&u.pathname==='/shared-picks/shared-picks-service.js')transport.serviceRequests.push(u.href);});
 page.on('response',res=>{const u=new URL(res.url());if(u.origin===ORIGIN&&/\.(?:js|css)$/.test(u.pathname)&&res.status()>=400)transport.assetErrors.push({url:u.href,status:res.status()});});
 await context.addInitScript(({origin,entries,options})=>{
  if(location.origin!==origin||window.top!==window)return;globalThis.__integratedQAOptions=options;
  if(sessionStorage.getItem('qa-integrated-seeded')!=='yes'){for(const[key,value]of Object.entries(entries))localStorage.setItem(key,value);sessionStorage.setItem('qa-integrated-seeded','yes');}
 },{origin:ORIGIN,entries:data.entries,options});
 const serviceSource=fs.readFileSync(path.join(__dirname,'integrated-fake-service.js'),'utf8');
 await context.route('**/*',async route=>{
  const request=route.request(),u=new URL(request.url()),same=u.origin===ORIGIN;
  if(same&&u.pathname==='/shared-picks/shared-picks-service.js')return route.fulfill({contentType:'text/javascript; charset=utf-8',body:serviceSource});
  if(u.pathname.endsWith('/news-data.json'))return route.fulfill({json:data.news});
  if(u.pathname.endsWith('/news-editorial-data.json'))return route.fulfill({json:data.editorial});
  if(/\.espn\.com$/.test(u.hostname)&&u.pathname.endsWith('/standings')){const slug=u.pathname.match(/\/soccer\/([^/]+)\//)?.[1];return route.fulfill({json:slug==='bra.1'?data.standings:{slug,season:{year:2026},children:[]}});}
  if(!same){transport.blocked.push({url:u.href,method:request.method(),type:request.resourceType()});return route.abort('blockedbyclient');}
  if(!['GET','HEAD'].includes(request.method())){transport.blocked.push({url:u.href,method:request.method(),type:request.resourceType()});return route.abort('blockedbyclient');}
  return route.fallback();
 });
 return{data,transport,appURL,serviceSha256:crypto.createHash('sha256').update(serviceSource).digest('hex')};
}
async function boot(page,run,section='picks'){
 if(section!==null)await page.goto('/?secao='+section,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>Boolean(globalThis.__integratedServiceQA));
 return page.evaluate(async({appURL,keys})=>{const app=await import(appURL);if(typeof app.getSharedPicksHooks!=='function')throw Error('The actual portal motor lacks shared hooks.');globalThis.__integratedAppQA={app,hooks:app.getSharedPicksHooks()};return{state:app.getDomainMigrationHooks().getCurrentState(),entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),selection:app.getSharedPicksHooks().getSelection()};},{appURL:run.appURL,keys:Object.keys(run.data.entries)});
}
const score=(page,person='carlinhos',side=0,id=GAME)=>page.locator(`#games input[data-match-id="${id}"][data-participant-id="${person}"][data-score-index="${side}"]`);
const status=page=>page.locator('#shared-picks-panel .shared-picks__status');
async function inspect(page,run){return page.evaluate(keys=>({state:globalThis.__integratedAppQA.app.getDomainMigrationHooks().getCurrentState(),publicMode:globalThis.__integratedAppQA.hooks.getPublicModeStatus(),entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),service:globalThis.__integratedServiceQA.state,activeSubscriptions:globalThis.__integratedServiceQA.activeSubscriptions,drafts:Object.fromEntries(Object.keys(localStorage).filter(key=>key.startsWith('catimba:shared-picks:drafts:v1:')).map(key=>[key,localStorage.getItem(key)]))}),Object.keys(run.data.entries));}
async function screenshot(page,info,label,locator){const dir=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(dir,{recursive:true});const filename=path.join(dir,`${info.project.name}-integrated-${label}.png`);if(locator)await locator.screenshot({path:filename,animations:'disabled'});else await page.screenshot({path:filename,fullPage:false,animations:'disabled'});await info.attach(label,{path:filename,contentType:'image/png'});}
async function attach(info,name,value){await info.attach(name+'.json',{body:Buffer.from(JSON.stringify(value,null,2)),contentType:'application/json'});}
module.exports={ORIGIN,GAME,DRAFT_PREFIX,install,boot,score,status,inspect,screenshot,attach,copy};
