'use strict';
// Node-only integration: real staging adapter body + real published backup
// module, explicit DOM/storage/store doubles. No SDK, browser or real storage.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const ROOT=path.resolve(__dirname,'../../..');
const copy=value=>JSON.parse(JSON.stringify(value));
const candidate=fs.readFileSync(path.join(__dirname,'domain-migration-adapter.candidate.js'),'utf8');
const published=fs.readFileSync(path.join(ROOT,'domain-migration-adapter.js'),'utf8');
const {makeDomainBackupFixtures}=require(path.join(ROOT,'qa/domain-backup-fixtures.cjs'));
const initialState=()=>JSON.parse(makeDomainBackupFixtures().source.localEntries['catimba:v2']);
const app=fs.readFileSync(path.join(ROOT,'app.js'),'utf8'),schemaContext={brazilTeams2026:['Flamengo','Palmeiras']};
vm.createContext(schemaContext);
vm.runInContext(app.slice(app.indexOf('const blankState ='),app.indexOf('function recoverWarning'))+';this.validate=validateState;',schemaContext);

function storage(state=initialState(),extra=[]){
  const rows=new Map([['catimba:v2',JSON.stringify(state)],['other-project:untouched','unrelated raw bytes'],...extra]);
  const calls={reads:[],writes:[],removes:[]};
  return{rows,calls,get length(){return rows.size;},key:index=>[...rows.keys()][index]??null,
    getItem(key){calls.reads.push(key);return rows.get(key)??null;},
    setItem(key,value){calls.writes.push(key);rows.set(key,String(value));},removeItem(key){calls.removes.push(key);rows.delete(key);}};
}
function databaseStores(){
  const store=()=>({rows:[],reads:0,appends:0,removes:0,async read(){this.reads++;return{ok:true,exists:this.rows.length>0,records:copy(this.rows)};},
    async append(rows){this.appends++;this.rows.push(...copy(rows));return{ok:true,added:copy(rows)};},
    async removeMatching(rows){this.removes++;this.rows=this.rows.filter(row=>!rows.some(value=>JSON.stringify(row)===JSON.stringify(value)));return{ok:true};}});
  return{predictions:store(),archives:store()};
}
class Element{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.hidden=false;this.textContent='';this.value='';this.isConnected=true;}
  append(...nodes){this.children.push(...nodes);}querySelector(selector){return selector==='summary'?this.summary:selector==='.domain-migration__content'?this.content:null;}
  focus(){this.focused=true;}scrollIntoView(){this.scrolled=true;}
}
function mountFactory(createDomainBackup){
  const context={createDomainBackup,mountDomainMigration(){throw Error('Explicit UI double required');}};
  vm.createContext(context);
  vm.runInContext(candidate.replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'\nthis.mount=mountDomainMigrationAdapter;',context);
  return context.mount;
}
function harness(mount,createDomainBackup,{state=initialState(),local=storage(state),gate,legacy=false,denied=false,flush=async()=>({drained:true})}={}){
  const initial=copy(state),listeners=[],editors=[],guest=new Element('input'),panel=new Element('details');
  panel.content=new Element();panel.summary=new Element('summary');let factoryOptions,loadCalls=0,flushCalls=0;
  const dbs=databaseStores(),rawBefore=new Map(local.rows),getGate=gate||(()=>({sharedAuthoringUnsupported:false}));
  const hooks={getCurrentState:()=>copy(state),validateState:schemaContext.validate,flush:async()=>{flushCalls++;return flush();}};
  const motor={getDomainMigrationHooks:()=>hooks};
  if(!legacy)motor.getSharedPicksHooks=()=>({getBackupStatus:getGate});
  const view={location:{href:'https://catimbafutebol.com.br/?secao=picks'}};
  Object.defineProperty(view,'localStorage',{get(){if(denied)throw Error('Storage denied');return local;}});
  Object.defineProperty(view,'indexedDB',{get(){if(denied)throw Error('IDB denied');return null;}});
  const doc={defaultView:view,createElement:tag=>new Element(tag),
    addEventListener(type,fn,capture){listeners.push({type,fn,capture});},removeEventListener(type,fn,capture){const index=listeners.findIndex(row=>row.type===type&&row.fn===fn&&row.capture===capture);if(index>=0)listeners.splice(index,1);},
    querySelectorAll:()=>editors,getElementById:id=>id==='guest-name'?guest:null};
  const container=new Element();container.ownerDocument=doc;let createService,destroyed=0;
  const adapter=mount(container,{loadSports:async()=>{loadCalls++;return motor;},
    createBackup(options){factoryOptions=options;return createDomainBackup({...options,stores:dbs});},
    mountUI(target,options){assert.equal(target,container);createService=options.createService;return{element:panel,destroy(){destroyed++;}};}});
  return{adapter,state,initial,local,dbs,rawBefore,motor,hooks,guest,editors,listeners,panel,view,
    notice:panel.content.children[0],createService:()=>createService(),options:()=>factoryOptions,
    flushCalls:()=>flushCalls,loadCalls:()=>loadCalls,destroyed:()=>destroyed,
    emit(type,target){for(const row of [...listeners])if(row.type===type)row.fn({target});}};
}
function unchanged(h){
  assert.deepEqual(h.state,h.initial);assert.deepEqual(h.local.rows,h.rawBefore);
  assert.deepEqual(h.local.calls.writes,[]);assert.deepEqual(h.local.calls.removes,[]);
}
function noImportWrites(h){assert.equal(h.dbs.predictions.appends,0);assert.equal(h.dbs.archives.appends,0);assert.equal(h.dbs.predictions.removes,0);assert.equal(h.dbs.archives.removes,0);unchanged(h);}

