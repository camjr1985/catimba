/* Run ONLY against a disposable Firestore emulator (intended for isolated cloud CI). */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {test,before,beforeEach,after}=require('node:test');
const emulatorAddress=process.env.FIRESTORE_EMULATOR_HOST;
if(!emulatorAddress||! /^(?:127\.0\.0\.1|localhost):\d{2,5}$/.test(emulatorAddress))throw Error('FIRESTORE_EMULATOR_HOST must name a loopback emulator; production is forbidden.');
const [host,portText]=emulatorAddress.split(':'),port=Number(portText);
if(port<1024||port>65535)throw Error('Invalid emulator port.');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const sdk=require('firebase/firestore');
const {doc,collection,getDoc,getDocs,setDoc,deleteDoc,writeBatch,serverTimestamp,Timestamp}=sdk;
const fixtures=Array.from({length:10},(_,i)=>`brasileirao:2026:cbf:${910000+i}`);
const ROOM='brasileirao-2026',MATCH=fixtures[0],OTHER=fixtures[1];
const identities={carlinhos:'qa-carlinhos',tiba:'qa-tiba'};
let env,adapter;
const row=(db,person='carlinhos',matchId=MATCH,roomId=ROOM)=>doc(db,'rooms',roomId,'predictions',person,'matches',matchId);
const receipt=(db,uid,mutationId,roomId=ROOM)=>doc(db,'rooms',roomId,'mutationReceipts',uid,'operations',mutationId);
function transactionBatch(db,{person='carlinhos',uid=identities[person],ids=[MATCH],scores=ids.map(()=>[2,1]),expected=ids.map(()=>0),mutationId='qa-emulator-0001',roomId=ROOM,rowTransform=value=>value,receiptTransform=value=>value,omitRows=false,omitReceipt=false}={}){
  const batch=writeBatch(db),patches=ids.map((matchId,i)=>({matchId,home:scores[i][0],away:scores[i][1],expectedRevision:expected[i]}));
  if(!omitRows)patches.forEach(patch=>batch.set(row(db,person,patch.matchId,roomId),rowTransform({home:patch.home,away:patch.away,revision:patch.expectedRevision+1,mutationId,updatedAt:serverTimestamp()})));
  if(!omitReceipt)batch.set(receipt(db,uid,mutationId,roomId),receiptTransform({participantId:person,recordIds:ids,patches,createdAt:serverTimestamp()}));
  return batch;
}
const authenticated=person=>env.authenticatedContext(identities[person]||person).firestore();
async function seed(extra){
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore();
    await setDoc(doc(db,'rooms',ROOM),{published:true,enabled:true,schemaVersion:1});
    await setDoc(doc(db,'rooms','hidden-room'),{published:false,enabled:true,schemaVersion:1});
    for(const [participantId,uid]of Object.entries(identities))await setDoc(doc(db,'privateMembers',uid),{participantId,active:true});
    await setDoc(doc(db,'privateMembers','qa-inactive'),{participantId:'carlinhos',active:false});
    await setDoc(doc(db,'privateConfiguration','ownership'),{ownerUid:'qa-console-owner-only'});
    await Promise.all(fixtures.map(id=>setDoc(doc(db,'rooms',ROOM,'fixtures',id),{canonicalId:id})));
    if(extra)await extra(db);
  });
}
before(async()=>{
  env=await initializeTestEnvironment({projectId:'demo-catimba-shared-picks',firestore:{host,port,rules:fs.readFileSync(path.join(__dirname,'firestore.rules'),'utf8')}});
  adapter=await import(pathToFileURL(path.join(__dirname,'firebase-adapter.js')).href);
});
beforeEach(async()=>{await env.clearFirestore();await seed();});
after(async()=>{await env?.cleanup();});

