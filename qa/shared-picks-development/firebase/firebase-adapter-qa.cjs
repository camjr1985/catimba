/* Synthetic modular SDK only. No account, browser, network or Firebase service. */
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const tests=[];const test=(name,run)=>tests.push({name,run});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const fixtures=Array.from({length:10},(_,i)=>`brasileirao:2026:cbf:${900000+i}`);
const MATCH=fixtures[0],OTHER=fixtures[1],ROOM='qa-shared';
const rowPath=(person,id=MATCH)=>`rooms/${ROOM}/predictions/${person}/matches/${id}`;
const receiptPath=(uid,mutation)=>`rooms/${ROOM}/mutationReceipts/${uid}/operations/${mutation}`;
const emailFor=uid=>uid==='qa-tiba'?'tiba@example.test':uid==='qa-carlinhos'?'carlinhos@example.test':'unknown@example.test';
const user=(uid='qa-carlinhos',email=emailFor(uid))=>({uid,email,emailVerified:true,providerData:[{providerId:'google.com',email}],tenantId:null});
const memberPath=email=>`privateGoogleMembers/${email.toLowerCase()}`;
const claimsFor=value=>({sub:value.uid,email:value.email,email_verified:value.emailVerified,firebase:{sign_in_provider:'google.com'}});
class Timestamp{constructor(ms){this.ms=ms;}toMillis(){return this.ms;}}
const clone=value=>value instanceof Timestamp?new Timestamp(value.ms):Array.isArray(value)?value.map(clone):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,clone(v)])):value;
function fake(){
  const remote=new Map(),versions=new Map(),events=new Set(),commits=[],requests=[];
  let now=1000,hook=null,dropAck=false,loadHook=null,txError=null;
  const auth={currentUser:user('qa-carlinhos'),authStateReady:async()=>{}},db={};
  const ref=(kind,parts)=>({kind,path:parts.join('/')});
  function put(where,data){remote.set(where,clone(data));versions.set(where,(versions.get(where)||0)+1);}
  put(`rooms/${ROOM}`,{published:true,enabled:true,schemaVersion:1});
  put('privateGoogleMembers/carlinhos@example.test',{participantId:'carlinhos',active:true});
  put('privateGoogleMembers/tiba@example.test',{participantId:'tiba',active:true});
  for(const id of fixtures)put(`rooms/${ROOM}/fixtures/${id}`,{known:true});
  function snap(reference,metadata={fromCache:false,hasPendingWrites:false}){
    const data=clone(remote.get(reference.path));
    return {id:reference.path.split('/').at(-1),metadata,exists:()=>data!==undefined,data:()=>clone(data)};
  }
  function query(reference,metadata={fromCache:false,hasPendingWrites:false}){
    return {metadata,docs:[...remote.keys()].filter(where=>where.startsWith(`${reference.path}/`)&&where.slice(reference.path.length+1).indexOf('/')<0).map(where=>snap({path:where},metadata))};
  }
  const sdk={
    Timestamp,doc:(_db,...parts)=>ref('doc',parts),collection:(_db,...parts)=>ref('collection',parts),serverTimestamp:()=>({__serverTimestamp:true}),
    getDocFromServer:async reference=>{requests.push(reference.path);if(loadHook)await loadHook(reference);return snap(reference);},
    getDocsFromServer:async reference=>{requests.push(reference.path);if(loadHook)await loadHook(reference);return query(reference);},
    onSnapshot:(reference,options,next,error)=>{assert.equal(options.includeMetadataChanges,true);const entry={reference,next,error};events.add(entry);return ()=>events.delete(entry);},
    runTransaction:async(_db,run)=>{
      if(txError)throw txError;
      for(let attempt=0;attempt<5;attempt++){
        const reads=new Map(),writes=[];let wrote=false;
        const result=await run({get:async reference=>{assert.equal(wrote,false,'all reads must precede writes');reads.set(reference.path,versions.get(reference.path)||0);return snap(reference);},set:(reference,data)=>{wrote=true;writes.push({path:reference.path,data});}});
        if(hook){const selected=hook;hook=null;await selected({reads,writes,attempt});}
        if([...reads].some(([where,version])=>(versions.get(where)||0)!==version))continue;
        const stamp=new Timestamp(++now);
        const resolve=value=>Array.isArray(value)?value.map(resolve):value&&typeof value==='object'?(value.__serverTimestamp?stamp:Object.fromEntries(Object.entries(value).map(([key,v])=>[key,resolve(v)]))):value;
        for(const write of writes)put(write.path,resolve(write.data));
        commits.push(writes.map(write=>write.path));
        if(dropAck){dropAck=false;throw Object.assign(Error('lost-after-commit'),{code:'unavailable'});}
        return result;
      }
      throw Object.assign(Error('contention'),{code:'aborted'});
    },
    browserLocalPersistence:{type:'LOCAL'},setPersistence:async()=>{},GoogleAuthProvider:class{},
    signInWithPopup:async()=>{auth.currentUser=user('qa-carlinhos');return {user:auth.currentUser};},
    signOut:async()=>{auth.currentUser=null;},
    getIdTokenResult:async value=>({claims:claimsFor(value)}),
    onIdTokenChanged:(_auth,next,error)=>{const entry={authNext:next,error};events.add(entry);queueMicrotask(()=>{if(events.has(entry))next(auth.currentUser);});return ()=>events.delete(entry);}
  };
  function broadcast(metadata){for(const entry of [...events])if(entry.reference)entry.next(entry.reference.kind==='doc'?snap(entry.reference,metadata):query(entry.reference,metadata));}
  function setRow(person,id,score,revision,mutationId='qa-seeded-0001'){put(rowPath(person,id),{home:score[0],away:score[1],revision,mutationId,updatedAt:new Timestamp(++now)});}
  return {sdk,auth,db,remote,commits,requests,events,put,setRow,broadcast,
    set hook(value){hook=value;},set dropAck(value){dropAck=value;},set loadHook(value){loadHook=value;},set txError(value){txError=value;}};
}
const request=(person='carlinhos',mutationId='qa-mutation-0001',patches=[{matchId:MATCH,expectedRevision:0,score:[2,1]}])=>({version:1,roomId:ROOM,participantId:person,mutationId,patches});
let adapter;
const provider=(env,extra={})=>adapter.createFirebaseSharedPicksProvider({sdk:env.sdk,db:env.db,auth:env.auth,fixtureIds:fixtures,...extra});

