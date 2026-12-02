/**
 * Experimental shared predictions engine. No DOM, network, SDK or implicit storage.
 * Authorization MUST also be enforced by the provider's trusted backend.
 */
export const SHARED_PICKS_VERSION = 1;
export const SHARED_PARTICIPANTS = Object.freeze([
  Object.freeze({id:'carlinhos',name:'Carlinhos'}),
  Object.freeze({id:'tiba',name:'Tiba'})
]);

const MAX_RECORDS=20_000, MAX_PATCHES=100, MAX_REVISION=Number.MAX_SAFE_INTEGER-1;
const people=new Set(SHARED_PARTICIPANTS.map(person=>person.id));
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const copy=value=>JSON.parse(JSON.stringify(value));
const equalScore=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const revision=value=>Number.isSafeInteger(value)&&value>=0&&value<=MAX_REVISION;
const room=value=>typeof value==='string'&&/^[a-z][a-z0-9-]{0,79}$/.test(value)&&!['constructor','prototype'].includes(value);
const mutation=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{7,127}$/.test(value);
const pair=value=>Array.isArray(value)&&value.length===2&&Object.hasOwn(value,0)&&Object.hasOwn(value,1)
  &&value.every(score=>score===null||(Number.isInteger(score)&&score>=0&&score<=99));
const sharedPair=value=>pair(value)&&((value[0]===null&&value[1]===null)||(value[0]!==null&&value[1]!==null));
const key=(participantId,matchId)=>`${participantId}/${matchId}`;