(async()=>{
 const {createDomainBackup}=await import(pathToFileURL(path.join(ROOT,'domain-backup.js')).href);
 const mount=mountFactory(createDomainBackup);let count=0;
 const test=async(name,fn)=>{await fn();count++;console.log('OK '+name);};
 let validIncoming;
 await test('candidate preserves production imports and stays SDK-free',()=>{
   assert.deepEqual(candidate.match(/^import .*$/gm),published.match(/^import .*$/gm));
   assert.ok(!/firebase|firestore|localStorage\s*\.|\.key\s*\(|Object\.keys\s*\(/i.test(candidate));
 });
 await test('legacy engine remains lazy and exports a complete local backup',async()=>{
   const h=harness(mount,createDomainBackup,{legacy:true});assert.equal(h.loadCalls(),0);assert.equal(h.notice.hidden,true);
   h.adapter.open();assert.equal(h.loadCalls(),0);assert.equal(h.panel.open,true);
   const service=await h.createService();assert.equal(h.flushCalls(),0);assert.equal(h.notice.dataset.sharedBackupGate,'legacy');
   const result=await service.exportBackup();assert.equal(result.ok,true);assert.equal(result.complete,true);validIncoming=result.serialized;
   assert.deepEqual(copy(h.options().prepare()),{ok:true,pending:false});assert.ok(h.flushCalls()>0);unchanged(h);
 });
 await test('literal false supports legacy data while true blocks complete and actual import writes',async()=>{
   let unsupported=false;const h=harness(mount,createDomainBackup,{gate:()=>({sharedAuthoringUnsupported:unsupported})});
   const service=await h.createService();assert.equal((await service.exportBackup()).complete,true);
   unsupported=true;const partial=await service.exportBackup();assert.equal(partial.ok,true);assert.equal(partial.complete,false);
   assert.deepEqual(copy(h.options().prepare()),{ok:false,pending:true});assert.equal(partial.backup.sources.runtime,'unavailable');
   assert.equal(h.notice.hidden,false);assert.equal(h.notice.dataset.sharedBackupGate,'unsupported');
   assert.match(h.notice.textContent,/rascunhos.*compartilhado.*não entram/);assert.match(h.notice.textContent,/histórico local/i);assert.match(h.notice.textContent,/Salvar online não torna o backup completo/);
   const imported=await service.importBackup(validIncoming);assert.equal(imported.ok,false);assert.equal(imported.confirmed,false);assert.equal(imported.reason,'destination-backup-incomplete');
   const forcedPartial=await service.importBackup(partial.serialized,{allowIncomplete:true,conflictPolicy:'replace',primarySource:'memory'});
   assert.equal(forcedPartial.ok,false);assert.equal(forcedPartial.confirmed,false);assert.equal(forcedPartial.reason,'destination-backup-incomplete');
   noImportWrites(h);
 });
 await test('memory-only shared authoring blocks without any shared localStorage key',async()=>{
   const h=harness(mount,createDomainBackup,{gate:()=>({sharedAuthoringUnsupported:true})});
   assert.ok([...h.local.rows.keys()].every(key=>!key.includes('shared-picks')));
   const result=await (await h.createService()).exportBackup();assert.equal(result.complete,false);
   assert.ok(result.backup.memoryState.raw.includes('brasileirao:2026:cbf:371'));assert.equal(h.flushCalls(),0);noImportWrites(h);
 });
 await test('the status API is discovered dynamically even if it is added after service creation',async()=>{
   const h=harness(mount,createDomainBackup,{legacy:true}),service=await h.createService();
   assert.deepEqual(copy(h.options().prepare()),{ok:true,pending:false});
   h.motor.getSharedPicksHooks=()=>({getBackupStatus:()=>({sharedAuthoringUnsupported:true})});
   assert.deepEqual(copy(h.options().prepare()),{ok:false,pending:true});assert.equal((await service.exportBackup()).complete,false);noImportWrites(h);
 });
 await test('flush checks before and after the async legacy drain without forcing persistence',async()=>{
   let unsupported=false,release;
   const h=harness(mount,createDomainBackup,{gate:()=>({sharedAuthoringUnsupported:unsupported}),flush:()=>new Promise(resolve=>{release=resolve;})});
   await h.createService();const flushing=h.options().flush();assert.equal(h.flushCalls(),1);unsupported=true;release({drained:true});
   await assert.rejects(flushing,/shared-authoring-backup-unsupported/);
   await assert.rejects(h.options().flush(),/shared-authoring-backup-unsupported/);assert.equal(h.flushCalls(),1);unchanged(h);
 });
 await test('declared API failures and malformed status fail closed rather than pretending false',async()=>{
   const variants=[()=>{throw Error('status denied');},()=>null,()=>({}),()=>({sharedAuthoringUnsupported:'false'}),()=>({sharedAuthoringUnsupported:0}),()=>Promise.resolve({sharedAuthoringUnsupported:false}),()=>Promise.reject(Error('Async status failure'))];
   for(const gate of variants){const h=harness(mount,createDomainBackup,{gate}),service=await h.createService();
     assert.deepEqual(copy(h.options().prepare()),{ok:false,pending:true});assert.equal((await service.exportBackup()).complete,false);
     assert.equal(h.notice.dataset.sharedBackupGate,'unavailable');assert.equal(h.notice.hidden,false);assert.match(h.notice.textContent,/Não foi possível conferir/);noImportWrites(h);}
   for(const getHooks of [()=>null,()=>({}),()=>({getBackupStatus:'invalid'}),()=>Promise.reject(Error('Async hook failure'))]){const h=harness(mount,createDomainBackup);h.motor.getSharedPicksHooks=getHooks;
     assert.equal((await (await h.createService()).exportBackup()).complete,false);noImportWrites(h);}
   for(const malformedValue of [123,null,undefined]){const malformed=harness(mount,createDomainBackup);malformed.motor.getSharedPicksHooks=malformedValue;
     assert.equal((await (await malformed.createService()).exportBackup()).complete,false);noImportWrites(malformed);}
   const h=harness(mount,createDomainBackup);Object.defineProperty(h.motor,'getSharedPicksHooks',{get(){throw Error('getter denied');}});
   assert.equal((await (await h.createService()).exportBackup()).complete,false);noImportWrites(h);
 });
 await test('sticky real candidate signal stays blocked through logout and remove without browser storage',async()=>{
   const source=fs.readFileSync(path.join(__dirname,'app-shared-picks.candidate.js'),'utf8');
   const start=source.indexOf('export function getSharedPicksHooks(){'),end=source.indexOf("document.addEventListener('compositionstart'",start);
   assert.ok(start>=0&&end>start);const ctx={};vm.createContext(ctx);
   vm.runInContext(`let sharedAuthoringUnsupported=false,sharedPolicyEpoch=0,sharedPolicy=null;
     const cloneShared=value=>JSON.parse(JSON.stringify(value));const sharedSelection=()=>({matchIds:[]});const canonicalSharedFixtures=()=>[];const sharedSelectionListeners=new Set();
     const patchSharedPredictionInputs=()=>{};const refreshSharedDerived=()=>{};const sharedEditToken=()=>'';const normalizeSharedPolicyView=value=>value;const renderGames=()=>{};const renderTitlePicks=()=>{};
     ${source.slice(start,end).replace(/^export /gm,'')}
     this.hooks=getSharedPicksHooks();`,ctx);
   const h=harness(mount,createDomainBackup);h.motor.getSharedPicksHooks=()=>ctx.hooks;const service=await h.createService();
   assert.equal((await service.exportBackup()).complete,true);
   const lease=ctx.hooks.installSharedPolicy({fixtureIds:[]});assert.equal((await service.exportBackup()).complete,false);
   ctx.hooks.updateSharedPolicy(lease,{contextId:'logout',status:'signed-out',canEdit:false});ctx.hooks.removeSharedPolicy(lease);
   assert.equal((await service.exportBackup()).complete,false);assert.equal(ctx.localStorage,undefined);noImportWrites(h);
 });
 await test('denied localStorage and IndexedDB cannot clear the shared gate or discard app memory',async()=>{
   const h=harness(mount,createDomainBackup,{gate:()=>({sharedAuthoringUnsupported:true}),denied:true});
   const service=await h.createService();assert.equal(h.options().storage,null);assert.equal(h.options().indexedDB,null);
   assert.deepEqual(copy(h.options().prepare()),{ok:false,pending:true});const result=await service.exportBackup();assert.equal(result.complete,false);
   assert.deepEqual(JSON.parse(result.backup.memoryState.raw),h.initial);assert.equal(h.notice.hidden,false);noImportWrites(h);
 });
 await test('the unknown-key gate remains active without reading shared bucket or token values',async()=>{
   const h=harness(mount,createDomainBackup,{local:storage(initialState(),[['catimba:shared-picks:drafts:v1:qa-user:room:carlinhos','private draft bytes'],['firebase:authUser:qa','private token bytes']])});
   const result=await (await h.createService()).exportBackup();assert.equal(result.complete,false);assert.ok(result.warnings.includes('unknown-catimba-keys'));
   assert.ok(!result.serialized.includes('private draft bytes'));assert.ok(!result.serialized.includes('private token bytes'));
   assert.ok(!h.local.calls.reads.some(key=>key.includes('shared-picks')||key.startsWith('firebase:')));noImportWrites(h);
 });
 await test('editor composition and unfinished local fields retain their legacy guards',async()=>{
   const h=harness(mount,createDomainBackup);await h.createService();const field=new Element('textarea');
   h.emit('compositionstart',field);assert.equal(h.options().prepare().pending,true);h.emit('compositionend',field);assert.equal(h.options().prepare().ok,true);
   h.editors.push(Object.assign(new Element('form'),{hidden:false}));assert.equal(h.options().prepare().pending,true);h.editors[0].hidden=true;
   h.guest.value='Convidado incompleto';assert.equal(h.options().prepare().pending,true);h.guest.value='';assert.equal(h.options().prepare().ok,true);
   h.adapter.destroy();assert.equal(h.listeners.length,0);assert.equal(h.destroyed(),1);unchanged(h);
 });
 console.log(`${count}/${count} shared backup gate contracts passed.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