test('import has no side effects; pinned SDK and safe rule transaction cap',()=>{
  assert.equal(adapter.FIREBASE_SDK_VERSION,'13.4.0');assert.equal(adapter.FIREBASE_MAX_PATCHES,4);
  assert.throws(()=>adapter.createFirebaseSharedPicksProvider({}),TypeError);
});
test('sparse fixture IDs, scores and patch arrays fail before network or writes',async()=>{
  const env=fake();assert.throws(()=>provider(env,{fixtureIds:new Array(1)}),TypeError);
  const p=provider(env);
  await assert.rejects(p.commit(request('carlinhos','qa-sparse-score',[{matchId:MATCH,expectedRevision:0,score:new Array(2)}])),{code:'invalid-request'});
  await assert.rejects(p.commit(request('carlinhos','qa-sparse-patch',new Array(1))),{code:'invalid-request'});
  assert.equal(env.commits.length,0);assert.equal(env.requests.length,0);
});
test('public empty load contains both participants and no backend global revision',async()=>{
  const p=provider(fake()),value=await p.load({roomId:ROOM});
  assert.deepEqual(Object.keys(value).sort(),['version','roomId','sequence','participants','records','serverConfirmed'].sort());
  assert.equal(value.participants.length,2);assert.equal(value.sequence,1);assert.deepEqual(value.records,[]);
});
test('load validates canonical IDs, nullable pairs, exact fields and timestamp',async()=>{
  for(const change of [{score:[null,2]},{revision:0},{extra:true},{badTime:true}]){
    const env=fake();env.setRow('tiba',MATCH,change.score||[0,0],change.revision??1);
    const value=env.remote.get(rowPath('tiba'));if(change.extra)value.uid='must-not-be-public';if(change.badTime)value.updatedAt={ms:123};
    await assert.rejects(provider(env).load({roomId:ROOM}),{code:'invalid-record'});
  }
});
test('subscription waits for BOTH columns and ignores cache/pending events',async()=>{
  const env=fake(),p=provider(env),seen=[],errors=[];env.setRow('carlinhos',MATCH,[1,0],1);env.setRow('tiba',MATCH,[0,1],1);
  const stop=p.subscribe({roomId:ROOM},value=>seen.push(value),error=>errors.push(error));
  env.broadcast({fromCache:true,hasPendingWrites:false});env.broadcast({fromCache:false,hasPendingWrites:true});assert.equal(seen.length,0);
  const entries=[...env.events];entries[0].next({id:ROOM,metadata:{fromCache:false,hasPendingWrites:false},exists:()=>true,data:()=>({published:true,enabled:true,schemaVersion:1})});
  env.broadcast();assert.equal(seen.length,1);assert.equal(seen[0].records.length,2);assert.deepEqual(errors,[]);
  stop();assert.equal(env.events.size,0);env.broadcast();assert.equal(seen.length,1);
});
test('load and subscription share local sequence; delayed old row does not regress',async()=>{
  const env=fake(),p=provider(env),seen=[];env.setRow('carlinhos',MATCH,[1,0],1);
  const stop=p.subscribe({roomId:ROOM},value=>seen.push(value),error=>{throw error;});env.broadcast();
  env.setRow('carlinhos',MATCH,[3,0],2);env.broadcast();
  env.setRow('carlinhos',MATCH,[1,0],1);const loaded=await p.load({roomId:ROOM});
  assert.deepEqual(loaded.records[0].score,[3,0]);assert.ok(loaded.sequence>seen.at(-1).sequence);stop();
});
test('equal revision with different content fails closed',async()=>{
  const env=fake(),p=provider(env);env.setRow('carlinhos',MATCH,[1,0],1);await p.load({roomId:ROOM});
  env.setRow('carlinhos',MATCH,[3,0],1);await assert.rejects(p.load({roomId:ROOM}),{code:'record-revision-reused'});
});
test('commit writes only own records and private immutable operation receipt',async()=>{
  const env=fake(),p=provider(env),ack=await p.commit(request());
  assert.equal(ack.ok,true);assert.equal(ack.serverConfirmed,true);assert.equal(ack.records[0].revision,1);assert.equal('revision'in ack,false);
  assert.deepEqual(env.commits[0],[rowPath('carlinhos'),receiptPath('qa-carlinhos','qa-mutation-0001')]);
  assert.deepEqual(Object.keys(env.remote.get(rowPath('carlinhos'))).sort(),['home','away','revision','mutationId','updatedAt'].sort());
  assert.equal(env.remote.get(`rooms/${ROOM}`).revision,undefined);assert.equal(env.remote.has(rowPath('tiba')),false);
});
test('4 patches atomic; 5 patches and partial scores rejected before network',async()=>{
  const env=fake(),p=provider(env),patches=fixtures.slice(0,4).map(matchId=>({matchId,expectedRevision:0,score:[0,0]}));
  await p.commit(request('carlinhos','qa-batch-four',patches));assert.equal(env.commits[0].length,5);
  for(const bad of [request('carlinhos','qa-too-many-01',fixtures.slice(0,5).map(matchId=>({matchId,expectedRevision:0,score:[1,0]}))),request('carlinhos','qa-partial-001',[{matchId:MATCH,expectedRevision:1,score:[null,2]}])])await assert.rejects(p.commit(bad),{code:'invalid-request'});
  assert.equal(env.commits.length,1);
});
test('lost acknowledgement retry returns original receipt after newer same-account edit',async()=>{
  const env=fake(),p=provider(env),original=request();env.dropAck=true;
  await assert.rejects(p.commit(original),{code:'unavailable'});
  await p.commit(request('carlinhos','qa-newer-00002',[{matchId:MATCH,expectedRevision:1,score:[4,3]}]));
  const replay=await p.commit(original);assert.deepEqual(replay.records[0].score,[2,1]);assert.equal(replay.records[0].revision,1);
  assert.equal(env.remote.get(rowPath('carlinhos')).revision,2);assert.equal(env.commits.at(-1).length,0);
});
test('mutation reused for another payload cannot forge success',async()=>{
  const env=fake(),p=provider(env);await p.commit(request());
  const ack=await p.commit(request('carlinhos','qa-mutation-0001',[{matchId:MATCH,expectedRevision:0,score:[8,8]}]));
  assert.equal(ack.ok,false);assert.equal(ack.code,'invalid');assert.equal(env.remote.get(rowPath('carlinhos')).home,2);
});
test('retry by Firestore rechecks original expectedRevision, never overwrites competitor',async()=>{
  const env=fake(),p=provider(env);env.hook=()=>env.setRow('carlinhos',MATCH,[9,8],1,'qa-other-device');
  const ack=await p.commit(request());assert.equal(ack.code,'conflict');assert.equal(ack.snapshot.records[0].score[0],9);
  assert.equal(env.remote.has(receiptPath('qa-carlinhos','qa-mutation-0001')),false);
});
test('another participant or inactive/missing binding cannot write',async()=>{
  for(const kind of ['other','inactive','missing']){
    const env=fake();if(kind==='other')env.auth.currentUser=user('qa-tiba');if(kind==='inactive')env.put('privateGoogleMembers/carlinhos@example.test',{participantId:'carlinhos',active:false});if(kind==='missing')env.auth.currentUser=user('qa-unknown');
    const ack=await provider(env).commit(request());assert.equal(ack.code,'forbidden');assert.equal(env.remote.has(rowPath('carlinhos')),false);
  }
});
test('published disabled room keeps both public columns readable and blocks new commits',async()=>{
  const env=fake();env.setRow('carlinhos',MATCH,[2,1],1);env.setRow('tiba',MATCH,[1,2],1);
  env.put(`rooms/${ROOM}`,{published:true,enabled:false,schemaVersion:1});const p=provider(env),seen=[],errors=[];
  assert.equal((await p.commit(request())).code,'closed');assert.equal((await p.load({roomId:ROOM})).records.length,2);
  const stop=p.subscribe({roomId:ROOM},value=>seen.push(value),error=>errors.push(error));env.broadcast();
  assert.equal(seen.at(-1).records.length,2);assert.deepEqual(errors,[]);stop();
});
test('unpublished room or malformed enabled flag never loads public records',async()=>{
  for(const meta of [{published:false,enabled:true,schemaVersion:1},{published:true,enabled:'yes',schemaVersion:1}]){
    const env=fake();env.put(`rooms/${ROOM}`,meta);await assert.rejects(provider(env).load({roomId:ROOM}),{code:'invalid-room'});
    assert.deepEqual(env.requests,[`rooms/${ROOM}`]);
  }
});
test('timeout remains uncertain even when eventual transaction commits',async()=>{
  const env=fake(),hold=deferred(),p=provider(env,{timeoutMs:10});env.hook=()=>hold.promise;
  const attempt=p.commit(request());await assert.rejects(attempt,{code:'provider-timeout'});hold.resolve();await tick();
  const replay=await p.commit(request());assert.equal(replay.ok,true);assert.equal(env.remote.get(rowPath('carlinhos')).revision,1);
});
test('auth change while committing never acknowledges into new session',async()=>{
  const env=fake(),p=provider(env);env.hook=()=>{env.auth.currentUser=user('qa-tiba');};
  await assert.rejects(p.commit(request()),{code:'session-changed'});
});
test('server permission denial is explicit; unavailable errors are not success',async()=>{
  const env=fake();env.txError={code:'permission-denied'};assert.equal((await provider(env).commit(request())).code,'forbidden');
  env.txError={code:'unavailable'};await assert.rejects(provider(env).commit(request()),{code:'unavailable'});
});
test('subscription timeout unsubscribes; errors and late callbacks cannot leak',async()=>{
  const env=fake(),p=provider(env,{timeoutMs:5}),errors=[],seen=[];p.subscribe({roomId:ROOM},row=>seen.push(row),error=>errors.push(error));
  await new Promise(resolve=>setTimeout(resolve,15));assert.equal(errors[0].code,'subscription-timeout');assert.equal(env.events.size,0);env.broadcast();assert.equal(seen.length,0);
});
test('Google session waits for auth recovery and reads only own binding from server',async()=>{
  const env=fake(),ready=deferred();env.auth.authStateReady=()=>ready.promise;
  const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});let finished=false;
  const pending=session.getIdentity().then(value=>{finished=true;return value;});await tick();assert.equal(finished,false);assert.deepEqual(env.requests,[]);
  ready.resolve();assert.deepEqual(await pending,{uid:'qa-carlinhos',participantId:'carlinhos'});assert.deepEqual(env.requests,['privateGoogleMembers/carlinhos@example.test']);
});
test('unknown Google account is unassigned, never autoassigned; signout touches no predictions',async()=>{
  const env=fake(),session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});env.auth.currentUser=user('qa-unknown');
  assert.equal(await session.getIdentity(),null);env.setRow('carlinhos',MATCH,[5,2],1);await session.signOut();assert.equal(await session.getIdentity(),null);assert.equal(env.remote.get(rowPath('carlinhos')).home,5);
});
test('Google prepares local persistence before signIn and opens popup synchronously in click',async()=>{
  const env=fake(),calls=[];env.sdk.setPersistence=async(_auth,value)=>calls.push(value.type);env.sdk.signInWithPopup=async(_auth,google)=>{assert.equal(google instanceof env.sdk.GoogleAuthProvider,true);calls.push('popup');};
  const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});assert.deepEqual(session.getSignInStatus(),{status:'unprepared',canSignIn:false,connected:true});
  const preparing=session.prepareSignIn();assert.deepEqual(session.getSignInStatus(),{status:'preparing',canSignIn:false,connected:true});await preparing;
  assert.deepEqual(session.getSignInStatus(),{status:'ready',canSignIn:true,connected:true});assert.deepEqual(calls,['LOCAL']);
  const result=session.signIn();assert.deepEqual(calls,['LOCAL','popup'],'popup must open before signIn returns its Promise');
  assert.deepEqual(await result,{uid:'qa-carlinhos',participantId:'carlinhos'});await session.prepareSignIn();assert.deepEqual(calls,['LOCAL','popup']);
});
test('unprepared or pending persistence never opens an automatic delayed popup',async()=>{
  const env=fake(),hold=deferred(),calls=[];env.sdk.setPersistence=()=>hold.promise;env.sdk.signInWithPopup=()=>{calls.push('popup');};
  const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
  await assert.rejects(session.signIn(),{code:'auth-not-prepared'});const preparing=session.prepareSignIn();
  await assert.rejects(session.signIn(),{code:'auth-not-prepared'});hold.resolve();await preparing;await tick();assert.deepEqual(calls,[]);
});
test('failed persistence preparation is retryable and never erases or authenticates',async()=>{
  const env=fake(),calls=[];let failures=1;env.sdk.setPersistence=async()=>{if(failures--)throw Object.assign(Error('quota'),{code:'auth/web-storage-unsupported'});};
  env.sdk.signInWithPopup=async()=>calls.push('popup');const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
  await assert.rejects(session.prepareSignIn(),{code:'auth/web-storage-unsupported'});await assert.rejects(session.signIn(),{code:'auth-not-prepared'});
  assert.deepEqual(calls,[]);await session.prepareSignIn();await session.signIn();assert.deepEqual(calls,['popup']);
});
test('auth observer ignores late identity after unsubscribe and preserves failures as errors',async()=>{
  const env=fake(),session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db}),seen=[],errors=[];
  const stop=session.subscribeIdentity(value=>seen.push(value),error=>errors.push(error),()=>{}),entry=[...env.events][0];entry.authNext(env.auth.currentUser);stop();await tick();assert.deepEqual(seen,[]);
  const stop2=session.subscribeIdentity(value=>seen.push(value),error=>errors.push(error),()=>{});env.auth.currentUser=user('qa-unknown');env.put(memberPath(emailFor('qa-unknown')),{participantId:'carlinhos',active:true,extra:'invalid'});[...env.events][0].authNext(env.auth.currentUser);await tick();assert.equal(errors[0].code,'forbidden');assert.deepEqual(seen,[]);stop2();
});
test('auth A-to-B locks synchronously; pending B cannot emit after logout or C',async()=>{
  const env=fake(),session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db}),seen=[],states=[],errors=[],hold=deferred();
  const stop=session.subscribeIdentity(value=>seen.push(value),error=>errors.push(error),value=>states.push(value.status));
  const entry=[...env.events][0];entry.authNext(env.auth.currentUser);await tick();assert.equal(seen.at(-1).participantId,'carlinhos');
  env.loadHook=reference=>reference.path==='privateGoogleMembers/tiba@example.test'?hold.promise:undefined;
  env.auth.currentUser=user('qa-tiba');entry.authNext(env.auth.currentUser);assert.equal(states.at(-1),'checking');
  env.auth.currentUser=null;entry.authNext(null);assert.equal(states.at(-1),'signed-out');assert.equal(seen.at(-1),null);
  env.auth.currentUser=user('qa-carlinhos');entry.authNext(env.auth.currentUser);await tick();hold.resolve();await tick();
  assert.equal(seen.some(value=>value?.participantId==='tiba'),false);assert.equal(seen.at(-1).participantId,'carlinhos');assert.deepEqual(errors,[]);stop();
});
test('core integration receives server ack with both columns and obeys adapter batch cap',async()=>{
  const core=await import(pathToFileURL(path.resolve(__dirname,'../core/shared-picks-core.js')).href),env=fake(),p=provider(env);
  const client=core.createSharedPicksClient({provider:p,fixtureIds:fixtures,makeMutationId:()=> 'qa-core-operation'});
  await client.open({roomId:ROOM,identity:{uid:'qa-carlinhos',participantId:'carlinhos'}});client.setDraft(MATCH,[1,0]);
  assert.equal((await client.save()).ok,true);assert.equal(client.getView().saveStatus,'saved');assert.deepEqual(client.getView().predictions[MATCH].carlinhos,[1,0]);client.close();
});

