/** Experimental backend adapter. Imports no SDK and performs no work until called. */
export const FIREBASE_SDK_VERSION='13.4.0';
export const FIREBASE_MAX_PATCHES=4;
export const FIREBASE_PARTICIPANTS=Object.freeze([
  Object.freeze({id:'carlinhos',name:'Carlinhos'}),
  Object.freeze({id:'tiba',name:'Tiba'})
]);
const MAX_REVISION=Number.MAX_SAFE_INTEGER-1;
const own=(value,key)=>Object.hasOwn(value,key);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&keys.every(key=>own(value,key));
const roomId=value=>typeof value==='string'&&/^[a-z][a-z0-9-]{0,79}$/.test(value)&&!['constructor','prototype'].includes(value);
const fixtureId=value=>typeof value==='string'&&value.length<=200&&/^[a-z][a-z0-9-]{0,79}:\d{4}:(?:(?:cbf|espn):\d{1,25}|final:[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(value);
const participant=value=>FIREBASE_PARTICIPANTS.some(row=>row.id===value);
const revision=value=>Number.isSafeInteger(value)&&value>=0&&value<=MAX_REVISION;
const mutation=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{7,127}$/.test(value);
const pair=value=>Array.isArray(value)&&value.length===2&&own(value,0)&&own(value,1)
  &&((value[0]===null&&value[1]===null)||Array.from(value).every(n=>Number.isInteger(n)&&n>=0&&n<=99));
const sameScore=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const clone=value=>JSON.parse(JSON.stringify(value));
const serverSnapshot=snapshot=>snapshot?.metadata?.fromCache===false&&snapshot.metadata.hasPendingWrites===false;
const recordKey=row=>`${row.participantId}/${row.matchId}`;
// Case normalization only: never collapse dots, plus aliases or different domains.
const googleEmail=value=>typeof value==='string'&&value.length<=254&&/^[A-Za-z0-9][A-Za-z0-9._%+-]{0,63}@[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,63}$/.test(value)?value.toLowerCase():null;
const firebaseUid=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)&&!['constructor','prototype','__proto__'].includes(value);
function googleUser(user){
  if(!user)throw failure('auth-required');
  const email=googleEmail(user.email),providers=user.providerData;
  if(!firebaseUid(user.uid)||!email||user.emailVerified!==true||(user.tenantId!=null&&user.tenantId!=='')
    ||!Array.isArray(providers)||providers.filter(row=>row?.providerId==='google.com'&&googleEmail(row.email)===email).length!==1)throw failure('forbidden');
  return {uid:user.uid,email,user,fingerprint:JSON.stringify([user.uid,email,user.emailVerified,user.tenantId??null,
    providers.map(row=>[row?.providerId??null,row?.email??null])])};
}
function checkedClaims(result,context){
  // Client-decoded claims are a preflight/barrier only. Firestore Rules independently
  // authorize the signed token. Never inspect, export or retain result.token.
  const claims=result?.claims;
  if(!object(claims)||claims.sub!==context.uid||googleEmail(claims.email)!==context.email||claims.email_verified!==true
    ||claims.firebase?.sign_in_provider!=='google.com'||(own(claims.firebase,'tenant')&&claims.firebase.tenant!==''))throw failure('forbidden');
}
function authFence(sdk,auth){
  let generation=0,active=true,fault=null,resolveInitial,rejectInitial;
  const initial=new Promise((resolve,reject)=>{resolveInitial=resolve;rejectInitial=reject;});
  initial.catch(()=>{});
  const stop=sdk.onIdTokenChanged(auth,()=>{if(active){++generation;resolveInitial();}},error=>{
    if(active){++generation;fault=error||failure('auth-observer-failed');rejectInitial(fault);}
  });
  if(typeof stop!=='function')throw failure('invalid-unsubscribe');
  function assertCurrent(context){
    if(!active||fault||generation!==context.generation||auth.currentUser!==context.user)throw failure('session-changed');
    let current;try{current=googleUser(auth.currentUser);}catch{throw failure('session-changed');}
    if(current.fingerprint!==context.fingerprint)throw failure('session-changed');
  }
  async function capture(){
    await initial;
    if(fault)throw fault;
    if(!auth.currentUser)return null;
    const context={...googleUser(auth.currentUser),generation};
    const result=await sdk.getIdTokenResult(context.user);
    assertCurrent(context);checkedClaims(result,context);return context;
  }
  return {capture,assertCurrent,stop(){if(active){active=false;++generation;try{stop();}catch{}}}};
}

export class FirebaseSharedPicksError extends Error{
  constructor(code){super(code);this.name='FirebaseSharedPicksError';this.code=code;}
}
const failure=code=>new FirebaseSharedPicksError(code);
function timed(operation,timeoutMs){
  let timer;
  return Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{timer=setTimeout(()=>reject(failure('provider-timeout')),timeoutMs);})])
    .finally(()=>clearTimeout(timer));
}
function optionsValid(sdk,methods,timeoutMs){
  if(!sdk||methods.some(name=>typeof sdk[name]!=='function')||!Number.isFinite(timeoutMs)||timeoutMs<1||timeoutMs>120_000)throw TypeError('Invalid Firebase adapter dependencies.');
}
function checkedBinding(snapshot,uid,{allowUnassigned=false}={}){
  if(!snapshot.exists()){
    if(allowUnassigned)return null;
    throw failure('forbidden');
  }
  const data=snapshot.data();
  if(!exact(data,['participantId','active'])||typeof data.active!=='boolean'||!participant(data.participantId))throw failure('forbidden');
  if(!data.active){if(allowUnassigned)return null;throw failure('forbidden');}
  return {uid,participantId:data.participantId};
}

