/** Local, explicit migration between the Catimba origins. No network requests. */
export const DOMAIN_BACKUP_FORMAT='catimba-domain-backup';
export const DOMAIN_BACKUP_VERSION=1;
export const DOMAIN_BACKUP_LIMITS=Object.freeze({bytes:160_000_000,valueBytes:5_000_000,entries:2000,records:2000,keyLength:3000});
const PREDICTIONS={database:'catimba-predictions',version:1,store:'snapshots'};
const ARCHIVES={database:'catimba-domain-migration',version:1,store:'archives'};
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const bytes=value=>new TextEncoder().encode(value).length;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=(reason,extra={})=>({ok:false,confirmed:false,reason,...extra});
const forbidden=new Set(['__proto__','prototype','constructor']);
function safeJSON(raw){return JSON.parse(raw,(key,value)=>{if(forbidden.has(key))throw Error('unsafe-property');return value;});}
function validString(value,max){return typeof value==='string'&&value.length<=max;}
function sourceFor(value){
  try{
    const url=new URL(value);if(url.protocol!=='https:'||url.port||url.username||url.password)return null;
    if(url.hostname==='camjr1985.github.io'&&(url.pathname==='/catimba'||url.pathname.startsWith('/catimba/')))return {origin:url.origin,path:url.pathname,kind:'github-pages'};
    if(['catimbafutebol.com.br','www.catimbafutebol.com.br'].includes(url.hostname))return {origin:url.origin,path:url.pathname,kind:'custom-domain'};
  }catch{}return null;
}
export function classifyDomainStorageKey(key){
  if(typeof key!=='string')return 'unrelated';
  if(['catimba','catimba:v2','catimba:news-editorial:v1','catimba:news-featured:v1','catimba:news-featured:v2','catimba:news-club:v1'].includes(key)||/^catimba:(?:before-import|recovery|before-recovery):.+$/.test(key)||/^catimba:autosave:v1:\d+$/.test(key)||/^catimba:live-pitch-positions:v1:.+$/.test(key))return 'author';
  if(key==='catimba:news:v1'||key==='catimba:official-match-documents:v1'||/^catimba:(?:standings:|championship-standings:v2:|competition-calendar:v1:|live-match:v1:|scoreboard:|regulation:)/.test(key))return 'cache';
  return key==='catimba:audience:visit-session:v1'?'session':key.startsWith('catimba:')?'unknown':'unrelated';
}
function checkEnvelope(value){
  const L=DOMAIN_BACKUP_LIMITS;
  if(!record(value)||value.format!==DOMAIN_BACKUP_FORMAT||value.version!==1||typeof value.complete!=='boolean'||!Number.isFinite(Date.parse(value.createdAt)))throw Error('invalid-schema');
  if(!record(value.source)||typeof value.source.origin!=='string'||typeof value.source.path!=='string'||!value.source.path.startsWith('/'))throw Error('invalid-origin');
  const source=sourceFor(value.source.origin+value.source.path);if(!source||source.origin!==value.source.origin||source.path!==value.source.path||source.kind!==value.source.kind)throw Error('invalid-origin');
  if(!record(value.sources)||!Array.isArray(value.warnings)||!value.warnings.every(row=>validString(row,1000)))throw Error('invalid-schema');
  const statuses={runtime:['prepared','unavailable'],flush:['ok','unavailable'],memory:['ok','unavailable'],localStorage:['ok','unavailable'],predictions:['ok','absent','unavailable'],archives:['ok','absent','unavailable'],consistency:['ok','unavailable']};
  if(!Object.entries(statuses).every(([key,allowed])=>allowed.includes(value.sources[key]))||Object.entries(value.sources).some(([key,status])=>key==='unknown'?status!=='present':!Object.hasOwn(statuses,key)))throw Error('invalid-source-status');
  if(value.complete&&Object.values(value.sources).some(status=>['unavailable','present'].includes(status)))throw Error('inconsistent-completeness');
  if(Object.hasOwn(value,'unrecognizedLocalStorageKeys')){
    const names=value.unrecognizedLocalStorageKeys;
    // Namespace-only validation keeps older diagnostics readable if a future
    // release recognizes one of these names. Names never become object keys.
    if(!Array.isArray(names)||names.length>L.entries||new Set(names).size!==names.length||names.some(name=>!validString(name,L.keyLength)||(name!=='catimba'&&!name.startsWith('catimba:'))||name.split(':').some(part=>forbidden.has(part))))throw Error('invalid-unrecognized-storage-keys');
    if(value.complete&&names.length)throw Error('inconsistent-completeness');
  }
  if(!Array.isArray(value.localStorage)||value.localStorage.length>L.entries)throw Error('invalid-local-storage');
  const seen=new Set();for(const row of value.localStorage){
    if(!record(row)||!validString(row.key,L.keyLength)||classifyDomainStorageKey(row.key)!=='author'||seen.has(row.key)||!validString(row.value,L.valueBytes)||bytes(row.value)>L.valueBytes)throw Error('invalid-local-storage');
    seen.add(row.key);
  }
  if(value.memoryState!==null&&(!record(value.memoryState)||!validString(value.memoryState.raw,L.valueBytes)||bytes(value.memoryState.raw)>L.valueBytes))throw Error('invalid-memory-state');
  if(value.complete&&(value.sources.runtime!=='prepared'||value.sources.flush!=='ok'||value.sources.memory!=='ok'||value.sources.localStorage!=='ok'||!value.memoryState))throw Error('inconsistent-completeness');
  for(const [name,spec] of [['predictions',PREDICTIONS],['archives',ARCHIVES]]){
    const section=value[name];if(!record(section)||section.database!==spec.database||section.version!==spec.version||section.store!==spec.store||!Array.isArray(section.records)||section.records.length>L.records||!section.records.every(raw=>validString(raw,L.bytes)&&bytes(raw)<=L.bytes))throw Error(`invalid-${name}`);
  }
  return value;
}
export function parseDomainBackup(serialized){
  if(typeof serialized!=='string'||bytes(serialized)>DOMAIN_BACKUP_LIMITS.bytes)throw Error('backup-too-large');
  return checkEnvelope(safeJSON(serialized));
}
function countState(raw){
  const empty={participants:0,predictions:0,completePredictions:0,lineups:0,teamLineups:0,champions:0};
  try{
    const state=safeJSON(raw),pairs=record(state.predictions)?Object.values(state.predictions).flatMap(picks=>record(picks)?Object.values(picks):[]):[];
    return {participants:Array.isArray(state.participants)?state.participants.length:0,predictions:pairs.filter(pair=>Array.isArray(pair)&&pair.some(Number.isInteger)).length,completePredictions:pairs.filter(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(Number.isInteger)).length,lineups:record(state.lineups)?Object.keys(state.lineups).length:0,teamLineups:record(state.teamLineups)?Object.values(state.teamLineups).reduce((sum,teams)=>sum+(record(teams)?Object.keys(teams).length:0),0):0,champions:(record(state.champions)?Object.values(state.champions).filter(Boolean).length:0)+(record(state.tournamentChampions)?Object.values(state.tournamentChampions).reduce((sum,picks)=>sum+(record(picks)?Object.values(picks).filter(Boolean).length:0),0):0)};
  }catch{return empty;}
}
export function summarizeDomainBackup(backup){
  const saved=backup.localStorage.find(row=>row.key==='catimba:v2')?.value;
  let newsDrafts=0,livePositions=0;for(const row of backup.localStorage){try{if(row.key==='catimba:news-editorial:v1')newsDrafts=Object.keys(safeJSON(row.value)).length;if(row.key.startsWith('catimba:live-pitch-positions:v1:'))livePositions+=Object.keys(safeJSON(row.value).positions||{}).length;}catch{}}
  return {localKeys:backup.localStorage.length,predictionSnapshots:backup.predictions.records.length,migrationArchives:backup.archives.records.length,...countState(backup.memoryState?.raw||saved||''),newsDrafts,livePositions,localHistoryCopies:backup.localStorage.filter(row=>/^catimba:(?:autosave:|before-import:|before-recovery:|recovery:)/.test(row.key)).length,hasMemoryState:Boolean(backup.memoryState),unrecognizedLocalStorageKeys:[...(backup.unrecognizedLocalStorageKeys||[])],source:backup.source,createdAt:backup.createdAt};
}
function inspect(serialized){try{const backup=parseDomainBackup(serialized);return {ok:true,complete:backup.complete,backup,summary:summarizeDomainBackup(backup)};}catch(error){return fail(error.message||'invalid-backup');}}
function bounded(promise,timeoutMs){
  let timer;return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),timeoutMs);})]).finally(()=>clearTimeout(timer));
}

