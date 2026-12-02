/* Integration contracts for the public adapter. Native storage/download QA runs in the isolated browser suite. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const clone=value=>JSON.parse(JSON.stringify(value));
const empty=()=>({version:2,participants:[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}],predictions:{},results:{},champions:{},tournamentChampions:{},lineups:{},teamLineups:{},legacy:{},updatedAt:null});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
function realHooks({state=empty(),recovery=Promise.resolve(),queue=Promise.resolve()}={}){
  const source=fs.readFileSync('app.js','utf8');
  function extract(name){const match=source.match(new RegExp('(?:export )?(?:async )?function '+name+'\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n\\}'));if(!match)throw Error('Missing app function '+name);return match[0].replace(/^export /,'');}
  let flushes=0,writes=0;
  const context={state,initialPredictionRecovery:recovery,brazilTeams2026:['Flamengo','Palmeiras'],predictionStorage:{flush(){flushes++;return queue;},writeState(){writes++;throw Error('The adapter must not persist to prepare a backup');}}};
  vm.createContext(context);
  vm.runInContext(`
    const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
    const validScore=value=>value===null||(Number.isInteger(value)&&value>=0&&value<=99);
    const validPair=value=>Array.isArray(value)&&value.length===2&&value.every(validScore);
    const normal=value=>value.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').trim().replace(/\\s+/g,' ').toLowerCase();
    ${extract('validateState')}
    ${extract('getDomainMigrationHooks')}
    globalThis.hooks=getDomainMigrationHooks();
  `,context);
  return{context,hooks:context.hooks,flushes:()=>flushes,writes:()=>writes};
}
class Element{
  constructor(tag='div',{className='',hidden=false,id='',value=''}={}){this.tagName=tag.toUpperCase();this.className=className;this.hidden=hidden;this.id=id;this.value=value;this.isConnected=true;this.open=false;this.focused=false;this.scrolled=null;this.children=[];this.dataset={};this.textContent='';this.parentNode=null;}
  append(...nodes){for(const node of nodes){node.parentNode=this;this.children.push(node);}}
  querySelector(selector){return this.children.find(node=>selector==='summary'?node.tagName==='SUMMARY':selector.startsWith('.')&&node.className.split(/\s+/).includes(selector.slice(1)))||null;}
  focus(){this.focused=true;}scrollIntoView(options){this.scrolled=options;}
}
function harness(mount,{loadSports,storage={},indexedDB={},origin='https://camjr1985.github.io/catimba/?secao=picks',storageDenied=false,idbDenied=false,backupFactory}={}){
  const listeners=[],editors=[],guest=new Element('input',{id:'guest-name'}),summary=new Element('summary'),panel=new Element('details');
  panel.querySelector=selector=>selector==='summary'?summary:null;
  const view={location:{href:origin}};
  Object.defineProperty(view,'localStorage',{get(){if(storageDenied)throw Error('storage denied');return storage;}});
  Object.defineProperty(view,'indexedDB',{get(){if(idbDenied)throw Error('IDB denied');return indexedDB;}});
  const doc={defaultView:view,createElement:tag=>new Element(tag),addEventListener(type,fn,capture){listeners.push({type,fn,capture});},removeEventListener(type,fn,capture){const index=listeners.findIndex(row=>row.type===type&&row.fn===fn&&row.capture===capture);if(index!==-1)listeners.splice(index,1);},
    querySelectorAll(selector){const names=selector.split(',').map(value=>value.trim().replace(/^\./,''));return editors.filter(node=>node.isConnected&&node.className.split(/\s+/).some(name=>names.includes(name)));},
    getElementById(id){return id===guest.id?guest:null;}}
  const container=new Element();container.ownerDocument=doc;
  const uiCalls=[],factoryCalls=[];let destroyed=0;
  const service={exportBackup:async()=>({ok:true,complete:true,serialized:'reviewed bytes'}),inspectBackup:()=>({ok:true}),importBackup:async()=>({ok:false,confirmed:false})};
  const adapter=mount(container,{loadSports,createBackup(options){factoryCalls.push(options);return backupFactory?backupFactory(options):service;},mountUI(target,options){uiCalls.push({target,options});return{element:panel,destroy(){destroyed++;}};}});
  return{adapter,container,doc,view,editors,guest,summary,panel,listeners,uiCalls,factoryCalls,service,destroyed:()=>destroyed,
    createService:()=>uiCalls[0].options.createService(),emit(type,target){for(const row of [...listeners])if(row.type===type)row.fn({type,target});}};
}
(async()=>{
  const {mountDomainMigrationAdapter}=await import('./domain-migration-adapter.js');
  assert.throws(()=>mountDomainMigrationAdapter(null,{loadSports(){}}),TypeError);
  assert.throws(()=>mountDomainMigrationAdapter({}),TypeError);

  // Home mount and opening the folded panel are UI-only: neither may initialize
  // the sports motor or touch storage/IDB before an actual backup action.
  let loaderCalls=0,bootstraps=0,loaderPromise;
  const engine=realHooks(),loading=deferred();
  const h=harness(mountDomainMigrationAdapter,{loadSports(){loaderCalls++;if(!loaderPromise){bootstraps++;loaderPromise=loading.promise;}return loaderPromise;}});
  assert.equal(loaderCalls,0);assert.equal(h.factoryCalls.length,0);assert.equal(h.uiCalls.length,1);assert.equal(h.uiCalls[0].target,h.container);assert.equal(h.uiCalls[0].options.document,h.doc);assert.equal(h.uiCalls[0].options.origin,h.view.location.href);
  assert.equal(h.panel.open,false);h.adapter.open();assert.equal(h.panel.open,true);assert.equal(h.summary.focused,true);assert.deepEqual(h.summary.scrolled,{block:'start'});assert.equal(loaderCalls,0);
  const first=h.createService(),second=h.createService();assert.equal(loaderCalls,2);assert.equal(bootstraps,1,'The provided loader owns its one existing motor instance');assert.equal(h.factoryCalls.length,0);
  engine.context.state.predictions.beforeLoad={carlinhos:[0,null]};loading.resolve({getDomainMigrationHooks:()=>engine.hooks});
  assert.equal(await first,h.service);assert.equal(await second,h.service);assert.equal(h.factoryCalls.length,2);
  assert.equal(engine.flushes(),0,'Creating the service must not eagerly flush or cache an earlier flush Promise');
  const options=h.factoryCalls[0];assert.equal(options.storage,h.view.localStorage);assert.equal(options.indexedDB,h.view.indexedDB);assert.equal(options.origin,h.view.location.href);
  assert.deepEqual(clone(options.getCurrentState().predictions.beforeLoad),{carlinhos:[0,null]});
  engine.context.state.predictions.afterFactory={tiba:[1,0]};const snapshot=options.getCurrentState();assert.deepEqual(clone(snapshot.predictions.afterFactory),{tiba:[1,0]},'The service must see current app memory, not state captured at mount/factory time');
  snapshot.predictions.afterFactory.tiba[0]=99;assert.equal(engine.context.state.predictions.afterFactory.tiba[0],1);
  assert.equal(options.validateState(engine.context.state),true);const invalid=clone(engine.context.state);invalid.predictions.afterFactory.tiba=[100,0];assert.equal(options.validateState(invalid),false);
  assert.deepEqual(clone(await options.flush()),{drained:true,replicaWriteConfirmed:null});assert.ok(engine.flushes()>0);assert.equal(engine.writes(),0);
  console.log('OK lazy home/panel mount, existing motor-loader reuse, live isolated memory snapshot, real schema and flush forwarding without forced persistence.');

  assert.deepEqual(options.prepare(),{ok:true,pending:false});
  const input=new Element('input'),textarea=new Element('textarea'),select=new Element('select');
  h.emit('compositionstart',input);assert.deepEqual(options.prepare(),{ok:false,pending:true});
  h.emit('compositionstart',textarea);h.emit('compositionend',input);assert.equal(options.prepare().pending,true,'A second composing field must remain pending');
  textarea.isConnected=false;assert.deepEqual(options.prepare(),{ok:true,pending:false},'A detached editor cannot keep migration permanently blocked');
  h.emit('compositionstart',select);assert.deepEqual(options.prepare(),{ok:true,pending:false});h.emit('compositionend',textarea);
  const news=new Element('form',{className:'news-reader-editor',hidden:true}),pitch=new Element('form',{className:'match-pitches__editor',hidden:true});h.editors.push(news,pitch);
  news.hidden=false;assert.equal(options.prepare().pending,true);news.hidden=true;pitch.hidden=false;assert.equal(options.prepare().pending,true);pitch.isConnected=false;assert.deepEqual(options.prepare(),{ok:true,pending:false});
  h.guest.value='   ';assert.equal(options.prepare().ok,true);h.guest.value='Novo convidado';assert.deepEqual(options.prepare(),{ok:false,pending:true});h.guest.value='';
  console.log('OK current IME composition, open news/pitch editors and unfinished guest names block complete preparation; hidden/detached editors and whitespace do not.');

  // Denied getters must remain unavailable, never be replaced with a usable but
  // empty storage object. The backend decides incomplete after native reads.
  const denied=harness(mountDomainMigrationAdapter,{loadSports:async()=>({getDomainMigrationHooks:()=>engine.hooks}),storageDenied:true,idbDenied:true,origin:'https://catimbafutebol.com.br/?secao=picks'});
  assert.equal(await denied.createService(),denied.service);const deniedOptions=denied.factoryCalls[0];assert.equal(deniedOptions.storage,null);assert.equal(deniedOptions.indexedDB,null);assert.equal(deniedOptions.origin,'https://catimbafutebol.com.br/?secao=picks');
  assert.equal(typeof deniedOptions.getCurrentState,'function');assert.deepEqual(clone(deniedOptions.getCurrentState()),clone(engine.context.state),'Unavailable browser stores must not discard unsaved memory');
  const {createDomainBackup}=await import('./domain-backup.js');
  const deniedReal=harness(mountDomainMigrationAdapter,{loadSports:async()=>({getDomainMigrationHooks:()=>engine.hooks}),storageDenied:true,idbDenied:true,backupFactory:createDomainBackup});
  const unavailableExport=await (await deniedReal.createService()).exportBackup();
  assert.equal(unavailableExport.ok,true,'Available memory can still produce a labelled recovery copy');assert.equal(unavailableExport.complete,false,'The actual backend must not classify denied stores as a complete empty backup');
  assert.equal(unavailableExport.backup.sources.localStorage,'unavailable');assert.deepEqual(JSON.parse(unavailableExport.backup.memoryState.raw),clone(engine.context.state));
  console.log('OK blocked LS/IDB getters remain unavailable through the actual backend, producing an incomplete recovery copy with current memory retained.');

  const overrideView={location:{href:'https://catimbafutebol.com.br/?secao=picks'},localStorage:{identity:'provided storage'},indexedDB:{identity:'provided IDB'}},overrideListeners=[];
  const overrideDoc={defaultView:null,createElement:tag=>new Element(tag),addEventListener(...args){overrideListeners.push(args);},removeEventListener(type,fn,capture){const index=overrideListeners.findIndex(row=>row[0]===type&&row[1]===fn&&row[2]===capture);if(index>=0)overrideListeners.splice(index,1);},querySelectorAll:()=>[],getElementById:()=>null};
  let overrideOptions,overrideUI;const provided=mountDomainMigrationAdapter({ownerDocument:{}},{document:overrideDoc,view:overrideView,loadSports:async()=>({getDomainMigrationHooks:()=>engine.hooks}),createBackup:options=>{overrideOptions=options;return h.service;},mountUI:(_target,options)=>{overrideUI=options;return{element:new Element('details'),destroy(){}};}});
  assert.equal(overrideUI.document,overrideDoc);await overrideUI.createService();assert.equal(overrideOptions.origin,overrideView.location.href);assert.equal(overrideOptions.storage,overrideView.localStorage);assert.equal(overrideOptions.indexedDB,overrideView.indexedDB);provided.destroy();assert.equal(overrideListeners.length,0);

  const rejected=deferred(),recoveryEngine=realHooks({recovery:rejected.promise}),failure=harness(mountDomainMigrationAdapter,{loadSports:async()=>({getDomainMigrationHooks:()=>recoveryEngine.hooks})});
  await failure.createService();const error=Error('pending recovery unavailable'),attempt=failure.factoryCalls[0].flush();rejected.reject(error);await assert.rejects(attempt,value=>value===error);assert.equal(recoveryEngine.writes(),0);
  const noHooks=harness(mountDomainMigrationAdapter,{loadSports:async()=>({getDomainMigrationHooks:()=>({getCurrentState(){}})})});await assert.rejects(noHooks.createService(),/migration-hooks-unavailable/);assert.equal(noHooks.factoryCalls.length,0);
  const loadError=Error('motor unavailable'),unloaded=harness(mountDomainMigrationAdapter,{loadSports:()=>Promise.reject(loadError)});await assert.rejects(unloaded.createService(),error=>error===loadError);assert.equal(unloaded.factoryCalls.length,0);
  console.log('OK recovery/loader failures and unavailable hooks propagate to the UI without constructing a successful backup service.');

  // The actual backup may be complete with legacy data, but the live sticky
  // shared-authoring flag must make it partial even without a new storage key.
  let sharedUnsupported=false,sharedWrites=0;
  const sharedRows=new Map([['catimba:v2',JSON.stringify(engine.context.state)]]),sharedBefore=[...sharedRows];
  const sharedStorage={get length(){return sharedRows.size;},key:index=>[...sharedRows.keys()][index]??null,getItem:key=>sharedRows.get(key)??null,setItem(){sharedWrites++;throw Error('Export must stay readonly');},removeItem(){sharedWrites++;throw Error('Export must stay readonly');}};
  const nativeAbsent=()=>({read:async()=>({ok:true,exists:false,records:[]}),append:async()=>{sharedWrites++;throw Error('No import writes');},removeMatching:async()=>{sharedWrites++;throw Error('No import writes');}});
  const sharedMotor={getDomainMigrationHooks:()=>engine.hooks,getSharedPicksHooks:()=>({getBackupStatus:()=>({sharedAuthoringUnsupported:sharedUnsupported})})};
  const shared=harness(mountDomainMigrationAdapter,{loadSports:async()=>sharedMotor,storage:sharedStorage,indexedDB:null,backupFactory:options=>createDomainBackup({...options,stores:{predictions:nativeAbsent(),archives:nativeAbsent()}})});
  const sharedService=await shared.createService(),notice=shared.panel.children.find(node=>node.className==='domain-migration__notice');
  assert.ok(notice,'The partial-backup notice is mounted in the real adapter');assert.equal(notice.hidden,true);assert.equal(notice.dataset.sharedBackupGate,'available');
  assert.equal((await sharedService.exportBackup()).complete,true);
  sharedUnsupported=true;const partialShared=await sharedService.exportBackup();assert.equal(partialShared.ok,true);assert.equal(partialShared.complete,false);
  assert.deepEqual(shared.factoryCalls[0].prepare(),{ok:false,pending:true});await assert.rejects(shared.factoryCalls[0].flush(),/shared-authoring-backup-unsupported/);
  assert.equal(notice.hidden,false);assert.equal(notice.dataset.sharedBackupGate,'unsupported');assert.match(notice.textContent,/rascunhos.*compartilhado.*não entram/);assert.match(notice.textContent,/Salvar online não torna o backup completo/);
  shared.adapter.open();assert.equal((await sharedService.exportBackup()).complete,false,'Reopening the UI cannot clear the current sticky flag');assert.equal(notice.dataset.sharedBackupGate,'unsupported');
  assert.deepEqual([...sharedRows],sharedBefore);assert.equal(sharedWrites,0);shared.adapter.destroy();
  console.log('OK live shared-authoring support is rechecked: sticky true keeps the actual backup partial and flush blocked without storage-key tricks or writes.');

  h.emit('compositionstart',input);assert.equal(options.prepare().pending,true);assert.equal(h.listeners.length,2);assert.ok(h.listeners.every(row=>row.capture===true));
  h.adapter.destroy();assert.equal(h.listeners.length,0);assert.equal(h.destroyed(),1);assert.deepEqual(options.prepare(),{ok:true,pending:false},'Destroy clears retained composing elements');
  h.emit('compositionstart',input);assert.equal(options.prepare().pending,false,'Removed document listeners must not repopulate destroyed state');
  for(const instance of [denied,deniedReal,failure,noHooks,unloaded])instance.adapter.destroy();
  console.log('OK destroy removes the exact capture listeners, clears pending composition references and tears down the mounted UI.');
})().catch(error=>{console.error(error);process.exitCode=1;});