/**
 * sdk is the modular firebase/firestore exports; db/auth are initialized instances.
 * sequence is LOCAL to this provider. No shared revision/counter document exists.
 * commit is one atomic transaction of <=4 own records, never silently chunked.
 */
export function createFirebaseSharedPicksProvider({sdk,db,auth,fixtureIds,timeoutMs=15_000}={}){
  optionsValid(sdk,['doc','collection','getDocFromServer','getDocsFromServer','onSnapshot','runTransaction','serverTimestamp','Timestamp','getIdTokenResult','onIdTokenChanged'],timeoutMs);
  if(!db||!auth||typeof auth.authStateReady!=='function'||!Array.isArray(fixtureIds)||!fixtureIds.length||fixtureIds.length>10_000
    ||Array.from(fixtureIds).some(id=>!fixtureId(id))||new Set(fixtureIds).size!==fixtureIds.length)throw TypeError('Invalid Firebase provider options.');
  const fixtures=new Set(fixtureIds),states=new Map();
  const roomRef=id=>sdk.doc(db,'rooms',id);
  const memberRef=email=>sdk.doc(db,'privateGoogleMembers',email);
  const rowsRef=(id,person)=>sdk.collection(db,'rooms',id,'predictions',person,'matches');
  const rowRef=(id,person,match)=>sdk.doc(db,'rooms',id,'predictions',person,'matches',match);
  const receiptRef=(id,uid,operation)=>sdk.doc(db,'rooms',id,'mutationReceipts',uid,'operations',operation);
  function stateFor(id){
    if(!states.has(id))states.set(id,{sequence:0,records:new Map()});
    return states.get(id);
  }
  function checkRoom(snapshot,{write=false}={}){
    if(!snapshot.exists())throw failure('closed');
    const data=snapshot.data();
    if(!exact(data,['published','enabled','schemaVersion'])||data.published!==true||data.schemaVersion!==1||typeof data.enabled!=='boolean')throw failure('invalid-room');
    if(write&&data.enabled!==true)throw failure('closed');
  }
  function parseRecord(snapshot,person){
    if(!fixtures.has(snapshot.id))throw failure('invalid-record');
    const data=snapshot.data();
    if(!exact(data,['home','away','revision','mutationId','updatedAt'])||!pair([data.home,data.away])||!revision(data.revision)||data.revision<1
      ||!mutation(data.mutationId)||!(data.updatedAt instanceof sdk.Timestamp)||!Number.isFinite(data.updatedAt.toMillis()))throw failure('invalid-record');
    return {participantId:person,matchId:snapshot.id,revision:data.revision,score:[data.home,data.away],mutationId:data.mutationId};
  }
  function parseRows(snapshot,person){
    if(!serverSnapshot(snapshot)||!Array.isArray(snapshot.docs)||snapshot.docs.length>fixtures.size
      ||Array.from(snapshot.docs).some(row=>!row||typeof row.data!=='function'))throw failure('unconfirmed-snapshot');
    return Array.from(snapshot.docs).map(row=>parseRecord(row,person));
  }
  function merge(id,rows){
    const state=stateFor(id),proposed=new Map(state.records);
    for(const row of rows){
      const key=recordKey(row),before=proposed.get(key);
      if(before&&before.revision===row.revision&&(!sameScore(before.score,row.score)||before.mutationId!==row.mutationId))throw failure('record-revision-reused');
      if(!before||row.revision>before.revision)proposed.set(key,clone(row));
    }
    state.records=proposed;
  }
  function snapshot(id){
    const state=stateFor(id);
    if(state.sequence>=Number.MAX_SAFE_INTEGER-1)throw failure('sequence-exhausted');
    return {version:1,roomId:id,sequence:++state.sequence,participants:clone(FIREBASE_PARTICIPANTS),
      records:[...state.records.values()].map(({mutationId,...row})=>clone(row)).sort((a,b)=>recordKey(a).localeCompare(recordKey(b))),serverConfirmed:true};
  }
  async function load({roomId:id}={}){
    if(!roomId(id))throw failure('invalid-room-id');
    return timed(async()=>{
      const room=await sdk.getDocFromServer(roomRef(id));
      if(!serverSnapshot(room))throw failure('unconfirmed-snapshot');
      checkRoom(room);
      const queries=await Promise.all(FIREBASE_PARTICIPANTS.map(person=>sdk.getDocsFromServer(rowsRef(id,person.id))));
      const rows=queries.flatMap((query,index)=>parseRows(query,FIREBASE_PARTICIPANTS[index].id));
      merge(id,rows);return snapshot(id);
    },timeoutMs);
  }
  function subscribe({roomId:id}={},next,onError){
    if(!roomId(id)||typeof next!=='function'||typeof onError!=='function')throw TypeError('Invalid subscription.');
    let active=true,roomReady=false;
    const ready=new Set(),stops=[];
    const timer=setTimeout(()=>stopWith(failure('subscription-timeout')),timeoutMs);
    function stop(){if(!active)return;active=false;clearTimeout(timer);for(const unsubscribe of stops.splice(0))try{unsubscribe();}catch{}}
    function stopWith(error){if(!active)return;stop();try{onError(error);}catch{}}
    function emit(){
      if(!active||!roomReady||ready.size!==FIREBASE_PARTICIPANTS.length)return;
      clearTimeout(timer);
      let value;try{value=snapshot(id);}catch(error){stopWith(error);return;}
      try{next(value);}catch{/* Observers cannot break subscription cleanup. */}
    }
    function attach(ref,callback){
      const unsubscribe=sdk.onSnapshot(ref,{includeMetadataChanges:true},value=>{
        if(!active||!serverSnapshot(value))return;
        try{callback(value);}catch(error){stopWith(error);}
      },stopWith);
      if(typeof unsubscribe!=='function')throw failure('invalid-unsubscribe');
      if(active)stops.push(unsubscribe);else unsubscribe();
    }
    try{
      attach(roomRef(id),value=>{checkRoom(value);roomReady=true;emit();});
      for(const person of FIREBASE_PARTICIPANTS)attach(rowsRef(id,person.id),value=>{
        merge(id,parseRows(value,person.id));ready.add(person.id);emit();
      });
    }catch(error){stopWith(error);}
    return stop;
  }
  function checkedRequest(request){
    if(!exact(request,['version','roomId','participantId','mutationId','patches'])||request.version!==1||!roomId(request.roomId)
      ||!participant(request.participantId)||!mutation(request.mutationId)||!Array.isArray(request.patches)||request.patches.length<1
      ||request.patches.length>FIREBASE_MAX_PATCHES||new Set(Array.from(request.patches).map(row=>row?.matchId)).size!==request.patches.length
      ||Array.from(request.patches).some(row=>!exact(row,['matchId','expectedRevision','score'])||!fixtures.has(row.matchId)||!revision(row.expectedRevision)
        ||row.expectedRevision>=MAX_REVISION||!pair(row.score)))throw failure('invalid-request');
    return clone(request);
  }
  function receiptPatches(request){return request.patches.map(row=>({matchId:row.matchId,home:row.score[0],away:row.score[1],expectedRevision:row.expectedRevision}));}
  function readReceipt(value,request){
    const data=value.data();
    if(!exact(data,['participantId','recordIds','patches','createdAt'])||data.participantId!==request.participantId
      ||!(data.createdAt instanceof sdk.Timestamp)||!Number.isFinite(data.createdAt.toMillis())
      ||!Array.isArray(data.recordIds)||JSON.stringify(data.recordIds)!==JSON.stringify(request.patches.map(row=>row.matchId))
      ||!Array.isArray(data.patches)||data.patches.length!==request.patches.length)return null;
    const expected=receiptPatches(request);
    if(Array.from(data.patches).some((row,index)=>!exact(row,['matchId','home','away','expectedRevision'])
      ||row.matchId!==expected[index].matchId||row.home!==expected[index].home||row.away!==expected[index].away||row.expectedRevision!==expected[index].expectedRevision))return null;
    return data.patches.map(row=>({participantId:data.participantId,matchId:row.matchId,revision:row.expectedRevision+1,score:[row.home,row.away]}));
  }
  async function commit(input){
    const request=checkedRequest(input),envelope={serverConfirmed:true,roomId:request.roomId,participantId:request.participantId,mutationId:request.mutationId};
    const denied=code=>({ok:false,...envelope,code});
    let active=true,fence;
    return timed(async()=>{
      await auth.authStateReady();
      if(!active)throw failure('provider-timeout');
      fence=authFence(sdk,auth);
      try{
      const context=await fence.capture();
      if(!context)throw failure('auth-required');
      const {uid,email}=context;
      let result;
      try{
        result=await sdk.runTransaction(db,async transaction=>{
          fence.assertCurrent(context);
          const receipt=await transaction.get(receiptRef(request.roomId,uid,request.mutationId));
          const binding=await transaction.get(memberRef(email));
          fence.assertCurrent(context);
          // Revalidate ownership even for a lost-ACK replay; receipt namespaces stay UID.
          let identity;try{identity=checkedBinding(binding,uid);}catch{return {code:'forbidden'};}
          if(identity.participantId!==request.participantId)return {code:'forbidden'};
          if(receipt.exists()){
            const records=readReceipt(receipt,request);
            return records?{records}:{code:'invalid'};
          }
          // All reads occur before even one write, including a retry by Firestore.
          const room=await transaction.get(roomRef(request.roomId));
          const before=await Promise.all(request.patches.map(patch=>transaction.get(rowRef(request.roomId,request.participantId,patch.matchId))));
          fence.assertCurrent(context);
          try{checkRoom(room,{write:true});}catch(error){if(error.code==='closed')return {code:'closed'};throw error;}
          const plans=request.patches.map((patch,index)=>{
            const existing=before[index].exists()?parseRecord(before[index],request.participantId):null;
            return {patch,existing};
          });
          if(plans.some(({patch,existing})=>(existing?.revision||0)!==patch.expectedRevision))return {code:'conflict'};
          const records=plans.map(({patch})=>({participantId:request.participantId,matchId:patch.matchId,revision:patch.expectedRevision+1,score:[...patch.score]}));
          for(const {patch} of plans)transaction.set(rowRef(request.roomId,request.participantId,patch.matchId),{
            home:patch.score[0],away:patch.score[1],revision:patch.expectedRevision+1,mutationId:request.mutationId,updatedAt:sdk.serverTimestamp()
          });
          transaction.set(receiptRef(request.roomId,uid,request.mutationId),{
            participantId:request.participantId,recordIds:request.patches.map(row=>row.matchId),patches:receiptPatches(request),createdAt:sdk.serverTimestamp()
          });
          return {records};
        });
      }catch(error){
        if(error?.code==='permission-denied'||error?.code==='firestore/permission-denied')return denied('forbidden');
        throw error;
      }
      fence.assertCurrent(context);
      if(result.code==='conflict'){
        const current=await load({roomId:request.roomId});fence.assertCurrent(context);
        return {ok:false,...envelope,code:'conflict',snapshot:current};
      }
      if(result.code)return denied(result.code);
      // runTransaction's fulfilled Promise is the server acknowledgement, not a local listener echo.
      return {ok:true,...envelope,records:result.records};
      }finally{fence.stop();}
    },timeoutMs).finally(()=>{active=false;fence?.stop();});
  }
  return Object.freeze({load,subscribe,commit,maxPatches:FIREBASE_MAX_PATCHES});
}

