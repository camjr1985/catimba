'use strict';
const assert=require('node:assert/strict');
const copy=value=>JSON.parse(JSON.stringify(value)),tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const ids=Array.from({length:20},(_,i)=>`brasileirao:2026:cbf:${901001+i}`),A={uid:'qa-carlinhos',participantId:'carlinhos'},B={uid:'qa-tiba',participantId:'tiba'},roster=[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}];
const fixtures=ids.map((id,i)=>({id,competition:'brasileirao',season:'2026',round:i<10?'38':'37',home:`QA Home ${i}`,away:`QA Away ${i}`}));
let action=0,mutation=0,cases=0;
function sessionFake(gate){
 const active=new Set(),all=[];const s={state:'signed-out',identity:null,prepared:false,popupCalls:0,signoutCalls:0,popupGesture:[],inGesture:false,onlyPopupResult:false,signoutGate:null};
 s.prepareSignIn=()=>Promise.resolve(gate?.promise).then(()=>{s.prepared=true;});s.getSignInStatus=()=>({status:s.prepared?'ready':'unprepared',canSignIn:s.prepared});
 s.status=value=>{s.state=value;for(const listener of [...active])listener.status({status:value});};
 s.verify=value=>{s.identity=copy(value);s.state='ready';for(const listener of [...active]){listener.status({status:'ready'});listener.next(copy(value));}};
 s.subscribeIdentity=(next,error,status)=>{const listener={next,error,status};active.add(listener);all.push(listener);status({status:s.state});if(s.state==='ready')next(copy(s.identity));if(s.state==='signed-out')next(null);return()=>active.delete(listener);};
 s.signIn=()=>{assert.equal(s.prepared,true);s.popupCalls++;s.popupGesture.push(s.inGesture);if(s.onlyPopupResult)return Promise.resolve(A);s.status('checking');return Promise.resolve().then(()=>{s.verify(A);return copy(A);});};
 s.signOut=()=>{s.signoutCalls++;if(s.signoutGate)return s.signoutGate.promise;s.identity=null;s.status('signed-out');for(const listener of [...active])listener.next(null);return Promise.resolve();};
 s.all=all;s.active=active;return s;
}
function hooksFake(){
 let round='38',revision=1,lease=null,callbacks=null,policy=null;const listeners=new Set();
 const h={updates:[],removeCalls:0,installs:0,onUpdate:null,override:null,extra:[]};
 h.getSelection=()=>h.override?copy(h.override):{revision,competition:'brasileirao',season:'2026',round,matchIds:fixtures.filter(row=>row.round===round).map(row=>row.id),fixtures:copy(fixtures.filter(row=>row.round===round))};
 h.getCanonicalFixtures=()=>copy([...fixtures,...h.extra]);h.subscribeSelection=next=>{listeners.add(next);next(h.getSelection());return()=>listeners.delete(next);};
 h.choose=value=>{round=String(value);revision++;for(const next of [...listeners])next(h.getSelection());};
 h.installSharedPolicy=options=>{h.installs++;lease={};callbacks=options;policy={status:'checking',canEdit:false,ownDrafts:[],confirmedPredictions:{}};return lease;};
 h.updateSharedPolicy=(token,value)=>{if(token!==lease||h.refuseLease)return false;policy=copy(value);h.updates.push(copy(value));h.onUpdate?.(value);return true;};h.removeSharedPolicy=()=>{h.removeCalls++;};
 h.edit=(id,value,person='carlinhos',context=policy?.contextId)=>callbacks.onDraft({participantId:person,matchId:id,score:value,contextId:context,selection:h.getSelection()});
 h.canEdit=(id,person='carlinhos')=>callbacks.canEdit({participantId:person,matchId:id,contextId:policy.contextId,selection:h.getSelection()});
 Object.defineProperty(h,'policy',{get:()=>copy(policy)});return h;
}
function providerFake(session){
 const records=new Map(),receipts=new Map(),listeners=new Set();let sequence=0;
 const p={maxPatches:4,calls:[],hold:null,loseAt:0};
 const snapshot=roomId=>({version:1,roomId,sequence:++sequence,participants:copy(roster),records:copy([...records.values()]),serverConfirmed:true});
 p.load=async({roomId})=>snapshot(roomId);p.subscribe=({roomId},next)=>{const item={roomId,next};listeners.add(item);return()=>listeners.delete(item);};
 p.broadcast=()=>{for(const listener of [...listeners])listener.next(snapshot(listener.roomId));};
 p.remote=(person,id,score)=>{const key=`${person}/${id}`;records.set(key,{participantId:person,matchId:id,revision:(records.get(key)?.revision||0)+1,score:copy(score)});p.broadcast();};
 p.commit=async request=>{const sender=copy(session.identity);p.calls.push(copy(request));const envelope={serverConfirmed:true,roomId:request.roomId,participantId:request.participantId,mutationId:request.mutationId};if(!sender||request.participantId!==sender.participantId)return{ok:false,...envelope,code:'forbidden'};const key=JSON.stringify([sender.uid,request.roomId,request.mutationId]);if(receipts.has(key))return copy(receipts.get(key));if(request.patches.length>4)return{ok:false,...envelope,code:'invalid'};if(request.patches.some(row=>(records.get(`${sender.participantId}/${row.matchId}`)?.revision||0)!==row.expectedRevision))return{ok:false,...envelope,code:'conflict',snapshot:snapshot(request.roomId)};const next=request.patches.map(row=>({participantId:sender.participantId,matchId:row.matchId,revision:row.expectedRevision+1,score:copy(row.score)}));for(const row of next)records.set(`${row.participantId}/${row.matchId}`,row);const result={ok:true,...envelope,records:next};receipts.set(key,copy(result));p.broadcast();if(p.hold){const hold=p.hold;p.hold=null;await hold.promise;}if(p.loseAt===p.calls.length)throw Error('ACK lost');return result;};p.records=records;return p;
}
function storageFake(){const values=new Map([['catimba:v2','LEGACY_KEEP']]);return{values,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};}
(async()=>{
 const {createSharedPicksIntegration}=await import('./shared-picks-integration.js'),{createSharedPicksClient}=await import('../core/shared-picks-core.js'),{createSharedPicksDraftStore}=await import('./shared-picks-draft-store.js');
 function setup(options={}){
  const session=options.session||sessionFake(options.prepare),hooks=options.hooks||hooksFake(),provider=options.provider||providerFake(session),storage=options.storage||storageFake(),panels=[];let clients=0,bridge;
  const mountPanel=(container,callbacks)=>{const panel={callbacks,model:null,destroyed:false,render(value){this.model=copy(value);options.onPanelRender?.(value,bridge,this);},destroy(){this.destroyed=true;this.model=null;}};panels.push(panel);return panel;};
  bridge=createSharedPicksIntegration({appHooks:hooks,session,provider,fixtureIds:ids,roomId:'qa-shared',draftStore:createSharedPicksDraftStore({storage}),container:{},mountPanel,createClient:args=>{clients++;const core=createSharedPicksClient({...args,makeMutationId:()=>`qa_bridge_mutation_${++mutation}`,timeoutMs:1000});const set=core.setIdentity;core.setIdentity=value=>{if(value===null){assert.equal(hooks.policy.canEdit,false);assert.deepEqual(hooks.policy.ownDrafts,[]);}return set(value);};return core;},describeMatch:id=>fixtures.find(row=>row.id===id)?.home||id});
  const panel=()=>panels.at(-1),payload=()=>{const value=bridge.getView(),sync=value.presentation.model.sync;return{actionId:`qa_action_${++action}`,identityId:value.auth.identity?.participantId||'',sessionId:value.auth.sessionId,roundId:value.selection.id,draftRevision:sync?.draftRevision||'',pendingRequestId:sync?.requestId||''};};
  return{bridge,session,hooks,provider,storage,panels,panel,payload,get clients(){return clients;},async verify(person=A){session.verify(person);await tick();},fill(){for(const id of ids.slice(0,10))assert.equal(hooks.edit(id,[0,1]).ok,true);},close(){bridge.destroy();}};
 }
 async function test(name,run){await run();cases++;console.log('PASS '+name);}
 await test('readonly policy is installed synchronously; preparation publishes the Google callback without auto popup',async()=>{
  const gate=deferred(),h=setup({prepare:gate});try{assert.equal(h.hooks.installs,1);assert.equal(h.hooks.policy.canEdit,false);assert.equal(h.panel().callbacks.onSignIn,undefined);assert.equal(h.session.popupCalls,0);gate.resolve();await h.bridge.ready;assert.equal(typeof h.panel().callbacks.onSignIn,'function');assert.equal(h.session.popupCalls,0);}finally{h.close();}
 });
 await test('Google popup is called directly in the gesture stack and only a fresh observer next grants identity',async()=>{
  const h=setup();try{await h.bridge.ready;h.session.inGesture=true;const signed=h.panel().callbacks.onSignIn({actionId:'signin-1'});assert.equal(h.session.popupCalls,1);assert.deepEqual(h.session.popupGesture,[true]);h.session.inGesture=false;await signed;await tick();assert.equal(h.bridge.getView().auth.identity.participantId,'carlinhos');assert.equal(h.hooks.canEdit(ids[0]),true);}finally{h.close();}
 });
 await test('prepare/ready and a popup returned identity without observer proof do not grant rights',async()=>{
  const h=setup();try{await h.bridge.ready;h.session.status('ready');assert.equal(h.hooks.policy.canEdit,false);h.session.onlyPopupResult=true;await h.panel().callbacks.onSignIn({actionId:'signin-only-result'});await tick();assert.equal(h.bridge.getView().auth.identity,null);assert.equal(h.hooks.policy.canEdit,false);}finally{h.close();}
 });
 await test('own drafts are synchronous and ten selected fixtures save as 4+4+2 with confirmed source separate',async()=>{
  const h=setup();try{await h.bridge.ready;await h.verify();h.fill();assert.equal(h.hooks.policy.ownDrafts.length,10);assert.deepEqual(h.hooks.policy.confirmedPredictions,{});assert.equal(h.hooks.edit(ids[0],[2,1],'tiba').ok,false);assert.equal(h.provider.calls.length,0);await h.panel().callbacks.onSave(h.payload());assert.deepEqual(h.provider.calls.map(row=>row.patches.length),[4,4,2]);assert.equal(h.bridge.getView().presentation.model.sync.phase,'confirmed');assert.equal(h.hooks.policy.ownDrafts.length,0);assert.deepEqual(h.hooks.policy.confirmedPredictions[ids[0]].carlinhos,[0,1]);assert.equal(h.clients,1);assert.equal(h.storage.values.get('catimba:v2'),'LEGACY_KEEP');}finally{h.close();}
 });
 await test('a lost final ACK retries the exact final two without a callback granting success',async()=>{
  const h=setup();try{await h.bridge.ready;await h.verify();h.fill();h.provider.loseAt=3;await h.panel().callbacks.onSave(h.payload());const original=copy(h.provider.calls[2]);assert.equal(h.bridge.getView().presentation.model.sync.phase,'retry-pending');assert.equal(h.bridge.getView().operation.confirmedCount,8);h.provider.loseAt=0;await h.panel().callbacks.onRetry(h.payload());assert.deepEqual(h.provider.calls[3],original);assert.equal(h.provider.calls.length,4);assert.equal(h.bridge.getView().presentation.model.sync.phase,'confirmed');}finally{h.close();}
 });
 await test('checking masks policy, getView and panel synchronously while a late save ACK cannot continue',async()=>{
  const h=setup();try{await h.bridge.ready;await h.verify();h.fill();const hold=deferred();h.provider.hold=hold;const saved=h.panel().callbacks.onSave(h.payload());await tick();let captured;h.hooks.onUpdate=value=>{if(value.status==='checking'&&!captured)captured=h.bridge.getView();};h.session.status('checking');assert.equal(h.hooks.policy.canEdit,false);assert.deepEqual(h.hooks.policy.ownDrafts,[]);assert.deepEqual(captured.core.drafts,[]);assert.deepEqual(captured.presentation.ownDrafts,[]);assert.equal(captured.presentation.model.sync,null);assert.equal(h.panel().model.sync,null);hold.resolve();await saved;assert.equal(h.provider.calls.length,1);assert.equal(h.bridge.getView().auth.identity,null);}finally{h.close();}
 });
 await test('logout retires pending lookups before await, preserves raw drafts and never removes policy',async()=>{
  const h=setup();try{await h.bridge.ready;await h.verify();h.fill();const before=[...h.storage.values],old=h.session.all.at(-1),gate=h.session.signoutGate=deferred();const signedOut=h.panel().callbacks.onSignOut(h.payload());assert.equal(h.hooks.policy.canEdit,false);assert.equal(h.bridge.getView().auth.state,'checking');old.status({status:'ready'});old.next(A);assert.equal(h.bridge.getView().auth.identity,null);gate.reject(Error('logout failed'));await assert.rejects(signedOut);assert.equal(h.bridge.getView().auth.state,'error');assert.equal(h.hooks.removeCalls,0);assert.deepEqual([...h.storage.values],before);}finally{h.close();}
 });
 await test('Auth error and informational ready cannot revive an errored lookup',async()=>{
  const h=setup();try{await h.bridge.ready;await h.verify();const observer=h.session.all.at(-1);h.session.status('checking');observer.status({status:'error'});observer.status({status:'ready'});observer.next(A);assert.equal(h.bridge.getView().auth.identity,null);observer.status({status:'checking'});observer.next(A);await tick();assert.equal(h.bridge.getView().auth.identity.uid,A.uid);}finally{h.close();}
 });
 await test('unknown fixture or round is readonly and cannot expand the fixed catalog',async()=>{
  const h=setup();try{await h.bridge.ready;await h.verify();h.hooks.override={revision:99,competition:'brasileirao',season:'2026',round:'99',matchIds:['brasileirao:2026:cbf:999999']};h.hooks.choose('99');assert.equal(h.bridge.getView().selection.provisioned,false);assert.equal(h.hooks.policy.canEdit,false);assert.equal(h.hooks.edit('brasileirao:2026:cbf:999999',[1,1]).ok,false);await assert.rejects(h.panel().callbacks.onSave(h.payload()));assert.equal(h.provider.calls.length,0);assert.equal(h.clients,1);}finally{h.close();}
 });
 await test('selection A-to-B-to-A has fresh tokens and invalidates a retained callback and score handler',async()=>{
  const h=setup();try{await h.bridge.ready;await h.verify();h.fill();const oldToken=h.bridge.getView().selection.token,oldContext=h.hooks.policy.contextId,oldSave=h.panel().callbacks.onSave,oldPayload=h.payload();h.hooks.choose('37');h.hooks.choose('38');assert.notEqual(h.bridge.getView().selection.token,oldToken);await assert.rejects(oldSave(oldPayload),/stale-context/);assert.equal(h.hooks.edit(ids[0],[9,9],'carlinhos',oldContext).ok,false);assert.equal(h.provider.calls.length,0);assert.equal(h.clients,1);}finally{h.close();}
 });
 await test('scope change during the actionId render is rechecked before core save',async()=>{
  const h=setup();try{await h.bridge.ready;await h.verify();h.fill();let updates=0;h.hooks.onUpdate=value=>{if(value.status==='verified'&&++updates===2)h.hooks.choose('37');};const save=h.panel().callbacks.onSave,payload=h.payload();await assert.rejects(save(payload),/stale-context/);assert.equal(h.provider.calls.length,0);}finally{h.close();}
 });
 await test('setDraft rechecks an Auth barrier from a synchronous core observer before returning ok',async()=>{
  const h=setup();try{await h.bridge.ready;await h.verify();let fired=false;h.hooks.onUpdate=value=>{if(value.status==='verified'&&value.ownDrafts.length&&!fired){fired=true;h.session.status('checking');}};const value=h.hooks.edit(ids[0],[0,2]);assert.equal(value.ok,false);assert.equal(value.code,'stale-context');assert.deepEqual(h.bridge.getView().core.drafts,[]);await h.verify();assert.deepEqual(h.hooks.policy.ownDrafts[0].score,[0,2]);}finally{h.close();}
 });
 await test('reentrant verified A-to-B derives fresh getView and never paints A after revocation',async()=>{
  let revoked=false;const painted=[];const h=setup({onPanelRender:model=>{if(revoked)painted.push(copy(model));}});try{await h.bridge.ready;await h.verify();h.fill();let once=false,captured;h.hooks.onUpdate=value=>{if(value.status==='verified'&&value.participantId==='carlinhos'&&!once){once=true;revoked=true;h.session.verify(B);captured=h.bridge.getView();}};h.hooks.edit(ids[0],[3,2]);await tick();assert.equal(captured.auth.identity.participantId,'tiba');assert.equal(captured.presentation.model.account.identityId,'tiba');assert.deepEqual(captured.presentation.ownDrafts,[]);assert.deepEqual(captured.core.drafts,[]);assert.ok(painted.length);assert.equal(painted.some(model=>model.account?.identityId==='carlinhos'||model.sync?.identityId==='carlinhos'),false);assert.equal(h.bridge.getView().presentation.model.account.identityId,'tiba');}finally{h.close();}
 });
 await test('zero and partial are kept as drafts; partial does not send and explicit conflict choices never auto-save',async()=>{
  const h=setup();try{await h.bridge.ready;await h.verify();h.hooks.edit(ids[0],[0,null]);await h.panel().callbacks.onSave(h.payload());assert.equal(h.provider.calls.length,0);h.hooks.edit(ids[0],[0,0]);h.provider.remote('carlinhos',ids[0],[2,1]);const sync=h.bridge.getView().presentation.model.sync,conflict=sync.conflicts[0];assert.ok(conflict);const payload={...h.payload(),conflictId:conflict.id,matchId:conflict.matchId,serverRevision:String(conflict.serverRevision),choice:'keep-local'};await h.panel().callbacks.onResolveConflict(payload);assert.equal(h.provider.calls.length,0);await h.panel().callbacks.onSave(h.payload());assert.deepEqual(h.provider.calls[0].patches[0].score,[0,0]);}finally{h.close();}
 });
 await test('reload recovers only the original pending envelope without claiming old whole-round progress',async()=>{
  const h=setup();let other;try{await h.bridge.ready;await h.verify();h.fill();h.provider.loseAt=3;await h.panel().callbacks.onSave(h.payload());const pending=copy(h.provider.calls[2]);h.close();h.provider.loseAt=0;other=setup({session:h.session,provider:h.provider,storage:h.storage});await other.bridge.ready;await tick();assert.equal(other.bridge.getView().presentation.canRecoverPending,true);await other.panel().callbacks.onRetry(other.payload());assert.deepEqual(h.provider.calls[3],pending);assert.equal(other.bridge.getView().presentation.model.sync.phase,'recovered');assert.equal(other.bridge.getView().presentation.model.sync.progress,null);}finally{h.close();other?.close();}
 });
 await test('destroy leaves a readonly policy and ignores late observer identities',async()=>{
  const h=setup();await h.bridge.ready;await h.verify();h.fill();const observer=h.session.all.at(-1),before=[...h.storage.values];h.close();observer.next(A);assert.equal(h.hooks.policy.canEdit,false);assert.equal(h.hooks.removeCalls,0);assert.deepEqual([...h.storage.values],before);assert.equal(h.bridge.getView().auth.identity,null);
 });
 await test('a refused policy lease blocks sign-in and sign-out before any SDK session operation',async()=>{
  const h=setup();try{await h.bridge.ready;h.hooks.refuseLease=true;await assert.rejects(h.panel().callbacks.onSignIn({actionId:'no-lease-login'}),/policy-replaced/);assert.equal(h.session.popupCalls,0);}finally{h.close();}
  const out=setup();try{await out.bridge.ready;await out.verify();out.hooks.refuseLease=true;await assert.rejects(out.panel().callbacks.onSignOut(out.payload()),/policy-replaced/);assert.equal(out.session.signoutCalls,0);assert.deepEqual(out.session.identity,A);}finally{out.close();}
 });
 console.log(`Integration QA: ${cases}/${cases}, real core/controller/presenter and fake session/provider/hooks/panel; no SDK/network/browser.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