/** IDs are exact strings from the fixture catalog; numeric conversion/aliases are forbidden. */
export function isCanonicalSharedFixtureId(value){
  return typeof value==='string'&&value.length<=200
    &&/^[a-z][a-z0-9-]{0,79}:\d{4}:(?:(?:cbf|espn):\d{1,25}|final:[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(value);
}

function identityValue(value){
  if(value===null)return null;
  if(!exact(value,['uid','participantId'])||typeof value.uid!=='string'||!value.uid.length||value.uid.length>128
    ||value.uid.trim()!==value.uid||/[\u0000-\u001f\u007f]/.test(value.uid)||!people.has(value.participantId))throw new TypeError('Invalid verified identity.');
  return copy(value);
}

function defaultMutationId(){
  if(typeof globalThis.crypto?.randomUUID!=='function')throw new Error('Inject a unique makeMutationId function.');
  return globalThis.crypto.randomUUID();
}

/**
 * provider: load, subscribe and transactional/idempotent commit (see contract.md).
 * fixtureIds: complete allowlist for this room, never just the visible table page.
 * draftStore: optional synchronous read/write adapter; omitted = memory only.
 */
export function createSharedPicksClient({provider,fixtureIds,draftStore,makeMutationId=defaultMutationId,timeoutMs=15_000,maxPatches=provider?.maxPatches??MAX_PATCHES}={}){
  if(!provider||['load','subscribe','commit'].some(method=>typeof provider[method]!=='function'))throw new TypeError('A shared-picks provider is required.');
  if(!Array.isArray(fixtureIds)||!fixtureIds.length||fixtureIds.length>MAX_RECORDS/2
    ||Array.from(fixtureIds).some(id=>!isCanonicalSharedFixtureId(id))||new Set(fixtureIds).size!==fixtureIds.length)throw new TypeError('A unique canonical fixture allowlist is required.');
  if(draftStore&&['read','write'].some(method=>typeof draftStore[method]!=='function'))throw new TypeError('Invalid draftStore.');
  if(typeof makeMutationId!=='function'||!Number.isFinite(timeoutMs)||timeoutMs<1||timeoutMs>120_000
    ||!Number.isInteger(maxPatches)||maxPatches<1||maxPatches>MAX_PATCHES)throw new TypeError('Invalid client options.');
  const fixtures=new Set(fixtureIds),buckets=new Map(),listeners=new Set();
  let epoch=0,active=null,unlisten=null;

  function recordValue(value){
    return exact(value,['participantId','matchId','revision','score'])&&people.has(value.participantId)
      &&fixtures.has(value.matchId)&&revision(value.revision)&&value.revision>0&&sharedPair(value.score);
  }
  function snapshotValue(value,roomId){
    if(!exact(value,['version','roomId','sequence','participants','records','serverConfirmed'])
      ||value.version!==1||value.roomId!==roomId||!revision(value.sequence)||value.serverConfirmed!==true
      ||!Array.isArray(value.participants)||value.participants.length!==2||!Array.isArray(value.records)
      ||value.records.length>Math.min(MAX_RECORDS,fixtures.size*2))return null;
    const roster=new Map();
    for(const person of value.participants){
      if(!exact(person,['id','name'])||!people.has(person.id)||roster.has(person.id)
        ||SHARED_PARTICIPANTS.find(item=>item.id===person.id).name!==person.name)return null;
      roster.set(person.id,person.name);
    }
    const records=new Map();
    for(const record of value.records){
      if(!recordValue(record)||records.has(key(record.participantId,record.matchId)))return null;
      records.set(key(record.participantId,record.matchId),copy(record));
    }
    return {sequence:value.sequence,records};
  }
  function requestValue(request,roomId,participantId){
    return exact(request,['version','roomId','participantId','mutationId','patches'])&&request.version===1
      &&request.roomId===roomId&&request.participantId===participantId&&mutation(request.mutationId)
      &&Array.isArray(request.patches)&&request.patches.length>0&&request.patches.length<=maxPatches
      &&new Set(request.patches.map(patch=>patch?.matchId)).size===request.patches.length
      &&Array.from(request.patches).every(patch=>exact(patch,['matchId','expectedRevision','score'])&&fixtures.has(patch.matchId)
        &&revision(patch.expectedRevision)&&patch.expectedRevision<MAX_REVISION&&sharedPair(patch.score));
  }
  function localValue(value,roomId,participantId,uid){
    if(!exact(value,['version','roomId','participantId','uid','drafts','pending'])||value.version!==1||value.roomId!==roomId
      ||value.participantId!==participantId||value.uid!==uid||!Array.isArray(value.drafts)||value.drafts.length>fixtures.size)return null;
    const drafts=new Map();
    for(const draft of value.drafts){
      if(!exact(draft,['matchId','score','baseRevision','generation'])||!fixtures.has(draft.matchId)||!pair(draft.score)
        ||!revision(draft.baseRevision)||!Number.isSafeInteger(draft.generation)||draft.generation<1||draft.generation>MAX_REVISION||drafts.has(draft.matchId))return null;
      drafts.set(draft.matchId,copy(draft));
    }
    let pending=null;
    if(value.pending!==null){
      const saved=value.pending;
      if(!exact(saved,['request','generations'])||!requestValue(saved.request,roomId,participantId)||!Array.isArray(saved.generations)
        ||saved.generations.length!==saved.request.patches.length)return null;
      const generations=new Map();
      for(const row of saved.generations){
        if(!exact(row,['matchId','generation'])||!saved.request.patches.some(patch=>patch.matchId===row.matchId)
          ||generations.has(row.matchId)||!Number.isSafeInteger(row.generation)||row.generation<1||row.generation>MAX_REVISION
          ||!drafts.has(row.matchId)||drafts.get(row.matchId).generation<row.generation)return null;
        const draft=drafts.get(row.matchId),patch=saved.request.patches.find(item=>item.matchId===row.matchId);
        if(draft.baseRevision!==patch.expectedRevision||(draft.generation===row.generation&&!equalScore(draft.score,patch.score)))return null;
        generations.set(row.matchId,row.generation);
      }
      pending={request:copy(saved.request),generations,inFlight:false,error:'unconfirmed-after-restart'};
    }
    return {drafts,pending};
  }
  function bucketFor(roomId,identity){
    const {participantId,uid}=identity,id=JSON.stringify([roomId,participantId,uid]);
    if(buckets.has(id))return buckets.get(id);
    const bucket={roomId,participantId,uid,drafts:new Map(),pending:null,lastSaved:null,persistence:draftStore?'persisted':'memory-only',storageBlocked:false,storageError:null};
    if(draftStore){
      try{
        const stored=draftStore.read({roomId,participantId,uid});
        if(stored!==null&&stored!==undefined){
          const parsed=localValue(stored,roomId,participantId,uid);
          if(!parsed)throw Error('invalid-local-drafts');
          bucket.drafts=parsed.drafts;bucket.pending=parsed.pending;
        }
      }catch(error){bucket.persistence='failed';bucket.storageError=error?.message==='invalid-local-drafts'?'invalid-local-drafts':'draft-read-failed';bucket.storageBlocked=true;}
    }
    buckets.set(id,bucket);return bucket;
  }
  function persist(bucket){
    if(!draftStore||bucket.storageBlocked)return;
    const value={version:1,roomId:bucket.roomId,participantId:bucket.participantId,uid:bucket.uid,drafts:[...bucket.drafts.values()].map(copy),pending:bucket.pending?{
      request:copy(bucket.pending.request),generations:[...bucket.pending.generations].map(([matchId,generation])=>({matchId,generation}))
    }:null};
    try{
      const result=draftStore.write({roomId:bucket.roomId,participantId:bucket.participantId,uid:bucket.uid,value});
      if(result!==true)throw Error('draft-write-failed');
      bucket.persistence='persisted';bucket.storageError=null;
    }catch{bucket.persistence='failed';bucket.storageError='draft-write-failed';}
  }
  function currentRecord(matchId,participantId=active?.identity?.participantId){return active?.records.get(key(participantId,matchId))||null;}
  function currentBucket(){return active?.identity?bucketFor(active.roomId,active.identity):null;}
  function conflictFor(draft,bucket){
    if(!active?.hasServerSnapshot)return null;
    const remote=currentRecord(draft.matchId,bucket.participantId),remoteRevision=remote?.revision||0;
    if(remoteRevision===draft.baseRevision)return null;
    const patch=bucket.pending?.request.patches.find(row=>row.matchId===draft.matchId);
    // A matching realtime echo is still not an acknowledgement; await the commit response.
    if(patch&&remote&&remote.revision===patch.expectedRevision+1&&equalScore(remote.score,patch.score))return null;
    return {baseRevision:draft.baseRevision,remote:remote?copy(remote):null};
  }
  function getView(){
    if(!active)return {version:1,roomId:null,identity:null,participants:copy(SHARED_PARTICIPANTS),maxPatches,sequence:null,hasServerSnapshot:false,connection:'closed',error:null,predictions:{},records:[],drafts:[],pending:null,saveStatus:'readonly',draftPersistence:'memory-only',draftError:null,lastSaved:null};
    const bucket=currentBucket(),predictions={};
    for(const record of active.records.values()){
      predictions[record.matchId]??={};predictions[record.matchId][record.participantId]=[...record.score];
    }
    const drafts=bucket?[...bucket.drafts.values()].map(draft=>({...copy(draft),conflict:conflictFor(draft,bucket)})):[];
    const pending=bucket?.pending?{mutationId:bucket.pending.request.mutationId,matchIds:bucket.pending.request.patches.map(patch=>patch.matchId),inFlight:bucket.pending.inFlight,error:bucket.pending.error}:null;
    let saveStatus='readonly';
    if(bucket)saveStatus=pending?(pending.inFlight?'saving':'retry-required'):drafts.some(draft=>draft.conflict)?'conflict':drafts.length?'draft':bucket.lastSaved?'saved':active.hasServerSnapshot?'ready':'loading';
    return {version:1,roomId:active.roomId,identity:copy(active.identity),participants:copy(SHARED_PARTICIPANTS),maxPatches,sequence:active.sequence,
      hasServerSnapshot:active.hasServerSnapshot,connection:active.connection,error:active.error,predictions,records:[...active.records.values()].map(copy),drafts,pending,saveStatus,
      draftPersistence:bucket?.persistence||'memory-only',draftError:bucket?.storageError||null,lastSaved:bucket?.lastSaved?copy(bucket.lastSaved):null};
  }
  function emit(){for(const listener of listeners)try{listener(getView());}catch{/* UI observers cannot break persistence. */}}
  function report(code){if(active){active.error=code;if(!active.hasServerSnapshot)active.connection='error';emit();}return {ok:false,code};}
  function acceptSnapshot(value,token){
    if(!active||token!==epoch)return {ok:false,code:'stale-session'};
    const parsed=snapshotValue(value,active.roomId);
    if(!parsed)return report('invalid-snapshot');
    if(parsed.sequence<active.sequence)return {ok:false,code:'out-of-order'};
    if(active.fullSequence===parsed.sequence&&(parsed.records.size!==active.fullRecords.size
      ||[...parsed.records].some(([id,after])=>{const before=active.fullRecords.get(id);return !before||after.revision!==before.revision||!equalScore(after.score,before.score);})))return report('snapshot-sequence-reused');
    for(const [id,before] of active.records){
      const after=parsed.records.get(id);
      if(!after||after.revision<before.revision||(after.revision===before.revision&&!equalScore(after.score,before.score)))return report('snapshot-regression');
    }
    active.records=parsed.records;active.sequence=parsed.sequence;active.fullSequence=parsed.sequence;active.fullRecords=new Map([...parsed.records].map(([id,row])=>[id,copy(row)]));active.hasServerSnapshot=true;
    active.connection='online';active.error=null;emit();return {ok:true};
  }
  function stopSubscription(){const stop=unlisten;unlisten=null;try{stop?.();}catch{/* Epoch also guards a provider that fails cleanup. */}}
  function timed(operation){
    let timer;
    return Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('provider-timeout')),timeoutMs);})]).finally(()=>clearTimeout(timer));
  }
  async function open({roomId,identity=null}={}){
    if(!room(roomId))throw new TypeError('Invalid roomId.');
    const verifiedIdentity=identityValue(identity),token=++epoch;stopSubscription();
    active={roomId,identity:verifiedIdentity,sequence:-1,fullSequence:null,fullRecords:new Map(),records:new Map(),hasServerSnapshot:false,connection:'loading',error:null};
    if(verifiedIdentity)bucketFor(roomId,verifiedIdentity);
    emit();
    try{
      const stop=provider.subscribe({roomId},snapshot=>acceptSnapshot(snapshot,token),()=>{
        if(active&&token===epoch){active.connection='error';active.error='subscription-failed';emit();}
      });
      if(typeof stop!=='function')throw Error('Invalid unsubscribe.');
      if(token===epoch)unlisten=stop;else try{stop();}catch{}
    }catch{if(active&&token===epoch){active.connection='error';active.error='subscription-failed';emit();}}
    try{
      const snapshot=await timed(()=>provider.load({roomId}));
      return acceptSnapshot(snapshot,token);
    }catch(error){
      if(!active||token!==epoch)return {ok:false,code:'stale-session'};
      // A newer server subscription already established a valid view.
      if(active.hasServerSnapshot)return {ok:true,code:'subscription-loaded'};
      active.connection='error';active.error=error?.message==='provider-timeout'?'load-timeout':'load-failed';emit();return {ok:false,code:active.error};
    }
  }
  function setIdentity(identity){
    if(!active)throw new Error('Open a room first.');
    return open({roomId:active.roomId,identity});
  }
  function ownBucket(){
    if(!active)return {error:'closed'};
    if(!active.identity)return {error:'readonly'};
    return {bucket:currentBucket()};
  }
  function setDraft(matchId,score){
    const found=ownBucket();if(found.error)return {ok:false,code:found.error};
    if(!fixtures.has(matchId)||!pair(score))return {ok:false,code:'invalid-draft'};
    const bucket=found.bucket,previous=bucket.drafts.get(matchId),generation=(previous?.generation||0)+1;
    if(generation>MAX_REVISION)return {ok:false,code:'draft-generation-exhausted'};
    bucket.drafts.set(matchId,{matchId,score:[...score],baseRevision:previous?.baseRevision??(currentRecord(matchId)?.revision||0),generation});
    bucket.lastSaved=null;persist(bucket);emit();return {ok:true,draftPersistence:bucket.persistence};
  }
  function resolveConflict(matchId,choice){
    const found=ownBucket();if(found.error)return {ok:false,code:found.error};
    const bucket=found.bucket,draft=bucket.drafts.get(matchId);
    if(!draft||!['keep-local','use-remote'].includes(choice))return {ok:false,code:'invalid-resolution'};
    if(bucket.pending)return {ok:false,code:'retry-required'};
    if(!active.hasServerSnapshot)return {ok:false,code:'server-not-loaded'};
    if(!conflictFor(draft,bucket))return {ok:false,code:'no-conflict'};
    if(choice==='use-remote')bucket.drafts.delete(matchId);
    else draft.baseRevision=currentRecord(matchId)?.revision||0;
    bucket.lastSaved=null;persist(bucket);emit();return {ok:true};
  }
  function validEnvelope(response,request){
    return object(response)&&response.serverConfirmed===true&&response.roomId===request.roomId&&response.participantId===request.participantId
      &&response.mutationId===request.mutationId&&typeof response.ok==='boolean';
  }
  function acceptedRecords(response,request){
    if(!exact(response,['ok','serverConfirmed','roomId','participantId','mutationId','records'])
      ||!Array.isArray(response.records)||response.records.length!==request.patches.length)return null;
    const records=new Map();
    for(const record of response.records){
      const patch=request.patches.find(row=>row.matchId===record?.matchId);
      if(!patch||!recordValue(record)||record.participantId!==request.participantId||record.revision!==patch.expectedRevision+1
        ||!equalScore(record.score,patch.score)||records.has(record.matchId))return null;
      records.set(record.matchId,copy(record));
    }
    return records;
  }
  async function sendPending(bucket){
    const pending=bucket.pending,token=epoch;
    if(pending.inFlight)return {ok:false,code:'already-saving'};
    pending.inFlight=true;pending.error=null;emit();
    let response;
    try{response=await timed(()=>provider.commit(copy(pending.request)));}
    catch(error){
      pending.inFlight=false;pending.error=error?.message==='provider-timeout'?'commit-timeout':'commit-unconfirmed';persist(bucket);
      if(active&&token===epoch){active.connection='error';emit();}
      return {ok:false,code:pending.error};
    }
    // A callback from a signed-out identity/old room may not touch the new view.
    // Retain its exact request for a later idempotent retry.
    if(!active||token!==epoch){pending.inFlight=false;pending.error='session-changed';persist(bucket);return {ok:false,code:'stale-session'};}
    function uncertain(code){pending.inFlight=false;pending.error=code;persist(bucket);emit();return {ok:false,code};}
    if(!validEnvelope(response,pending.request))return uncertain('invalid-acknowledgement');
    if(response.ok){
      const records=acceptedRecords(response,pending.request);
      if(!records)return uncertain('invalid-acknowledgement');
      // Validate every acknowledgement before changing even one local record.
      for(const [matchId,record] of records){
        const before=currentRecord(matchId);
        if(before&&before.revision===record.revision&&!equalScore(before.score,record.score))return uncertain('acknowledgement-regression');
      }
      for(const [matchId,record] of records){
        const before=currentRecord(matchId);
        if(!before||before.revision<record.revision)active.records.set(key(record.participantId,matchId),record);
        const draft=bucket.drafts.get(matchId);
        if(!draft)continue;
        const latest=currentRecord(matchId);
        if(draft.generation===pending.generations.get(matchId)&&equalScore(draft.score,record.score)
          &&latest?.revision===record.revision&&equalScore(latest.score,record.score))bucket.drafts.delete(matchId);
        else draft.baseRevision=record.revision;
      }
      active.connection='online';active.error=null;
      bucket.lastSaved={mutationId:pending.request.mutationId,matchIds:[...records.keys()]};
      bucket.pending=null;persist(bucket);emit();return {ok:true,code:'server-saved',mutationId:response.mutationId};
    }
    if(response.code==='conflict'){
      if(!exact(response,['ok','serverConfirmed','roomId','participantId','mutationId','code','snapshot'])
        ||!snapshotValue(response.snapshot,active.roomId))return uncertain('invalid-conflict');
      const result=acceptSnapshot(response.snapshot,token);
      if(!result.ok&&result.code!=='out-of-order')return uncertain('invalid-conflict');
      if(!pending.request.patches.some(patch=>(currentRecord(patch.matchId)?.revision||0)!==patch.expectedRevision))return uncertain('invalid-conflict');
      bucket.pending=null;bucket.lastSaved=null;persist(bucket);emit();return {ok:false,code:'conflict'};
    }
    if(['forbidden','invalid','closed'].includes(response.code)
      &&exact(response,['ok','serverConfirmed','roomId','participantId','mutationId','code'])){
      bucket.pending=null;bucket.lastSaved=null;persist(bucket);emit();return {ok:false,code:response.code};
    }
    return uncertain('invalid-acknowledgement');
  }
  async function save(matchIds){
    const found=ownBucket();if(found.error)return {ok:false,code:found.error};
    const bucket=found.bucket;
    if(bucket.pending)return {ok:false,code:bucket.pending.inFlight?'already-saving':'retry-required'};
    if(!active.hasServerSnapshot)return {ok:false,code:'server-not-loaded'};
    const selected=matchIds===undefined?[...bucket.drafts.keys()]:matchIds;
    if(!Array.isArray(selected)||new Set(selected).size!==selected.length
      ||Array.from(selected).some(id=>!fixtures.has(id)||!bucket.drafts.has(id)))return {ok:false,code:'invalid-selection'};
    if(selected.length>maxPatches)return {ok:false,code:'batch-too-large',maxPatches};
    if(!selected.length)return {ok:false,code:'nothing-to-save'};
    if(selected.some(id=>conflictFor(bucket.drafts.get(id),bucket)))return {ok:false,code:'conflict'};
    const incomplete=selected.filter(id=>!sharedPair(bucket.drafts.get(id).score));
    if(incomplete.length)return {ok:false,code:'incomplete-score',matchIds:incomplete};
    if(selected.some(id=>bucket.drafts.get(id).baseRevision>=MAX_REVISION))return {ok:false,code:'revision-exhausted'};
    let mutationId;try{mutationId=makeMutationId();}catch{return {ok:false,code:'mutation-id-unavailable'};}
    if(!mutation(mutationId))return {ok:false,code:'invalid-mutation-id'};
    const patches=selected.map(matchId=>{const draft=bucket.drafts.get(matchId);return {matchId,expectedRevision:draft.baseRevision,score:[...draft.score]};});
    const request={version:1,roomId:active.roomId,participantId:active.identity.participantId,mutationId,patches};
    bucket.pending={request,generations:new Map(selected.map(id=>[id,bucket.drafts.get(id).generation])),inFlight:false,error:null};
    persist(bucket);return sendPending(bucket);
  }
  async function retry(){
    const found=ownBucket();if(found.error)return {ok:false,code:found.error};
    if(!found.bucket.pending)return {ok:false,code:'nothing-to-retry'};
    if(!active.hasServerSnapshot)return {ok:false,code:'server-not-loaded'};
    return sendPending(found.bucket);
  }
  function close(){
    ++epoch;stopSubscription();
    // No implicit deletion, remote write or draftStore removal on cleanup/signout.
    active=null;emit();
  }
  function subscribe(listener){
    if(typeof listener!=='function')throw new TypeError('A listener function is required.');
    listeners.add(listener);try{listener(getView());}catch{}
    return ()=>listeners.delete(listener);
  }
  return {open,setIdentity,setDraft,save,retry,resolveConflict,getView,subscribe,close};
}
