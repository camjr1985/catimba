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
const firestoreSdk=require('firebase/firestore');
// Auth metadata is synthetic here; Firestore uses real loopback emulator Rules.
const sdk={...firestoreSdk,getIdTokenResult:async user=>({claims:claimsForUser(user)}),onIdTokenChanged:(auth,next)=>{let active=true;queueMicrotask(()=>{if(active)next(auth.currentUser);});return()=>{active=false;};}};
const {doc,collection,getDoc,getDocs,setDoc,deleteDoc,writeBatch,serverTimestamp,Timestamp}=sdk;
const fixtures=Array.from({length:10},(_,i)=>`brasileirao:2026:cbf:${910000+i}`);
const ROOM='brasileirao-2026',MATCH=fixtures[0],OTHER=fixtures[1];
const identities={carlinhos:'qa-carlinhos',tiba:'qa-tiba'};
const emails={carlinhos:'qa.carlinhos@example.test',tiba:'qa.tiba@example.test','qa-inactive':'qa.inactive@example.test'};
const emailFor=person=>emails[person]||person+'@example.test';
const claimsFor=(person,overrides={})=>({email:emailFor(person),email_verified:true,sub:identities[person]||person,firebase:{sign_in_provider:'google.com',identities:{'google.com':['google-'+(identities[person]||person)],email:[emailFor(person)]}},...overrides});
const userFor=(person,overrides={})=>({uid:identities[person]||person,email:emailFor(person),emailVerified:true,tenantId:null,providerData:[{providerId:'google.com',email:emailFor(person)}],...overrides});
const claimsForUser=user=>({email:user.email,email_verified:user.emailVerified,sub:user.uid,firebase:{sign_in_provider:'google.com',identities:{'google.com':['google-'+user.uid],email:[user.email]}}});
let env,adapter;
const row=(db,person='carlinhos',matchId=MATCH,roomId=ROOM)=>doc(db,'rooms',roomId,'predictions',person,'matches',matchId);
const receipt=(db,uid,mutationId,roomId=ROOM)=>doc(db,'rooms',roomId,'mutationReceipts',uid,'operations',mutationId);
function transactionBatch(db,{person='carlinhos',uid=identities[person],ids=[MATCH],scores=ids.map(()=>[2,1]),expected=ids.map(()=>0),mutationId='qa-emulator-0001',roomId=ROOM,rowTransform=value=>value,receiptTransform=value=>value,omitRows=false,omitReceipt=false}={}){
  const batch=writeBatch(db),patches=ids.map((matchId,i)=>({matchId,home:scores[i][0],away:scores[i][1],expectedRevision:expected[i]}));
  if(!omitRows)patches.forEach(patch=>batch.set(row(db,person,patch.matchId,roomId),rowTransform({home:patch.home,away:patch.away,revision:patch.expectedRevision+1,mutationId,updatedAt:serverTimestamp()})));
  if(!omitReceipt)batch.set(receipt(db,uid,mutationId,roomId),receiptTransform({participantId:person,recordIds:ids,patches,createdAt:serverTimestamp()}));
  return batch;
}
const authenticated=(person,overrides={})=>env.authenticatedContext(identities[person]||person,claimsFor(person,overrides)).firestore();
async function seed(extra){
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore();
    await setDoc(doc(db,'rooms',ROOM),{published:true,enabled:true,schemaVersion:1});
    await setDoc(doc(db,'rooms','hidden-room'),{published:false,enabled:true,schemaVersion:1});
    for(const participantId of Object.keys(identities))await setDoc(doc(db,'privateGoogleMembers',emails[participantId]),{participantId,active:true});
    await setDoc(doc(db,'privateGoogleMembers',emails['qa-inactive']),{participantId:'carlinhos',active:false});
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
  await assertSucceeds(getDoc(doc(db,'privateGoogleMembers',emails.carlinhos)));
  await assertFails(getDoc(doc(db,'privateGoogleMembers',emails.tiba)));await assertFails(getDocs(collection(db,'privateGoogleMembers')));
  await assertFails(setDoc(doc(db,'privateGoogleMembers',emails.carlinhos),{participantId:'tiba',active:true}));
  await assertFails(setDoc(doc(authenticated('qa-new'),'privateGoogleMembers',emailFor('qa-new')),{participantId:'carlinhos',active:true}));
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
  const ownProvider=adapter.createFirebaseSharedPicksProvider({sdk,auth:{currentUser:userFor('carlinhos'),authStateReady:async()=>{}},db:authenticated('carlinhos'),fixtureIds:fixtures});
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
  const db=authenticated('carlinhos'),auth={currentUser:userFor('carlinhos'),authStateReady:async()=>{}},provider=adapter.createFirebaseSharedPicksProvider({sdk,auth,db,fixtureIds:fixtures});
  const original={version:1,roomId:ROOM,participantId:'carlinhos',mutationId:'qa-adapter-old001',patches:[{matchId:MATCH,expectedRevision:0,score:[2,1]}]};
  assert.equal((await provider.commit(original)).ok,true);
  assert.equal((await provider.commit({...original,mutationId:'qa-adapter-new002',patches:[{matchId:MATCH,expectedRevision:1,score:[7,6]}]})).ok,true);
  const replay=await provider.commit(original);assert.equal(replay.ok,true);assert.equal(replay.records[0].revision,1);
  assert.equal((await getDoc(row(db))).data().revision,2);assert.equal((await getDoc(row(db))).data().home,7);
});
test('real SDK simultaneous same-record transactions yield one success and one explicit conflict',async()=>{
  const auth={currentUser:userFor('carlinhos'),authStateReady:async()=>{}},providers=[0,1].map(()=>adapter.createFirebaseSharedPicksProvider({sdk,auth,db:authenticated('carlinhos'),fixtureIds:fixtures}));
  const a={version:1,roomId:ROOM,participantId:'carlinhos',mutationId:'qa-concurrent-001',patches:[{matchId:MATCH,expectedRevision:0,score:[1,0]}]};
  const results=await Promise.all([providers[0].commit(a),providers[1].commit({...a,mutationId:'qa-concurrent-002',patches:[{matchId:MATCH,expectedRevision:0,score:[0,1]}]})]);
  assert.equal(results.filter(result=>result.ok).length,1);assert.equal(results.filter(result=>result.code==='conflict').length,1);
});


