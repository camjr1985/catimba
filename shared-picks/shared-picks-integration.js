import {createSharedPicksClient} from './shared-picks-core.js?v=20261202-palpites-1';
import {createRoundSaveController} from './shared-picks-save-round.js?v=20261202-palpites-1';
import {presentSharedPicks} from './shared-picks-presenter.js?v=20261202-palpites-1';
import {mountSharedPicksPanel} from './shared-picks-ui.js?v=20261202-palpites-1';

const copy=value=>JSON.parse(JSON.stringify(value));
const canonical=id=>typeof id==='string'&&/^brasileirao:2026:(?:cbf|espn):\d{1,25}$/.test(id);
const score=value=>Array.isArray(value)&&value.length===2&&value.every(n=>n===null||Number.isInteger(n)&&n>=0&&n<=99);
const validIdentity=value=>value&&typeof value.uid==='string'&&value.uid.length>0&&value.uid.length<=128&&value.uid.trim()===value.uid&&!/[\u0000-\u001f\u007f]/.test(value.uid)&&['carlinhos','tiba'].includes(value.participantId);
const failure=code=>Object.assign(new Error(code),{code});
const authDiagnosticCodes=new Set(['auth/popup-blocked','auth/popup-closed-by-user','auth/cancelled-popup-request','auth/network-request-failed','auth/unauthorized-domain','auth/operation-not-allowed','auth/invalid-api-key','auth/app-not-authorized','auth/invalid-credential','auth/user-disabled','auth/web-storage-unsupported','auth/internal-error','auth/too-many-requests','auth/operation-not-supported-in-this-environment','permission-denied','unauthenticated','unavailable','deadline-exceeded','failed-precondition','resource-exhausted','internal','cancelled','firestore/permission-denied','firestore/unauthenticated','firestore/unavailable','forbidden','auth-required','auth-observer-failed','invalid-unsubscribe','session-changed','provider-timeout','unconfirmed-identity','auth-not-prepared','invalid-auth-observer']);
const authDiagnosticNames=new Set(['Error','TypeError','FirebaseError','FirebaseSharedPicksError']);
const authDiagnosticContexts=new Set(['signin','identity-observer','signout']);
function warnAuthFailure(context,error){
 try{
  if(!authDiagnosticContexts.has(context))return;
  let code='unknown',name='Error';
  try{const value=error?.code;if(typeof value==='string'&&authDiagnosticCodes.has(value))code=value;}catch{}
  try{const value=error?.name;if(typeof value==='string'&&authDiagnosticNames.has(value))name=value;}catch{}
  console.warn('[Catimba acesso]',context,code,name);
 }catch{}
}
let bridgeSerial=0;