/** An absent DB is observed by aborting its upgrade, never created by a read. */
export function createDomainBackupStores(indexedDB,{timeoutMs=5000}={}){
  function storeFor(spec){
    async function open(create){
      if(!indexedDB?.open)return {ok:false,reason:'unavailable'};
      return new Promise(resolve=>{
        let settled=false,request,absent=false;
        const timer=setTimeout(()=>finish({ok:false,reason:'timeout'}),timeoutMs);
        function finish(value){if(settled){try{value.db?.close();}catch{}return;}settled=true;clearTimeout(timer);resolve(value);}
        try{
          request=create?indexedDB.open(spec.database,spec.version):indexedDB.open(spec.database);
          request.onupgradeneeded=()=>{
            if(settled||!create){absent=!create;try{request.transaction.abort();}catch{}return;}
            if(!request.result.objectStoreNames.contains(spec.store))request.result.createObjectStore(spec.store,{keyPath:'id'});
          };
          request.onsuccess=()=>{
            const db=request.result;if(settled){try{db.close();}catch{}return;}
            if(db.version!==spec.version||!db.objectStoreNames.contains(spec.store)){db.close();finish({ok:false,reason:'unsupported-schema'});return;}
            finish({ok:true,db});
          };
          request.onerror=()=>finish(absent?{ok:true,absent:true}:{ok:false,reason:'unavailable'});
          request.onblocked=()=>finish({ok:false,reason:'blocked'});
        }catch{finish({ok:false,reason:'unavailable'});}
      });
    }
    async function transact(mode,operation,{create=false}={}){
      const opened=await open(create);if(!opened.ok)return opened;if(opened.absent)return {ok:true,exists:false,records:[]};
      const db=opened.db;
      try{return await new Promise(resolve=>{
        let settled=false,tx,result=[];
        const timer=setTimeout(()=>{if(settled)return;finish({ok:false,reason:'timeout'});try{tx?.abort();}catch{}},timeoutMs);
        function finish(value){if(settled)return;settled=true;clearTimeout(timer);resolve(value);}
        try{
          tx=db.transaction(spec.store,mode);const store=tx.objectStore(spec.store);if(store.keyPath!=='id'){try{tx.abort();}catch{}finish({ok:false,reason:'unsupported-schema'});return;}
          tx.oncomplete=()=>finish({ok:true,exists:true,records:result});
          tx.onerror=()=>finish({ok:false,reason:'transaction-failed'});tx.onabort=()=>finish({ok:false,reason:'aborted'});
          const request=store.getAll();request.onerror=()=>{try{tx.abort();}catch{}finish({ok:false,reason:'read-failed'});};
          request.onsuccess=()=>{if(settled)return;try{result=operation(store,request.result||[]);}catch{try{tx.abort();}catch{}finish({ok:false,reason:'operation-failed'});}};
        }catch{finish({ok:false,reason:'unavailable'});}
      });}finally{try{db.close();}catch{}}
    }
    return {
      read:()=>transact('readonly',(_store,rows)=>rows),
      append:async rows=>{
        const result=await transact('readwrite',(store,current)=>{
          const known=new Map(current.map(row=>[row?.id,row]));for(const row of rows){if(known.has(row.id))throw Error('concurrent-collision');store.add(row);known.set(row.id,row);}return [...known.values()];
        },{create:true});
        return result.ok?{...result,added:rows}:result;
      },
      removeMatching:rows=>transact('readwrite',(store,current)=>{const wanted=new Map(rows.map(row=>[row.id,row]));for(const row of current)if(wanted.has(row?.id)&&same(wanted.get(row.id),row))store.delete(row.id);return current.filter(row=>!wanted.has(row?.id)||!same(wanted.get(row.id),row));})
    };
  }
  return {predictions:storeFor(PREDICTIONS),archives:storeFor(ARCHIVES)};
}
function activeValueValid(key,raw,validateState){
  try{
    if(key==='catimba:v2')return typeof validateState==='function'&&validateState(safeJSON(raw))===true;
    if(key==='catimba:news-editorial:v1'){
      const notes=safeJSON(raw);return record(notes)&&Object.keys(notes).length<=2000&&Object.entries(notes).every(([id,note])=>id.length<=2500&&record(note)&&['Carlinhos','Tiba'].includes(note.author)&&validString(note.title,250)&&validString(note.text,5000)&&validString(note.updatedAt,50));
    }
    if(key==='catimba:news-featured:v2'){const rows=safeJSON(raw);return Array.isArray(rows)&&rows.length<=30&&rows.every(id=>validString(id,2500));}
    if(key==='catimba:news-featured:v1'||key==='catimba:news-club:v1')return raw.length<=2500;
    if(key.startsWith('catimba:live-pitch-positions:v1:')){
      const data=safeJSON(raw);return raw.length<=50_000&&record(data)&&data.version===1&&record(data.positions)&&Object.keys(data.positions).length<=120&&Object.entries(data.positions).every(([id,point])=>/^(home|away):\d{1,24}$/.test(id)&&record(point)&&Number.isFinite(point.x)&&Number.isFinite(point.y)&&point.x>=0&&point.x<=100&&point.y>=0&&point.y<=100);
    }
    // Historical/recovery values are inert. Their own app reader validates before use.
    return true;
  }catch{return false;}
}
function snapshotValid(row,validateState){return record(row)&&Object.keys(row).every(key=>['id','raw','savedAt'].includes(key))&&validString(row.id,500)&&Boolean(row.id)&&validString(row.raw,DOMAIN_BACKUP_LIMITS.valueBytes)&&bytes(row.raw)<=DOMAIN_BACKUP_LIMITS.valueBytes&&Number.isFinite(row.savedAt)&&activeValueValid('catimba:v2',row.raw,validateState);}
function archiveValid(row){return record(row)&&validString(row.id,500)&&Boolean(row.id)&&validString(row.serialized,DOMAIN_BACKUP_LIMITS.bytes)&&validString(row.createdAt,50)&&['before-import','incoming'].includes(row.kind);}
function readLocal(storage){
  const entries=[],unknown=[];const keys=Array.from({length:storage.length},(_,i)=>storage.key(i)).filter(key=>typeof key==='string').sort();
  if(keys.length>100_000)throw Error('too-many-storage-keys');
  for(const key of keys){const kind=classifyDomainStorageKey(key);if(kind==='author'){const value=storage.getItem(key);if(value===null)throw Error('concurrent-change');entries.push({key,value});}else if(kind==='unknown')unknown.push(key);}
  const after=Array.from({length:storage.length},(_,i)=>storage.key(i)).filter(key=>classifyDomainStorageKey(key)==='author').sort();
  if(!same(after,entries.map(row=>row.key))||entries.some(row=>storage.getItem(row.key)!==row.value))throw Error('concurrent-change');
  return {entries,unknown};
}
function withoutArchives(backup){
  // Valid archives travel as independent records, avoiding recursive duplication.
  // Malformed archive rows cannot be activated separately: keep their exact raw
  // strings inside this durable copy instead of relying on the downloaded file.
  const records=backup.archives.records.filter(raw=>{try{return !archiveValid(safeJSON(raw));}catch{return true;}});
  return {...backup,archives:{...ARCHIVES,records}};
}

