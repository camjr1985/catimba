const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync('app.js','utf8'),context={brazilTeams2026:['Flamengo','Palmeiras']};
vm.createContext(context);vm.runInContext(app.slice(app.indexOf('const blankState ='),app.indexOf('function recoverWarning'))+';this.empty=blankState;this.valid=validateState;',context);
const empty=()=>JSON.parse(JSON.stringify(context.empty()));
const clone=value=>JSON.parse(JSON.stringify(value));
function memoryStorage(entries=[]){
  const values=new Map(entries);let sets=0;
  return {values,get sets(){return sets;},get length(){return values.size;},key:i=>[...values.keys()][i]??null,getItem:key=>values.get(key)??null,
    setItem(key,value){sets++;values.set(key,String(value));},removeItem:key=>values.delete(key)};
}
function memoryReplica(){
  const rows=[];
  return {rows,async read(){return {ok:true,records:clone(rows)};},async write(row){if(!rows.some(old=>old.raw===row.raw))rows.push(clone(row));return {ok:true};}};
}
function completeState(){const state=empty();for(let game=361;game<=380;game++)state.predictions[`brasileirao:2026:cbf:${game}`]={carlinhos:[game%4,0],tiba:[0,game%3]};return state;}
function countPicks(state){return Object.values(state.predictions).reduce((total,picks)=>total+Object.values(picks).filter(pair=>pair.every(Number.isInteger)).length,0);}

// Small asynchronous IndexedDB surface exercises the real adapter's transactions,
// including atomic rollback on abort, without installing browser or third-party code.
function fakeIndexedDB(){
  const rows=new Map();let created=false,opens=0,closes=0;
  const database={objectStoreNames:{contains:()=>created},createObjectStore(){created=true;},close(){closes++;},transaction(_name,mode){
    const tx={error:null},working=new Map(rows);let pending=0,ended=false,check;
    const finish=()=>{clearTimeout(check);check=setTimeout(()=>{if(ended||pending)return;ended=true;if(mode==='readwrite'){rows.clear();for(const pair of working)rows.set(...pair);}tx.oncomplete?.();},0);};
    function request(run){pending++;const req={};setTimeout(()=>{if(ended)return;try{req.result=run();req.onsuccess?.();}catch(error){req.error=error;tx.error=error;req.onerror?.();tx.abort();}finally{pending--;finish();}},0);return req;}
    tx.objectStore=()=>({getAll:()=>request(()=>clone([...working.values()])),put:row=>request(()=>{working.set(row.id,clone(row));return row.id;}),delete:id=>request(()=>working.delete(id))});
    tx.abort=()=>{if(ended)return;ended=true;clearTimeout(check);tx.onabort?.();};finish();return tx;
  }};
  return {rows,get opens(){return opens;},get closes(){return closes;},open(){opens++;const req={result:database};setTimeout(()=>{if(!created)req.onupgradeneeded?.();req.onsuccess?.();},0);return req;}};
}