/** Google session management never deletes/rewrites local predictions or assigns participants. */
export function createFirebaseGoogleSession({sdk,auth,db,timeoutMs=15_000}={}){
  optionsValid(sdk,['doc','getDocFromServer','setPersistence','onIdTokenChanged','getIdTokenResult','signInWithPopup','GoogleAuthProvider','signOut'],timeoutMs);
  if(!auth||!db||typeof auth.authStateReady!=='function'||!sdk.browserLocalPersistence)throw TypeError('Invalid Firebase session options.');
  let preparation=null,prepared=false;
  function getSignInStatus(){return {status:prepared?'ready':preparation?'preparing':'unprepared',canSignIn:prepared,connected:!!auth.currentUser};}
  function prepareSignIn(){
    if(prepared)return Promise.resolve();
    if(!preparation)preparation=timed(()=>sdk.setPersistence(auth,sdk.browserLocalPersistence),timeoutMs)
      .then(()=>{prepared=true;}).catch(error=>{preparation=null;throw error;});
    return preparation;
  }
  async function getIdentity(){
    let active=true,fence;
    return timed(async()=>{
      await auth.authStateReady();
      if(!active)throw failure('provider-timeout');
      fence=authFence(sdk,auth);
      try{
        const context=await fence.capture();
        if(!context)return null;
        const binding=await sdk.getDocFromServer(sdk.doc(db,'privateGoogleMembers',context.email));
        fence.assertCurrent(context);
        if(!serverSnapshot(binding))throw failure('unconfirmed-identity');
        return checkedBinding(binding,context.uid,{allowUnassigned:true});
      }finally{fence.stop();}
    },timeoutMs).finally(()=>{active=false;fence?.stop();});
  }
  async function signIn(){
    if(!prepared)throw failure('auth-not-prepared');
    // Must run synchronously in the click handler, before the first await/microtask.
    // Prepare persistence before enabling the button; never auto-popup after preparation.
    const googleProvider=new sdk.GoogleAuthProvider();
    if(typeof googleProvider.setCustomParameters!=='function')throw failure('auth-provider-unsupported');
    googleProvider.setCustomParameters({prompt:'select_account'});
    const popup=sdk.signInWithPopup(auth,googleProvider);
    await timed(()=>popup,timeoutMs);
    return getIdentity();
  }
  async function signOut(){return timed(()=>sdk.signOut(auth),timeoutMs);}
  function subscribeIdentity(next,onError,onStatus){
    if(typeof next!=='function'||typeof onError!=='function'||typeof onStatus!=='function')throw TypeError('Invalid auth observer.');
    let active=true,generation=0;
    const status=value=>{try{onStatus({status:value});}catch{/* UI status observer cannot prevent the account barrier. */}};
    const unsubscribe=sdk.onIdTokenChanged(auth,async user=>{
      const token=++generation;
      if(!active)return;
      const expectedUid=user?.uid||null;
      // Synchronous barrier: the UI must lock/hide A's namespace before looking up B.
      status(expectedUid?'checking':'signed-out');
      if(!expectedUid){try{next(null);}catch{}return;}
      try{
        const identity=await getIdentity();
        if(active&&token===generation&&auth.currentUser?.uid===expectedUid){
          if(identity===null){status('unassigned');next(null);}
          else if(identity.uid===expectedUid){status('ready');next(identity);}
        }
      }catch(error){if(active&&token===generation){status('error');onError(error);}}
    },error=>{if(active){++generation;status('error');onError(error);}});
    return ()=>{active=false;++generation;unsubscribe();};
  }
  return Object.freeze({prepareSignIn,getSignInStatus,getIdentity,signIn,signOut,subscribeIdentity});
}
