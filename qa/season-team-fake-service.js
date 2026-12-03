// Isolated QA module. Only the cloud route bootstrap imports it; production never does.
const copy=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
const people=new Set(['carlinhos','tiba']);
const makeError=code=>Object.assign(new Error('Synthetic QA service failure'),{code});
export function createSeasonTeamFake(seed={}){
 let identity=null,connected=false,prepared=false,observer=null,mode='success',held=null;
 const records=copy(seed.records||{carlinhos:null,tiba:null}),subscribers=new Set(),saveCalls=[],signins=[];
 const current=()=>identity?{...identity}:null;
 function notify(){const snapshot=copy(records);for(const subscriber of subscribers)subscriber.next(snapshot);}
 function checking(){identity=null;observer?.status?.({status:'checking'});}
 function finishIdentity(person){
  if(person===null){identity=null;connected=false;observer?.status?.({status:'signed-out'});observer?.next(null);return;}
  if(!people.has(person))throw makeError('forbidden');
  identity={uid:'synthetic-'+person+'-uid',participantId:person};connected=true;
  observer?.status?.({status:'ready'});observer?.next(current());
 }
 function commit(call){
  const person=call.identity?.participantId,prior=records[person];
  if(!people.has(person)||call.identity.uid!=='synthetic-'+person+'-uid')throw makeError('forbidden');
  if(call.expectedRevision!==(prior?.revision||0))throw makeError('conflict');
  if(!Array.isArray(call.players)||call.players.length!==11||call.players.some(player=>!player.name?.trim())||new Set(call.players.map(player=>player.name.toLocaleLowerCase('pt-BR'))).size!==11)throw makeError('invalid-selection');
  const record={participantId:person,schemaVersion:1,formation:call.formation,players:copy(call.players),revision:(prior?.revision||0)+1,mutationId:call.mutationId,updatedAt:'2026-12-03T12:30:00.000Z'};
  records[person]=record;notify();return{ok:true,record:copy(record),replayed:false};
 }
 const session={
  async prepareSignIn(){prepared=true;return{ok:true};},
  getSignInStatus(){return{status:prepared?'ready':'unprepared',canSignIn:prepared,connected};},
  subscribeIdentity(next,onError,onStatus){observer={next,error:onError,status:onStatus};queueMicrotask(()=>{onStatus?.({status:identity?'ready':'signed-out'});next(current());});return()=>{observer=null;};},
  signIn(){signins.push({prepared,active:navigator.userActivation?.isActive===true});if(!prepared)return Promise.reject(makeError('auth-not-prepared'));checking();finishIdentity(seed.signInAs||'carlinhos');return Promise.resolve(current());},
  async signOut(){finishIdentity(null);return{ok:true};},
  async getIdentity(){return current();}
 };
 const provider={
  async load(){return copy(records);},
  subscribe(next,onError){const entry={next,error:onError};subscribers.add(entry);queueMicrotask(()=>next(copy(records)));return()=>subscribers.delete(entry);},
  async save(options){const call=copy(options);saveCalls.push(call);if(!identity||call.identity?.uid!==identity.uid||call.identity?.participantId!==identity.participantId)throw makeError('forbidden');if(mode==='failure')throw makeError('unavailable');if(mode==='conflict')throw makeError('conflict');if(mode==='held')return new Promise((resolve,reject)=>{if(held)throw makeError('busy');held={call,resolve,reject};});return commit(call);}
 };
 const controls={
  records,saveCalls,signins,
  setSaveMode(value){if(!['success','failure','conflict','held'].includes(value))throw makeError('invalid-mode');mode=value;},
  checking,
  finishIdentity,
  setIdentity(person){checking();finishIdentity(person);},
  releaseSave(){if(!held)throw makeError('no-held-save');const pending=held;held=null;try{pending.resolve(commit(pending.call));}catch(error){pending.reject(error);}},
  rejectSave(){if(!held)throw makeError('no-held-save');const pending=held;held=null;pending.reject(makeError('unavailable'));},
  updateRemote(person,record){if(!people.has(person))throw makeError('invalid-person');records[person]=copy(record);notify();},
  emitProviderError(){for(const item of subscribers)item.error(makeError('unavailable'));},
  snapshot(){return{identity:current(),connected,prepared,saveCalls:copy(saveCalls),records:copy(records),held:Boolean(held)};}
 };
 return{session,provider,controls};
}
