'use strict';
// Cloud-only virtual HTTPS; every request is fulfilled/aborted by existing QA transport.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROOT=fs.realpathSync(process.env.CATIMBA_SOURCE_DIR||path.resolve(__dirname,'../../..'));
require(path.join(ROOT,'qa/remote-only.cjs'))();
const backup=require(path.join(ROOT,'qa/domain-backup-harness.cjs'));
const {makeDomainBackupFixtures}=require(path.join(ROOT,'qa/domain-backup-fixtures.cjs'));
const BASE='https://catimbafutebol.com.br/',GAME_ID='brasileirao:2026:cbf:371',STAGING_URL='/qa/shared-picks-development/';
const portal=fs.readFileSync(path.join(ROOT,'portal.js'),'utf8');
const reference=name=>{const value=new RegExp(`["'](\\./${name.replace(/\./g,'\\.')}\\?[^"']+)["']`).exec(portal)?.[1];if(!value)throw Error('Missing actual portal reference '+name);return new URL(value,BASE+'portal.js').href;};
const APP_URL=reference('app.js'),ADAPTER_URL=reference('domain-migration-adapter.js');
const candidate=fs.readFileSync(path.join(__dirname,'app-shared-picks.candidate.js'));
const adapter=fs.readFileSync(path.join(__dirname,'domain-migration-adapter.candidate.js'));
const backupImport=adapter.toString('utf8').match(/from ['"]([^'"]*\/domain-backup\.js\?[^'"]+)['"]/m)?.[1];if(!backupImport)throw Error('Missing actual candidate backup graph reference');
const BACKUP_URL=new URL(backupImport,ADAPTER_URL).href;
const hash=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');
async function install(context,page){
 const fixture=makeDomainBackupFixtures(),state=JSON.parse(fixture.source.localEntries['catimba:v2']);state.legacy={};state.predictions[GAME_ID]={carlinhos:[77,77],tiba:[88,88]};
 const entries={'catimba:v2':JSON.stringify(state),'catimba:news-editorial:v1':fixture.source.localEntries['catimba:news-editorial:v1'],'other-project:shared-backup-qa':'Unrelated synthetic raw bytes: keep exact.'};
 const now=new Date().toISOString(),article='https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/01/qa-shared-backup.ghtml';
 const news={version:1,updatedAt:now,items:[{id:article,url:article,title:'QA: preparação sintética do Flamengo',sourceId:'ge',sourceName:'ge',publishedAt:now,topic:'futebol',region:'brasil',clubIds:['flamengo'],sourceBrief:'Fixture isolada; não representa notícia real.',imageUrl:null}],clubFeeds:[{clubId:'flamengo',available:true}],sources:[{id:'ge',lastSuccessAt:now,error:null}]};
 const transport=await backup.installVirtualOrigins(context,{fixtures:{'/news-data.json':news,'/news-editorial-data.json':{version:1,updatedAt:now,items:[{url:article,checkedAt:'QA isolada',paragraphs:['Texto sintético exclusivo para verificar a interface.']}]}}});
 Object.assign(transport,{appRequests:[],adapterRequests:[],assetErrors:[],pageErrors:[]});page.on('pageerror',error=>transport.pageErrors.push(error.message));
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.origin!==new URL(BASE).origin)return route.fallback();
  if(url.pathname==='/app.js'){transport.appRequests.push(url.href);return route.fulfill({contentType:'text/javascript; charset=utf-8',body:candidate});}
  if(url.pathname==='/domain-migration-adapter.js'){transport.adapterRequests.push(url.href);return route.fulfill({contentType:'text/javascript; charset=utf-8',body:adapter});}
  if(!url.pathname.startsWith(STAGING_URL))return route.fallback();
  try{const relative=decodeURIComponent(url.pathname.slice(STAGING_URL.length));if(relative.split('/').some(part=>part.startsWith('.'))||!relative.startsWith('ui/')&&!relative.startsWith('core/'))throw Error('Unapproved staging asset');const root=fs.realpathSync(path.resolve(__dirname,'..')),file=fs.realpathSync(path.resolve(root,relative));if(!file.startsWith(root+path.sep)||!['.js','.css'].includes(path.extname(file)))throw Error('Unsafe staging asset');return route.fulfill({contentType:path.extname(file)==='.css'?'text/css; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(file)});}catch(error){transport.assetErrors.push({path:url.pathname,error:error.message});return route.fulfill({status:404,body:'Unavailable isolated staging asset'});}
 });
 // Only this fresh test context/origin is seeded. No clear/remove of author data.
 await context.addInitScript(({entries,origin})=>{if(location.origin!==origin||window.top!==window||sessionStorage.getItem('qa-shared-backup-seeded'))return;for(const[key,value]of Object.entries(entries))localStorage.setItem(key,value);sessionStorage.setItem('qa-shared-backup-seeded','yes');},{entries,origin:new URL(BASE).origin});
 return{transport,entries,state};
}
async function boot(page){
 await page.goto(BASE+'?secao=picks&producao=1',{waitUntil:'domcontentloaded'});
 return page.evaluate(async({appURL,adapterURL,backupURL})=>{
  const app=await import(appURL);if(typeof app.getSharedPicksHooks!=='function')throw Error('The portal singleton has no candidate hooks');await app.getDomainMigrationHooks().flush();
  const {mountDomainMigrationAdapter}=await import(adapterURL),{createDomainBackup}=await import(backupURL);
  const host=document.createElement('section');host.id='qa-native-backup-panel';document.getElementById('main-content').append(host);
  const qa={app,hooks:app.getSharedPicksHooks(),services:[],exports:[],imports:[],loads:0,invalidationCalls:0,invalidator:'none',holdFlush:false,flushRelease:null};globalThis.__sharedBackupQA=qa;
  const original=app.getDomainMigrationHooks(),facade={...app,getDomainMigrationHooks:()=>({getCurrentState:()=>original.getCurrentState(),validateState:value=>original.validateState(value),flush:async()=>{if(qa.holdFlush)await new Promise(resolve=>{qa.flushRelease=()=>{qa.holdFlush=false;qa.flushRelease=null;resolve();};});return original.flush();}})};
  qa.adapter=mountDomainMigrationAdapter(host,{loadSports:async()=>facade,createBackup:options=>{const service=createDomainBackup(options),exportBackup=service.exportBackup,importBackup=service.importBackup;service.exportBackup=async()=>{const result=await exportBackup();qa.exports.push(structuredClone(result));return result;};service.importBackup=async(...args)=>{const result=await importBackup(...args);qa.imports.push(structuredClone(result));return result;};qa.services.push(service);return service;}});qa.adapter.open();
  return{before:original.getCurrentState(),raw:localStorage.getItem('catimba:v2'),backupStatus:qa.hooks.getBackupStatus(),origin:location.origin};
 },{appURL:APP_URL,adapterURL:ADAPTER_URL,backupURL:BACKUP_URL});
}
async function experience(page,{deferred=false,storageMode='memory',invalidator='none'}={}){
 return page.evaluate(async({deferred,storageMode,invalidator})=>{
  const qa=globalThis.__sharedBackupQA;if(qa.experience)throw Error('Only one experience per app');
  const [{mountSharedPicksExperience},{mountIsolatedSharedQA}]=await Promise.all([import('/qa/shared-picks-development/ui/shared-picks-bootstrap.js'),import('/qa/shared-picks-development/ui/cloud-harness.js?factory=1')]);
  const css=document.createElement('link');css.rel='stylesheet';css.href='/qa/shared-picks-development/ui/shared-picks-ui.css';document.head.append(css);
  const fixtures=qa.hooks.getCanonicalFixtures({competition:'brasileirao',season:'2026'});qa.runtime=await mountIsolatedSharedQA({appHooks:qa.hooks,fixtures,runtimeOnly:true});if(qa.runtime.bridge!==null)throw Error('Runtime fixture must not mount a bridge');
  qa.invalidator=invalidator;const container=document.createElement('section');container.id='qa-backup-experience';document.getElementById('predictions-section').prepend(container);
  const storage=storageMode==='local'?localStorage:storageMode==='quota'?{get length(){return localStorage.length;},key:index=>localStorage.key(index),getItem:key=>localStorage.getItem(key),setItem(){throw new DOMException('Injected quota','QuotaExceededError');}}:null;
  qa.experience=mountSharedPicksExperience(container,{app:qa.app,roomId:'qa-shared',fixtureIds:qa.runtime.fixtureIds,storage,loadService:()=>{qa.loads++;if(!deferred)return{session:qa.runtime.session,provider:qa.runtime.provider};return new Promise(resolve=>{qa.resolveService=()=>{qa.resolveService=null;resolve({session:qa.runtime.session,provider:qa.runtime.provider});};});},canChangeMode:()=>true,invalidatePreparedBackup:()=>{qa.invalidationCalls++;if(qa.invalidator==='cancel')document.querySelector('#qa-native-backup-panel .domain-migration__import .domain-migration__actions button:nth-child(2)').click();return qa.invalidator!=='none';}});
  return{view:qa.experience.getView(),sticky:qa.hooks.getBackupStatus(),runtimeBridge:qa.runtime.bridge};
 },{deferred,storageMode,invalidator});
}
const panel=page=>page.locator('#qa-native-backup-panel .domain-migration');
const modes=page=>page.locator('#qa-backup-experience');
const score=(page,person='carlinhos',index=0)=>page.locator(`#games input[data-match-id="${GAME_ID}"][data-participant-id="${person}"][data-score-index="${index}"]`);
async function snapshot(page){return page.evaluate(()=>{const q=globalThis.__sharedBackupQA;return{state:q.app.getDomainMigrationHooks().getCurrentState(),raw:localStorage.getItem('catimba:v2'),unrelated:localStorage.getItem('other-project:shared-backup-qa'),sticky:q.hooks.getBackupStatus(),view:q.experience?.getView(),loads:q.loads,invalidationCalls:q.invalidationCalls,calls:structuredClone(q.runtime?.calls||[]),exports:structuredClone(q.exports),imports:structuredClone(q.imports)};});}
async function writeAudit(page){await page.evaluate(()=>{const q=globalThis.__sharedBackupQA;q.writes=[];q.watchWrites=true;if(q.auditInstalled)return;q.auditInstalled=true;for(const[prototype,names,kind]of[[Storage.prototype,['setItem','removeItem','clear'],'storage'],[IDBObjectStore.prototype,['put','add','delete','clear'],'idb']])for(const name of names){const original=prototype[name];prototype[name]=function(...args){if(globalThis.__sharedBackupQA?.watchWrites)globalThis.__sharedBackupQA.writes.push({kind,method:name,key:kind==='storage'?String(args[0]??''):this.name});return original.apply(this,args);};}});}
async function endWriteAudit(page){return page.evaluate(()=>{const q=globalThis.__sharedBackupQA;q.watchWrites=false;return structuredClone(q.writes);});}
async function evidence(page,info,label,run){
 const directory=path.join(process.env.CUX_ARTIFACTS_DIR||info.outputDir,'visuals');fs.mkdirSync(directory,{recursive:true});await panel(page).scrollIntoViewIfNeeded();await page.screenshot({path:path.join(directory,`${info.project.name}-shared-backup-${label}.png`)});
 await info.attach(label+'.json',{body:Buffer.from(JSON.stringify({sourceRef:process.env.CUX_SOURCE_REF,appURL:APP_URL,adapterURL:ADAPTER_URL,candidateSHA256:hash(candidate),adapterSHA256:hash(adapter),...run},null,2)),contentType:'application/json'});
}
module.exports={BASE,APP_URL,ADAPTER_URL,GAME_ID,install,boot,experience,panel,modes,score,snapshot,writeAudit,endWriteAudit,evidence,backup};