export function createDomainBackup({storage,indexedDB=globalThis.indexedDB,stores,prepare,flush,getCurrentState,validateState,origin=globalThis.location?.href,now=Date.now,timeoutMs=5000}={}){
  const dbs=stores||createDomainBackupStores(indexedDB,{timeoutMs});let busy=false,sequence=0;
  const newId=kind=>`${kind}-${Number(now())}-${++sequence}`;
  async function exportBackup(){
    const source=sourceFor(origin);if(!source)return fail('unsupported-origin');
    const warnings=[],sources={};let memoryState=null,localStorage=[],unrecognizedLocalStorageKeys=[];
    try{
      if(typeof prepare!=='function')throw Error('runtime-not-prepared');
      const prepared=await bounded(prepare(),timeoutMs);if(prepared?.ok!==true||prepared.pending!==false)throw Error('pending-fields');
      sources.runtime='prepared';
    }catch(error){sources.runtime='unavailable';warnings.push(error.message||'runtime-unavailable');}
    try{if(typeof flush!=='function')throw Error('flush-unavailable');await bounded(flush(),timeoutMs);sources.flush='ok';}catch(error){sources.flush='unavailable';warnings.push(error.message||'flush-unavailable');}
    try{if(typeof getCurrentState!=='function')throw Error('memory-unavailable');const state=getCurrentState();if(!validateState?.(state))throw Error('invalid-memory-state');memoryState={raw:JSON.stringify(state)};sources.memory='ok';}catch(error){sources.memory='unavailable';warnings.push(error.message||'memory-unavailable');}
    try{const found=readLocal(storage);localStorage=found.entries;unrecognizedLocalStorageKeys=found.unknown;sources.localStorage='ok';if(found.unknown.length){sources.unknown='present';warnings.push('unknown-catimba-keys');}}catch(error){sources.localStorage='unavailable';warnings.push(error.message||'local-storage-unavailable');}
    const sections={};
    for(const [name,spec] of [['predictions',PREDICTIONS],['archives',ARCHIVES]]){
      try{const result=await bounded(dbs[name].read(),timeoutMs+50);if(!result?.ok)throw Error(`${name}-${result?.reason||'unavailable'}`);sections[name]={...spec,records:result.records.map(row=>JSON.stringify(row))};sources[name]=result.exists===false?'absent':'ok';}
      catch(error){sections[name]={...spec,records:[]};sources[name]='unavailable';warnings.push(error.message||`${name}-unavailable`);}
    }
    try{
      for(const name of ['predictions','archives']){
        const checked=await bounded(dbs[name].read(),timeoutMs+50);
        if(!checked?.ok||!same(checked.records.map(row=>JSON.stringify(row)),sections[name].records))throw Error('concurrent-change');
      }
      const currentLocal=readLocal(storage);
      if(sources.localStorage!=='ok'||!same(currentLocal.entries,localStorage)||!same(currentLocal.unknown,unrecognizedLocalStorageKeys)||memoryState&&JSON.stringify(getCurrentState())!==memoryState.raw)throw Error('concurrent-change');
      sources.consistency='ok';
    }catch(error){sources.consistency='unavailable';warnings.push(error.message||'consistency-unavailable');}
    const complete=!Object.values(sources).some(value=>['unavailable','present'].includes(value));
    const backup={format:DOMAIN_BACKUP_FORMAT,version:1,createdAt:new Date(Number(now())).toISOString(),source,complete,sources,warnings,localStorage,unrecognizedLocalStorageKeys,memoryState,...sections};
    try{const serialized=JSON.stringify(backup);parseDomainBackup(serialized);return {ok:true,complete,serialized,backup,summary:summarizeDomainBackup(backup),warnings};}
    catch(error){return fail(error.message||'export-failed',{complete:false,warnings});}
  }
  async function importBackup(serialized,{conflictPolicy='review',primarySource,allowIncomplete=false}={}){
    if(busy)return fail('busy');busy=true;
    let before,archiveId,changes=[],writtenChanges=[],addedPredictions=[],committedPredictions=[],addedArchives=[],uncertainPredictionWrite=false;
    try{
      if(!['review','replace'].includes(conflictPolicy))return fail('invalid-conflict-policy');
      const incoming=parseDomainBackup(serialized);if(!incoming.complete&&!allowIncomplete)return fail('incomplete-backup',{needsReview:true});
      const local=incoming.localStorage.map(row=>({...row})),stored=local.find(row=>row.key==='catimba:v2');
      if(incoming.memoryState?.raw&&incoming.memoryState.raw!==stored?.value){
        if(!['memory','stored'].includes(primarySource))return fail('primary-choice-required',{needsReview:true});
        if(primarySource==='stored'&&!stored)return fail('stored-primary-absent',{needsReview:true});
        if(primarySource==='memory'){if(stored)stored.value=incoming.memoryState.raw;else local.push({key:'catimba:v2',value:incoming.memoryState.raw});}
      }
      before=await exportBackup();if(!before.ok||!before.complete)return fail('destination-backup-incomplete',{needsReview:true,warnings:before.warnings});
      const previous=new Map(before.backup.localStorage.map(row=>[row.key,row.value]));
      const invalid=local.filter(row=>!activeValueValid(row.key,row.value,validateState));
      const usable=local.filter(row=>!invalid.includes(row));
      const conflicts=usable.filter(row=>previous.has(row.key)&&previous.get(row.key)!==row.value).map(row=>row.key);
      if(conflicts.length&&conflictPolicy!=='replace')return fail('conflicts',{needsReview:true,conflicts,summary:summarizeDomainBackup(incoming)});
      changes=usable.filter(row=>previous.get(row.key)!==row.value).map(row=>({...row,before:previous.has(row.key)?previous.get(row.key):null}));
      const currentPredictions=(await dbs.predictions.read());if(!currentPredictions.ok)return fail('predictions-unavailable');
      const existingPredictions=new Map(currentPredictions.records.map(row=>[row?.id,row])),remapped=[];let quarantined=invalid.length;
      for(const raw of incoming.predictions.records){
        let row;try{row=safeJSON(raw);}catch{quarantined++;continue;}
        if(!snapshotValid(row,validateState)){quarantined++;continue;}
        if(existingPredictions.has(row.id)){if(same(existingPredictions.get(row.id),row))continue;const original=row.id;do{row={...row,id:newId('snapshot')};}while(existingPredictions.has(row.id));remapped.push({from:original,to:row.id});}
        existingPredictions.set(row.id,row);addedPredictions.push(row);
      }
      const currentArchives=await dbs.archives.read();if(!currentArchives.ok)return fail('archive-unavailable');
      const knownArchives=new Map(currentArchives.records.map(row=>[row?.id,row]));
      for(const raw of incoming.archives.records){
        let row;try{row=safeJSON(raw);}catch{quarantined++;continue;}
        if(!archiveValid(row)){quarantined++;continue;}
        if(knownArchives.has(row.id)){if(same(knownArchives.get(row.id),row))continue;do{row={...row,id:newId('archive-copy')};}while(knownArchives.has(row.id));}
        knownArchives.set(row.id,row);addedArchives.push(row);
      }
      do{archiveId=newId('before-import');}while(knownArchives.has(archiveId));
      const incomingId=newId('incoming'),createdAt=new Date(Number(now())).toISOString();
      const beforeArchive={id:archiveId,kind:'before-import',createdAt,serialized:JSON.stringify(withoutArchives(before.backup))};
      const incomingArchive={id:incomingId,kind:'incoming',createdAt,serialized:JSON.stringify(withoutArchives(incoming))};
      // These two complete copies are durable and read back BEFORE any active key changes.
      const archiveWrite=await dbs.archives.append([beforeArchive,incomingArchive,...addedArchives]);
      if(!archiveWrite.ok)return fail('archive-write-failed');
      const archiveRead=await dbs.archives.read();
      if(!archiveRead.ok||![beforeArchive,incomingArchive,...addedArchives].every(row=>archiveRead.records.some(found=>same(found,row))))return fail('archive-verification-failed',{recoveryArchiveId:archiveId});
      if(!same(readLocal(storage).entries,before.backup.localStorage))return fail('concurrent-change',{recoveryArchiveId:archiveId});
      uncertainPredictionWrite=addedPredictions.length>0;
      const predictionWrite=await dbs.predictions.append(addedPredictions);if(!predictionWrite.ok)throw Error('prediction-write-failed');
      if(!Array.isArray(predictionWrite.added)||!same(predictionWrite.added,addedPredictions))throw Error('prediction-receipt-missing');
      committedPredictions=predictionWrite.added;uncertainPredictionWrite=false;
      for(const row of changes){if(storage.getItem(row.key)!==row.before)throw Error('concurrent-change');writtenChanges.push(row);storage.setItem(row.key,row.value);if(storage.getItem(row.key)!==row.value)throw Error('local-verification-failed');}
      const verifyPredictions=await dbs.predictions.read();
      if(!verifyPredictions.ok||!addedPredictions.every(row=>verifyPredictions.records.some(found=>same(found,row)))||!usable.every(row=>storage.getItem(row.key)===row.value))throw Error('import-verification-failed');
      return {ok:true,confirmed:incoming.complete&&quarantined===0,needsReview:!incoming.complete||quarantined>0,reloadRequired:true,archiveId,incomingArchiveId:incomingId,summary:{...summarizeDomainBackup(incoming),importedLocalKeys:changes.length,importedSnapshots:addedPredictions.length,quarantined,remapped},warnings:[...(!incoming.complete?['incomplete-source']:[]),...(quarantined?['invalid-records-archived-not-activated']:[])]};
    }catch(error){
      if(!archiveId)return fail(error.message||'invalid-backup');
      let rolledBack=!uncertainPredictionWrite;
      for(const row of [...writtenChanges].reverse()){
        try{const current=storage.getItem(row.key);if(current===row.value){if(row.before===null)storage.removeItem(row.key);else storage.setItem(row.key,row.before);}else if(current!==row.before)rolledBack=false;if(storage.getItem(row.key)!==row.before)rolledBack=false;}catch{rolledBack=false;}
      }
      try{if(committedPredictions.length){const removed=await dbs.predictions.removeMatching(committedPredictions);if(!removed.ok)rolledBack=false;const verified=await dbs.predictions.read();if(!verified.ok||committedPredictions.some(row=>verified.records.some(found=>same(row,found))))rolledBack=false;}}catch{rolledBack=false;}
      return fail(error.message||'import-failed',{rolledBack,recoveryArchiveId:archiveId,needsReview:true});
    }finally{busy=false;}
  }
  return {exportBackup,importBackup,inspectBackup:inspect};
}
