// Test-only service seam. No SDK, real account, production endpoint or app/core import.
const copy=value=>JSON.parse(JSON.stringify(value));
const KEY='qa-integrated-service-state-v1',options=globalThis.__integratedQAOptions||{};
if(globalThis.__integratedServiceQA)throw Error('The service was evaluated twice under different module identities.');
const ids=Array.from({length:20},(_,i)=>`brasileirao:2026:cbf:${361+i}`),people=[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}];
const blank={version:1,records:ids.slice(10).map((matchId,i)=>({participantId:'tiba',matchId,revision:1,score:[i%3,i%2]})),receipts:[],calls:[],sequence:0,auth:{status:options.startAuth?'ready':'signed-out',person:options.startAuth||null,connected:Boolean(options.startAuth)},prepFailures:options.prepFailures||0,stats:{prepareCalls:0,popupCalls:0,popupStacks:[],signoutCalls:0,loadCalls:0,subscribeCalls:0,serviceCalls:0},nextSignIn:options.nextSignIn||'carlinhos'};
let state=JSON.parse(sessionStorage.getItem(KEY)||'null')||blank,prepared=false,preparing=null,holdIndex=0,holdRelease=null,loseIndex=0;
const observers=new Set(),streams=new Set();
const persist=()=>sessionStorage.setItem(KEY,JSON.stringify(state));
const identity=()=>state.auth.status==='ready'&&['carlinhos','tiba'].includes(state.auth.person)?{uid:`qa-google-${state.auth.person}`,participantId:state.auth.person}:null;
const error=code=>Object.assign(new Error(code),{code});
// Test-only, closed switches. No arbitrary error, account or code is accepted.
const accessFailures={signin:null,signout:null};
function diagnosticError(context,kind){
 const value=new TypeError('SYNTHETIC_DIAG_SECRET_MESSAGE qa-diagnostic-private@example.test SYNTHETIC_DIAG_SECRET_TOKEN');
 value.code=kind==='known'?(context==='signin'?'auth/popup-blocked':'firestore/permission-denied'):'SYNTHETIC_DIAG_SECRET_CODE';
 if(kind==='unknown')value.name='SYNTHETIC_DIAG_SECRET_NAME';
 value.email='qa-diagnostic-private@example.test';value.uid='SYNTHETIC_DIAG_SECRET_UID';
 value.credential={accessToken:'SYNTHETIC_DIAG_SECRET_TOKEN'};value.payload={secret:'SYNTHETIC_DIAG_SECRET_PAYLOAD'};
 return value;
}
function consumeAccessFailure(context){const fault=accessFailures[context];accessFailures[context]=null;if(!fault)return null;return{mode:fault.mode,error:diagnosticError(context,fault.kind)};}
function emitAuth(status,person=null){
 state.auth={status,person:status==='ready'?person:null,connected:status==='signed-out'?false:status==='ready'||status==='unassigned'?true:state.auth.connected};persist();
 for(const row of [...observers]){row.status({status});if(status==='ready')row.next(copy(identity()));else if(status==='signed-out'||status==='unassigned')row.next(null);else if(status==='error')row.error(error('synthetic-auth-error'));}
}
const session={
 prepareSignIn(){
  if(preparing)return preparing;state.stats.prepareCalls++;persist();
  preparing=Promise.resolve().then(()=>{if(state.prepFailures>0){state.prepFailures--;prepared=false;persist();throw error('synthetic-persistence-rejected');}prepared=true;return{status:'ready',canSignIn:true};}).finally(()=>{preparing=null;});return preparing;
 },
 getSignInStatus:()=>({status:prepared?'ready':preparing?'preparing':'unprepared',canSignIn:prepared,connected:state.auth.connected}),
 getIdentity:async()=>copy(identity()),
 signIn(){
  if(!prepared)throw error('auth-not-prepared');state.stats.popupCalls++;state.stats.popupStacks.push(new Error('synthetic-popup-stack').stack||'');persist();
  const fault=consumeAccessFailure('signin');if(fault){if(fault.mode==='sync')throw fault.error;return Promise.reject(fault.error);}emitAuth('checking');
  return Promise.resolve().then(()=>{if(state.nextSignIn==='unassigned'){emitAuth('unassigned');return null;}emitAuth('ready',state.nextSignIn);return copy(identity());});
 },
 signOut(){state.stats.signoutCalls++;persist();const fault=consumeAccessFailure('signout');if(fault){if(fault.mode==='sync')throw fault.error;return Promise.reject(fault.error);}emitAuth('signed-out');return Promise.resolve();},
 subscribeIdentity(next,onError,status){const row={next,error:onError,status};observers.add(row);status({status:state.auth.status});if(state.auth.status==='ready')next(copy(identity()));else if(['signed-out','unassigned'].includes(state.auth.status))next(null);else if(state.auth.status==='error')onError(error('synthetic-auth-error'));return()=>observers.delete(row);}
};
function snapshot(roomId){state.sequence++;persist();return{version:1,roomId,sequence:state.sequence,participants:copy(people),records:copy(state.records),serverConfirmed:true};}
function broadcast(){for(const row of [...streams])row.next(snapshot(row.roomId));}
const pair=value=>Array.isArray(value)&&value.length===2&&(value.every(n=>n===null)||value.every(n=>Number.isInteger(n)&&n>=0&&n<=99));
const provider={
 maxPatches:4,
 async load({roomId}){state.stats.loadCalls++;persist();return snapshot(roomId);},
 subscribe({roomId},next,onError){state.stats.subscribeCalls++;persist();const row={roomId,next,error:onError};streams.add(row);return()=>streams.delete(row);},
 async commit(request){
  const sender=copy(identity());state.calls.push(copy(request));persist();const index=state.calls.length;
  const envelope={serverConfirmed:true,roomId:request.roomId,participantId:request.participantId,mutationId:request.mutationId};
  if(!sender||request.participantId!==sender.participantId)return{ok:false,...envelope,code:'forbidden'};
  if(!Array.isArray(request.patches)||!request.patches.length||request.patches.length>4||request.patches.some(row=>!ids.includes(row.matchId)||!pair(row.score)))return{ok:false,...envelope,code:'invalid'};
  const key=JSON.stringify([sender.uid,request.roomId,request.mutationId]),prior=state.receipts.find(row=>row.key===key),fingerprint=JSON.stringify(request);
  if(prior)return prior.fingerprint===fingerprint?copy(prior.ack):{ok:false,...envelope,code:'invalid'};
  if(request.patches.some(row=>(state.records.find(r=>r.participantId===request.participantId&&r.matchId===row.matchId)?.revision||0)!==row.expectedRevision))return{ok:false,...envelope,code:'conflict',snapshot:snapshot(request.roomId)};
  const records=request.patches.map(row=>({participantId:request.participantId,matchId:row.matchId,revision:row.expectedRevision+1,score:copy(row.score)}));
  for(const record of records){const at=state.records.findIndex(row=>row.participantId===record.participantId&&row.matchId===record.matchId);if(at>=0)state.records[at]=record;else state.records.push(record);}
  const ack={ok:true,...envelope,records};state.receipts.push({key,fingerprint,ack:copy(ack)});persist();broadcast();
  if(holdIndex===index)await new Promise(resolve=>{holdRelease=resolve;});
  if(loseIndex===index){loseIndex=0;throw error('synthetic-lost-ack');}return ack;
 }
};
const service=Object.freeze({session,provider});
export function loadIntegratedSharedService({roomId,fixtureIds}={}){
 if(roomId!=='brasileirao-2026'||!Array.isArray(fixtureIds)||fixtureIds.length!==20||new Set(fixtureIds).size!==20||fixtureIds.some(id=>!ids.includes(id)))return Promise.reject(error('wrong-room-or-catalog'));
 state.stats.serviceCalls++;persist();return Promise.resolve(service);
}
export function createSharedPicksServiceLoader(){return loadIntegratedSharedService;}
globalThis.__integratedServiceQA={
 failNextAccess(context,mode,kind='known'){if(!['signin','signout'].includes(context)||!['sync','async'].includes(mode)||!['known','unknown'].includes(kind))throw error('invalid-diagnostic-switch');accessFailures[context]={mode,kind};},
 failIdentityObserver(kind='unknown'){if(!['known','unknown'].includes(kind))throw error('invalid-diagnostic-switch');state.auth={status:'error',person:null,connected:state.auth.connected};persist();for(const row of [...observers])row.error(diagnosticError('identity-observer',kind));},
 auth(status,person='carlinhos'){emitAuth(status,status==='ready'?person:null);},
 nextSignIn(person){if(!['carlinhos','tiba','unassigned'].includes(person))throw Error('synthetic participant only');state.nextSignIn=person;persist();},
 remote(person,matchId,score){if(!['carlinhos','tiba'].includes(person)||!ids.includes(matchId)||!pair(score))throw Error('invalid synthetic row');const at=state.records.findIndex(row=>row.participantId===person&&row.matchId===matchId),record={participantId:person,matchId,revision:(state.records[at]?.revision||0)+1,score:copy(score)};if(at>=0)state.records[at]=record;else state.records.push(record);persist();broadcast();},
 loseAckAt(index){loseIndex=index;},holdAckAt(index){holdIndex=index;holdRelease=null;},releaseAck(){const release=holdRelease;holdRelease=null;holdIndex=0;release?.();},
 failConnection(){for(const row of [...streams])row.error(error('synthetic-offline'));},
 get state(){return copy(state);},get stats(){return copy(state.stats);},get activeSubscriptions(){return streams.size;},get activeAuthObservers(){return observers.size;},get service(){return service;}
};
persist();
