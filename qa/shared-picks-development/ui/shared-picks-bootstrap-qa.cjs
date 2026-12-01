'use strict';
// Node-only: real bootstrap, bridge, core, controller, presenter and draft
// store. DOM/panel/session/provider are explicit doubles; no SDK or browser.
const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const copy=value=>JSON.parse(JSON.stringify(value)),tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const ids=['brasileirao:2026:cbf:371','brasileirao:2026:cbf:361'],A={uid:'qa-carlinhos',participantId:'carlinhos'},B={uid:'qa-tiba',participantId:'tiba'};
const fixtures=ids.map((id,index)=>({id,competition:'brasileirao',season:'2026',round:index?'37':'38',home:'QA Home',away:'QA Away'}));
let action=0;
class Element{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.attributes={};this.style={};this.dataset={};this.listeners={};this.hidden=false;this.value='';this.textContent='';this.isConnected=true;}
 append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}remove(){if(this.parent)this.parent.children=this.parent.children.filter(node=>node!==this);this.isConnected=false;}
 setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}
 addEventListener(type,fn){(this.listeners[type]??=new Set()).add(fn);}removeEventListener(type,fn){this.listeners[type]?.delete(fn);}
 querySelectorAll(selector){return this.queries?.[selector]||[];}click(){for(const fn of this.listeners.click||[])fn({target:this});}
}
function documentFake(){
 const listeners=new Map(),migration=[];
 return{migration,createElement:tag=>new Element(tag),querySelectorAll:selector=>selector==='.domain-migration'?migration:[],
  addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);},
  emit(type,target,extra={}){for(const fn of listeners.get(type)||[])fn({type,target,...extra});},get listenerCount(){return[...listeners.values()].reduce((sum,rows)=>sum+rows.size,0);}};
}
function migrationFake(){const root=new Element('details'),preview=new Element(),file=new Element('input'),reload=new Element('button');preview.hidden=true;file.files=[];reload.hidden=true;reload.textContent='Recarregar com os dados importados';
 root.setAttribute('aria-busy','false');root.queries={'.domain-migration__preview':[preview],'input[type="file"]':[file],'.domain-migration__import .domain-migration__actions button':[reload]};
 return{root,preview,file,reload};}