// Synthetic claims below exercise server Rules; they do not prove a real Google sign-in.
test('verified Google identity required: false, string, missing and numeric verified flags denied',async()=>{
  for(const flag of [false,'true',null,1,undefined]){
    const db=authenticated('carlinhos',{email_verified:flag});
    await assertFails(getDoc(doc(db,'privateGoogleMembers',emails.carlinhos)));
    await assertFails(transactionBatch(db).commit());
  }
});

test('password, anonymous, custom and missing sign-in provider cannot use Google membership',async()=>{
  for(const firebase of [{sign_in_provider:'password'},{sign_in_provider:'anonymous'},{sign_in_provider:'custom'},{identities:{'google.com':['spoofed-link']}},null]){
    const db=authenticated('carlinhos',{firebase});
    await assertFails(getDoc(doc(db,'privateGoogleMembers',emails.carlinhos)));
    await assertFails(transactionBatch(db).commit());
  }
});

test('nonempty or malformed tenant claims cannot grant cross-tenant access',async()=>{
  for(const tenant of ['another-tenant',true,1,null]){
    const db=authenticated('carlinhos',{firebase:{sign_in_provider:'google.com',tenant}});
    await assertFails(getDoc(doc(db,'privateGoogleMembers',emails.carlinhos)));
    await assertFails(transactionBatch(db).commit());
  }
});

test('empty tenant is equivalent to absent tenant for verified Google ownership',async()=>{
  const db=authenticated('carlinhos',{firebase:{sign_in_provider:'google.com',tenant:''}});
  await assertSucceeds(getDoc(doc(db,'privateGoogleMembers',emails.carlinhos)));
  await assertSucceeds(transactionBatch(db).commit());
});

test('email must be ASCII bounded and path-safe; slash, whitespace and malformed types denied',async()=>{
  const invalid=[null,123,'',' qa.carlinhos@example.test','qa.carlinhos@example.test ','qa/carlinhos@example.test','qa\\carlinhos@example.test','qa\ncarlinhos@example.test','qa.carlinhos','qa@localhost','carlínhos@example.test','.'+'a@example.test','a'.repeat(65)+'@example.test','a@'+'a'.repeat(250)+'.test'];
  for(const email of invalid){
    const db=authenticated('carlinhos',{email});
    await assertFails(getDoc(doc(db,'privateGoogleMembers',emails.carlinhos)));
    await assertFails(transactionBatch(db).commit());
  }
});

test('uppercase verified email resolves lower-case member only; uppercase member path is denied',async()=>{
  const db=authenticated('carlinhos',{email:emails.carlinhos.toUpperCase()});
  const member=await assertSucceeds(getDoc(doc(db,'privateGoogleMembers',emails.carlinhos)));
  assert.equal(member.data().participantId,'carlinhos');
  await assertFails(getDoc(doc(db,'privateGoogleMembers',emails.carlinhos.toUpperCase())));
  await assertSucceeds(transactionBatch(db).commit());
});

