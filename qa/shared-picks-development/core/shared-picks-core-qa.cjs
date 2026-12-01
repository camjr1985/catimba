/* Synthetic fixtures only. No browser, network, account or real participant data. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const clone=value=>JSON.parse(JSON.stringify(value));
const fixtures=['brasileirao:2026:cbf:901001','premier-league:2026:espn:90000000001','libertadores:2026:final:qa-home-qa-away'];
const [MATCH,OTHER,FINAL]=fixtures;
const participants=[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}];
const identities={carlinhos:{uid:'qa-uid-carlinhos',participantId:'carlinhos'},tiba:{uid:'qa-uid-tiba',participantId:'tiba'}};
const tests=[];
const test=(name,run)=>tests.push({name,run});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

/** Fake server, not a production adapter. Transactions, identity checks and receipts are independent of core. */
function memoryServer(){
  const rooms=new Map(),receipts=new Map(),callbacks=new Set(),bindings=new Map(Object.values(identities).map(identity=>[identity.uid,identity.participantId]));
  let queue=Promise.resolve(),transactions=0,sequence=0;
  const getRoom=roomId=>{if(!rooms.has(roomId))rooms.set(roomId,{records:new Map()});return rooms.get(roomId);};
  // Delivery sequence is an in-memory stream counter, never a persisted server room revision.
  function snapshot(roomId){const data=getRoom(roomId);return {version:1,roomId,sequence:++sequence,participants:clone(participants),records:clone([...data.records.values()]),serverConfirmed:true};}
  function broadcast(roomId){const value=snapshot(roomId);for(const subscription of callbacks)if(subscription.roomId===roomId&&subscription.enabled())subscription.next(clone(value));}
  function commit(request,uid){
    const task=queue.then(()=>{
      const envelope={serverConfirmed:true,roomId:request.roomId,participantId:request.participantId,mutationId:request.mutationId};
      const reject=code=>({ok:false,...envelope,code});
      if(bindings.get(uid)!==request.participantId)return reject('forbidden');
      if(!['qa-shared','qa-other'].includes(request.roomId)||request.version!==1||!Array.isArray(request.patches)||!request.patches.length
        ||request.patches.length>100||new Set(request.patches.map(row=>row.matchId)).size!==request.patches.length
        ||request.patches.some(row=>!fixtures.includes(row.matchId)||!Number.isSafeInteger(row.expectedRevision)||row.expectedRevision<0
          ||!Array.isArray(row.score)||row.score.length!==2||row.score.some(n=>n!==null&&(!Number.isInteger(n)||n<0||n>99))
          ||((row.score[0]===null)!==(row.score[1]===null))))return reject('invalid');
      const receiptKey=`${uid}/${request.roomId}/${request.mutationId}`,fingerprint=JSON.stringify(request),receipt=receipts.get(receiptKey);
      if(receipt)return receipt.fingerprint===fingerprint?clone(receipt.response):reject('invalid');
      const data=getRoom(request.roomId);
      if(request.patches.some(patch=>(data.records.get(`${request.participantId}/${patch.matchId}`)?.revision||0)!==patch.expectedRevision)){
        return {ok:false,...envelope,code:'conflict',snapshot:snapshot(request.roomId)};
      }
      const records=request.patches.map(patch=>({participantId:request.participantId,matchId:patch.matchId,revision:patch.expectedRevision+1,score:clone(patch.score)}));
      for(const row of records)data.records.set(`${row.participantId}/${row.matchId}`,clone(row));
      const response={ok:true,...envelope,records};
      // The deduplication receipt and patched records become visible in the SAME transaction.
      receipts.set(receiptKey,{fingerprint,response:clone(response)});transactions++;broadcast(request.roomId);
      return clone(response);
    });
    queue=task.catch(()=>{});return task;
  }
  function provider(identity){
    const surface={uid:identity?.uid||null,calls:[],loads:[],subscriptions:[],autoSnapshots:true,failBefore:false,dropAck:false,holdAck:null,transformAck:null,loadHook:null};
    surface.load=async({roomId})=>{surface.loads.push(roomId);return surface.loadHook?surface.loadHook(roomId):snapshot(roomId);};
    surface.subscribe=({roomId},next,error)=>{
      const subscription={roomId,next,error,enabled:()=>surface.autoSnapshots};callbacks.add(subscription);surface.subscriptions.push(subscription);
      return ()=>callbacks.delete(subscription);
    };
    surface.commit=async request=>{
      surface.calls.push(clone(request));
      if(surface.failBefore){surface.failBefore=false;throw Error('QA offline');}
      const response=await commit(clone(request),surface.uid);
      if(surface.holdAck){const hold=surface.holdAck;surface.holdAck=null;await hold.promise;}
      if(surface.dropAck){surface.dropAck=false;throw Error('QA acknowledgement lost after server commit');}
      return surface.transformAck?surface.transformAck(clone(response)):response;
    };
    return surface;
  }
  return {provider,snapshot,broadcast,get transactions(){return transactions;},get subscriptions(){return callbacks.size;},rooms,commit};
}
function memoryDraftStore(){
  const entries=new Map();let failing=false,writes=0;
  return {entries,get writes(){return writes;},set failing(value){failing=value;},read({roomId,participantId,uid=identities.carlinhos.uid}){return clone(entries.get(JSON.stringify([roomId,participantId,uid]))??null);},write({roomId,participantId,uid,value}){
    if(failing)throw Error('QA quota');entries.set(JSON.stringify([roomId,participantId,uid]),clone(value));writes++;return true;
  }};
}