test('provider and session reject missing token observer/claim dependencies without a fallback grant',()=>{
  for(const name of ['onIdTokenChanged','getIdTokenResult']){
    const env=fake();delete env.sdk[name];assert.throws(()=>provider(env),TypeError);
    assert.throws(()=>adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db}),TypeError);
  }
});
test('case normalization preserves runtime UID and reveals only exact identity fields',async()=>{
  const env=fake();env.auth.currentUser=user('qa-recreated-uid','CaRlInHoS@EXAMPLE.TEST');
  const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
  const identity=await session.getIdentity();assert.deepEqual(identity,{uid:'qa-recreated-uid',participantId:'carlinhos'});
  assert.deepEqual(env.requests,[memberPath('carlinhos@example.test')]);assert.equal(env.events.size,0);
  const ack=await provider(env).commit(request());assert.equal(ack.ok,true);
  assert.equal(env.remote.has(receiptPath('qa-recreated-uid','qa-mutation-0001')),true);
  assert.equal(JSON.stringify(ack).includes('example.test'),false);
});
test('dots and plus aliases are distinct identities and never inherit the base binding',async()=>{
  for(const email of ['car.lin.hos@example.test','carlinhos+other@example.test','carlinhos@different.test']){
    const env=fake();env.auth.currentUser=user('qa-carlinhos',email);
    const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
    assert.equal(await session.getIdentity(),null);
    assert.deepEqual(env.requests,[memberPath(email)]);assert.equal((await provider(env).commit(request())).code,'forbidden');
    assert.equal(env.remote.has(rowPath('carlinhos')),false);assert.equal(env.events.size,0);
  }
});
test('malformed email or user UID is rejected before document reads or transaction writes',async()=>{
  const users=[user('qa-carlinhos','carlinhos/else@example.test'),user('qa-carlinhos',' carlinhos@example.test'),
    user('qa-carlinhos','carlinhos@example.test '),user('qa-carlinhos','ç@example.test'),user('qa-carlinhos','a'.repeat(65)+'@example.test'),
    user('qa-carlinhos','a@'+'a'.repeat(250)+'.test'),user('../qa-carlinhos'),user('__proto__')];
  for(const selected of users){
    const env=fake();env.auth.currentUser=selected;
    const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
    await assert.rejects(session.getIdentity(),{code:'forbidden'});await assert.rejects(provider(env).commit(request()),{code:'forbidden'});
    assert.equal(env.requests.length,0);assert.equal(env.commits.length,0);assert.equal(env.events.size,0);
  }
});
test('unverified metadata, absent/mismatched Google provider and tenant are denied locally',async()=>{
  const mutations=[value=>{value.emailVerified=false;},value=>{delete value.emailVerified;},value=>{value.providerData=[];},
    value=>{value.providerData=[{providerId:'password',email:value.email}];},
    value=>{value.providerData=[{providerId:'google.com',email:'other@example.test'}];},
    value=>{value.providerData.push({...value.providerData[0]});},value=>{value.tenantId='other-tenant';}];
  for(const mutate of mutations){
    const env=fake();mutate(env.auth.currentUser);
    const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
    await assert.rejects(session.getIdentity(),{code:'forbidden'});await assert.rejects(provider(env).commit(request()),{code:'forbidden'});
    assert.equal(env.requests.length,0);assert.equal(env.commits.length,0);assert.equal(env.events.size,0);
  }
});
test('decoded token preflight rejects provider, subject, email, verification and tenant mismatch',async()=>{
  const mutations=[value=>{value.email_verified=false;},value=>{delete value.email_verified;},value=>{value.email_verified='true';},
    value=>{value.sub='other-uid';},value=>{value.email='other@example.test';},value=>{delete value.email;},
    value=>{value.firebase.sign_in_provider='password';},value=>{delete value.firebase;},value=>{value.firebase.tenant='other-tenant';},value=>{value.firebase.tenant=null;}];
  for(const mutate of mutations){
    const env=fake();env.sdk.getIdTokenResult=async selected=>{const claims=claimsFor(selected);mutate(claims);return {claims};};
    const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
    await assert.rejects(session.getIdentity(),{code:'forbidden'});await assert.rejects(provider(env).commit(request()),{code:'forbidden'});
    assert.equal(env.requests.length,0);assert.equal(env.commits.length,0);assert.equal(env.events.size,0);
  }
});
test('raw ID token is never accessed, copied or returned by adapter and session',async()=>{
  const env=fake();let rawReads=0;
  env.sdk.getIdTokenResult=async selected=>({claims:claimsFor(selected),get token(){rawReads++;throw Error('must not inspect credential');}});
  const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
  assert.deepEqual(await session.getIdentity(),{uid:'qa-carlinhos',participantId:'carlinhos'});
  assert.equal((await provider(env).commit(request())).ok,true);assert.equal(rawReads,0);assert.equal(env.events.size,0);
});
test('exact membership schema forbids extra fields, unknown participant and nonboolean active',async()=>{
  for(const data of [{participantId:'carlinhos',active:true,email:'extra@example.test'},{participantId:'unknown',active:true},
    {participantId:'carlinhos',active:1},{participantId:'carlinhos'},{}]){
    const env=fake();env.put(memberPath(emailFor('qa-carlinhos')),data);
    const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
    await assert.rejects(session.getIdentity(),{code:'forbidden'});assert.equal((await provider(env).commit(request())).code,'forbidden');
    assert.equal(env.remote.has(rowPath('carlinhos')),false);assert.equal(env.events.size,0);
  }
});
test('identity requires a confirmed server binding and rejects cached/pending responses',async()=>{
  for(const metadata of [{fromCache:true,hasPendingWrites:false},{fromCache:false,hasPendingWrites:true}]){
    const env=fake(),real=env.sdk.getDocFromServer;
    env.sdk.getDocFromServer=async reference=>({...await real(reference),metadata});
    const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
    await assert.rejects(session.getIdentity(),{code:'unconfirmed-identity'});assert.equal(env.events.size,0);
  }
});
test('same UID email/verified/provider mutation during a commit never acknowledges its previous identity',async()=>{
  for(const mutate of [value=>{value.email='other@example.test';value.providerData[0].email=value.email;},
    value=>{value.emailVerified=false;},value=>{value.providerData[0].providerId='password';}]){
    const env=fake();env.hook=()=>mutate(env.auth.currentUser);
    await assert.rejects(provider(env).commit(request()),{code:'session-changed'});assert.equal(env.events.size,0);
  }
});
test('token epoch A-to-B-to-A prevents stale commit acknowledgement even when the object returns',async()=>{
  const env=fake(),original=env.auth.currentUser;
  env.hook=()=>{
    env.auth.currentUser=user('qa-tiba');for(const entry of [...env.events])entry.authNext?.(env.auth.currentUser);
    env.auth.currentUser=original;for(const entry of [...env.events])entry.authNext?.(original);
  };
  await assert.rejects(provider(env).commit(request()),{code:'session-changed'});assert.equal(env.events.size,0);
});
test('same UID token event locks the identity observer before asynchronous membership refresh',async()=>{
  const env=fake(),seen=[],states=[],errors=[],hold=deferred();
  const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
  const stop=session.subscribeIdentity(value=>seen.push(value),error=>errors.push(error),value=>states.push(value.status));
  await tick();assert.equal(seen.at(-1)?.participantId,'carlinhos');
  const initialCount=seen.length;env.loadHook=()=>hold.promise;
  [...env.events].find(entry=>entry.authNext).authNext(env.auth.currentUser);
  assert.equal(states.at(-1),'checking');assert.equal(seen.length,initialCount);
  hold.resolve();await tick();assert.equal(states.at(-1),'ready');assert.deepEqual(errors,[]);stop();assert.equal(env.events.size,0);
});
test('identity lookup ignores same UID stale metadata after token change and unsubscribe',async()=>{
  const env=fake(),hold=deferred();env.loadHook=()=>hold.promise;
  const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
  const pending=session.getIdentity();await tick();env.auth.currentUser.emailVerified=false;
  for(const entry of [...env.events])entry.authNext?.(env.auth.currentUser);hold.resolve();
  await assert.rejects(pending,{code:'session-changed'});assert.equal(env.events.size,0);
});
test('lost-ACK receipt replay rechecks current active binding and assigned column',async()=>{
  for(const binding of [{participantId:'carlinhos',active:false},{participantId:'tiba',active:true},{participantId:'carlinhos',active:true,extra:true}]){
    const env=fake(),p=provider(env);await p.commit(request());const commits=env.commits.length;
    env.put(memberPath(emailFor('qa-carlinhos')),binding);
    const ack=await p.commit(request());assert.equal(ack.ok,false);assert.equal(ack.code,'forbidden');
    assert.equal(env.remote.get(rowPath('carlinhos')).revision,1);assert.equal(env.commits.length,commits+1);
    assert.deepEqual(env.commits.at(-1),[]);assert.equal(env.events.size,0);
  }
});
test('receipt replay remains valid when room closes but an approved binding remains active',async()=>{
  const env=fake(),p=provider(env);const original=await p.commit(request());
  env.put(`rooms/${ROOM}`,{published:true,enabled:false,schemaVersion:1});
  assert.deepEqual(await p.commit(request()),original);assert.equal(env.remote.get(rowPath('carlinhos')).revision,1);
});
test('recreated Firebase UID with same approved Google email retains role but cannot reuse prior UID receipt',async()=>{
  const env=fake(),p=provider(env);await p.commit(request());
  env.auth.currentUser=user('qa-recreated',emailFor('qa-carlinhos'));
  const conflict=await p.commit(request());assert.equal(conflict.code,'conflict');assert.equal(env.remote.has(receiptPath('qa-recreated','qa-mutation-0001')),false);
  const ack=await p.commit(request('carlinhos','qa-recreated-save',[{matchId:MATCH,expectedRevision:1,score:[3,2]}]));
  assert.equal(ack.ok,true);assert.equal(env.remote.has(receiptPath('qa-recreated','qa-recreated-save')),true);
});
test('timeout before auth recovery never starts a late private read or transaction',async()=>{
  const env=fake(),hold=deferred();env.auth.authStateReady=()=>hold.promise;
  const p=provider(env,{timeoutMs:5}),session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db,timeoutMs:5});
  const attempts=await Promise.allSettled([p.commit(request()),session.getIdentity()]);
  assert.ok(attempts.every(value=>value.status==='rejected'&&value.reason.code==='provider-timeout'));
  hold.resolve();await tick();assert.equal(env.requests.length,0);assert.equal(env.commits.length,0);assert.equal(env.events.size,0);
});
test('timeout cleans an absent initial token event and unresolved claim preflight',async()=>{
  for(const kind of ['initial','claims']){
    const env=fake(),hold=deferred();
    if(kind==='initial')env.sdk.onIdTokenChanged=(_auth,next,error)=>{const entry={authNext:next,error};env.events.add(entry);return ()=>env.events.delete(entry);};
    else env.sdk.getIdTokenResult=()=>hold.promise;
    const p=provider(env,{timeoutMs:5});await assert.rejects(p.commit(request()),{code:'provider-timeout'});
    assert.equal(env.events.size,0);assert.equal(env.commits.length,0);hold.resolve({claims:claimsFor(env.auth.currentUser)});await tick();
    assert.equal(env.commits.length,0);assert.equal(env.events.size,0);
  }
});
test('claim-fetch and observer errors do not assign a role or leak per-operation listeners',async()=>{
  for(const kind of ['claim','observer']){
    const env=fake();const error=Object.assign(Error('synthetic unavailable'),{code:'auth/network-request-failed'});
    if(kind==='claim')env.sdk.getIdTokenResult=async()=>{throw error;};
    else env.sdk.onIdTokenChanged=(_auth,next,onError)=>{const entry={authNext:next,error:onError};env.events.add(entry);queueMicrotask(()=>onError(error));return ()=>env.events.delete(entry);};
    const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
    await assert.rejects(session.getIdentity(),{code:'auth/network-request-failed'});assert.equal(env.events.size,0);assert.equal(env.requests.length,0);
  }
});
test('unknown connected Google account emits unassigned only after its own server lookup confirms absence',async()=>{
  const env=fake(),hold=deferred(),states=[],seen=[],errors=[];env.auth.currentUser=user('qa-unknown');env.loadHook=()=>hold.promise;
  const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
  const stop=session.subscribeIdentity(value=>seen.push(value),error=>errors.push(error),value=>states.push(value.status));
  await tick();assert.equal(states.at(-1),'checking');assert.deepEqual(seen,[]);assert.deepEqual(env.requests,[memberPath(emailFor('qa-unknown'))]);
  assert.equal(session.getSignInStatus().connected,true);hold.resolve();await tick();
  assert.equal(states.at(-1),'unassigned');assert.deepEqual(seen,[null]);assert.deepEqual(errors,[]);
  assert.equal(await session.getIdentity(),null);assert.equal(session.getSignInStatus().connected,true);stop();assert.equal(env.events.size,0);
});
test('an exact inactive binding is unassigned rather than a network error or signed-out account',async()=>{
  const env=fake(),states=[],seen=[],errors=[];env.put(memberPath(emailFor('qa-carlinhos')),{participantId:'carlinhos',active:false});
  const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
  const stop=session.subscribeIdentity(value=>seen.push(value),error=>errors.push(error),value=>states.push(value.status));
  await tick();assert.equal(states.at(-1),'unassigned');assert.equal(states.includes('signed-out'),false);
  assert.deepEqual(seen,[null]);assert.deepEqual(errors,[]);assert.equal(await session.getIdentity(),null);
  assert.equal((await provider(env).commit(request())).code,'forbidden');stop();assert.equal(env.events.size,0);
});
test('network, unconfirmed snapshot and malformed binding failures stay error, never unassigned',async()=>{
  for(const kind of ['network','cache','pending','malformed','wrong-active-type']){
    const env=fake(),states=[],seen=[],errors=[];
    if(kind==='network')env.sdk.getDocFromServer=async()=>{throw Object.assign(Error('offline'),{code:'unavailable'});};
    if(kind==='cache'||kind==='pending'){
      const read=env.sdk.getDocFromServer;env.sdk.getDocFromServer=async reference=>({...await read(reference),metadata:{fromCache:kind==='cache',hasPendingWrites:kind==='pending'}});
    }
    if(kind==='malformed')env.put(memberPath(emailFor('qa-carlinhos')),{participantId:'carlinhos',active:false,extra:true});
    if(kind==='wrong-active-type')env.put(memberPath(emailFor('qa-carlinhos')),{participantId:'carlinhos',active:'false'});
    const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
    const stop=session.subscribeIdentity(value=>seen.push(value),error=>errors.push(error),value=>states.push(value.status));
    await tick();assert.equal(states.at(-1),'error');assert.equal(states.includes('unassigned'),false);assert.equal(states.includes('signed-out'),false);
    assert.deepEqual(seen,[]);assert.equal(errors.length,1);assert.equal(session.getSignInStatus().connected,true);stop();assert.equal(env.events.size,0);
  }
});
test('non-Google and unverified claims cannot be labeled unassigned or request a role document',async()=>{
  for(const kind of ['unverified-user','non-google-user','unverified-token','non-google-token']){
    const env=fake(),states=[],seen=[],errors=[];
    if(kind==='unverified-user')env.auth.currentUser.emailVerified=false;
    if(kind==='non-google-user')env.auth.currentUser.providerData=[{providerId:'password',email:env.auth.currentUser.email}];
    if(kind.endsWith('token'))env.sdk.getIdTokenResult=async selected=>{
      const claims=claimsFor(selected);if(kind==='unverified-token')claims.email_verified=false;else claims.firebase.sign_in_provider='password';return {claims};
    };
    const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
    const stop=session.subscribeIdentity(value=>seen.push(value),error=>errors.push(error),value=>states.push(value.status));
    await tick();assert.equal(states.at(-1),'error');assert.equal(states.includes('unassigned'),false);assert.equal(errors[0].code,'forbidden');
    assert.deepEqual(seen,[]);assert.deepEqual(env.requests,[]);stop();assert.equal(env.events.size,0);
  }
});
test('unassigned user can sign out without retrying login or deleting either public column',async()=>{
  const env=fake(),states=[],seen=[],errors=[];env.auth.currentUser=user('qa-unknown');env.setRow('carlinhos',MATCH,[5,1],1);env.setRow('tiba',MATCH,[0,3],1);
  const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
  const stop=session.subscribeIdentity(value=>seen.push(value),error=>errors.push(error),value=>states.push(value.status));
  await tick();assert.equal(states.at(-1),'unassigned');const outer=[...env.events].find(entry=>entry.authNext);
  await session.signOut();outer.authNext(null);assert.equal(states.at(-1),'signed-out');assert.equal(seen.at(-1),null);
  assert.equal(session.getSignInStatus().connected,false);assert.equal(await session.getIdentity(),null);assert.deepEqual(errors,[]);
  assert.equal(env.remote.get(rowPath('carlinhos')).home,5);assert.equal(env.remote.get(rowPath('tiba')).away,3);stop();assert.equal(env.events.size,0);
});
test('revoked active binding transitions ready to checking to unassigned with only a public connected flag',async()=>{
  const env=fake(),states=[],seen=[],errors=[];
  const session=adapter.createFirebaseGoogleSession({sdk:env.sdk,auth:env.auth,db:env.db});
  const stop=session.subscribeIdentity(value=>seen.push(value),error=>errors.push(error),value=>states.push(value.status));
  await tick();assert.equal(states.at(-1),'ready');assert.equal(seen.at(-1).participantId,'carlinhos');
  env.put(memberPath(emailFor('qa-carlinhos')),{participantId:'carlinhos',active:false});
  [...env.events].find(entry=>entry.authNext).authNext(env.auth.currentUser);assert.equal(states.at(-1),'checking');
  await tick();assert.equal(states.at(-1),'unassigned');assert.equal(seen.at(-1),null);assert.deepEqual(errors,[]);
  assert.deepEqual(Object.keys(session.getSignInStatus()).sort(),['status','canSignIn','connected'].sort());
  assert.equal(JSON.stringify(session.getSignInStatus()).includes('qa-carlinhos'),false);
  assert.equal(JSON.stringify(session.getSignInStatus()).includes('example.test'),false);stop();assert.equal(env.events.size,0);
});

(async()=>{adapter=await import(pathToFileURL(path.resolve(__dirname,'firebase-adapter.js')).href);let passed=0;for(const {name,run}of tests){try{await run();passed++;console.log(`ok ${passed} - ${name}`);}catch(error){console.error(`FAIL - ${name}`);throw error;}}console.log(`${passed}/${tests.length} Firebase adapter cases passed (synthetic SDK).`);})().catch(error=>{console.error(error);process.exitCode=1;});
