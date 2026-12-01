'use strict';
// Node boundary tests only. The real entry imports the frozen bootstrap without
// invoking it; mount/SDK/service doubles exercise this new opt-in boundary.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const tick=()=>new Promise(resolve=>setImmediate(resolve)),copy=value=>JSON.parse(JSON.stringify(value));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const order=[370,363,361,362,368,369,364,365,367,366,...Array.from({length:10},(_,i)=>371+i)];
const config=(enabled=true)=>({version:1,enabled,roomId:'brasileirao-2026',fixtureIds:order.map(id=>`brasileirao:2026:cbf:${id}`),firebase:{apiKey:'AIza'+'q'.repeat(35),authDomain:'catimba-futebol.firebaseapp.com',projectId:'catimba-futebol',appId:'1:123456789012:web:0123456789abcdef01234567'}});
function fixture(create,options={}){
 const counts={mount:0,imports:0,sdk:0,init:0,destroy:0,local:0,enter:0,signIn:0,signOut:0,prepare:0,readonly:false},raw=new Map([['catimba:v2','LEGACY_RAW_UNCHANGED'],['unrelated','KEEP']]);
 const storage={getItem:key=>raw.get(key)??null,setItem(){throw Error('Storage must not be used by entry boundary');}};
 const app=options.app||{};let captured,experience,entry;
 const session={async prepareSignIn(){counts.prepare++;options.onPrepare?.(entry,experience);},getSignInStatus:()=>({status:'ready',canSignIn:true}),subscribeIdentity(){return()=>{};},async signIn(){counts.signIn++;},async signOut(){counts.signOut++;}};
 const provider={async load(){},subscribe(){return()=>{};},async commit(){throw Error('No automatic write permitted');}};
 const module={loadPinnedFirebaseSdk(){counts.sdk++;return options.sdk?options.sdk():Promise.resolve({fixture:'sdk-13.4.0'});},initializeCatimbaFirebase(args){counts.init++;assert.ok(Object.isFrozen(args.firebaseConfig));assert.ok(Object.isFrozen(args.fixtureIds));options.onInit?.(args,entry);if(options.init)return options.init(args,entry);return{session,provider};}};
 const run=async()=>{try{const service=await captured.loadService({roomId:captured.roomId,fixtureIds:[...captured.fixtureIds]});if(experience.disposed||experience.mode!=='shared')return{ok:false,code:'stale-experience'};await service.session.prepareSignIn();return{ok:true,mode:'shared'};}catch{return{ok:false,code:'service-unavailable'};}};
 const mount=(container,args)=>{counts.mount++;counts.readonly=true;captured=args;experience={mode:'shared',epoch:1,disposed:false,
  enterSharedMode(){counts.enter++;this.mode='shared';this.epoch++;return Promise.resolve().then(run);},
  useLocalMode(){counts.local++;this.mode='local';this.epoch++;return{ok:true,mode:'local'};},
  getView(){return{mode:this.mode,epoch:this.epoch};},destroy(){counts.destroy++;this.disposed=true;counts.readonly=true;}};
  options.onMount?.(args,entry,experience);experience.ready=Promise.resolve().then(run);return experience;};
 entry=create({config:options.config||config(),app,container:options.container||{},storage,mountExperience:options.mount||mount,
  loadFirebaseModule:()=>{counts.imports++;options.onImport?.(entry);return options.importModule?options.importModule(entry,module):Promise.resolve(module);}});
 return{entry,app,counts,raw,storage,module,session,provider,get captured(){return captured;},get experience(){return experience;}};
}
(async()=>{
 const {createSharedPicksStagingEntry:create}=await import(pathToFileURL(path.join(__dirname,'shared-picks-staging-entry.js')).href);
 let tests=0;const test=async(name,fn)=>{await fn();tests++;console.log('PASS '+name);};
 await test('import is networkless and disabled constructor/activate/destroy never touch app, DOM, storage or Firebase',async()=>{
  const deny=new Proxy({}, {get(){throw Error('Forbidden side effect');}}),h=fixture(create,{config:config(false),app:deny,container:deny});
  assert.deepEqual(h.entry.getState(),{enabled:false,phase:'inactive',code:'feature-disabled',mode:'not-started',hasExperience:false,destroyed:false});
  assert.deepEqual(await h.entry.activate(),{ok:false,code:'feature-disabled'});assert.deepEqual(h.entry.useLocalMode(),{ok:false,code:'not-active'});
  h.entry.destroy();assert.deepEqual(await h.entry.activate(),{ok:false,code:'destroyed'});assert.equal(h.counts.mount,0);assert.equal(h.counts.imports,0);assert.equal(h.counts.sdk,0);assert.equal(h.counts.init,0);assert.equal(h.counts.destroy,0);
 });
 await test('caller mutation cannot enable a disabled snapshot or replace enabled public configuration',async()=>{
  const disabled=config(false),a=fixture(create,{config:disabled});disabled.enabled=true;disabled.firebase.projectId='other';disabled.fixtureIds.length=0;assert.equal((await a.entry.activate()).code,'feature-disabled');a.entry.destroy();
  const source=config(),expected=copy(source),h=fixture(create,{config:source,onInit(args){assert.deepEqual(args.firebaseConfig,expected.firebase);assert.deepEqual(args.fixtureIds,expected.fixtureIds);}});
  source.enabled=false;source.roomId='other';source.firebase.apiKey='MUTATED';source.fixtureIds.reverse();await h.entry.activate();assert.equal(h.counts.init,1);assert.deepEqual(h.captured.fixtureIds,expected.fixtureIds);h.entry.destroy();
 });
 await test('only the exact schema, project, room and complete twenty-CBF set are accepted',()=>{
  const invalid=[];const vary=change=>{const value=config();change(value);invalid.push(value);};
  for(const key of['token','admin','uid','queryFlag'])vary(value=>{value[key]='forbidden';});
  vary(value=>{value.firebase.private_key='forbidden';});vary(value=>{delete value.firebase.appId;});vary(value=>{value.firebase.projectId='other-project';});vary(value=>{value.firebase.authDomain='catimbafutebol.com.br';});vary(value=>{value.firebase.apiKey='token';});vary(value=>{value.firebase.appId='https://invalid';});
  vary(value=>{value.roomId='other-room';});vary(value=>{value.enabled='true';});vary(value=>{value.version=2;});vary(value=>{value.fixtureIds[0]=value.fixtureIds[1];});vary(value=>{value.fixtureIds.pop();});vary(value=>{value.fixtureIds[0]='brasileirao:2026:espn:370';});vary(value=>{value.fixtureIds[0]='brasileirao:2026:cbf:999';});vary(value=>{value.fixtureIds.extra='bad';});
  for(const value of invalid)assert.throws(()=>create({config:value,app:{},container:{}}),/Invalid shared picks staging configuration/);
  const sparse=config();delete sparse.fixtureIds[0];assert.throws(()=>create({config:sparse,app:{},container:{}}),TypeError);
 });
 await test('config accessors and hidden/symbol extras are rejected without invoking getter code',()=>{
  let reads=0;const value=config();Object.defineProperty(value,'enabled',{get(){reads++;return true;},enumerable:true});assert.throws(()=>create({config:value,app:{},container:{}}));assert.equal(reads,0);
  for(const key of['private',Symbol('private')]){const bad=config();Object.defineProperty(bad,key,{value:'secret',enumerable:false});assert.throws(()=>create({config:bad,app:{},container:{}}));}
  const array=config();Object.defineProperty(array.fixtureIds,'0',{get(){reads++;return'brasileirao:2026:cbf:370';}});assert.throws(()=>create({config:array,app:{},container:{}}));assert.equal(reads,0);
 });
 await test('singleton entries accept the published app namespace without reading its new hooks',()=>{
  const app={},a=fixture(create,{app,config:config(false)});assert.throws(()=>fixture(create,{app,config:config(false)}),/already-created/);a.entry.destroy();const b=fixture(create,{app,config:config(false)});b.entry.destroy();
 });
 await test('explicit opt-in installs readonly synchronously before importing/loading SDK and does not open a popup',async()=>{
  const gate=deferred(),h=fixture(create,{importModule:()=>gate.promise});const activated=h.entry.activate();assert.equal(h.counts.mount,1);assert.equal(h.counts.readonly,true);assert.equal(h.counts.imports,0);assert.equal(h.captured.app,h.app);await tick();assert.equal(h.counts.imports,1);assert.equal(h.counts.sdk,0);gate.resolve(h.module);assert.deepEqual(await activated,{ok:true,code:'experience-ready'});assert.equal(h.counts.signIn,0);assert.equal(h.counts.prepare,1);h.entry.destroy();
 });
 await test('concurrent and mount-reentrant activations coalesce before any duplicate experience or initialize',async()=>{
  const gate=deferred();let reentrant;const h=fixture(create,{importModule:()=>gate.promise,onMount(args,entry){reentrant=entry.activate();}});const first=h.entry.activate();assert.equal(first,reentrant);assert.equal(first,h.entry.activate());await tick();gate.resolve(h.module);await first;assert.equal(h.counts.mount,1);assert.equal(h.counts.imports,1);assert.equal(h.counts.sdk,1);assert.equal(h.counts.init,1);h.entry.destroy();
 });
 await test('loadService rejects any room/catalog expansion before SDK work and preserves real order',async()=>{
  const gate=deferred(),h=fixture(create,{importModule:()=>gate.promise});const activating=h.entry.activate();
  for(const context of[{roomId:'other',fixtureIds:h.captured.fixtureIds},{roomId:h.captured.roomId,fixtureIds:[...h.captured.fixtureIds].reverse()},{roomId:h.captured.roomId,fixtureIds:[...h.captured.fixtureIds,'brasileirao:2026:cbf:381']},{roomId:h.captured.roomId,fixtureIds:h.captured.fixtureIds,uid:'no-context-identity'}])await assert.rejects(h.captured.loadService(context));
  await tick();assert.equal(h.counts.sdk,0);gate.resolve(h.module);await activating;assert.deepEqual(h.captured.fixtureIds,config().fixtureIds);h.entry.destroy();
 });
 await test('pre-initialization import failure can retry only on another explicit activation',async()=>{
  let attempts=0;const h=fixture(create,{importModule(entry,module){if(++attempts===1)throw Error('PRIVATE_TOKEN_MUST_NOT_LEAK');return module;}});
  assert.equal((await h.entry.activate()).code,'service-unavailable');assert.equal(h.counts.init,0);assert.ok(!JSON.stringify(h.entry.getState()).includes('PRIVATE_TOKEN'));await tick();assert.equal(attempts,1);assert.equal((await h.entry.activate()).ok,true);assert.equal(attempts,2);assert.equal(h.counts.init,1);h.entry.destroy();
 });
 await test('a failed SDK module import can retry explicitly without reimporting the loader',async()=>{
  let attempts=0;const h=fixture(create,{sdk(){if(++attempts===1)throw Error('synthetic SDK import failure');return Promise.resolve({sdk:true});}});assert.equal((await h.entry.activate()).ok,false);assert.equal(h.counts.init,0);assert.equal((await h.entry.activate()).ok,true);assert.equal(h.counts.imports,1);assert.equal(h.counts.sdk,2);assert.equal(h.counts.init,1);h.entry.destroy();
 });
 await test('initialize failure is terminal for the entry even if an app was partially created',async()=>{
  const h=fixture(create,{init(){throw Error('PRIVATE_PARTIAL_APP');}});assert.equal((await h.entry.activate()).code,'initialization-failed');assert.equal((await h.entry.activate()).code,'initialization-failed');assert.equal(h.counts.init,1);assert.equal(h.counts.imports,1);assert.equal(h.counts.sdk,1);assert.ok(!JSON.stringify(h.entry.getState()).includes('PRIVATE'));h.entry.destroy();
 });
 await test('unexpected asynchronous or malformed initialization is terminal without unhandled rejection',async()=>{
  for(const initialize of[()=>Promise.reject(Error('invalid async initializer')),()=>({session:{},provider:{}})]){const h=fixture(create,{init:initialize});assert.equal((await h.entry.activate()).code,'initialization-failed');await h.entry.activate();assert.equal(h.counts.init,1);h.entry.destroy();}
 });
 await test('destroy while import or SDK is pending prevents initialize and remount',async()=>{
  for(const stage of['import','sdk']){const gate=deferred(),h=fixture(create,stage==='import'?{importModule:()=>gate.promise}:{sdk:()=>gate.promise});const activated=h.entry.activate();await tick();h.entry.destroy();gate.resolve(stage==='import'?h.module:{sdk:true});assert.equal((await activated).ok,false);assert.equal(h.counts.init,0);assert.equal(h.counts.mount,1);assert.equal(h.counts.destroy,1);assert.equal(h.entry.getState().destroyed,true);}
 });
 await test('local choice during import or SDK prevents late initialize; explicit reentry may reuse loaded modules',async()=>{
  for(const stage of['import','sdk']){const gate=deferred(),h=fixture(create,stage==='import'?{importModule:()=>gate.promise}:{sdk:()=>gate.promise});const activated=h.entry.activate();await tick();assert.equal(h.entry.useLocalMode().ok,true);gate.resolve(stage==='import'?h.module:{sdk:true});assert.equal((await activated).ok,false);assert.equal(h.counts.init,0);assert.equal(h.counts.signOut,0);assert.equal((await h.entry.activate()).ok,true);assert.equal(h.counts.init,1);assert.equal(h.counts.mount,1);h.entry.destroy();}
 });
 await test('bootstrap UI local-to-shared epoch changes invalidate the old loader even without entry method',async()=>{
  const gate=deferred(),h=fixture(create,{sdk:()=>gate.promise});const activated=h.entry.activate();await tick();h.experience.useLocalMode();const entered=h.experience.enterSharedMode();gate.resolve({sdk:true});await Promise.all([activated,entered]);assert.equal(h.counts.init,1,'Only the new bootstrap epoch may initialize');assert.equal(h.counts.mount,1);h.entry.destroy();
 });
 await test('real bootstrap safely coalesces a revoked loader; a later explicit retry starts the new epoch',async()=>{
  const {mountSharedPicksExperience}=await import(pathToFileURL(path.join(__dirname,'shared-picks-bootstrap.js')).href);
  const qaSource=fs.readFileSync(path.join(__dirname,'shared-picks-bootstrap-qa.cjs'),'utf8'),boundary=qaSource.indexOf('(async()=>{');assert.ok(boundary>0);
  const context={require,console,setImmediate};vm.createContext(context);vm.runInContext(qaSource.slice(0,boundary)+'\nthis.fixtures={Element,documentFake,hooksFake,sessionFake,providerFake};',context);
  const q=context.fixtures,doc=q.documentFake(),container=new q.Element(),hooks=q.hooksFake(),app={getSharedPicksHooks:()=>hooks};container.ownerDocument=doc;
  const session=q.sessionFake(),provider=q.providerFake(session),gate=deferred();let mounted,init=0;
  const fakeIntegration=({appHooks,fixtureIds})=>{const lease=appHooks.installSharedPolicy({fixtureIds,canEdit:()=>false,onDraft:()=>({ok:false})});const readonly=()=>appHooks.updateSharedPolicy(lease,{contextId:'test-readonly',status:'checking',canEdit:false,hasServerSnapshot:false,ownDrafts:[],confirmedPredictions:{}});return{ready:Promise.resolve(),getView:()=>({}),destroy:readonly,leaveSharedMode(){readonly();return appHooks.removeSharedPolicy(lease)?{ok:true,mode:'local'}:{ok:false};}};};
  const module={loadPinnedFirebaseSdk:async()=>({sdk:true}),initializeCatimbaFirebase(){init++;return{session,provider};}};
  const entry=create({config:config(),app,container,storage:null,mountExperience:(target,args)=>(mounted=mountSharedPicksExperience(target,{...args,createIntegration:fakeIntegration})),loadFirebaseModule:()=>gate.promise});
  try{const first=entry.activate();await tick();assert.equal(mounted.useLocalMode().ok,true);const reenter=mounted.enterSharedMode();gate.resolve(module);const outcomes=await Promise.all([first,reenter]);assert.equal(outcomes[0].ok,false);assert.equal(outcomes[1].ok,false);assert.equal(init,0);assert.equal((await entry.activate()).ok,true);assert.equal(init,1);}finally{entry.destroy();}
 });
 await test('unreadable experience mode fails closed before initialize rather than accepting unknown as shared',async()=>{
  for(const view of[()=>{throw Error('unreadable mode');},()=>({}),()=>({mode:'shared'}),()=>({mode:'shared',epoch:NaN}),()=>({mode:'shared',epoch:-1})]){
   const gate=deferred(),h=fixture(create,{sdk:()=>gate.promise});const activated=h.entry.activate();await tick();h.experience.getView=view;gate.resolve({sdk:true});assert.equal((await activated).ok,false);assert.equal(h.counts.init,0);h.entry.destroy();
  }
 });
 await test('a failed mount invalidates queued loadService before import or initialization',async()=>{
  let queued,imports=0;
  const entry=create({config:config(),app:{},container:{},mountExperience(target,args){queued=Promise.resolve().then(()=>args.loadService({roomId:args.roomId,fixtureIds:args.fixtureIds})).catch(()=>null);throw Error('mount failed');},loadFirebaseModule(){imports++;throw Error('forbidden import');}});
  assert.equal((await entry.activate()).code,'experience-unavailable');await queued;assert.equal(imports,0);assert.equal(entry.getState().hasExperience,false);entry.destroy();
  let cleaned=0;const malformed=create({config:config(),app:{},container:{},mountExperience:()=>({destroy(){cleaned++;}}),loadFirebaseModule(){throw Error('forbidden import');}});assert.equal((await malformed.activate()).code,'experience-unavailable');assert.equal(cleaned,1);malformed.destroy();
 });
 await test('an ok preparation cannot publish ready after its experience mode or epoch becomes unreadable',async()=>{
  for(const view of[()=>{throw Error('mode disappeared');},()=>({mode:'shared'}),()=>({mode:'shared',epoch:999})]){const h=fixture(create,{onPrepare(entry,experience){experience.getView=view;}});assert.equal((await h.entry.activate()).ok,false);assert.equal(h.entry.getState().phase,'error');assert.notEqual(h.entry.getState().code,'experience-ready');assert.equal(h.counts.init,1);h.entry.destroy();}
 });
 await test('a revoked failed-mount loader cannot inherit a later valid activation epoch',async()=>{
  let mounts=0,oldQueued,newContext;const prepared=deferred();
  const h=fixture(create,{mount(target,args){mounts++;const context={roomId:args.roomId,fixtureIds:args.fixtureIds};
   if(mounts===1){oldQueued=Promise.resolve().then(()=>args.loadService(context)).then(()=>false,()=>true);throw Error('first mount revoked');}
   newContext=()=>args.loadService(context);return{ready:prepared.promise,enterSharedMode:()=>prepared.promise,useLocalMode:()=>({ok:true,mode:'local'}),getView:()=>({mode:'shared',epoch:1}),destroy(){}};
  }});
  const first=h.entry.activate(),second=h.entry.activate();assert.equal((await first).ok,false);assert.equal(await oldQueued,true);assert.equal(h.counts.imports,0);assert.equal(h.counts.init,0);
  await newContext();prepared.resolve({ok:true});assert.equal((await second).ok,true);assert.equal(h.counts.init,1);h.entry.destroy();
 });
 await test('reentrant destroy in mount, module load or initialize cannot resurrect a disposed entry',async()=>{
  for(const stage of['mount','import','initialize']){const h=fixture(create,{onMount(args,entry){if(stage==='mount')entry.destroy();},onImport(entry){if(stage==='import')entry.destroy();},onInit(args,entry){if(stage==='initialize')entry.destroy();}});await h.entry.activate();assert.equal(h.entry.getState().destroyed,true);assert.equal(h.entry.getState().hasExperience,false);assert.equal(h.counts.destroy,1);assert.equal(h.counts.init,stage==='initialize'?1:0);assert.equal(h.counts.signOut,0);}
 });
 await test('successful initialized service is cached across local/reentry without signout, erasure or second app',async()=>{
  const h=fixture(create);await h.entry.activate();const before=[...h.raw];assert.equal(h.entry.useLocalMode().ok,true);assert.equal((await h.entry.activate()).ok,true);assert.equal(h.counts.mount,1);assert.equal(h.counts.enter,1);assert.equal(h.counts.imports,1);assert.equal(h.counts.sdk,1);assert.equal(h.counts.init,1);assert.equal(h.counts.signIn,0);assert.equal(h.counts.signOut,0);assert.deepEqual([...h.raw],before);assert.deepEqual(Object.keys(h.entry.getState()),['enabled','phase','code','mode','hasExperience','destroyed']);h.entry.destroy();assert.deepEqual([...h.raw],before);
 });
 await test('default loader stays dynamic and uses the frozen SDK 13.4.0 loader rather than a flag or secret',()=>{
  const source=fs.readFileSync(path.join(__dirname,'shared-picks-staging-entry.js'),'utf8'),loader=fs.readFileSync(path.join(__dirname,'../firebase/firebase-sdk-loader.js'),'utf8'),adapter=fs.readFileSync(path.join(__dirname,'../firebase/firebase-adapter.js'),'utf8');
  assert.match(source,/loadFirebaseModule=\(\)=>import\('\.\.\/firebase\/firebase-sdk-loader\.js'\)/);assert.equal((source.match(/^import /gm)||[]).length,1);assert.match(adapter,/FIREBASE_SDK_VERSION='13\.4\.0'/);assert.match(loader,/firebasejs\/\$\{FIREBASE_SDK_VERSION\}/);assert.ok(!/location\.search|URLSearchParams|signIn\(/.test(source));
 });
 console.log(`${tests}/${tests} staging opt-in boundary scenarios passed. No browser, SDK, network or real service was used.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
