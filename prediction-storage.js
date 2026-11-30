const PRIMARY_KEY='catimba:v2';
const COPY_PREFIX='catimba:autosave:v1:';
const MAX_BYTES=5_000_000,LOCAL_COPIES=12,REPLICA_COPIES=24;
const DB_NAME='catimba-predictions',DB_VERSION=1,STORE='snapshots';
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const own=(value,key)=>record(value)&&Object.hasOwn(value,key);
const clone=value=>JSON.parse(JSON.stringify(value));
const content=value=>JSON.stringify({...value,updatedAt:null});
const timestamp=value=>Number.isFinite(Date.parse(value))?Date.parse(value):0;

function acceptableRaw(raw,validate){
  if(typeof raw!=='string'||raw.length>MAX_BYTES||new TextEncoder().encode(raw).length>MAX_BYTES)return null;
  try{const state=JSON.parse(raw);return validate(state)?state:null;}catch{return null;}
}
function droppedProperties(previous,next){
  // A blank score pair is an explicit edit. A vanished saved property is not.
  for(const key of ['predictions','results','champions','tournamentChampions','lineups','teamLineups','legacy']){
    const before=previous?.[key],after=next?.[key];
    if(!record(before))continue;
    for(const id of Object.keys(before)){
      if(!own(after,id))return true;
      if(key==='predictions'&&record(before[id]))for(const person of Object.keys(before[id]))if(!own(after[id],person))return true;
    }
  }
  return false;
}

/** Browser-only redundant storage. Append snapshots instead of overwriting a shared latest row. */
export function createIndexedDBReplica(indexedDB,{timeout=5000}={}){
  const unavailable=()=>Promise.resolve({ok:false,reason:'unavailable',records:[]});
  if(!indexedDB?.open)return {read:unavailable,write:unavailable};
  function open(){
    return new Promise((resolve,reject)=>{
      let done=false,request;
      const timer=setTimeout(()=>finish(Error('IndexedDB timeout')),timeout);
      function finish(error,db){if(done){db?.close();return;}done=true;clearTimeout(timer);error?reject(error):resolve(db);}
      try{
        request=indexedDB.open(DB_NAME,DB_VERSION);
        request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'id'});};
        request.onsuccess=()=>finish(null,request.result);
        request.onerror=()=>finish(request.error||Error('IndexedDB unavailable'));
        request.onblocked=()=>finish(Error('IndexedDB blocked'));
      }catch(error){finish(error);}
    });
  }
  async function transaction(mode,operation){
    let db;
    try{
      db=await open();
      return await new Promise((resolve,reject)=>{
        let done=false,result=[];
        const tx=db.transaction(STORE,mode),store=tx.objectStore(STORE);
        const timer=setTimeout(()=>{try{tx.abort();}catch{}finish(Error('IndexedDB timeout'));},timeout);
        function finish(error){if(done)return;done=true;clearTimeout(timer);error?reject(error):resolve({ok:true,records:result});}
        tx.oncomplete=()=>finish();tx.onerror=()=>finish(tx.error||Error('IndexedDB write failed'));tx.onabort=()=>finish(tx.error||Error('IndexedDB aborted'));
        const request=store.getAll();
        request.onerror=()=>{try{tx.abort();}catch{}finish(request.error||Error('IndexedDB read failed'));};
        request.onsuccess=()=>{
          try{result=operation(store,Array.isArray(request.result)?request.result:[]);}
          catch(error){try{tx.abort();}catch{}finish(error);}
        };
      });
    }catch{return {ok:false,reason:'unavailable',records:[]};}
    finally{try{db?.close();}catch{}}
  }
  return {
    read:()=>transaction('readonly',(_store,rows)=>rows),
    write:snapshot=>transaction('readwrite',(store,rows)=>{
      const kept=rows.filter(row=>row&&typeof row.id==='string');
      if(!kept.some(row=>row.raw===snapshot.raw)){store.put(snapshot);kept.push(snapshot);}
      kept.sort((a,b)=>(Number(b.savedAt)||0)-(Number(a.savedAt)||0)||String(b.id).localeCompare(String(a.id)));
      for(const old of kept.slice(REPLICA_COPIES))store.delete(old.id);
      return kept.slice(0,REPLICA_COPIES);
    })
  };
}