/** SDK-free session/core/controller/presenter bridge. The appHooks must be from the existing app instance. */
export function createSharedPicksIntegration({appHooks,session,provider,fixtureIds,roomId,draftStore,draftStorage,createDraftStore,container,describeMatch,describePendingRound,createClient=createSharedPicksClient,createController=createRoundSaveController,present=presentSharedPicks,mountPanel=mountSharedPicksPanel}={}){
 if(!appHooks||['getSelection','getCanonicalFixtures','subscribeSelection','installSharedPolicy','updateSharedPolicy','removeSharedPolicy'].some(name=>typeof appHooks[name]!=='function')||!session||['prepareSignIn','getSignInStatus','subscribeIdentity','signIn','signOut'].some(name=>typeof session[name]!=='function')||!provider||!Array.isArray(fixtureIds)||!fixtureIds.length||new Set(fixtureIds).size!==fixtureIds.length||fixtureIds.some(id=>!canonical(id))||typeof roomId!=='string'||!/^[a-z][a-z0-9-]{0,79}$/.test(roomId)||[createClient,createController,present,mountPanel].some(fn=>typeof fn!=='function'))throw new TypeError('Prepared session, existing app hooks and the fixed provisioned room catalog are required.');
 const instance=++bridgeSerial,provisioned=new Set(fixtureIds),seenActions=new Set();
 let destroyed=false,leaveAttempted=false,leaseActive=true,client=null,controller=null,panel=null,panelKey='',panelEpoch=0,authEpoch=0,contextEpoch=0,observerEpoch=0,observerStop=null,prepareTask=null,signInReady=false,popup=null,signout=null,actionId='',rendering=false,renderAgain=false;
 let selectionFingerprint='',selection=null,auth={state:'checking',identity:null,serverVerified:false,sessionId:`shared-auth-${instance}-0`},presentation=null;
 const stops=[];
 const contextId=()=>`shared-context-${instance}-${contextEpoch}`;
 function advance(){contextEpoch++;actionId='';seenActions.clear();if(selection)selection.token=contextId();controller?.cancel();}
 function normalizedSelection(raw){
  raw=raw&&typeof raw==='object'?raw:{};const competition=typeof raw.competition==='string'?raw.competition:'',season=String(raw.season??''),round=String(raw.round??''),matchIds=Array.isArray(raw.matchIds)?raw.matchIds.filter(id=>typeof id==='string'):[];
  let fixtures=[];try{fixtures=appHooks.getCanonicalFixtures({competition,season});}catch{}
  const rows=Array.isArray(fixtures)?fixtures.filter(row=>row&&!row.archived&&row.competition===competition&&String(row.season)===season&&String(row.round)===round):[];
  const known=new Set(rows.map(row=>row.id)),valid=competition==='brasileirao'&&season==='2026'&&Boolean(round)&&matchIds.length>0&&raw.matchIds?.length===matchIds.length&&new Set(matchIds).size===matchIds.length&&rows.length===known.size&&known.size===matchIds.length&&matchIds.every(id=>canonical(id)&&known.has(id)&&provisioned.has(id));
  return{token:contextId(),roomId,id:`${competition}:${season}:${round}`,competition,season,round,matchIds,revision:raw.revision??null,provisioned:valid,label:typeof raw.label==='string'?raw.label:`${round}ª rodada`,competitionLabel:typeof raw.competitionLabel==='string'?raw.competitionLabel:competition==='brasileirao'?'Brasileirão 2026':competition};
 }
 function readSelection(){let raw;try{raw=appHooks.getSelection();}catch{}return normalizedSelection(raw);}
 function fingerprint(value){return JSON.stringify([value.revision,value.competition,value.season,value.round,value.matchIds,value.provisioned]);}
 function refreshSelection(raw){if(destroyed)return;const next=raw===undefined?readSelection():normalizedSelection(raw),nextFingerprint=fingerprint(next);if(nextFingerprint===selectionFingerprint)return;selectionFingerprint=nextFingerprint;selection=next;advance();render();}
 function scope(){return{token:contextId(),roomId,uid:auth.identity?.uid||'',participantId:auth.identity?.participantId||'',competition:selection?.competition||'',season:selection?.season||'',round:selection?.round||'',matchIds:[...(selection?.matchIds||[])]};}
 function verified(){const core=client?.getView();return Boolean(!destroyed&&leaseActive&&auth.state==='verified'&&auth.serverVerified&&auth.identity&&core?.roomId===roomId&&core.identity?.uid===auth.identity.uid&&core.identity.participantId===auth.identity.participantId);}
 function editable(payload){
  if(!verified()||!selection?.provisioned||payload?.contextId!==contextId()||payload.participantId!==auth.identity.participantId||!selection.matchIds.includes(payload.matchId)||!provisioned.has(payload.matchId))return false;
  const fresh=readSelection();return fingerprint(fresh)===selectionFingerprint&&payload.selection?.revision===selection.revision&&payload.selection?.competition===selection.competition&&String(payload.selection?.season)===selection.season&&String(payload.selection?.round)===selection.round&&Array.isArray(payload.selection?.matchIds)&&payload.selection.matchIds.length===selection.matchIds.length&&payload.selection.matchIds.every((id,index)=>id===selection.matchIds[index]);
 }
 function onDraft(payload){
  if(destroyed)return{ok:false,code:'destroyed'};refreshSelection();render();
  if(!editable(payload)||!score(payload?.score))return{ok:false,code:'readonly'};
  const token=contextId(),uid=auth.identity.uid,result=client.setDraft(payload.matchId,[...payload.score]);
  if(token!==contextId()||auth.identity?.uid!==uid||!editable(payload))return{ok:false,code:'stale-context'};
  return result;
 }
 // Install the readonly authoring policy before creating a client, subscribing or awaiting anything.
 const lease=appHooks.installSharedPolicy({fixtureIds:[...fixtureIds],canEdit:editable,onDraft});
 appHooks.updateSharedPolicy(lease,{contextId:contextId(),status:'checking',participantId:'',canEdit:false,hasServerSnapshot:false,confirmedPredictions:{},ownDrafts:[]});
 if(draftStore===undefined&&typeof createDraftStore==='function')draftStore=createDraftStore({storage:draftStorage});
 client=createClient({provider,fixtureIds:[...fixtureIds],draftStore});
 selection=readSelection();selectionFingerprint=fingerprint(selection);advance();
 controller=createController({client,getScope:scope});

 function dropObserver(){observerEpoch++;const stop=observerStop;observerStop=null;try{stop?.();}catch{}}
 function readonlyCore(){if(!client)return;const view=client.getView();if(view.roomId!==roomId||view.identity!==null){let task;try{task=view.roomId===roomId?client.setIdentity(null):client.open({roomId,identity:null});}catch{return;}Promise.resolve(task).catch(()=>{});}}
 function barrier(state,terminal=false){
  auth={state,identity:null,serverVerified:false,sessionId:`shared-auth-${instance}-${++authEpoch}`};contextEpoch++;actionId='';seenActions.clear();if(selection)selection.token=contextId();
  // This direct mask must also run during a reentrant render, before any core Promise.
  if(leaseActive&&appHooks.updateSharedPolicy(lease,{contextId:contextId(),status:state,participantId:'',canEdit:false,hasServerSnapshot:false,confirmedPredictions:{},ownDrafts:[]})!==true){leaseActive=false;dropObserver();}
  panel?.render({account:{state,identityId:'',sessionId:'',serverVerified:false},round:{id:selection?.id||'',competitionId:selection?.competition||'',season:selection?.season||''},sync:null});
  controller?.cancel();render();
  // The policy/private presentation barrier is already synchronous before the core Promise.
  if(!terminal)readonlyCore();
 }
 function loseLease(){leaseActive=false;dropObserver();auth={state:'error',identity:null,serverVerified:false,sessionId:`shared-auth-${instance}-${++authEpoch}`};advance();readonlyCore();renderAgain=true;}
 function safeCore(){const view=client.getView();if(verified())return view;return{...view,identity:null,drafts:[],pending:null,lastSaved:null,predictions:view.identity===null?view.predictions:{},records:view.identity===null?view.records:[],saveStatus:'readonly'};}
 function getView(){const allowed=verified(),core=safeCore(),operation=allowed?controller.getView():{},visible=present({auth:allowed?auth:{...auth,identity:null,serverVerified:false,state:auth.state==='verified'?'checking':auth.state},selection,core,operation,actionId,describeMatch,describePendingRound});return{auth:copy(auth),selection:copy(selection),core:copy(core),operation,presentation:copy(visible),signInReady,destroyed};}
 function callbackContext(expected,panelId){return !destroyed&&leaseActive&&expected===contextId()&&panelId===panelEpoch;}
 function actionGuard(kind,payload,expected,panelId){
  if(!callbackContext(expected,panelId))throw failure('stale-context');refreshSelection();render();
  if(!callbackContext(expected,panelId)||!verified()||!selection.provisioned)throw failure('readonly');
  const sync=presentation?.model?.sync;
  if(!payload||typeof payload.actionId!=='string'||!payload.actionId||payload.actionId.length>200||payload.identityId!==auth.identity.participantId||payload.sessionId!==auth.sessionId||payload.roundId!==selection.id||payload.draftRevision!==sync?.draftRevision||String(payload.pendingRequestId||'')!==String(sync?.requestId||''))throw failure('stale-action');
  const key=JSON.stringify([expected,kind,payload.actionId]);if(seenActions.has(key))throw failure('duplicate-action');
  if(kind==='save'&&!presentation.canSave||kind==='retry'&&!presentation.canRetry&&!presentation.canRecoverPending)throw failure('action-unavailable');
  if(kind==='resolve'){
   const conflict=sync.conflicts.find(row=>row.id===payload.conflictId&&row.matchId===payload.matchId&&String(row.serverRevision)===String(payload.serverRevision));
   if(!conflict||!['keep-local','use-remote'].includes(payload.choice)||client.getView().pending)throw failure('stale-conflict');
  }
  seenActions.add(key);actionId=payload.actionId;render();return expected;
 }
 function request(kind,payload,expected,panelId){
  try{
   actionGuard(kind,payload,expected,panelId);
   // Publishing the actionId can invoke synchronous observers. Never use a new context.
   if(!callbackContext(expected,panelId)||!verified()||payload.draftRevision!==presentation?.model?.sync?.draftRevision)throw failure('stale-context');
   if(kind==='resolve'&&!presentation.model.sync.conflicts.some(row=>row.id===payload.conflictId&&row.matchId===payload.matchId&&String(row.serverRevision)===String(payload.serverRevision)))throw failure('stale-conflict');
   let result;if(kind==='save')result=controller.saveVisibleRound();else if(kind==='retry')result=presentation.canRetry?controller.retry():controller.recoverPending();else result=client.resolveConflict(payload.matchId,payload.choice);
   return Promise.resolve(result).then(value=>{if(!destroyed&&expected===contextId())render();return value;},error=>{if(!destroyed&&expected===contextId())render();throw error;});
  }catch(error){return Promise.reject(error);}
 }
 function onSignIn(payload,expected,panelId){
  let readiness;try{readiness=session.getSignInStatus();}catch{}
  if(!callbackContext(expected,panelId)||!signInReady||readiness?.status!=='ready'||readiness.canSignIn!==true) return Promise.reject(failure('auth-not-prepared'));
  if(popup||signout)return Promise.reject(failure('auth-busy'));
  const attempt={};popup=attempt;dropObserver();barrier('authorizing');
  if(destroyed){popup=null;return Promise.reject(failure('destroyed'));}
  if(!leaseActive||popup!==attempt){popup=null;barrier('error');return Promise.reject(failure('policy-replaced'));}
  let result;try{result=session.signIn();}catch(error){warnAuthFailure('signin',error);popup=null;barrier('error');return Promise.reject(error);}
  // The popup call above ran directly in the click stack. Its return value never grants a role.
  return Promise.resolve(result).then(value=>{if(!destroyed&&popup===attempt){popup=null;watchIdentity();}return value;},error=>{if(!destroyed&&popup===attempt){warnAuthFailure('signin',error);popup=null;barrier('error');}throw error;});
 }
 function onSignOut(payload,expected,panelId){
  if(!callbackContext(expected,panelId))return Promise.reject(failure('stale-context'));
  if(signout)return Promise.reject(failure('auth-busy'));
  const attempt={};signout=attempt;popup=null;dropObserver();barrier('checking');
  if(destroyed){signout=null;return Promise.reject(failure('destroyed'));}
  if(!leaseActive||signout!==attempt){signout=null;barrier('error');return Promise.reject(failure('policy-replaced'));}
  let result;try{result=session.signOut();}catch(error){warnAuthFailure('signout',error);signout=null;barrier('error');return Promise.reject(error);}
  return Promise.resolve(result).then(value=>{if(!destroyed&&signout===attempt){signout=null;watchIdentity();}return value;},error=>{if(!destroyed&&signout===attempt){warnAuthFailure('signout',error);signout=null;barrier('error');}throw error;});
 }
 function mountCurrentPanel(){
  const key=JSON.stringify([contextId(),signInReady]);if(panel&&key===panelKey)return;panel?.destroy();panelKey=key;const expected=contextId(),panelId=++panelEpoch;
  const mounted=mountPanel(container,{...(signInReady?{onSignIn:payload=>onSignIn(payload,expected,panelId)}:{}),onSignOut:payload=>onSignOut(payload,expected,panelId),onSave:payload=>request('save',payload,expected,panelId),onRetry:payload=>request('retry',payload,expected,panelId),onResolveConflict:payload=>request('resolve',payload,expected,panelId),describeMatch});
  if(destroyed||expected!==contextId()||panelId!==panelEpoch){mounted.destroy();return;}panel=mounted;
 }
 function render(){
  if(destroyed||!client||!controller||!selection)return;if(rendering){renderAgain=true;return;}rendering=true;
  try{do{renderAgain=false;const renderedContext=contextId(),renderedSession=auth.sessionId;presentation=present({auth,selection,core:client.getView(),operation:controller.getView(),actionId,describeMatch,describePendingRound});
   if(leaseActive){const applied=appHooks.updateSharedPolicy(lease,{contextId:contextId(),status:auth.state,participantId:auth.identity?.participantId||'',canEdit:presentation.canEdit===true&&verified(),hasServerSnapshot:client.getView().hasServerSnapshot===true,confirmedPredictions:presentation.confirmedPredictions,ownDrafts:presentation.ownDrafts});if(applied!==true){loseLease();continue;}}
   if(renderedContext!==contextId()||renderedSession!==auth.sessionId){renderAgain=true;continue;}
   mountCurrentPanel();if(destroyed||renderedContext!==contextId()||renderedSession!==auth.sessionId){renderAgain=!destroyed;continue;}panel.render(presentation.model);
  }while(renderAgain&&!destroyed);}finally{rendering=false;}
 }
 function watchIdentity(){
  if(destroyed||!leaseActive)return;dropObserver();barrier('checking');const epoch=observerEpoch;let errored=false;
  try{const stop=session.subscribeIdentity(identity=>{
   if(destroyed||!leaseActive||epoch!==observerEpoch||errored)return;
   if(identity===null){if(auth.state!=='unassigned')barrier('signed-out');else render();return;}
   if(!validIdentity(identity)){errored=true;barrier('error');return;}
   barrier('checking');auth={state:'verified',identity:{uid:identity.uid,participantId:identity.participantId},serverVerified:true,sessionId:`shared-auth-${instance}-${++authEpoch}`};advance();render();
   let task;try{task=client.setIdentity(auth.identity);}catch(error){warnAuthFailure('identity-observer',error);barrier('error');return;}const sessionId=auth.sessionId;
   Promise.resolve(task).then(()=>{if(!destroyed&&sessionId===auth.sessionId)render();},error=>{if(!destroyed&&sessionId===auth.sessionId){warnAuthFailure('identity-observer',error);barrier('error');}});
  },error=>{if(destroyed||epoch!==observerEpoch)return;warnAuthFailure('identity-observer',error);errored=true;barrier('error');},value=>{
   if(destroyed||epoch!==observerEpoch)return;
   if(value?.status==='ready'){render();return;} // Informational only: next(identity) is the proof.
   if(value?.status==='checking'){errored=false;barrier('checking');}
   else if(value?.status==='unassigned'){errored=false;barrier('unassigned');}
   else if(value?.status==='signed-out'){errored=false;barrier('signed-out');}
   else{errored=true;barrier('error');}
  });if(typeof stop!=='function')throw failure('invalid-auth-observer');if(epoch===observerEpoch)observerStop=stop;else stop();}catch(error){if(!destroyed&&epoch===observerEpoch){warnAuthFailure('identity-observer',error);barrier('error');}}
 }
 function prepareSignIn(){
  if(destroyed)return Promise.resolve({ok:false,code:'destroyed'});if(prepareTask)return prepareTask;
  signInReady=false;render();let task;try{task=session.prepareSignIn();}catch{task=Promise.reject(failure('auth-not-prepared'));}
  prepareTask=Promise.resolve(task).then(()=>{if(destroyed)return{ok:false,code:'destroyed'};let state;try{state=session.getSignInStatus();}catch{}signInReady=state?.status==='ready'&&state.canSignIn===true;render();return{ok:signInReady,code:signInReady?'auth-prepared':'auth-not-prepared'};},()=>{if(!destroyed){signInReady=false;render();}return{ok:false,code:'auth-not-prepared'};}).finally(()=>{prepareTask=null;});return prepareTask;
 }
 stops.push(client.subscribe(()=>render()));stops.push(controller.subscribe(()=>render()));
 stops.push(appHooks.subscribeSelection(value=>refreshSelection(value)));
 render();let initialOpen;try{initialOpen=client.open({roomId,identity:null});}catch{initialOpen=Promise.resolve({ok:false});}
 watchIdentity();const ready=Promise.all([Promise.resolve(initialOpen).catch(()=>({ok:false})),prepareSignIn()]).then(()=>getView());
 function closeReadonly(){
  if(destroyed)return;destroyed=true;signInReady=false;dropObserver();popup=signout=null;++panelEpoch;
  for(const stop of stops)try{stop?.();}catch{}
  // Invalidate/mask this instance before any callback can restore local authoring.
  barrier('checking',true);controller.destroy();client.close();panel?.destroy();panel=null;panelKey='';
 }
 function destroy(){closeReadonly();}
 function leaveSharedMode(){
  // Explicit local exit is separate from cleanup/logout. The opaque lease is
  // never exposed, and a previous bridge cannot remove a newer bridge's policy.
  if(leaveAttempted)return{ok:false,mode:'shared-readonly',code:'exit-already-attempted'};leaveAttempted=true;
  closeReadonly();leaseActive=false;let removed;
  try{removed=appHooks.removeSharedPolicy(lease);}catch{return{ok:false,mode:'shared-readonly',code:'policy-removal-failed'};}
  return removed===true?{ok:true,mode:'local',code:'left-shared-mode'}:{ok:false,mode:'shared-readonly',code:'policy-replaced'};
 }
 return{ready,getView,prepareSignIn,leaveSharedMode,destroy};
}