(async()=>{
  const source=fs.readFileSync(path.join(__dirname,'shared-picks-core.js'),'utf8');
  const {createSharedPicksClient,isCanonicalSharedFixtureId}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  let sequence=0;
  const create=(server,person='carlinhos',options={})=>{
    const identity=person?identities[person]:null,provider=server.provider(identity),draftStore=memoryDraftStore();
    const client=createSharedPicksClient({provider,fixtureIds:fixtures,draftStore,makeMutationId:()=>`qa_mutation_${++sequence}`,timeoutMs:1000,...options});
    return {client,provider,draftStore,identity,open:()=>client.open({roomId:'qa-shared',identity})};
  };

  test('two authenticated participants commit simultaneously without losing either column',async()=>{
    const server=memoryServer(),a=create(server),b=create(server,'tiba');await Promise.all([a.open(),b.open()]);
    a.client.setDraft(MATCH,[0,2]);b.client.setDraft(MATCH,[3,0]);
    const [ra,rb]=await Promise.all([a.client.save(),b.client.save()]);assert.equal(ra.ok,true);assert.equal(rb.ok,true);
    assert.deepEqual(a.client.getView().predictions[MATCH],{carlinhos:[0,2],tiba:[3,0]});assert.deepEqual(b.client.getView().predictions,a.client.getView().predictions);
    assert.equal(server.transactions,2);assert.equal(a.client.getView().saveStatus,'saved');assert.equal(b.client.getView().saveStatus,'saved');
    assert.deepEqual(Object.keys(a.provider.calls[0]),['version','roomId','participantId','mutationId','patches']);
    assert.deepEqual(Object.keys(a.provider.calls[0].patches[0]),['matchId','expectedRevision','score']);
  });
  test('same participant and match conflict preserves the losing draft and requires explicit resolution',async()=>{
    const server=memoryServer(),a=create(server),b=create(server);await Promise.all([a.open(),b.open()]);
    a.client.setDraft(MATCH,[1,0]);b.client.setDraft(MATCH,[0,0]);
    a.provider.autoSnapshots=false;b.provider.autoSnapshots=false;
    assert.equal((await a.client.save()).ok,true);
    assert.equal((await b.client.save()).code,'conflict');assert.equal(b.client.getView().saveStatus,'conflict');
    assert.deepEqual(b.client.getView().drafts[0].score,[0,0]);assert.deepEqual(b.client.getView().drafts[0].conflict.remote.score,[1,0]);
    assert.equal((await b.client.save()).code,'conflict');assert.equal(b.provider.calls.length,1);
    assert.equal(b.client.resolveConflict(MATCH,'keep-local').ok,true);assert.equal((await b.client.save()).ok,true);
    assert.equal(b.provider.calls[1].patches[0].expectedRevision,1);assert.deepEqual(server.snapshot('qa-shared').records[0].score,[0,0]);
  });
  test('use-remote resolution discards only the explicitly selected local draft',async()=>{
    const server=memoryServer(),a=create(server),b=create(server);await Promise.all([a.open(),b.open()]);
    a.client.setDraft(MATCH,[4,1]);b.client.setDraft(MATCH,[1,1]);b.client.setDraft(OTHER,[2,2]);await a.client.save();
    assert.equal(b.client.resolveConflict(MATCH,'use-remote').ok,true);assert.deepEqual(b.client.getView().drafts.map(row=>row.matchId),[OTHER]);
    assert.deepEqual(b.client.getView().predictions[MATCH].carlinhos,[4,1]);assert.equal(b.client.getView().saveStatus,'draft');
  });
  test('multi-record transaction fails atomically when one expected revision is stale',async()=>{
    const server=memoryServer(),a=create(server),b=create(server);await Promise.all([a.open(),b.open()]);
    b.provider.autoSnapshots=false;a.client.setDraft(MATCH,[1,0]);b.client.setDraft(MATCH,[2,0]);b.client.setDraft(OTHER,[7,7]);
    await a.client.save();assert.equal((await b.client.save()).code,'conflict');
    assert.equal(server.snapshot('qa-shared').records.some(row=>row.matchId===OTHER),false);assert.equal(b.client.getView().drafts.length,2);
  });
  test('manual save can select one fixture without uploading any other draft',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[2,1]);a.client.setDraft(OTHER,[3,1]);
    await a.client.save([MATCH]);assert.equal(server.snapshot('qa-shared').records.length,1);assert.deepEqual(a.client.getView().drafts.map(row=>row.matchId),[OTHER]);
    assert.equal(a.client.getView().saveStatus,'draft');assert.equal((await a.client.save([MATCH])).code,'invalid-selection');
  });
  test('offline failure keeps the draft and retries the EXACT mutation and expected revisions',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[0,0]);a.provider.failBefore=true;
    assert.equal((await a.client.save()).code,'commit-unconfirmed');assert.equal(a.client.getView().saveStatus,'retry-required');
    assert.equal((await a.client.save()).code,'retry-required');assert.equal(server.transactions,0);
    assert.equal((await a.client.retry()).ok,true);assert.deepEqual(a.provider.calls[0],a.provider.calls[1]);
    assert.deepEqual(a.client.getView().predictions[MATCH].carlinhos,[0,0]);assert.equal(server.transactions,1);
  });
  test('lost acknowledgement with a realtime echo is NOT shown as saved; retry deduplicates',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[0,0]);a.provider.dropAck=true;
    await a.client.save();assert.equal(server.transactions,1);assert.equal(a.client.getView().saveStatus,'retry-required');assert.equal(a.client.getView().drafts.length,1);
    assert.equal(a.client.getView().lastSaved,null);assert.equal((await a.client.retry()).ok,true);assert.equal(server.transactions,1);
    assert.equal(a.client.getView().saveStatus,'saved');assert.deepEqual(a.provider.calls[0],a.provider.calls[1]);
  });
  test('pending mutation persists across client restart and remains idempotent',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[5,0]);a.provider.dropAck=true;await a.client.save();a.client.close();
    const b=create(server,'carlinhos',{draftStore:a.draftStore});await b.open();assert.equal(b.client.getView().saveStatus,'retry-required');
    assert.equal((await b.client.retry()).ok,true);assert.equal(server.transactions,1);assert.deepEqual(a.provider.calls[0],b.provider.calls[0]);
  });
  test('editing during the save keeps the new draft after the old server acknowledgement',async()=>{
    const server=memoryServer(),a=create(server),hold=deferred();await a.open();a.client.setDraft(MATCH,[1,0]);a.provider.holdAck=hold;
    const saving=a.client.save();await tick();assert.equal(a.client.getView().saveStatus,'saving');
    a.client.setDraft(MATCH,[2,0]);assert.equal((await a.client.save()).code,'already-saving');hold.resolve();await saving;
    assert.deepEqual(a.client.getView().predictions[MATCH].carlinhos,[1,0]);assert.deepEqual(a.client.getView().drafts[0].score,[2,0]);
    assert.equal(a.client.getView().drafts[0].baseRevision,1);assert.equal(a.client.getView().saveStatus,'draft');
    await a.client.save();assert.deepEqual(a.client.getView().predictions[MATCH].carlinhos,[2,0]);
  });
  test('delayed successful ack cannot erase a draft when a later same-person write already arrived',async()=>{
    const server=memoryServer(),a=create(server),b=create(server),hold=deferred();await Promise.all([a.open(),b.open()]);
    a.client.setDraft(MATCH,[1,0]);a.provider.holdAck=hold;const first=a.client.save();await tick();
    b.client.setDraft(MATCH,[8,0]);await b.client.save();hold.resolve();assert.equal((await first).ok,true);
    assert.equal(a.client.getView().saveStatus,'conflict');assert.deepEqual(a.client.getView().drafts[0].score,[1,0]);
    assert.deepEqual(a.client.getView().predictions[MATCH].carlinhos,[8,0]);assert.equal(a.client.getView().drafts[0].baseRevision,1);
  });
  test('timeout keeps the request uncertain and a late backend success deduplicates on retry',async()=>{
    const server=memoryServer(),a=create(server,'carlinhos',{timeoutMs:15}),hold=deferred();await a.open();a.client.setDraft(MATCH,[2,2]);a.provider.holdAck=hold;
    assert.equal((await a.client.save()).code,'commit-timeout');assert.equal(a.client.getView().saveStatus,'retry-required');assert.equal(server.transactions,1);
    hold.resolve();await tick();assert.equal(a.client.getView().saveStatus,'retry-required');
    assert.equal((await a.client.retry()).ok,true);assert.equal(server.transactions,1);
  });
  test('cache-only or mismatched acknowledgement never earns the server-saved status',async()=>{
    for(const tamper of [ack=>({...ack,serverConfirmed:false}),ack=>({...ack,roomId:'qa-other'}),ack=>({...ack,participantId:'tiba'}),ack=>({...ack,mutationId:'different_mutation'}),ack=>({...ack,records:[]}),ack=>({...ack,records:ack.records.map(row=>({...row,score:[99,99]}))})]){
      const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[0,1]);a.provider.transformAck=tamper;
      assert.equal((await a.client.save()).code,'invalid-acknowledgement');assert.equal(a.client.getView().saveStatus,'retry-required');assert.equal(a.client.getView().drafts.length,1);
      a.provider.transformAck=null;assert.equal((await a.client.retry()).ok,true);assert.equal(server.transactions,1);
    }
  });
  test('public read-only clients see both columns and cannot draft, save, retry or resolve',async()=>{
    const server=memoryServer(),a=create(server),publicClient=create(server,null);await Promise.all([a.open(),publicClient.open()]);
    a.client.setDraft(MATCH,[1,0]);await a.client.save();assert.deepEqual(publicClient.client.getView().predictions[MATCH].carlinhos,[1,0]);
    assert.equal(publicClient.client.setDraft(MATCH,[9,9]).code,'readonly');assert.equal((await publicClient.client.save()).code,'readonly');
    assert.equal((await publicClient.client.retry()).code,'readonly');assert.equal(publicClient.client.resolveConflict(MATCH,'keep-local').code,'readonly');
    assert.equal(publicClient.provider.calls.length,0);assert.equal(publicClient.client.getView().saveStatus,'readonly');
  });
  test('spoofing the client identity does not bypass the independently enforced server owner binding',async()=>{
    const server=memoryServer(),a=create(server);await a.client.open({roomId:'qa-shared',identity:identities.tiba});a.client.setDraft(MATCH,[9,0]);
    assert.equal((await a.client.save()).code,'forbidden');assert.equal(server.transactions,0);assert.equal(a.client.getView().drafts.length,1);
    assert.equal(a.client.getView().pending,null);assert.equal(a.client.getView().saveStatus,'draft');
  });
  test('identity switch and signout preserve hidden private drafts and scope new edits',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[0,0]);
    await a.client.setIdentity(null);assert.equal(a.client.getView().drafts.length,0);assert.equal(a.client.getView().saveStatus,'readonly');
    a.provider.uid=identities.tiba.uid;await a.client.setIdentity(identities.tiba);a.client.setDraft(MATCH,[1,null]);
    assert.deepEqual(a.client.getView().drafts[0].score,[1,null]);assert.equal(a.client.getView().identity.participantId,'tiba');
    a.provider.uid=identities.carlinhos.uid;await a.client.setIdentity(identities.carlinhos);assert.deepEqual(a.client.getView().drafts[0].score,[0,0]);
    assert.equal(server.transactions,0);assert.equal(a.draftStore.entries.size,2);
  });
  test('old-room callbacks and an older load cannot replace the current room',async()=>{
    const server=memoryServer(),a=create(server),load=deferred();a.provider.loadHook=()=>load.promise;
    const opening=a.open();await tick();const oldSubscription=a.provider.subscriptions[0];
    a.provider.loadHook=null;await a.client.open({roomId:'qa-other',identity:a.identity});
    const bad=server.snapshot('qa-shared');bad.sequence=50;bad.records=[{participantId:'tiba',matchId:MATCH,revision:1,score:[7,7]}];
    oldSubscription.next(bad);oldSubscription.error(Error('late'));load.resolve(bad);assert.equal((await opening).code,'stale-session');
    assert.equal(a.client.getView().roomId,'qa-other');assert.deepEqual(a.client.getView().records,[]);assert.equal(server.subscriptions,1);
  });
  test('a commit response from a previous identity is retained for retry without changing the new view',async()=>{
    const server=memoryServer(),a=create(server),hold=deferred();await a.open();a.client.setDraft(MATCH,[6,0]);a.provider.holdAck=hold;
    const saving=a.client.save();await tick();await a.client.setIdentity(null);hold.resolve();assert.equal((await saving).code,'stale-session');
    assert.equal(a.client.getView().saveStatus,'readonly');assert.equal(a.client.getView().drafts.length,0);
    await a.client.setIdentity(a.identity);assert.equal(a.client.getView().saveStatus,'retry-required');assert.equal((await a.client.retry()).ok,true);assert.equal(server.transactions,1);
  });
  test('close unsubscribes, ignores all late callbacks, and does not delete drafts',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(FINAL,[null,0]);const old=a.provider.subscriptions[0],writes=a.draftStore.writes;
    a.client.close();assert.equal(server.subscriptions,0);old.next(server.snapshot('qa-shared'));old.error(Error('late'));
    assert.equal(a.client.getView().connection,'closed');assert.equal(a.draftStore.writes,writes);
    await a.open();assert.deepEqual(a.client.getView().drafts[0].score,[null,0]);
  });
  test('out-of-order snapshots are discarded; identical stream sequence cannot silently change data',async()=>{
    const server=memoryServer(),a=create(server);await a.open();const old=server.snapshot('qa-shared');a.client.setDraft(MATCH,[3,0]);await a.client.save();
    const sequence=a.client.getView().sequence;a.provider.subscriptions[0].next(old);assert.equal(a.client.getView().sequence,sequence);assert.deepEqual(a.client.getView().predictions[MATCH].carlinhos,[3,0]);
    const reused=server.snapshot('qa-shared');reused.sequence=sequence;reused.records.push({participantId:'tiba',matchId:OTHER,revision:1,score:[9,9]});a.provider.subscriptions[0].next(reused);
    assert.equal(a.client.getView().error,'snapshot-sequence-reused');assert.equal(a.client.getView().records.length,1);
  });
  test('snapshot validation is atomic for wrong room, roster, fixture, scores, duplicate and invalid revisions',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[1,0]);await a.client.save();
    const before=a.client.getView().predictions,base=server.snapshot('qa-shared');
    const corrupt=[
      value=>{value.roomId='qa-other';},value=>{value.serverConfirmed=false;},value=>{value.participants[0].id='outsider';},value=>{value.participants[0].name='Different';},
      value=>{value.records[0].score=[-1,0];},value=>{value.records[0].score=[100,0];},value=>{value.records[0].score=['0',0];},value=>{value.records[0].score=[false,0];},
      value=>{value.records[0].revision=0;},value=>{value.records[0].revision=1.5;},value=>{value.records[0].revision=Number.MAX_SAFE_INTEGER+1;},value=>{value.sequence=Number.MAX_SAFE_INTEGER+1;},
      value=>{value.records[0].participantId='constructor';},value=>{value.records[0].matchId=901001;},value=>{value.records[0].matchId='brasileirao:2026:cbf:999999';},
      value=>{value.records.push(clone(value.records[0]));},value=>{value.unexpected='extra';}
    ];
    for(const change of corrupt){const value=clone(base);value.sequence+=10;change(value);a.provider.subscriptions[0].next(value);assert.equal(a.client.getView().error,'invalid-snapshot');assert.deepEqual(a.client.getView().predictions,before);}
  });
  test('newer snapshots may never drop known records or change scores without changing their record revision',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[0,0]);await a.client.save();
    const missing=server.snapshot('qa-shared');missing.records=[];a.provider.subscriptions[0].next(missing);
    assert.equal(a.client.getView().records.length,1);
    const changed=server.snapshot('qa-shared');changed.records[0].score=[2,2];a.provider.subscriptions[0].next(changed);
    assert.equal(a.client.getView().error,'snapshot-regression');assert.deepEqual(a.client.getView().predictions[MATCH].carlinhos,[0,0]);
  });
  test('zero and null remain distinct through drafts, persistence, commit, subscription and clearing',async()=>{
    const server=memoryServer(),a=create(server),b=create(server,null);await Promise.all([a.open(),b.open()]);
    for(const score of [[0,0],[99,99],[null,null]]){
      assert.equal(a.client.setDraft(MATCH,score).ok,true);assert.deepEqual(a.draftStore.read({roomId:'qa-shared',participantId:'carlinhos'}).drafts[0].score,score);
      assert.equal((await a.client.save()).ok,true);assert.deepEqual(b.client.getView().predictions[MATCH].carlinhos,score);
    }
    assert.equal(server.snapshot('qa-shared').records.length,1);assert.equal(server.snapshot('qa-shared').records[0].revision,3);
  });
  test('noncanonical IDs and malformed scores never create drafts or cause remote requests',async()=>{
    const server=memoryServer(),a=create(server);await a.open();
    for(const id of [901001,'901001',' legacy:37-0','legacy:37-0','brasileirao:2026:cbf:901001 ','BRASILEIRAO:2026:cbf:901001','__proto__',MATCH+'/x'])assert.equal(a.client.setDraft(id,[0,0]).code,'invalid-draft');
    for(const score of [[-1,0],[100,0],[1.5,0],['0',0],[undefined,0],[NaN,0],[Infinity,0],[false,0],[0],[0,0,0],new Array(2),[0,,],null])assert.equal(a.client.setDraft(MATCH,score).code,'invalid-draft');
    assert.equal(a.client.getView().drafts.length,0);assert.equal(a.provider.calls.length,0);
    for(const id of fixtures)assert.equal(isCanonicalSharedFixtureId(id),true);
    for(const id of [123,'legacy:37-0','test:2026:espn:2/3','a:26:espn:2'])assert.equal(isCanonicalSharedFixtureId(id),false);
  });
  test('draft storage quota failure remains visible without losing the memory draft or claiming durability',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.draftStore.failing=true;
    assert.equal(a.client.setDraft(MATCH,[0,1]).draftPersistence,'failed');assert.deepEqual(a.client.getView().drafts[0].score,[0,1]);
    a.provider.failBefore=true;await a.client.save();assert.equal(a.client.getView().saveStatus,'retry-required');assert.equal(a.client.getView().draftPersistence,'failed');
    a.draftStore.failing=false;assert.equal((await a.client.retry()).ok,true);assert.equal(a.client.getView().draftPersistence,'persisted');
  });
  test('corrupt local draft data is not activated or overwritten automatically',async()=>{
    const server=memoryServer(),store=memoryDraftStore(),corrupt={version:1,unknown:'preserve for recovery'},storeKey=JSON.stringify(['qa-shared','carlinhos',identities.carlinhos.uid]);store.entries.set(storeKey,clone(corrupt));
    const a=create(server,'carlinhos',{draftStore:store});await a.open();assert.equal(a.client.getView().draftError,'invalid-local-drafts');assert.equal(a.client.getView().drafts.length,0);
    a.client.setDraft(MATCH,[2,1]);assert.deepEqual(store.entries.get(storeKey),corrupt);assert.equal(a.client.getView().draftPersistence,'failed');
    assert.deepEqual(a.client.getView().drafts[0].score,[2,1]);
  });
  test('memory-only mode is explicit and cleanup does not erase its drafts',async()=>{
    const server=memoryServer(),a=create(server,'carlinhos',{draftStore:undefined});await a.open();a.client.setDraft(MATCH,[3,null]);
    assert.equal(a.client.getView().draftPersistence,'memory-only');a.client.close();await a.open();assert.deepEqual(a.client.getView().drafts[0].score,[3,null]);
  });
  test('read-only view and exported snapshots are defensive copies',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[1,0]);let view=a.client.getView();view.drafts[0].score[0]=99;view.identity.participantId='tiba';view.participants[0].name='Changed';
    assert.deepEqual(a.client.getView().drafts[0].score,[1,0]);assert.equal(a.client.getView().identity.participantId,'carlinhos');await a.client.save();
    view=a.client.getView();view.predictions[MATCH].carlinhos[0]=99;view.records[0].score[0]=99;assert.deepEqual(a.client.getView().predictions[MATCH].carlinhos,[1,0]);
  });
  test('failing observers cannot interrupt saving and unsubscribe stops further notifications',async()=>{
    const server=memoryServer(),a=create(server);let updates=0;const stop=a.client.subscribe(()=>{updates++;throw Error('QA observer');});await a.open();a.client.setDraft(MATCH,[0,1]);assert.equal((await a.client.save()).ok,true);
    const count=updates;stop();a.client.setDraft(OTHER,[1,1]);assert.equal(updates,count);
  });
  test('offline initial load permits drafting but blocks save until server baseline is available',async()=>{
    const server=memoryServer(),a=create(server);a.provider.loadHook=()=>Promise.reject(Error('offline'));assert.equal((await a.open()).code,'load-failed');
    a.client.setDraft(MATCH,[1,0]);assert.equal((await a.client.save()).code,'server-not-loaded');assert.equal(a.provider.calls.length,0);
    a.provider.loadHook=null;await a.open();assert.equal((await a.client.save()).ok,true);
  });
  test('newer subscription wins over a stale initial load and load failure does not invalidate it',async()=>{
    const server=memoryServer(),a=create(server),b=create(server,'tiba'),load=deferred();a.provider.loadHook=()=>load.promise;
    const opening=a.open();await tick();await b.open();b.client.setDraft(MATCH,[2,0]);await b.client.save();load.resolve({version:1,roomId:'qa-shared',sequence:0,participants,records:[],serverConfirmed:true});
    assert.equal((await opening).code,'out-of-order');assert.equal(a.client.getView().connection,'online');assert.deepEqual(a.client.getView().predictions[MATCH].tiba,[2,0]);
    const failed=deferred();a.provider.loadHook=()=>failed.promise;const again=a.open();await tick();server.broadcast('qa-shared');failed.reject(Error('lost load'));
    assert.equal((await again).code,'subscription-loaded');assert.equal(a.client.getView().connection,'online');
  });
  test('provider must deduplicate identical mutation and reject a reused mutation with different patches',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[1,0]);await a.client.save();const request=clone(a.provider.calls[0]);
    assert.equal((await server.commit(request,a.identity.uid)).ok,true);request.patches[0].score=[7,7];
    assert.equal((await server.commit(request,a.identity.uid)).code,'invalid');assert.equal(server.transactions,1);
  });
  test('constructor and public API options reject malformed rooms, identities and catalogs',async()=>{
    const server=memoryServer(),provider=server.provider(identities.carlinhos);
    for(const catalog of [[],[MATCH,MATCH],[123],new Array(1),['legacy:37-0']])assert.throws(()=>createSharedPicksClient({provider,fixtureIds:catalog}),TypeError);
    assert.throws(()=>createSharedPicksClient({provider:{},fixtureIds:fixtures}),TypeError);
    assert.throws(()=>createSharedPicksClient({provider,fixtureIds:fixtures,timeoutMs:0}),TypeError);
    const a=create(server);await assert.rejects(a.client.open({roomId:'../room'}),TypeError);
    for(const identity of [{uid:'qa',participantId:'guest'},{uid:'',participantId:'carlinhos'},{uid:'qa\n',participantId:'carlinhos'},{uid:'qa',participantId:'carlinhos',admin:true}])await assert.rejects(a.client.open({roomId:'qa-shared',identity}),TypeError);
    assert.equal(a.client.setDraft(MATCH,[0,0]).code,'closed');
  });
  test('two devices for the same participant can save different matches concurrently',async()=>{
    const server=memoryServer(),a=create(server),b=create(server);await Promise.all([a.open(),b.open()]);
    a.client.setDraft(MATCH,[0,1]);b.client.setDraft(OTHER,[1,0]);const outcomes=await Promise.all([a.client.save(),b.client.save()]);
    assert.equal(outcomes.every(row=>row.ok),true);assert.equal(server.snapshot('qa-shared').records.length,2);
    assert.equal(server.snapshot('qa-shared').records.every(row=>row.revision===1),true);
  });
  test('partial local scores survive restart; only explicitly selected complete matches may be sent',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[null,2]);a.client.setDraft(OTHER,[0,null]);a.client.setDraft(FINAL,[0,0]);
    assert.deepEqual(await a.client.save(),{ok:false,code:'incomplete-score',matchIds:[MATCH,OTHER]});assert.equal(a.provider.calls.length,0);
    a.client.close();const b=create(server,'carlinhos',{draftStore:a.draftStore});await b.open();
    assert.deepEqual(b.client.getView().drafts.find(row=>row.matchId===MATCH).score,[null,2]);
    assert.equal((await b.client.save([FINAL])).ok,true);assert.equal(server.snapshot('qa-shared').records.length,1);
    assert.equal(b.client.getView().saveStatus,'draft');assert.equal(b.client.getView().drafts.length,2);
  });
  test('drafts are isolated by UID even if a different Google account presents the same participant ID',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[6,null]);
    const different={uid:'qa-different-google-account',participantId:'carlinhos'};a.provider.uid=different.uid;
    await a.client.setIdentity(different);assert.deepEqual(a.client.getView().drafts,[]);a.client.setDraft(OTHER,[9,0]);
    assert.equal((await a.client.save()).code,'forbidden');
    a.provider.uid=a.identity.uid;await a.client.setIdentity(a.identity);assert.deepEqual(a.client.getView().drafts.map(row=>row.matchId),[MATCH]);
    assert.deepEqual(a.client.getView().drafts[0].score,[6,null]);assert.equal(a.draftStore.entries.size,2);
  });
  test('provider batch capability rejects oversize selection before any transaction and never splits it',async()=>{
    const server=memoryServer(),provider=server.provider(identities.carlinhos);provider.maxPatches=2;
    const client=createSharedPicksClient({provider,fixtureIds:fixtures,makeMutationId:()=>`qa_mutation_${++sequence}`});await client.open({roomId:'qa-shared',identity:identities.carlinhos});
    for(const id of fixtures)client.setDraft(id,[0,0]);assert.deepEqual(await client.save(),{ok:false,code:'batch-too-large',maxPatches:2});
    assert.equal(client.getView().maxPatches,2);assert.equal(provider.calls.length,0);assert.equal((await client.save([MATCH,OTHER])).ok,true);
    assert.equal(provider.calls.length,1);assert.equal(client.getView().drafts.length,1);
  });
  test('per-record revision is independent of the local stream sequence and has no global server revision',async()=>{
    const server=memoryServer(),a=create(server);a.provider.loadHook=()=>({version:1,roomId:'qa-shared',sequence:0,participants,records:[{participantId:'tiba',matchId:MATCH,revision:57,score:[0,0]}],serverConfirmed:true});
    assert.equal((await a.open()).ok,true);assert.equal(a.client.getView().sequence,0);assert.equal(a.client.getView().records[0].revision,57);
    assert.equal(Object.hasOwn(a.client.getView(),'revision'),false);
  });
  test('receipt recovery after a later same-person write confirms the original without replacing newer remote data',async()=>{
    const server=memoryServer(),a=create(server),b=create(server);await Promise.all([a.open(),b.open()]);a.client.setDraft(MATCH,[1,0]);a.provider.dropAck=true;
    await a.client.save();b.client.setDraft(MATCH,[2,0]);await b.client.save();assert.equal(server.transactions,2);
    assert.equal((await a.client.retry()).ok,true);assert.equal(server.transactions,2);assert.equal(a.client.getView().saveStatus,'conflict');
    assert.deepEqual(a.client.getView().drafts[0].score,[1,0]);assert.deepEqual(a.client.getView().predictions[MATCH].carlinhos,[2,0]);
  });
  test('an invalid conflict response keeps the original pending mutation for recovery',async()=>{
    const server=memoryServer(),a=create(server),b=create(server);await Promise.all([a.open(),b.open()]);a.provider.autoSnapshots=false;
    a.client.setDraft(MATCH,[1,0]);b.client.setDraft(MATCH,[2,0]);await b.client.save();
    a.provider.transformAck=ack=>({...ack,snapshot:{...ack.snapshot,roomId:'qa-other'}});
    assert.equal((await a.client.save()).code,'invalid-conflict');assert.equal(a.client.getView().saveStatus,'retry-required');
    a.provider.transformAck=null;assert.equal((await a.client.retry()).code,'conflict');assert.equal(a.client.getView().saveStatus,'conflict');
  });
  test('load cache metadata is rejected and cannot establish a server baseline',async()=>{
    const server=memoryServer(),a=create(server);a.provider.loadHook=()=>({...server.snapshot('qa-shared'),serverConfirmed:false});
    assert.equal((await a.open()).code,'invalid-snapshot');a.client.setDraft(MATCH,[0,0]);assert.equal((await a.client.save()).code,'server-not-loaded');
    assert.equal(a.client.getView().lastSaved,null);assert.equal(a.provider.calls.length,0);
  });
  test('sparse selections are rejected and restored pending envelopes must agree with their draft generation',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[1,0]);
    assert.equal((await a.client.save(new Array(1))).code,'invalid-selection');a.provider.failBefore=true;await a.client.save();a.client.close();
    const storeKey=JSON.stringify(['qa-shared','carlinhos',a.identity.uid]),stored=a.draftStore.entries.get(storeKey);stored.pending.request.patches[0].score=[9,9];
    const b=create(server,'carlinhos',{draftStore:a.draftStore});await b.open();assert.equal(b.client.getView().draftError,'invalid-local-drafts');assert.equal(b.client.getView().pending,null);
    assert.deepEqual(a.draftStore.entries.get(storeKey).pending.request.patches[0].score,[9,9]);
  });
  test('restored drafts do not invent a conflict before a server baseline is loaded',async()=>{
    const server=memoryServer(),a=create(server);await a.open();a.client.setDraft(MATCH,[1,0]);await a.client.save();a.client.setDraft(MATCH,[2,0]);a.client.close();
    const b=create(server,'carlinhos',{draftStore:a.draftStore}),load=deferred();b.provider.loadHook=()=>load.promise;const opening=b.open();await tick();
    assert.equal(b.client.getView().hasServerSnapshot,false);assert.equal(b.client.getView().drafts[0].conflict,null);
    load.resolve(server.snapshot('qa-shared'));await opening;assert.equal(b.client.getView().drafts[0].conflict,null);
  });

  let passed=0;
  for(const item of tests){
    try{await item.run();passed++;process.stdout.write(`ok ${passed} - ${item.name}\n`);}
    catch(error){process.stderr.write(`FAIL - ${item.name}\n`);throw error;}
  }
  process.stdout.write(`Shared picks core: ${passed}/${tests.length} synthetic Node scenarios passed. No backend or published application was changed.\n`);
})().catch(error=>{console.error(error);process.exitCode=1;});