/** Verifies each primary write and keeps independent local/IndexedDB copies. Never writes on read. */
export function createPredictionStorage({storage,indexedDB=globalThis.indexedDB,validate,now=Date.now,onStatus,replica}={}){
  if(typeof validate!=='function')throw new TypeError('A state validator is required.');
  const redundant=replica||createIndexedDBReplica(indexedDB);
  let baseline=null,baselineReadable=false,lastStamp=0,sequence=0,queue=Promise.resolve();
  const session=Math.random().toString(36).slice(2,12);
  function readPrimary(){
    try{const raw=storage.getItem(PRIMARY_KEY);return {ok:true,raw,state:acceptableRaw(raw,validate)};}
    catch{return {ok:false,raw:null,state:null};}
  }
  function adoptCurrent(){const found=readPrimary();baseline=found.raw;baselineReadable=found.ok;return found;}
  adoptCurrent();
  function notify(value){try{onStatus?.(value);}catch{}return value;}
  function copyKeys(){
    return Array.from({length:storage.length},(_,i)=>storage.key(i)).filter(key=>typeof key==='string'&&/^catimba:autosave:v1:\d+$/.test(key));
  }
  function localCopy(raw){
    if(!acceptableRaw(raw,validate))return false;
    try{
      const keys=copyKeys();
      if(keys.some(key=>storage.getItem(key)===raw))return true;
      lastStamp=Math.max(Number(now())||0,lastStamp+1,...keys.map(key=>Number(key.slice(COPY_PREFIX.length))||0));
      // A second tab can have written the same millisecond. Never reuse its key.
      let key=`${COPY_PREFIX}${lastStamp}`;
      while(storage.getItem(key)!==null){lastStamp++;key=`${COPY_PREFIX}${lastStamp}`;}
      storage.setItem(key,raw);if(storage.getItem(key)!==raw)return false;
      const newest=copyKeys().sort((a,b)=>Number(b.slice(COPY_PREFIX.length))-Number(a.slice(COPY_PREFIX.length)));
      for(const old of newest.slice(LOCAL_COPIES))try{storage.removeItem(old);}catch{}
      return true;
    }catch{return false;}
  }
  function enqueue(raw,savedAt){
    const state=acceptableRaw(raw,validate);if(!state)return Promise.resolve({ok:false,reason:'invalid'});
    const snapshot={id:`${savedAt}-${session}-${++sequence}`,raw,savedAt};
    const pending=queue.then(()=>redundant.write(snapshot)).catch(()=>({ok:false,reason:'unavailable'}));
    queue=pending.then(()=>undefined,()=>undefined);return pending;
  }
  function writeState(input,{replace=false}={}){
    let candidate;
    try{candidate=clone(input);if(!validate(candidate))return notify({ok:false,localVerified:false,reason:'invalid'});}
    catch{return notify({ok:false,localVerified:false,reason:'invalid'});}
    const current=readPrimary();
    if(!baselineReadable||!current.ok)return notify({ok:false,localVerified:false,reason:'unavailable'});
    if(current.raw!==baseline&&content(current.state)!==content(candidate))return notify({ok:false,localVerified:false,reason:'conflict',currentState:current.state});
    if(!replace&&current.state&&droppedProperties(current.state,candidate))return notify({ok:false,localVerified:false,reason:'missing-records',currentState:current.state});
    const savedAt=Number(now());
    if(!Number.isFinite(savedAt))return notify({ok:false,localVerified:false,reason:'invalid-time'});
    const same=current.state&&content(current.state)===content(candidate);
    if(same)candidate=current.state;else candidate.updatedAt=new Date(savedAt).toISOString();
    let raw;
    try{raw=JSON.stringify(candidate);if(!acceptableRaw(raw,validate))throw Error('Invalid serialized state');}
    catch{return notify({ok:false,localVerified:false,reason:'invalid'});}
    // Capture the verified previous state before changing the primary value.
    let beforeCopy=true;
    if(current.state&&current.raw!==raw){beforeCopy=localCopy(current.raw);void enqueue(current.raw,timestamp(current.state.updatedAt)||savedAt-1);}
    if(current.raw&&!current.state){
      try{const key=`catimba:recovery:${savedAt}`;if(storage.getItem(key)===null)storage.setItem(key,current.raw);if(storage.getItem(key)!==current.raw)return notify({ok:false,localVerified:false,reason:'backup-unavailable'});}
      catch{return notify({ok:false,localVerified:false,reason:'backup-unavailable'});}
    }
    try{
      if(storage.getItem(PRIMARY_KEY)!==current.raw)return notify({ok:false,localVerified:false,reason:'conflict',currentState:readPrimary().state});
      if(!same)storage.setItem(PRIMARY_KEY,raw);
      if(storage.getItem(PRIMARY_KEY)!==raw)return notify({ok:false,localVerified:false,reason:'verification-failed'});
    }catch{return notify({ok:false,localVerified:false,reason:'quota-or-denied'});}
    baseline=raw;
    const backupVerified=localCopy(raw)&&beforeCopy;
    const promise=enqueue(raw,savedAt).then(result=>{
      notify({kind:'redundant',ok:result?.ok===true,savedAt:candidate.updatedAt});return result;
    });
    return notify({ok:true,localVerified:true,backupVerified,state:clone(candidate),savedAt:candidate.updatedAt,reason:same?'unchanged':'saved',redundant:promise});
  }
  async function loadRedundant(){
    await queue;
    let result;try{result=await redundant.read();}catch{return {sources:[],warnings:['Não foi possível consultar a cópia adicional deste navegador.']};}
    if(!result?.ok)return {sources:[],warnings:[]};
    const sources=[],seen=new Set();
    for(const row of [...(Array.isArray(result.records)?result.records:[])].sort((a,b)=>(Number(b.savedAt)||0)-(Number(a.savedAt)||0))){
      if(!row||typeof row.id!=='string'||!Number.isFinite(row.savedAt)||row.savedAt>Number(now())+300000)continue;
      const state=acceptableRaw(row.raw,validate);if(!state||seen.has(row.raw))continue;seen.add(row.raw);
      sources.push({key:`catimba:indexeddb:${row.id}`,label:'Cópia adicional deste navegador',state});
      if(sources.length>=REPLICA_COPIES)break;
    }
    return {sources,warnings:[]};
  }
  return {writeState,readPrimary,adoptCurrent,loadRedundant,flush:()=>queue};
}

export const PREDICTION_STORAGE_KEY=PRIMARY_KEY;