test('unknown verified email can inspect only its missing member and cannot publish or enumerate',async()=>{
  const db=authenticated('qa-unlisted');
  const own=await assertSucceeds(getDoc(doc(db,'privateGoogleMembers',emailFor('qa-unlisted'))));
  assert.equal(own.exists(),false);
  await assertFails(getDoc(doc(db,'privateGoogleMembers',emails.carlinhos)));
  await assertFails(getDocs(collection(db,'privateGoogleMembers')));
  await assertFails(transactionBatch(db,{uid:'qa-unlisted'}).commit());
});

test('dot removal and plus aliases are never normalized to an allowlisted Google address',async()=>{
  for(const email of [emails.carlinhos.replace('qa.','qa'),emails.carlinhos.replace('@','+alias@')]){
    const db=authenticated('carlinhos',{email});
    assert.equal((await assertSucceeds(getDoc(doc(db,'privateGoogleMembers',email)))).exists(),false);
    await assertFails(transactionBatch(db).commit());
  }
});

test('private membership with any extra field cannot authorize even the claimed own column',async()=>{
  await env.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),'privateGoogleMembers',emails.carlinhos),{participantId:'carlinhos',active:true,uid:identities.carlinhos}));
  const db=authenticated('carlinhos');
  assert.equal((await assertSucceeds(getDoc(doc(db,'privateGoogleMembers',emails.carlinhos)))).data().active,true);
  await assertFails(transactionBatch(db).commit());
});

test('missing, inactive, wrongly typed and unknown-participant member documents cannot authorize',async()=>{
  const invalid=[{participantId:'carlinhos'},{active:true},{participantId:'carlinhos',active:false},{participantId:'carlinhos',active:'true'},{participantId:'constructor',active:true},{participantId:'__proto__',active:true},{participantId:'unknown',active:true}];
  const db=authenticated('carlinhos');
  for(const value of invalid){
    await env.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),'privateGoogleMembers',emails.carlinhos),value));
    await assertFails(transactionBatch(db).commit());
  }
});

test('member role is looked up for each write: reassignment grants only the current server column',async()=>{
  const db=authenticated('carlinhos');
  await env.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),'privateGoogleMembers',emails.carlinhos),{participantId:'tiba',active:true}));
  await assertFails(transactionBatch(db).commit());
  await assertSucceeds(transactionBatch(db,{person:'tiba',uid:identities.carlinhos}).commit());
  assert.equal((await getDoc(row(db,'tiba'))).data().revision,1);
  assert.equal((await getDoc(row(db,'carlinhos'))).exists(),false);
});

test('legacy UID membership grants nothing and is unreadable even by its own UID',async()=>{
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore();
    await deleteDoc(doc(db,'privateGoogleMembers',emails.carlinhos));
    await setDoc(doc(db,'privateMembers',identities.carlinhos),{participantId:'carlinhos',active:true});
  });
  const db=authenticated('carlinhos');
  await assertFails(getDoc(doc(db,'privateMembers',identities.carlinhos)));
  await assertFails(getDocs(collection(db,'privateMembers')));
  await assertFails(transactionBatch(db).commit());
});

test('private Google membership cannot be created, updated, deleted or listed by either participant',async()=>{
  for(const person of ['carlinhos','tiba']){
    const db=authenticated(person),ref=doc(db,'privateGoogleMembers',emails[person]);
    await assertFails(setDoc(ref,{participantId:person,active:true}));
    await assertFails(deleteDoc(ref));
    await assertFails(setDoc(doc(db,'privateGoogleMembers','new@example.test'),{participantId:person,active:true}));
    await assertFails(getDocs(collection(db,'privateGoogleMembers')));
  }
});

test('receipt reads require own Firebase UID and a verified Google claim, not just possession of UID',async()=>{
  const valid=authenticated('carlinhos');await assertSucceeds(transactionBatch(valid).commit());
  for(const claims of [{email_verified:false},{firebase:{sign_in_provider:'password'}},{email:null},{firebase:{sign_in_provider:'google.com',tenant:'other'}}]){
    const invalid=authenticated('carlinhos',claims);
    await assertFails(getDoc(receipt(invalid,identities.carlinhos,'qa-emulator-0001')));
  }
  await assertSucceeds(getDoc(receipt(valid,identities.carlinhos,'qa-emulator-0001')));
});