function hooksFake(){
 let round='38',revision=1,lease=null,callbacks=null,policy=null;const listeners=new Set();
 const h={sticky:false,installs:0,removes:0,localState:{participants:['carlinhos','tiba','guest-local'],predictions:{guest:[9,9]}},onUpdate:null};
 h.getSelection=()=>({revision,competition:'brasileirao',season:'2026',round,matchIds:fixtures.filter(row=>row.round===round).map(row=>row.id)});
 h.getCanonicalFixtures=()=>copy(fixtures);h.getBackupStatus=()=>({sharedAuthoringUnsupported:h.sticky});
 h.subscribeSelection=next=>{listeners.add(next);next(h.getSelection());return()=>listeners.delete(next);};
 h.installSharedPolicy=options=>{h.sticky=true;h.installs++;lease={};callbacks=options;policy={status:'checking',canEdit:false,ownDrafts:[],confirmedPredictions:{}};return lease;};
 h.updateSharedPolicy=(token,view)=>{if(token!==lease)return false;policy=copy(view);h.onUpdate?.(view);return true;};
 h.removeSharedPolicy=token=>{h.removes++;if(token!==lease)return false;lease=callbacks=policy=null;return true;};
 h.edit=(score,person='carlinhos')=>callbacks?callbacks.onDraft({participantId:person,matchId:ids[0],score,contextId:policy.contextId,selection:h.getSelection()}):{ok:false,code:'local-mode'};
 h.choose=value=>{round=value;revision++;for(const next of listeners)next(h.getSelection());};
 Object.defineProperty(h,'policy',{get:()=>copy(policy)});return h;
}
function sessionFake(){const observers=new Set();const s={state:'signed-out',identity:null,signOutCalls:0,signInCalls:0,prepared:false};
 s.prepareSignIn=async()=>{s.prepared=true;};s.getSignInStatus=()=>({status:s.prepared?'ready':'unprepared',canSignIn:s.prepared});
 s.subscribeIdentity=(next,error,status)=>{const row={next,error,status};observers.add(row);status({status:s.state});if(s.state==='ready')next(copy(s.identity));if(s.state==='signed-out')next(null);return()=>observers.delete(row);};
 s.verify=identity=>{s.state='ready';s.identity=copy(identity);for(const row of observers){row.status({status:'ready'});row.next(copy(identity));}};
 s.checking=()=>{s.state='checking';for(const row of observers)row.status({status:'checking'});};
 s.signIn=()=>{s.signInCalls++;s.verify(A);return Promise.resolve(A);};s.signOut=()=>{s.signOutCalls++;s.identity=null;s.state='signed-out';for(const row of observers){row.status({status:'signed-out'});row.next(null);}return Promise.resolve();};return s;
}
function providerFake(){const records=new Map(),listeners=new Set();let sequence=0;const p={maxPatches:8,calls:[],hold:null};
 const snapshot=roomId=>({version:1,roomId,sequence:++sequence,participants:[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}],records:copy([...records.values()]),serverConfirmed:true});
 p.load=async({roomId})=>snapshot(roomId);p.subscribe=({roomId},next)=>{const row={roomId,next};listeners.add(row);return()=>listeners.delete(row);};
 p.commit=async request=>{p.calls.push(copy(request));if(p.hold)await p.hold.promise;const next=request.patches.map(row=>({matchId:row.matchId,participantId:request.participantId,score:copy(row.score),revision:row.expectedRevision+1}));for(const row of next)records.set(row.participantId+'/'+row.matchId,row);for(const row of listeners)row.next(snapshot(row.roomId));return{ok:true,serverConfirmed:true,roomId:request.roomId,participantId:request.participantId,mutationId:request.mutationId,records:next};};return p;
}
function storageFake({quota=false}={}){const values=new Map([['catimba:v2','LEGACY_RAW_UNCHANGED'],['other-project:raw','KEEP']]);return{values,getItem:key=>values.get(key)??null,setItem(key,value){if(quota)throw Error('Quota exceeded');values.set(key,value);}};}