test('public room/fixtures/predictions readable; unpublished room and room enumeration denied',async()=>{
  const db=env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db,'rooms',ROOM)));await assertSucceeds(getDocs(collection(db,'rooms',ROOM,'fixtures')));
  await assertSucceeds(getDocs(collection(db,'rooms',ROOM,'predictions','carlinhos','matches')));
  await assertFails(getDoc(doc(db,'rooms','hidden-room')));await assertFails(getDocs(collection(db,'rooms')));
  await assertFails(getDoc(doc(db,'privateConfiguration','ownership')));
  const provider=adapter.createFirebaseSharedPicksProvider({sdk,auth:{currentUser:null,authStateReady:async()=>{}},db,fixtureIds:fixtures});
  await assert.rejects(provider.load({roomId:'hidden-room'}),error=>error.code==='permission-denied');
});
test('membership: own get only; no list, other get, self-enrollment or editing',async()=>{
  const db=authenticated('carlinhos');
  await assertSucceeds(getDoc(doc(db,'privateMembers',identities.carlinhos)));
  await assertFails(getDoc(doc(db,'privateMembers',identities.tiba)));await assertFails(getDocs(collection(db,'privateMembers')));
  await assertFails(setDoc(doc(db,'privateMembers',identities.carlinhos),{participantId:'tiba',active:true}));
  await assertFails(setDoc(doc(authenticated('qa-new'),'privateMembers','qa-new'),{participantId:'carlinhos',active:true}));
});
test('visitor, unrecognized account and inactive account cannot publish',async()=>{
  for(const db of [env.unauthenticatedContext().firestore(),authenticated('qa-unrecognized'),authenticated('qa-inactive')])await assertFails(transactionBatch(db,{uid:'qa-unrecognized'}).commit());
});
test('one participant cannot publish in the other column even with forged receipt path',async()=>{
  await assertFails(transactionBatch(authenticated('carlinhos'),{person:'tiba',uid:identities.carlinhos}).commit());
  await assertFails(transactionBatch(authenticated('carlinhos'),{person:'carlinhos',uid:identities.tiba}).commit());
});
test('room is readonly; fixtures and private owner cannot be changed by editor',async()=>{
  const db=authenticated('carlinhos');
  await assertFails(setDoc(doc(db,'rooms',ROOM),{published:true,enabled:true,schemaVersion:1,ownerUid:identities.carlinhos}));
  await assertFails(setDoc(doc(db,'rooms',ROOM,'fixtures',MATCH),{canonicalId:MATCH}));
  await assertFails(setDoc(doc(db,'privateConfiguration','ownership'),{ownerUid:identities.carlinhos}));
});
test('fixture must be registered in exact room; disabled and schema-unknown rooms reject',async()=>{
  const db=authenticated('carlinhos');await assertFails(transactionBatch(db,{ids:['brasileirao:2026:cbf:999999999']}).commit());
  for(const meta of [{published:true,enabled:false,schemaVersion:1},{published:true,enabled:true,schemaVersion:2}]){
    await env.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),'rooms',ROOM),meta));
    await assertFails(transactionBatch(db).commit());
  }
});
test('published disabled room preserves both archived columns for public load/subscribe but blocks saving',async()=>{
  await assertSucceeds(transactionBatch(authenticated('carlinhos')).commit());
  await assertSucceeds(transactionBatch(authenticated('tiba'),{person:'tiba',scores:[[1,2]]}).commit());
  await env.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),'rooms',ROOM),{published:true,enabled:false,schemaVersion:1}));
  const db=env.unauthenticatedContext().firestore(),auth={currentUser:null,authStateReady:async()=>{}},provider=adapter.createFirebaseSharedPicksProvider({sdk,auth,db,fixtureIds:fixtures});
  const loaded=await provider.load({roomId:ROOM});assert.equal(loaded.records.length,2);
  let stop=()=>{};
  const observed=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{stop();reject(Error('Archived room subscription did not confirm both columns.'));},10000);
    stop=provider.subscribe({roomId:ROOM},value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});
  });stop();assert.equal(observed.records.length,2);
  const ownProvider=adapter.createFirebaseSharedPicksProvider({sdk,auth:{currentUser:{uid:identities.carlinhos},authStateReady:async()=>{}},db:authenticated('carlinhos'),fixtureIds:fixtures});
  const ack=await ownProvider.commit({version:1,roomId:ROOM,participantId:'carlinhos',mutationId:'qa-archived-save1',patches:[{matchId:MATCH,expectedRevision:1,score:[9,9]}]});
  assert.equal(ack.ok,false);assert.equal(ack.code,'closed');assert.equal((await getDoc(row(db))).data().home,2);
});
test('row without receipt and receipt without rows both fail atomically',async()=>{
  const db=authenticated('carlinhos');await assertFails(transactionBatch(db,{omitReceipt:true}).commit());await assertFails(transactionBatch(db,{omitRows:true}).commit());
  assert.equal((await getDoc(row(db))).exists(),false);
});
test('nullable pair and bounds are accepted; public row contains exact five fields',async()=>{
  const db=authenticated('carlinhos');await assertSucceeds(transactionBatch(db,{ids:[MATCH,OTHER],scores:[[0,99],[null,null]]}).commit());
  const value=(await getDoc(row(db))).data();assert.deepEqual(Object.keys(value).sort(),['home','away','revision','mutationId','updatedAt'].sort());
  assert.equal(value.updatedAt instanceof Timestamp,true);assert.equal(value.home,0);assert.equal(value.away,99);
});
test('partial, negative, oversized, fractional, boolean and string scores rejected',async()=>{
  const db=authenticated('carlinhos');for(const score of [[null,1],[-1,0],[100,0],[1.5,0],[true,0],['2',0]])await assertFails(transactionBatch(db,{scores:[score]}).commit());
});
test('extra fields, missing fields, wrong revision type and client timestamp rejected',async()=>{
  const db=authenticated('carlinhos');
  for(const transform of [value=>({...value,uid:'leaked'}),value=>{delete value.away;return value;},value=>({...value,revision:'1'}),value=>({...value,updatedAt:Timestamp.fromMillis(0)})])await assertFails(transactionBatch(db,{rowTransform:transform}).commit());
});
test('strict revision create=1 and update previous+1; no delete',async()=>{
  const db=authenticated('carlinhos');await assertFails(transactionBatch(db,{expected:[1]}).commit());
  await assertSucceeds(transactionBatch(db).commit());
  await assertFails(transactionBatch(db,{mutationId:'qa-stale-op-0002',expected:[0]}).commit());
  await assertFails(transactionBatch(db,{mutationId:'qa-jump-op-0002',expected:[2]}).commit());
  await assertSucceeds(transactionBatch(db,{mutationId:'qa-second-op-0002',expected:[1],scores:[[4,3]]}).commit());
  await assertFails(deleteDoc(row(db)));assert.equal((await getDoc(row(db))).data().revision,2);
});
test('receipt fields/score/IDs must correspond to exact after-state and cannot contain duplicates',async()=>{
  const db=authenticated('carlinhos');
  for(const transform of [value=>({...value,uid:identities.carlinhos}),value=>({...value,recordIds:[OTHER]}),value=>({...value,patches:[{...value.patches[0],home:9}]}),value=>({...value,createdAt:Timestamp.fromMillis(0)})])await assertFails(transactionBatch(db,{receiptTransform:transform}).commit());
  await assertFails(transactionBatch(db,{ids:[MATCH,MATCH]}).commit());
});
test('receipt cannot claim old unchanged row; every referenced row belongs to this atomic write',async()=>{
  const db=authenticated('carlinhos');await assertSucceeds(transactionBatch(db).commit());
  await assertFails(transactionBatch(db,{mutationId:'qa-fake-receipt2',omitRows:true}).commit());
});
test('operation receipts are private immutable get-only; clients cannot enumerate even their own',async()=>{
  const db=authenticated('carlinhos');await assertSucceeds(transactionBatch(db).commit());
  const ref=receipt(db,identities.carlinhos,'qa-emulator-0001');await assertSucceeds(getDoc(ref));
  await assertFails(getDoc(receipt(authenticated('tiba'),identities.carlinhos,'qa-emulator-0001')));
  await assertFails(getDocs(collection(db,'rooms',ROOM,'mutationReceipts',identities.carlinhos,'operations')));
  await assertFails(setDoc(ref,(await getDoc(ref)).data()));await assertFails(deleteDoc(ref));
});
test('four-record atomic batch accepted within real Rules expression and access-call limits',async()=>{
  const db=authenticated('carlinhos'),ids=fixtures.slice(0,4);
  await assertSucceeds(transactionBatch(db,{ids}).commit());
  assert.equal((await getDocs(collection(db,'rooms',ROOM,'predictions','carlinhos','matches'))).size,4);
});
test('five-record batch rejected entirely, leaving zero partial rows and no receipt',async()=>{
  const db=authenticated('carlinhos');await assertFails(transactionBatch(db,{ids:fixtures.slice(0,5)}).commit());
  assert.equal((await getDocs(collection(db,'rooms',ROOM,'predictions','carlinhos','matches'))).size,0);
  assert.equal((await getDoc(receipt(db,identities.carlinhos,'qa-emulator-0001'))).exists(),false);
});
test('two participants publish same fixture concurrently without global revision document',async()=>{
  await Promise.all(['carlinhos','tiba'].map(person=>assertSucceeds(transactionBatch(authenticated(person),{person}).commit())));
  const db=env.unauthenticatedContext().firestore();assert.equal((await getDoc(row(db,'carlinhos'))).data().revision,1);assert.equal((await getDoc(row(db,'tiba'))).data().revision,1);
  assert.equal('revision'in(await getDoc(doc(db,'rooms',ROOM))).data(),false);
});
test('real SDK adapter receipt replay confirms old op after newer edit without overwriting it',async()=>{
  const db=authenticated('carlinhos'),auth={currentUser:{uid:identities.carlinhos},authStateReady:async()=>{}},provider=adapter.createFirebaseSharedPicksProvider({sdk,auth,db,fixtureIds:fixtures});
  const original={version:1,roomId:ROOM,participantId:'carlinhos',mutationId:'qa-adapter-old001',patches:[{matchId:MATCH,expectedRevision:0,score:[2,1]}]};
  assert.equal((await provider.commit(original)).ok,true);
  assert.equal((await provider.commit({...original,mutationId:'qa-adapter-new002',patches:[{matchId:MATCH,expectedRevision:1,score:[7,6]}]})).ok,true);
  const replay=await provider.commit(original);assert.equal(replay.ok,true);assert.equal(replay.records[0].revision,1);
  assert.equal((await getDoc(row(db))).data().revision,2);assert.equal((await getDoc(row(db))).data().home,7);
});
test('real SDK simultaneous same-record transactions yield one success and one explicit conflict',async()=>{
  const auth={currentUser:{uid:identities.carlinhos},authStateReady:async()=>{}},providers=[0,1].map(()=>adapter.createFirebaseSharedPicksProvider({sdk,auth,db:authenticated('carlinhos'),fixtureIds:fixtures}));
  const a={version:1,roomId:ROOM,participantId:'carlinhos',mutationId:'qa-concurrent-001',patches:[{matchId:MATCH,expectedRevision:0,score:[1,0]}]};
  const results=await Promise.all([providers[0].commit(a),providers[1].commit({...a,mutationId:'qa-concurrent-002',patches:[{matchId:MATCH,expectedRevision:0,score:[0,1]}]})]);
  assert.equal(results.filter(result=>result.ok).length,1);assert.equal(results.filter(result=>result.code==='conflict').length,1);
});
