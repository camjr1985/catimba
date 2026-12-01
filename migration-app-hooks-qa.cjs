/* App integration contracts only; real browser storage/download QA runs separately in the cloud. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('app.js','utf8');
function extract(name){const found=source.match(new RegExp('(?:export )?(?:async )?function '+name+'\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n\\}'));if(!found)throw Error('Missing '+name);return found[0].replace(/^export /,'');}
const clone=value=>JSON.parse(JSON.stringify(value));
const blank=()=>({version:2,participants:[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}],predictions:{},results:{},champions:{},tournamentChampions:{},lineups:{},teamLineups:{},legacy:{},updatedAt:null});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const tick=async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve();};
function fixture({state=blank(),recovery=Promise.resolve(),storage={flush:()=>undefined}}={}){
  const context={state,initialPredictionRecovery:recovery,predictionStorage:storage,brazilTeams2026:['Flamengo','Palmeiras'],console};
  vm.createContext(context);
  vm.runInContext(`
    const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
    const validScore=value=>value===null||(Number.isInteger(value)&&value>=0&&value<=99);
    const validPair=value=>Array.isArray(value)&&value.length===2&&value.every(validScore);
    const normal=value=>value.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').trim().replace(/\\s+/g,' ').toLowerCase();
    ${extract('validateState')}
    ${extract('getDomainMigrationHooks')}
    globalThis.hooks=getDomainMigrationHooks();
  `,context);
  return{context,hooks:context.hooks};
}
assert.match(source,/const initialPredictionRecovery=restoreAdditionalPredictions\(\);/,'The original recovery must run once and expose its exact Promise.');
assert.equal((source.match(/=restoreAdditionalPredictions\(\);/g)||[]).length,1);

(async()=>{
  // The snapshot is current app memory, including zeros/partial scores, not a reread
  // of an older persisted state or a write made to make the backup look successful.
  const memory=blank();memory.predictions['brasileirao:2026:cbf:361']={carlinhos:[0,null],tiba:[2,0]};
  memory.participants.push({id:'guest-qa',name:'Convidado'});
  const persisted=clone(memory);persisted.predictions['brasileirao:2026:cbf:361'].carlinhos=[4,4];
  let writes=0,reads=0;const local={getItem(){reads++;return JSON.stringify(persisted);},setItem(){writes++;throw Error('quota');}};
  const {hooks,context}=fixture({state:memory,storage:{flush:()=>undefined,readPrimary:()=>{reads++;return{state:persisted};},writeState:()=>{writes++;throw Error('must not persist');}}});
  const snapshot=hooks.getCurrentState();assert.deepEqual(clone(snapshot),memory);assert.notDeepEqual(clone(snapshot),persisted);
  snapshot.participants[0].name='Alterado no arquivo';snapshot.predictions['brasileirao:2026:cbf:361'].carlinhos[0]=99;
  assert.equal(memory.participants[0].name,'Carlinhos');assert.equal(memory.predictions['brasileirao:2026:cbf:361'].carlinhos[0],0);
  assert.equal(hooks.validateState(memory),true);assert.equal(hooks.validateState({...clone(memory),version:1}),false);
  const bad=clone(memory);bad.predictions['brasileirao:2026:cbf:361'].carlinhos=[100,null];assert.equal(hooks.validateState(bad),false);
  for(const id of ['constructor','prototype','__proto__']){
    const unsafe=blank();unsafe.participants.push({id,name:'Participante importado'});
    unsafe.predictions.game=JSON.parse('{"'+id+'":[0,1]}');
    assert.equal(hooks.validateState(unsafe),false,`An imported participant must not resolve an inherited property: ${id}`);
    assert.deepEqual(clone(fixture({state:unsafe}).hooks.getCurrentState()),unsafe,'Invalid raw state remains available to the backup module for quarantine; validation does not rewrite it.');
  }
  assert.equal(Object.isFrozen(hooks),true);assert.equal(writes,0);assert.equal(reads,0);
  assert.deepEqual(clone(await hooks.flush()),{drained:true,replicaWriteConfirmed:null});assert.equal(writes,0);assert.equal(local.getItem().includes('[4,4]'),true);
  context.state=blank();assert.deepEqual(clone(hooks.getCurrentState()),blank(),'Hooks must not retain an earlier snapshot of state.');
  console.log('OK memory snapshot is isolated, validates with the actual app schema and preserves zero/partial scores and memory/storage divergence without writes.');

  // Recovery may still be hydrating while a person edits. Export waits for the
  // existing recovery and pending queue, then sees the resulting current memory.
  const recovery=deferred(),first=deferred(),second=deferred();let queue=first.promise,flushCalls=0,finished=false;
  const waiting=fixture({recovery:recovery.promise,storage:{flush(){flushCalls++;return queue;}}});
  const drain=waiting.hooks.flush().then(value=>{finished=true;return value;});await tick();assert.equal(flushCalls,0);assert.equal(finished,false);
  waiting.context.state.predictions.saved={carlinhos:[0,1]};recovery.resolve();await tick();assert.ok(flushCalls>=1);assert.equal(finished,false);
  queue=second.promise;first.resolve();await tick();assert.equal(finished,false,'A write queued while the first queue was pending must also be awaited.');
  waiting.context.state.predictions.saved.tiba=[null,0];second.resolve();
  assert.deepEqual(clone(await drain),{drained:true,replicaWriteConfirmed:null});
  assert.deepEqual(clone(waiting.hooks.getCurrentState().predictions.saved),{carlinhos:[0,1],tiba:[null,0]});
  console.log('OK flush waits for initial hydration and writes queued during the barrier, preserving edits made while recovery finishes.');

  const recoveryError=Error('recovery failed');let storageCalls=0;
  const rejectedRecovery=deferred();const failingRecovery=fixture({recovery:rejectedRecovery.promise,storage:{flush(){storageCalls++;}}});
  const recoveryAttempt=failingRecovery.hooks.flush();rejectedRecovery.reject(recoveryError);
  await assert.rejects(recoveryAttempt,error=>error===recoveryError);assert.equal(storageCalls,0);
  const queueError=Error('queue failed'),rejectedQueue=deferred(),failingQueue=fixture({storage:{flush:()=>rejectedQueue.promise}});
  const queueAttempt=failingQueue.hooks.flush();rejectedQueue.reject(queueError);await assert.rejects(queueAttempt,error=>error===queueError);
  const failedResult=Promise.resolve({ok:false,reason:'blocked'});await assert.rejects(fixture({storage:{flush:()=>failedResult}}).hooks.flush(),/blocked/);
  console.log('OK rejected recovery/queue and an explicit current failure propagate instead of becoming successful migration preparation.');

  // The real storage implementation intentionally swallows replica outcomes in
  // flush(). The migration hook is only a barrier; the backup module must do its
  // own native LS/IDB reads before deciding complete/confirmed.
  const {createPredictionStorage}=await import('./prediction-storage.js');
  const values=new Map();let physicalWrites=0;
  const storage={get length(){return values.size;},key:i=>[...values.keys()][i]??null,getItem:key=>values.get(key)??null,setItem(key,value){physicalWrites++;values.set(key,value);},removeItem:key=>values.delete(key)};
  const controller=createPredictionStorage({storage,validate:value=>hooks.validateState(value),replica:{read:async()=>({ok:false,reason:'unavailable'}),write:async()=>({ok:false,reason:'unavailable'})}});
  const record=blank();record.predictions.current={carlinhos:[0,0]};const write=controller.writeState(record);assert.equal(write.ok,true);assert.equal((await write.redundant).ok,false);
  const before=physicalWrites,result=await fixture({state:record,storage:controller}).hooks.flush();
  assert.deepEqual(clone(result),{drained:true,replicaWriteConfirmed:null});assert.equal(physicalWrites,before);
  console.log('OK an undefined drained queue never claims replica confirmation and never retries or rewrites a failed replica before backup.');
})().catch(error=>{console.error(error);process.exitCode=1;});