(async()=>{
  const {createPredictionStorage,createIndexedDBReplica}=await import('./prediction-storage.js');
  const {readSavedSources,recoverMissing}=await import('./history-data.js');
  let stamp=Date.parse('2026-11-30T13:00:00Z');const now=()=>stamp++;
  const storage=memoryStorage(),replica=memoryReplica(),seen=[];
  const owner=createPredictionStorage({storage,replica,validate:context.valid,now,onStatus:event=>seen.push(event)});
  const input=completeState(),before=JSON.stringify(input),first=owner.writeState(input);
  assert.equal(first.ok,true);assert.equal(first.localVerified,true);assert.equal(first.backupVerified,true);
  assert.equal(JSON.stringify(input),before);assert.equal(countPicks(JSON.parse(storage.getItem('catimba:v2'))),40);
  assert.equal((await first.redundant).ok,true);assert.ok(replica.rows.length);
  const sources=readSavedSources(storage).sources;assert.equal(sources.length,1);assert.equal(countPicks(recoverMissing(empty(),sources).state),40);
  assert.match(sources[0].label,/Cópia automática local/);
  const sets=storage.sets,reloaded=createPredictionStorage({storage,replica,validate:context.valid,now});
  const again=reloaded.writeState(first.state);assert.equal(again.reason,'unchanged');assert.equal(storage.sets,sets);await again.redundant;
  console.log('OK forty complete picks survive verified primary/local/IndexedDB copies and a fresh controller; reads and idempotent saves do not mutate input or rewrite history');

  let current=first.state;
  for(let i=0;i<30;i++){current=clone(current);current.predictions['brasileirao:2026:cbf:361'].carlinhos=[i%10,0];const saved=reloaded.writeState(current);assert.equal(saved.ok,true);current=saved.state;}
  await reloaded.flush();
  assert.equal([...storage.values.keys()].filter(key=>key.startsWith('catimba:autosave:v1:')).length,12);
  const cleared=clone(current);cleared.predictions['brasileirao:2026:cbf:361'].carlinhos=[null,null];
  assert.equal(reloaded.writeState(cleared).ok,true);
  const original=storage.getItem('catimba:v2'),dropped=empty();
  const refusal=reloaded.writeState(dropped);assert.equal(refusal.reason,'missing-records');assert.equal(storage.getItem('catimba:v2'),original);
  const replacement=reloaded.writeState(dropped,{replace:true});assert.equal(replacement.ok,true);await replacement.redundant;
  assert.ok(readSavedSources(storage).sources.some(source=>countPicks(source.state)>0));
  assert.ok((await reloaded.loadRedundant()).sources.some(source=>countPicks(source.state)===40));
  console.log('OK bounded rolling copies preserve previous values; explicit blanks are edits, vanished records are refused, and an intentional replacement keeps prior copies');

  const shared=memoryStorage([['catimba:v2',JSON.stringify(first.state)]]),replicaA=memoryReplica();
  const a=createPredictionStorage({storage:shared,replica:replicaA,validate:context.valid,now}),b=createPredictionStorage({storage:shared,replica:replicaA,validate:context.valid,now});
  const nextA=clone(first.state);nextA.predictions['brasileirao:2026:cbf:361'].carlinhos=[8,0];const saveA=a.writeState(nextA);assert.equal(saveA.ok,true);
  const nextB=clone(first.state);nextB.predictions['brasileirao:2026:cbf:362'].tiba=[6,0];
  const saveB=b.writeState(nextB);assert.equal(saveB.ok,false);assert.equal(saveB.reason,'conflict');assert.deepEqual(b.readPrimary().state,saveA.state);
  assert.equal(b.writeState(saveA.state).reason,'unchanged');
  assert.equal(b.adoptCurrent().ok,true);const accepted=clone(saveA.state);accepted.predictions['brasileirao:2026:cbf:362'].tiba=[6,0];assert.equal(b.writeState(accepted).ok,true);
  console.log('OK another tab cannot silently overwrite a changed primary state; adopting a verified external state permits the subsequent edit');

  const quota=memoryStorage([['catimba:v2',JSON.stringify(first.state)]]),quotaSet=quota.setItem;
  quota.setItem=(key,value)=>{if(key==='catimba:v2')throw Error('quota');return quotaSet(key,value);};
  const quotaOwner=createPredictionStorage({storage:quota,indexedDB:null,validate:context.valid,now});
  assert.equal(quotaOwner.writeState(nextA).reason,'quota-or-denied');assert.equal(quota.getItem('catimba:v2'),JSON.stringify(first.state));
  const silent=memoryStorage();silent.setItem=()=>{};assert.equal(createPredictionStorage({storage:silent,indexedDB:null,validate:context.valid,now}).writeState(input).reason,'verification-failed');
  const denied={getItem(){throw Error('denied');}};assert.equal(createPredictionStorage({storage:denied,indexedDB:null,validate:context.valid,now}).writeState(input).ok,false);
  const invalid=clone(input);invalid.predictions['brasileirao:2026:cbf:361'].carlinhos=[-1,0];assert.equal(owner.writeState(invalid).reason,'invalid');
  const corrupt=memoryStorage([['catimba:v2','{broken']]),corruptOwner=createPredictionStorage({storage:corrupt,indexedDB:null,validate:context.valid,now});
  assert.equal(corruptOwner.writeState(input).ok,true);assert.ok([...corrupt.values.entries()].some(([key,raw])=>key.startsWith('catimba:recovery:')&&raw==='{broken'));
  console.log('OK quota, denied storage, silently dropped writes and invalid scores never report a verified save; a corrupt original is preserved before replacing it');

  const hostile=memoryReplica();hostile.rows.push({id:'bad',raw:'{bad',savedAt:now()},{id:'future',raw:JSON.stringify(input),savedAt:now()+600_000},{id:'ok',raw:JSON.stringify(first.state),savedAt:now()},{id:'duplicate',raw:JSON.stringify(first.state),savedAt:now()});
  const vetted=await createPredictionStorage({storage:memoryStorage(),replica:hostile,validate:context.valid,now}).loadRedundant();assert.equal(vetted.sources.length,1);assert.equal(countPicks(vetted.sources[0].state),40);
  const unsupported=createIndexedDBReplica(null);assert.equal((await unsupported.read()).ok,false);
  const failing=createPredictionStorage({storage:memoryStorage(),replica:{async write(){throw Error('blocked');},async read(){throw Error('blocked');}},validate:context.valid,now});
  const localSuccess=failing.writeState(input);assert.equal(localSuccess.ok,true);assert.equal((await localSuccess.redundant).ok,false);assert.equal((await failing.loadRedundant()).sources.length,0);
  console.log('OK redundant reads validate, bound and deduplicate records; blocked IndexedDB does not invalidate a verified primary save');

  const idb=fakeIndexedDB(),adapter=createIndexedDBReplica(idb,{timeout:1000});
  for(let i=0;i<28;i++)assert.equal((await adapter.write({id:`copy-${i}`,raw:JSON.stringify({...first.state,updatedAt:new Date(stamp+i).toISOString()}),savedAt:stamp+i})).ok,true);
  const actual=await adapter.read();assert.equal(actual.ok,true);assert.equal(actual.records.length,24);assert.ok(actual.records.some(row=>row.id==='copy-27'));assert.ok(!actual.records.some(row=>row.id==='copy-0'));
  assert.equal(idb.opens,idb.closes);assert.ok(idb.opens>=29);
  const blocked=createIndexedDBReplica({open(){const request={};setTimeout(()=>request.onblocked?.(),0);return request;}},{timeout:100});assert.equal((await blocked.read()).ok,false);
  console.log('OK the actual IndexedDB adapter creates its store, commits requests, rotates twenty-four snapshots, closes connections and handles a blocked database');
})().catch(error=>{console.error(error);process.exitCode=1;});