(async()=>{
 const {mountSharedPicksExperience}=await import(pathToFileURL(path.join(__dirname,'shared-picks-bootstrap.js')).href);
 const {createSharedPicksIntegration}=await import(pathToFileURL(path.join(__dirname,'shared-picks-integration.js')).href);
 function setup(options={}){
  const doc=options.doc||documentFake(),hooks=options.hooks||hooksFake(),app={getSharedPicksHooks:()=>hooks},session=options.session||sessionFake(),provider=options.provider||providerFake(),local=Object.hasOwn(options,'storage')?options.storage:storageFake(),container=new Element();container.ownerDocument=doc;
  let loads=0;const bridges=[],cores=new Set(),panels=[];
  const createIntegration=args=>{if(options.createIntegration)return options.createIntegration(args);const panel={callbacks:null,model:null,destroyed:false};
   const bridge=createSharedPicksIntegration({...args,createClient:config=>{const core=args.createClient(config);cores.add(core);return core;},mountPanel:(target,callbacks)=>{panel.callbacks=callbacks;panel.renders=0;panel.render=value=>{panel.renders++;panel.model=copy(value);};panel.destroy=()=>{panel.destroyed=true;panel.model=null;};panels.push(panel);return panel;}});bridges.push(bridge);return bridge;};
  const experience=mountSharedPicksExperience(container,{app,roomId:'qa-shared',fixtureIds:ids,storage:local,document:doc,
   loadService:args=>{loads++;assert.deepEqual(args,{roomId:'qa-shared',fixtureIds:ids});assert.equal(hooks.policy?.canEdit,false);return options.loader?options.loader({session,provider}):{session,provider};},createIntegration,canChangeMode:options.canChangeMode,invalidatePreparedBackup:options.invalidatePreparedBackup});
  const view=()=>bridges.at(-1)?.getView(),panel=()=>panels.at(-1),payload=()=>{const v=view(),sync=v.presentation.model.sync;return{actionId:'qa_bootstrap_action_'+(++action),identityId:v.auth.identity.participantId,sessionId:v.auth.sessionId,roundId:v.selection.id,draftRevision:sync.draftRevision,pendingRequestId:sync.requestId||''};};
  return{experience,app,doc,hooks,session,provider,local,bridges,cores,container,panel,view,payload,get loads(){return loads;},async verify(identity=A){session.verify(identity);await tick();},close(){experience.destroy();}};
 }
 let count=0;const test=async(name,fn)=>{await fn();count++;console.log('PASS '+name);};
 await test('readonly placeholder and sticky gate precede loader/await; explicit controls keep local data separate',async()=>{
  const gate=deferred(),h=setup({loader:()=>gate.promise});try{assert.equal(h.hooks.installs,1);assert.equal(h.hooks.sticky,true);assert.equal(h.hooks.policy.canEdit,false);assert.equal(h.hooks.edit([1,0]).ok,false);assert.equal(h.loads,0);
   const buttons=h.experience.element.children.find(node=>node.className==='shared-picks-experience__modes').children;assert.deepEqual(buttons.map(node=>node.textContent),['Compartilhados','Neste navegador']);assert.equal(buttons[1].getAttribute('aria-label'),'Usar palpites locais deste navegador');assert.equal(buttons[0].getAttribute('aria-pressed'),'true');assert.match(buttons[0].style.cssText,/44px/);
   await tick();assert.equal(h.loads,1);gate.resolve({session:h.session,provider:h.provider});assert.equal((await h.experience.ready).ok,true);assert.equal(h.cores.size,1);assert.equal(h.session.signInCalls,0);assert.equal(h.provider.calls.length,0);assert.equal(h.local.getItem('catimba:v2'),'LEGACY_RAW_UNCHANGED');}finally{h.close();}
 });
 await test('local exit is synchronous during loader delay; late result cannot remount',async()=>{
  const gate=deferred(),h=setup({loader:()=>gate.promise});try{const left=h.experience.useLocalMode();assert.equal(left.ok,true);assert.equal(left.mode,'local');assert.equal(h.hooks.policy,null);assert.equal(h.session.signOutCalls,0);gate.resolve({session:h.session,provider:h.provider});await h.experience.ready;assert.equal(h.bridges.length,0);assert.equal(h.experience.getView().mode,'local');}finally{h.close();}
 });
 await test('A to local to A uses a fresh epoch and only one current bridge when one loader resolves',async()=>{
  const gate=deferred(),h=setup({loader:()=>gate.promise});try{const first=h.experience.getView().epoch;h.experience.useLocalMode();const entering=h.experience.enterSharedMode();assert.ok(h.experience.getView().epoch>first);gate.resolve({session:h.session,provider:h.provider});await Promise.all([h.experience.ready,entering]);assert.equal(h.loads,1);assert.equal(h.bridges.length,1);assert.equal(h.experience.getView().phase,'ready');}finally{h.close();}
 });
 await test('loader error preserves readonly state and never traps the explicit local choice',async()=>{
  const h=setup({loader:()=>Promise.reject(Error('synthetic service failure'))});try{assert.equal((await h.experience.ready).ok,false);assert.equal(h.experience.getView().phase,'error');assert.equal(h.hooks.policy.canEdit,false);assert.equal(h.experience.useLocalMode().ok,true);assert.equal(h.hooks.policy,null);assert.equal(h.session.signOutCalls,0);}finally{h.close();}
 });
 await test('reentry creates a new bridge with the same private core and no automatic save',async()=>{
  const h=setup();try{await h.experience.ready;await h.verify();assert.equal(h.hooks.edit([0,2]).ok,true);const oldPanel=h.panel(),oldPayload=h.payload();assert.equal(h.experience.useLocalMode().ok,true);await h.experience.enterSharedMode();await tick();assert.equal(h.bridges.length,2);assert.equal(h.cores.size,1);assert.deepEqual(h.view().core.drafts[0].score,[0,2]);await assert.rejects(oldPanel.callbacks.onSave(oldPayload));assert.equal(h.provider.calls.length,0);assert.equal(h.loads,1);assert.equal(h.session.signOutCalls,0);}finally{h.close();}
 });
 await test('quota failure retains hidden identity buckets across local exit and requires fresh verified A',async()=>{
  const h=setup({storage:storageFake({quota:true})});try{await h.experience.ready;await h.verify(A);h.hooks.edit([7,2]);assert.equal(h.view().core.draftPersistence,'failed');await h.verify(B);assert.deepEqual(h.view().core.drafts,[]);h.experience.useLocalMode();h.session.checking();await h.experience.enterSharedMode();assert.equal(h.hooks.policy.canEdit,false);assert.deepEqual(h.view().core.drafts,[]);await h.verify(A);assert.deepEqual(h.view().core.drafts[0].score,[7,2]);assert.equal(h.view().core.draftPersistence,'failed');assert.equal(h.cores.size,1);assert.equal(h.provider.calls.length,0);assert.deepEqual([...h.local.values],[['catimba:v2','LEGACY_RAW_UNCHANGED'],['other-project:raw','KEEP']]);}finally{h.close();}
 });
 await test('memory-only core retains buckets without inventing persistence or sending them',async()=>{
  const h=setup({storage:null});try{await h.experience.ready;await h.verify(A);h.hooks.edit([1,0]);assert.equal(h.view().core.draftPersistence,'memory-only');await h.verify(B);h.experience.useLocalMode();h.session.checking();await h.experience.enterSharedMode();await h.verify(A);assert.deepEqual(h.view().core.drafts[0].score,[1,0]);assert.equal(h.view().core.draftPersistence,'memory-only');assert.equal(h.provider.calls.length,0);assert.equal(h.cores.size,1);}finally{h.close();}
 });
 await test('an unresolved send stays pending across local reentry and never retries automatically',async()=>{
  const h=setup({storage:null}),hold=deferred();let saving;
  try{
   await h.experience.ready;await h.verify();h.hooks.edit([2,0]);h.provider.hold=hold;
   saving=h.panel().callbacks.onSave(h.payload());await tick();assert.equal(h.provider.calls.length,1);
   const original=copy(h.provider.calls[0]);
   assert.equal(h.experience.useLocalMode().ok,true);await h.experience.enterSharedMode();await tick();
   assert.ok(h.view().core.pending);assert.equal(h.view().core.pending.inFlight,true,'The held provider request is still in flight');
   assert.equal(h.provider.calls.length,1);assert.notEqual(h.view().presentation.model.sync.phase,'confirmed');
   hold.resolve();await saving;
   assert.equal(h.view().core.pending.inFlight,false);assert.equal(h.view().core.pending.mutationId,original.mutationId);
   assert.deepEqual(h.view().core.pending.matchIds,original.patches.map(row=>row.matchId));
   assert.equal(h.panel().model.sync.phase,'retry-pending','The new bridge must observe the old operation settlement without treating it as its ACK');
   assert.equal(h.provider.calls.length,1);assert.equal(h.cores.size,1);
   await h.panel().callbacks.onRetry(h.payload());assert.equal(h.provider.calls.length,2);assert.deepEqual(h.provider.calls[1],original);
   assert.notEqual(h.panel().model.sync.phase,'confirmed','Recovered send does not reconstruct an old whole-round success');
  }finally{hold.resolve();await saving?.catch(()=>{});h.close();}
 });
 await test('a local exit reentered during bridge construction cannot leave a stale bridge mounted',async()=>{
  const h=setup();try{let exited=false;h.hooks.onUpdate=()=>{if(!exited){exited=true;assert.equal(h.experience.useLocalMode().ok,true);}};await h.experience.ready;assert.equal(exited,true);assert.equal(h.experience.getView().mode,'local');assert.equal(h.experience.getView().hasIntegration,false);assert.equal(h.hooks.policy,null);assert.equal(h.provider.calls.length,0);}finally{h.close();}
 });
 await test('checking masks private drafts and only the verified identity can edit; saving remains explicit',async()=>{
  const h=setup();try{await h.experience.ready;await h.verify();const before=copy(h.hooks.localState);h.hooks.edit([0,0]);assert.equal(h.hooks.edit([9,9],'tiba').ok,false);assert.equal(h.provider.calls.length,0);h.session.checking();assert.equal(h.hooks.policy.canEdit,false);assert.deepEqual(h.hooks.policy.ownDrafts,[]);await h.verify();await h.panel().callbacks.onSave(h.payload());assert.equal(h.provider.calls.length,1);assert.equal(h.view().core.saveStatus,'saved');assert.deepEqual(h.hooks.localState,before);assert.equal(h.local.getItem('catimba:v2'),'LEGACY_RAW_UNCHANGED');}finally{h.close();}
 });
 await test('actual migration aria-busy and visible reload controls cannot be bypassed by injected callbacks',async()=>{
  const doc=documentFake(),migration=migrationFake();doc.migration.push(migration.root);migration.root.setAttribute('aria-busy','true');let invalidateCalls=0;
  const h=setup({doc,canChangeMode:()=>true,invalidatePreparedBackup:()=>{invalidateCalls++;return true;}});try{await h.experience.ready;assert.equal(h.hooks.installs,0);assert.equal(h.loads,0);assert.equal(h.experience.getView().reason,'backup-busy');migration.root.setAttribute('aria-busy','false');migration.reload.hidden=false;assert.equal((await h.experience.enterSharedMode()).ok,false);assert.equal(h.experience.getView().reason,'backup-reload');assert.equal(invalidateCalls,0);migration.reload.hidden=true;await h.experience.enterSharedMode();assert.equal(h.hooks.sticky,true);migration.root.setAttribute('aria-busy','true');assert.equal(h.experience.useLocalMode().ok,false);assert.equal(h.experience.getView().mode,'shared');}finally{h.close();}
 });
 await test('old export/import previews block until a synchronous UI hook really invalidates them',async()=>{
  const doc=documentFake(),migration=migrationFake();doc.migration.push(migration.root);migration.preview.hidden=false;let invalidates=0;
  const h=setup({doc,invalidatePreparedBackup:()=>{invalidates++;return true;}});try{await h.experience.ready;assert.equal(h.hooks.installs,0);assert.equal(h.experience.getView().reason,'backup-prepared');migration.preview.hidden=true;migration.file.files=[{}];assert.equal((await h.experience.enterSharedMode()).ok,false);migration.file.files=[];assert.equal((await h.experience.enterSharedMode()).ok,true);assert.equal(invalidates,2);}finally{h.close();}
  const d=documentFake(),m=migrationFake();d.migration.push(m.root);m.preview.hidden=false;const okay=setup({doc:d,invalidatePreparedBackup:()=>{m.preview.hidden=true;m.file.files=[];return true;}});try{await okay.experience.ready;assert.equal(okay.experience.getView().phase,'ready');}finally{okay.close();}
 });
 await test('composition blocks local exit without erasing text; end/detach releases the guard',async()=>{
  const h=setup();try{await h.experience.ready;await h.verify();const field=new Element('input');field.value='42';h.doc.emit('compositionstart',field);assert.equal(h.experience.useLocalMode().ok,false);assert.equal(h.experience.getView().reason,'composition');assert.equal(field.value,'42');h.doc.emit('compositionend',field);assert.equal(h.experience.useLocalMode().ok,true);h.doc.emit('beforeinput',field,{isComposing:true});assert.equal((await h.experience.enterSharedMode()).ok,false);field.isConnected=false;assert.equal((await h.experience.enterSharedMode()).ok,true);assert.equal(field.value,'42');}finally{h.close();}
 });
 await test('injected guards fail closed on false, throws and async promises without replacing the policy',async()=>{
  for(const guard of [()=>false,()=>{throw Error('guard error');},()=>Promise.reject(Error('async guard rejected'))]){const h=setup({canChangeMode:guard});try{await h.experience.ready;assert.equal(h.hooks.installs,0);assert.equal(h.loads,0);}finally{h.close();}}
 });
 await test('reentrant destruction inside either guard cannot install or remove a policy after teardown',async()=>{
  for(const direction of ['shared','local'])for(const kind of ['canChangeMode','invalidatePreparedBackup']){
   const doc=documentFake(),migration=migrationFake();doc.migration.push(migration.root);let enabled=false,h;
   const destroy=()=>{if(enabled){h.close();migration.preview.hidden=true;}return true;};
   h=setup({doc,[kind]:destroy});try{
    await h.experience.ready;if(direction==='shared')assert.equal(h.experience.useLocalMode().ok,true);
    if(kind==='invalidatePreparedBackup')migration.preview.hidden=false;enabled=true;
    const installs=h.hooks.installs,removes=h.hooks.removes;
    const outcome=direction==='shared'?await h.experience.enterSharedMode():h.experience.useLocalMode();
    assert.equal(outcome.ok,false);assert.equal(outcome.code,'destroyed');assert.equal(h.experience.getView().destroyed,true);
    assert.equal(h.hooks.installs,installs);assert.equal(h.hooks.removes,removes);
    assert.equal(h.experience.getView().mode,direction==='shared'?'local':'shared');
    if(direction==='shared')assert.equal(h.hooks.policy,null);else assert.equal(h.hooks.policy.canEdit,false);
   }finally{h.close();}
  }
 });
 await test('foreign lease refusal never claims local or removes the replacement policy',async()=>{
  const h=setup();try{await h.experience.ready;await h.verify();h.hooks.installSharedPolicy({fixtureIds:[]});const before=h.hooks.installs;const result=h.experience.useLocalMode();assert.equal(result.ok,false);assert.equal(result.code,'policy-replaced');assert.equal(h.experience.getView().mode,'shared');assert.equal((await h.experience.enterSharedMode()).ok,false);assert.equal(h.hooks.installs,before);assert.ok(h.hooks.policy);assert.equal(h.session.signOutCalls,0);}finally{h.close();}
 });
 await test('destroy keeps shared readonly, invalidates late loading and removes only its DOM listeners',async()=>{
  const gate=deferred(),h=setup({loader:()=>gate.promise});assert.equal(h.doc.listenerCount,3);h.close();assert.equal(h.doc.listenerCount,0);assert.equal(h.hooks.removes,0);assert.equal(h.hooks.policy.canEdit,false);gate.resolve({session:h.session,provider:h.provider});await h.experience.ready;assert.equal(h.bridges.length,0);assert.equal(h.experience.useLocalMode().ok,false);assert.equal(h.session.signOutCalls,0);
 });
 await test('listener errors are isolated and a late settlement after destroy cannot repaint any panel',async()=>{
  const h=setup(),hold=deferred();let saving,stop;
  try{await h.experience.ready;await h.verify();const facade=[...h.cores][0];stop=facade.subscribe(()=>{throw Error('Synthetic observer failure');});
   assert.equal(h.hooks.edit([3,1]).ok,true);h.provider.hold=hold;saving=h.panel().callbacks.onSave(h.payload());await tick();
   const panel=h.panel();h.close();const count=panel.renders;assert.equal(panel.destroyed,true);stop();hold.resolve();await saving;
   assert.equal(panel.renders,count);assert.equal(panel.model,null);assert.equal(h.hooks.policy.canEdit,false);assert.equal(h.provider.calls.length,1);
  }finally{stop?.();hold.resolve();await saving?.catch(()=>{});h.close();}
 });
 await test('one mounted experience owns the app and public getView exposes no identity or buckets',async()=>{
  const h=setup();try{await h.experience.ready;assert.throws(()=>mountSharedPicksExperience(new Element(),{app:h.app,loadService:()=>({}),roomId:'qa-shared',fixtureIds:ids}),/already-mounted/);await h.verify();h.hooks.edit([1,2]);assert.deepEqual(Object.keys(h.experience.getView()),['mode','phase','epoch','reason','hasIntegration','destroyed']);}finally{h.close();}
 });
 console.log(`${count}/${count} bootstrap contracts passed. Real bridge/core/store; synthetic DOM/session/provider; no SDK/browser.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