test('a recreated Firebase UID with the same verified email keeps the role but not former UID receipts',async()=>{
  const db=authenticated('carlinhos');await assertSucceeds(transactionBatch(db).commit());
  const nextUid='qa-recreated-carlinhos';
  const recreated=env.authenticatedContext(nextUid,{...claimsFor('carlinhos'),sub:nextUid}).firestore();
  await assertSucceeds(getDoc(doc(recreated,'privateGoogleMembers',emails.carlinhos)));
  await assertFails(getDoc(receipt(recreated,identities.carlinhos,'qa-emulator-0001')));
  await assertFails(transactionBatch(recreated,{uid:identities.carlinhos,expected:[1],mutationId:'qa-recreated-forged'}).commit());
  await assertSucceeds(transactionBatch(recreated,{uid:nextUid,expected:[1],mutationId:'qa-recreated-valid',scores:[[5,4]]}).commit());
  await assertSucceeds(getDoc(receipt(recreated,nextUid,'qa-recreated-valid')));
  assert.equal((await getDoc(row(recreated))).data().revision,2);
});

test('inactive member may read its own historical receipt but cannot make further writes',async()=>{
  const db=authenticated('carlinhos');await assertSucceeds(transactionBatch(db).commit());
  await env.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),'privateGoogleMembers',emails.carlinhos),{participantId:'carlinhos',active:false}));
  assert.equal((await assertSucceeds(getDoc(doc(db,'privateGoogleMembers',emails.carlinhos)))).data().active,false);
  await assertSucceeds(getDoc(receipt(db,identities.carlinhos,'qa-emulator-0001')));
  await assertFails(transactionBatch(db,{expected:[1],mutationId:'qa-inactive-next1'}).commit());
  assert.equal((await getDoc(row(db))).data().revision,1);
});

test('email role is global across published registered rooms; no implicit grant to unregistered fixtures',async()=>{
  const roomId='qa-second-room';
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore();await setDoc(doc(db,'rooms',roomId),{published:true,enabled:true,schemaVersion:1});
    await setDoc(doc(db,'rooms',roomId,'fixtures',MATCH),{canonicalId:MATCH});
  });
  const db=authenticated('carlinhos');
  await assertSucceeds(transactionBatch(db,{roomId}).commit());
  await assertFails(transactionBatch(db,{roomId,ids:[OTHER],mutationId:'qa-room-other001'}).commit());
  assert.equal((await getDoc(row(db,'carlinhos',MATCH,roomId))).data().revision,1);
});

test('verified Google claims do not bypass four-record cap or same-UID receipt binding',async()=>{
  const db=authenticated('carlinhos',{email:emails.carlinhos.toUpperCase()}),ids=fixtures.slice(0,4);
  await assertFails(transactionBatch(db,{ids,uid:identities.tiba}).commit());
  await assertFails(transactionBatch(db,{ids:fixtures.slice(0,5)}).commit());
  assert.equal((await getDocs(collection(db,'rooms',ROOM,'predictions','carlinhos','matches'))).size,0);
  assert.equal((await getDoc(receipt(db,identities.carlinhos,'qa-emulator-0001'))).exists(),false);
  await assertSucceeds(transactionBatch(db,{ids}).commit());
  assert.equal((await getDocs(collection(db,'rooms',ROOM,'predictions','carlinhos','matches'))).size,4);
});

test('server denies writes with wrong provider even when adapter client metadata claims Google',async()=>{
  const db=authenticated('carlinhos',{firebase:{sign_in_provider:'password'}});
  const auth={currentUser:userFor('carlinhos'),authStateReady:async()=>{}};
  const provider=adapter.createFirebaseSharedPicksProvider({sdk,auth,db,fixtureIds:fixtures});
  const ack=await provider.commit({version:1,roomId:ROOM,participantId:'carlinhos',mutationId:'qa-spoof-client001',patches:[{matchId:MATCH,expectedRevision:0,score:[3,2]}]});
  assert.equal(ack.ok,false);
  assert.equal((await getDoc(row(env.unauthenticatedContext().firestore()))).exists(),false);
});

test('real SDK adapter rejects an old receipt replay after server revokes the email binding',async()=>{
  const db=authenticated('carlinhos'),auth={currentUser:userFor('carlinhos'),authStateReady:async()=>{}};
  const provider=adapter.createFirebaseSharedPicksProvider({sdk,auth,db,fixtureIds:fixtures});
  const original={version:1,roomId:ROOM,participantId:'carlinhos',mutationId:'qa-revoked-old001',patches:[{matchId:MATCH,expectedRevision:0,score:[2,1]}]};
  assert.equal((await provider.commit(original)).ok,true);
  await env.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),'privateGoogleMembers',emails.carlinhos),{participantId:'carlinhos',active:false}));
  const replay=await provider.commit(original);assert.equal(replay.ok,false);
  assert.equal((await getDoc(row(db))).data().revision,1);
});
