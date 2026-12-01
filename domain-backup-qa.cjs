const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync('app.js','utf8'),context={brazilTeams2026:['Flamengo','Palmeiras']};
vm.createContext(context);vm.runInContext(app.slice(app.indexOf('const blankState ='),app.indexOf('function recoverWarning'))+';this.empty=blankState;this.valid=validateState;',context);
const clone=value=>JSON.parse(JSON.stringify(value)),empty=()=>clone(context.empty());
const ORIGIN='https://camjr1985.github.io/catimba/',DESTINATION='https://catimbafutebol.com.br/';
function storage(entries=[]){
  const rows=new Map(entries);return {rows,get length(){return rows.size;},key:i=>[...rows.keys()][i]??null,getItem:key=>rows.get(key)??null,setItem(key,value){rows.set(key,String(value));},removeItem:key=>rows.delete(key)};
}
function store(rows=[]){
  return {rows:clone(rows),exists:rows.length>0,async read(){return {ok:true,exists:this.exists,records:clone(this.rows)};},async append(incoming){if(incoming.some(row=>this.rows.some(old=>old.id===row.id)))return {ok:false,reason:'collision'};this.exists=true;this.rows.push(...clone(incoming));return {ok:true,added:clone(incoming)};},async removeMatching(incoming){this.rows=this.rows.filter(row=>!incoming.some(candidate=>JSON.stringify(row)===JSON.stringify(candidate)));return {ok:true};}};
}
function stores(predictions=[],archives=[]){return {predictions:store(predictions),archives:store(archives)};}
function fixture(){
  const state=empty();state.predictions.game1={carlinhos:[0,0],tiba:[2,1]};state.participants.push({id:'convidado',name:'Convidado'});state.champions.carlinhos='Palmeiras';state.tournamentChampions['copa-brasil:2026']={tiba:'Grêmio'};
  state.lineups.carlinhos={teamName:'Resenha',players:Array.from({length:11},(_,i)=>`Jogador ${i}`)};
  state.teamLineups.tiba={Palmeiras:{formation:'4-3-3',players:Array.from({length:11},(_,i)=>({name:`Jogador ${i}`,position:'Meio',row:2,x:i*8,y:25}))}};
  assert.equal(context.valid(state),true);return state;
}
function fixtureLocal(state){
  return [['catimba:v2',JSON.stringify(state)],['catimba',JSON.stringify({'37-1':[1,0,2,1,1,0]})],['catimba:autosave:v1:100',JSON.stringify(state)],['catimba:recovery:101','{raw quebrado'],['catimba:before-import:102',JSON.stringify(empty())],['catimba:before-recovery:103',JSON.stringify(empty())],['catimba:news-editorial:v1',JSON.stringify({news1:{title:'Resenha',text:'Texto local',author:'Carlinhos',updatedAt:'2026-12-01T10:00:00Z'}})],['catimba:news-featured:v1','news1'],['catimba:news-featured:v2','["news1"]'],['catimba:news-club:v1','Flamengo'],['catimba:live-pitch-positions:v1:401912519',JSON.stringify({version:1,positions:{'home:123':{x:21,y:79}}})]];
}
function factory(createDomainBackup,{local=storage(),dbs=stores(),state,origin=ORIGIN,...overrides}={}){
  let time=1796120000000;return createDomainBackup({storage:local,stores:dbs,prepare:async()=>({ok:true,pending:false}),flush:async()=>{},getCurrentState:()=>state||(()=>{try{return JSON.parse(local.getItem('catimba:v2'))||empty();}catch{return empty();}})(),validateState:context.valid,origin,now:()=>time++,...overrides});
}

// Small real-adapter emulator: async requests, upgrade abort, transactional add,
// rollback on abort and late open completion. No browser/dependencies required.
function fakeIndexedDB({openDelay=0,requestDelay=0}={}){
  const databases=new Map();let closed=0,abortedUpgrades=0;
  function database(name,version,table){
    return {name,version,objectStoreNames:{contains:key=>table.has(key)},createObjectStore(key){table.set(key,new Map());},close(){closed++;},transaction(key,mode){
      const current=table.get(key);if(!current)throw Error('missing-store');const working=new Map([...current].map(([id,row])=>[id,clone(row)]));
      const tx={};let pending=0,ended=false,timer;
      const check=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(ended||pending)return;ended=true;if(mode==='readwrite'){current.clear();for(const [id,row] of working)current.set(id,row);}tx.oncomplete?.();},0);};
      tx.abort=()=>{if(ended)throw Error('ended');ended=true;clearTimeout(timer);tx.onabort?.();};
      const request=run=>{const req={};pending++;setTimeout(()=>{if(ended)return;try{req.result=run();req.onsuccess?.();}catch(error){req.error=error;req.onerror?.();if(!ended)tx.abort();}finally{pending--;check();}},requestDelay);return req;};
      tx.objectStore=()=>({keyPath:'id',getAll:()=>request(()=>clone([...working.values()])),add:row=>request(()=>{if(working.has(row.id))throw Error('exists');working.set(row.id,clone(row));return row.id;}),delete:id=>request(()=>working.delete(id))});check();return tx;
    }};
  }
  return {databasesMap:databases,get closed(){return closed;},get abortedUpgrades(){return abortedUpgrades;},open(name,version){
    const req={};setTimeout(()=>{const existing=databases.get(name);if(existing){if(version&&version<existing.version){req.onerror?.();return;}req.result=database(name,existing.version,existing.table);req.onsuccess?.();return;}
      const table=new Map(),entry={version:version||1,table};let aborted=false;req.result=database(name,entry.version,table);req.transaction={abort(){aborted=true;abortedUpgrades++;}};req.onupgradeneeded?.();
      if(aborted){req.onerror?.();return;}databases.set(name,entry);req.onsuccess?.();
    },openDelay);return req;
  }};
}

(async()=>{
  const {createDomainBackup,parseDomainBackup,classifyDomainStorageKey,createDomainBackupStores}=await import('./domain-backup.js');
  let cases=0;const test=async(name,run)=>{await run();cases++;console.log(`OK ${name}`);};
  const state=fixture(),rawState=JSON.stringify(state),snapshot={id:'same-id',raw:rawState,savedAt:1796120000000};
  const sourceLocal=storage([...fixtureLocal(state),['unrelated:token','private'],['catimba:news:v1','cached feed'],['catimba:championship-standings:v2:x','cached table']]);
  const sourceStores=stores([snapshot,{...snapshot,id:'duplicate-content'}, {id:'broken',raw:'invalid raw',savedAt:1}]);
  const owner=factory(createDomainBackup,{local:sourceLocal,dbs:sourceStores});
  const exported=await owner.exportBackup();
  await test('all author categories and corrupted recovery raw are exported; unrelated data/caches excluded',()=>{
    assert.equal(exported.ok,true);assert.equal(exported.complete,true);assert.deepEqual(exported.backup.localStorage,fixtureLocal(state).map(([key,value])=>({key,value})).sort((a,b)=>a.key.localeCompare(b.key,'en')));
    assert.equal(exported.summary.predictions,2);assert.equal(exported.summary.completePredictions,2);assert.equal(exported.summary.participants,3);assert.equal(exported.summary.lineups,1);assert.equal(exported.summary.teamLineups,1);assert.equal(exported.summary.champions,2);assert.equal(exported.summary.newsDrafts,1);assert.equal(exported.summary.livePositions,1);assert.equal(exported.summary.predictionSnapshots,3);
    assert.ok(!exported.serialized.includes('private'));assert.equal(classifyDomainStorageKey('catimba:audience:visit-session:v1'),'session');
  });
  await test('invalid replica is archived verbatim, not activated; valid duplicate-content snapshots remain separate',async()=>{
    const targetLocal=storage(),targetStores=stores();const importer=factory(createDomainBackup,{local:targetLocal,dbs:targetStores,origin:DESTINATION});
    const result=await importer.importBackup(exported.serialized,{primarySource:'memory'});assert.equal(result.ok,true);assert.equal(result.confirmed,false);assert.equal(result.needsReview,true);assert.equal(result.summary.quarantined,1);
    assert.equal(targetStores.predictions.rows.length,2);assert.deepEqual(targetLocal.rows,new Map(fixtureLocal(state)));assert.equal(targetStores.archives.rows.length,2);
    const archived=targetStores.archives.rows.find(row=>row.kind==='incoming');assert.ok(archived.serialized.includes('invalid raw'));assert.equal(parseDomainBackup(archived.serialized).predictions.records.length,3);
  });
  const cleanBackup=clone(exported.backup);cleanBackup.predictions.records=cleanBackup.predictions.records.slice(0,2);const cleanSerialized=JSON.stringify(cleanBackup);
  await test('clean roundtrip across origins confirms only after readback and retains old snapshots/archives',async()=>{
    const targetLocal=storage(),targetStores=stores(),target=factory(createDomainBackup,{local:targetLocal,dbs:targetStores,origin:DESTINATION});
    const result=await target.importBackup(cleanSerialized);assert.equal(result.ok,true);assert.equal(result.confirmed,true);assert.equal(result.reloadRequired,true);
    const reexport=await target.exportBackup();assert.equal(reexport.complete,true);assert.deepEqual(reexport.backup.localStorage,cleanBackup.localStorage);assert.deepEqual(reexport.backup.predictions.records,cleanBackup.predictions.records);assert.equal(reexport.backup.archives.records.length,2);assert.equal(reexport.backup.source.origin,'https://catimbafutebol.com.br');
  });
  await test('review policy makes zero writes; explicit replace archives entire destination before first write',async()=>{
    const existing=empty();existing.predictions.old={tiba:[5,0]};const targetLocal=storage([['catimba:v2',JSON.stringify(existing)],['other-app','keep']]),targetStores=stores();const target=factory(createDomainBackup,{local:targetLocal,dbs:targetStores,origin:DESTINATION});
    const refusal=await target.importBackup(cleanSerialized);assert.equal(refusal.reason,'conflicts');assert.equal(targetStores.archives.rows.length,0);assert.equal(targetLocal.getItem('catimba:v2'),JSON.stringify(existing));
    const setItem=targetLocal.setItem;targetLocal.setItem=function(key,value){assert.ok(targetStores.archives.rows.some(row=>row.kind==='before-import'&&JSON.parse(row.serialized).localStorage.some(old=>old.key==='catimba:v2'&&old.value===JSON.stringify(existing))));return setItem.call(this,key,value);};
    const result=await target.importBackup(cleanSerialized,{conflictPolicy:'replace'});assert.equal(result.confirmed,true);assert.equal(targetLocal.getItem('other-app'),'keep');
  });
  await test('snapshot ID conflicts preserve both records without deduplicating by raw content',async()=>{
    const old={...snapshot,raw:JSON.stringify(empty())},dbs=stores([old]);const target=factory(createDomainBackup,{dbs,origin:DESTINATION});const result=await target.importBackup(cleanSerialized);
    assert.equal(result.confirmed,true);assert.equal(dbs.predictions.rows.length,3);assert.deepEqual(dbs.predictions.rows.find(row=>row.id==='same-id'),old);assert.equal(result.summary.remapped.length,1);assert.equal(dbs.predictions.rows.find(row=>row.id===result.summary.remapped[0].to).raw,rawState);
  });
  await test('memory/storage divergence requires a choice; absent stored primary cannot be selected',async()=>{
    const file=clone(cleanBackup);file.memoryState={raw:JSON.stringify(empty())};let target=factory(createDomainBackup,{origin:DESTINATION});assert.equal((await target.importBackup(JSON.stringify(file))).reason,'primary-choice-required');
    file.localStorage=file.localStorage.filter(row=>row.key!=='catimba:v2');assert.equal((await target.importBackup(JSON.stringify(file),{primarySource:'stored'})).reason,'stored-primary-absent');
    const result=await target.importBackup(JSON.stringify(file),{primarySource:'memory'});assert.equal(result.confirmed,true);
  });
  await test('malformed active primary/editorial stay in verified archive and cannot break target state',async()=>{
    const file=clone(cleanBackup);file.localStorage.find(row=>row.key==='catimba:v2').value='{bad';file.localStorage.find(row=>row.key==='catimba:news-editorial:v1').value='{"news":{"author":"Unknown"}}';
    const targetLocal=storage(),dbs=stores(),target=factory(createDomainBackup,{local:targetLocal,dbs,origin:DESTINATION});const result=await target.importBackup(JSON.stringify(file),{primarySource:'stored'});
    assert.equal(result.ok,true);assert.equal(result.confirmed,false);assert.equal(result.summary.quarantined,2);assert.equal(targetLocal.getItem('catimba:v2'),null);assert.equal(targetLocal.getItem('catimba:news-editorial:v1'),null);assert.ok(dbs.archives.rows.some(row=>row.kind==='incoming'&&row.serialized.includes('{bad')));
  });
  await test('partial localStorage failure rolls back only own writes, keeps originals and verified recovery archive',async()=>{
    const old=JSON.stringify(empty()),targetLocal=storage([['catimba:v2',old]]),dbs=stores(),baseSet=targetLocal.setItem;let writes=0,failed=false;
    targetLocal.setItem=function(key,value){if(!failed&&++writes===3){failed=true;throw Error('quota');}return baseSet.call(this,key,value);};
    const target=factory(createDomainBackup,{local:targetLocal,dbs,origin:DESTINATION});const result=await target.importBackup(cleanSerialized,{conflictPolicy:'replace'});
    assert.equal(result.ok,false);assert.equal(result.rolledBack,true);assert.deepEqual([...targetLocal.rows],[['catimba:v2',old]]);assert.equal(dbs.predictions.rows.length,0);assert.ok(dbs.archives.rows.find(row=>row.id===result.recoveryArchiveId));
  });
  await test('archive failure/readback failure prevents active writes',async()=>{
    for(const mode of ['write','verify']){
      const local=storage(),dbs=stores(),originalRead=dbs.archives.read;let reads=0;
      if(mode==='write')dbs.archives.append=async()=>({ok:false});else dbs.archives.read=async function(){reads++;if(reads>=3)return {ok:true,records:[]};return originalRead.call(this);};
      const result=await factory(createDomainBackup,{local,dbs,origin:DESTINATION}).importBackup(cleanSerialized);assert.equal(result.ok,false);assert.equal(local.rows.size,0);assert.equal(dbs.predictions.rows.length,0);
    }
  });
  await test('concurrent snapshot collision is preserved on failed append and never removed without commit receipt',async()=>{
    const dbs=stores();dbs.predictions.append=async function(rows){this.rows.push(clone(rows[0]));return {ok:false,reason:'concurrent-collision'};};
    const result=await factory(createDomainBackup,{dbs,origin:DESTINATION}).importBackup(cleanSerialized);assert.equal(result.ok,false);assert.equal(result.rolledBack,false);assert.equal(dbs.predictions.rows.length,1);assert.deepEqual(dbs.predictions.rows[0],snapshot);
  });
  await test('empty storage is confirmed empty; unavailable storage/IDB/pending DOM cannot masquerade as complete',async()=>{
    const emptyResult=await factory(createDomainBackup).exportBackup();assert.equal(emptyResult.complete,true);assert.equal(emptyResult.summary.predictions,0);assert.equal(emptyResult.backup.sources.predictions,'absent');
    const unavailable={get length(){throw Error('denied');}};assert.equal((await factory(createDomainBackup,{local:unavailable}).exportBackup()).complete,false);
    const unavailableDB=stores();unavailableDB.predictions.read=async()=>({ok:false,reason:'unavailable'});assert.equal((await factory(createDomainBackup,{dbs:unavailableDB}).exportBackup()).complete,false);
    assert.equal((await factory(createDomainBackup,{prepare:async()=>({ok:true,pending:true})}).exportBackup()).complete,false);
    assert.equal((await factory(createDomainBackup,{prepare:undefined}).exportBackup()).complete,false);
    assert.equal((await factory(createDomainBackup,{flush:()=>new Promise(()=>{}),timeoutMs:5}).exportBackup()).complete,false);
    const unknown=storage([['catimba:future-author-data','preserve manually']]);assert.equal((await factory(createDomainBackup,{local:unknown}).exportBackup()).complete,false);
  });
  await test('unknown-key diagnostics export names only, remain incomplete, and cannot activate unknown values',async()=>{
    const names=['catimba:future-alpha','catimba:future-beta'],local=storage([['catimba:v2',rawState],[names[0],'UNKNOWN-VALUE-SENTINEL-A'],[names[1],'UNKNOWN-VALUE-SENTINEL-B']]),original=[...local.rows],getItem=local.getItem;
    local.getItem=function(key){assert.ok(!names.includes(key),'unknown values must never be read');return getItem.call(this,key);};
    const migration=factory(createDomainBackup,{local}),result=await migration.exportBackup();
    assert.equal(result.ok,true);assert.equal(result.complete,false);assert.equal(result.backup.sources.unknown,'present');assert.deepEqual(result.backup.unrecognizedLocalStorageKeys,names);assert.deepEqual(result.summary.unrecognizedLocalStorageKeys,names);
    assert.ok(!result.serialized.includes('UNKNOWN-VALUE-SENTINEL'));assert.ok(!result.backup.localStorage.some(row=>names.includes(row.key)));assert.deepEqual([...local.rows],original);
    const readback=migration.inspectBackup(result.serialized);assert.equal(readback.ok,true);assert.equal(readback.complete,false);assert.deepEqual(readback.backup.unrecognizedLocalStorageKeys,names);assert.deepEqual(readback.summary.unrecognizedLocalStorageKeys,names);
    const destinationLocal=storage(),destinationStores=stores(),destination=factory(createDomainBackup,{local:destinationLocal,dbs:destinationStores,origin:DESTINATION});
    assert.equal((await destination.importBackup(result.serialized)).reason,'incomplete-backup');assert.equal(destinationLocal.rows.size,0);assert.equal(destinationStores.archives.rows.length,0);
    const recovered=await destination.importBackup(result.serialized,{allowIncomplete:true});assert.equal(recovered.confirmed,false);assert.equal(recovered.needsReview,true);assert.ok(names.every(name=>!destinationLocal.rows.has(name)));
  });
  await test('optional names diagnostic remains backward compatible with v1 and future recognized names',()=>{
    const oldFile=clone(cleanBackup);delete oldFile.unrecognizedLocalStorageKeys;assert.equal(parseDomainBackup(JSON.stringify(oldFile)).complete,true);assert.deepEqual(owner.inspectBackup(JSON.stringify(oldFile)).summary.unrecognizedLocalStorageKeys,[]);
    oldFile.complete=false;oldFile.sources.unknown='present';oldFile.warnings=['unknown-catimba-keys'];assert.equal(parseDomainBackup(JSON.stringify(oldFile)).complete,false);
    oldFile.unrecognizedLocalStorageKeys=['catimba:v2'];const readback=owner.inspectBackup(JSON.stringify(oldFile));assert.equal(readback.ok,true);assert.deepEqual(readback.summary.unrecognizedLocalStorageKeys,['catimba:v2']);assert.equal(readback.complete,false);
  });
  await test('invalid diagnostic names are rejected without writes or a relaxed completion gate',async()=>{
    const invalid=[null,'catimba:future',{},['other-app:key'],['catimba:future','catimba:future'],['catimba:__proto__'],['catimba:constructor'],['catimba:prototype'],['catimba:'+ 'x'.repeat(3000)],Array.from({length:2001},(_,i)=>`catimba:future-${i}`),[{name:'catimba:future'}]];
    for(const names of invalid){const file=clone(cleanBackup);file.complete=false;file.sources.unknown='present';file.unrecognizedLocalStorageKeys=names;const local=storage(),dbs=stores(),target=factory(createDomainBackup,{local,dbs,origin:DESTINATION});assert.equal(target.inspectBackup(JSON.stringify(file)).ok,false);assert.equal((await target.importBackup(JSON.stringify(file))).ok,false);assert.equal(local.rows.size,0);assert.equal(dbs.archives.rows.length,0);}
    const inconsistent=clone(cleanBackup);inconsistent.unrecognizedLocalStorageKeys=['catimba:future'];assert.throws(()=>parseDomainBackup(JSON.stringify(inconsistent)),/inconsistent-completeness/);assert.equal({}.polluted,undefined);
  });
  await test('changed state during asynchronous export yields incomplete file',async()=>{
    const local=storage([['catimba:v2',rawState]]),dbs=stores(),original=dbs.predictions.read;dbs.predictions.read=async function(){local.setItem('catimba:v2',JSON.stringify(empty()));return original.call(this);};
    assert.equal((await factory(createDomainBackup,{local,dbs}).exportBackup()).complete,false);
  });
  await test('snapshot arriving during export is detected by final IDB inventory check',async()=>{
    const dbs=stores(),read=dbs.archives.read;let changed=false;dbs.archives.read=async function(){if(!changed){changed=true;dbs.predictions.rows.push(clone(snapshot));}return read.call(this);};
    const result=await factory(createDomainBackup,{dbs}).exportBackup();assert.equal(result.ok,true);assert.equal(result.complete,false);assert.equal(result.backup.sources.consistency,'unavailable');
  });
  await test('incomplete recovery can preserve records but never reports confirmed migration',async()=>{
    const file=clone(cleanBackup);file.complete=false;file.sources.runtime='unavailable';file.warnings=['pending-fields'];const local=storage(),target=factory(createDomainBackup,{local,origin:DESTINATION});
    assert.equal((await target.importBackup(JSON.stringify(file))).reason,'incomplete-backup');const restored=await target.importBackup(JSON.stringify(file),{allowIncomplete:true});assert.equal(restored.ok,true);assert.equal(restored.confirmed,false);assert.equal(restored.needsReview,true);assert.ok(restored.warnings.includes('incomplete-source'));
  });
  await test('malformed incoming archives remain recoverable in destination incoming archive without original download',async()=>{
    const file=clone(cleanBackup),sentinel='RAW-INVALID-ARCHIVE-TO-PRESERVE';file.archives.records=[JSON.stringify({id:'invalid-prior-archive',kind:'broken',serialized:sentinel})];file.sources.archives='ok';
    const dbs=stores(),local=storage(),target=factory(createDomainBackup,{local,dbs,origin:DESTINATION});const result=await target.importBackup(JSON.stringify(file));
    assert.equal(result.ok,true);assert.equal(result.confirmed,false);assert.equal(result.summary.quarantined,1);
    const retained=dbs.archives.rows.find(row=>row.id===result.incomingArchiveId);assert.ok(retained.serialized.includes(sentinel));assert.deepEqual(parseDomainBackup(retained.serialized).archives.records,file.archives.records);
    const exportedAgain=await target.exportBackup();assert.ok(exportedAgain.serialized.includes(sentinel));
  });
  await test('invalid JSON/schema/prototype properties/foreign origin/oversize entry rejected without writes',async()=>{
    const invalid=['{}','{bad',cleanSerialized.replace('"version":1','"version":999'),cleanSerialized.replace('"source":{','"__proto__":{"polluted":true},"source":{')];
    const foreign=clone(cleanBackup);foreign.source={origin:'https://evil.example',path:'/',kind:'custom-domain'};invalid.push(JSON.stringify(foreign));
    const duplicate=clone(cleanBackup);duplicate.localStorage.push(duplicate.localStorage[0]);invalid.push(JSON.stringify(duplicate));
    const noConsistency=clone(cleanBackup);delete noConsistency.sources.consistency;invalid.push(JSON.stringify(noConsistency));
    const badStatus=clone(cleanBackup);badStatus.sources.predictions='prepared';invalid.push(JSON.stringify(badStatus));
    const large=clone(cleanBackup);large.localStorage[0].value='x'.repeat(5_000_001);invalid.push(JSON.stringify(large));
    for(const serialized of invalid){const local=storage(),dbs=stores(),result=await factory(createDomainBackup,{local,dbs,origin:DESTINATION}).importBackup(serialized);assert.equal(result.ok,false);assert.equal(local.rows.size,0);assert.equal(dbs.archives.rows.length,0);}
    assert.equal({}.polluted,undefined);assert.equal((await factory(createDomainBackup,{origin:'https://camjr1985.github.io/unrelated/'}).exportBackup()).reason,'unsupported-origin');
  });
  await test('real adapter aborts absent read upgrade, and late timed-out open cannot create a database',async()=>{
    const idb=fakeIndexedDB(),dbs=createDomainBackupStores(idb,{timeoutMs:100});const result=await dbs.predictions.read();assert.equal(result.ok,true);assert.equal(result.exists,false);assert.equal(idb.databasesMap.size,0);assert.equal(idb.abortedUpgrades,1);
    const slow=fakeIndexedDB({openDelay:25}),late=createDomainBackupStores(slow,{timeoutMs:5});assert.equal((await late.archives.append([{id:'late'}])).reason,'timeout');await new Promise(resolve=>setTimeout(resolve,40));assert.equal(slow.databasesMap.size,0);assert.equal(slow.abortedUpgrades,1);
  });
  await test('real adapter transactions roundtrip snapshots/archives; timeout cannot write rows after abort',async()=>{
    const idb=fakeIndexedDB(),local=storage(),target=createDomainBackup({storage:local,indexedDB:idb,prepare:async()=>({ok:true,pending:false}),flush:async()=>{},getCurrentState:()=>{try{return JSON.parse(local.getItem('catimba:v2'))||empty();}catch{return empty();}},validateState:context.valid,origin:DESTINATION,timeoutMs:500});
    const result=await target.importBackup(cleanSerialized);assert.equal(result.confirmed,true);const after=await target.exportBackup();assert.equal(after.complete,true);assert.equal(after.backup.predictions.records.length,2);assert.equal(after.backup.archives.records.length,2);
    const slow=fakeIndexedDB({requestDelay:40}),dbs=createDomainBackupStores(slow,{timeoutMs:5});assert.equal((await dbs.archives.append([{id:'late'}])).reason,'timeout');await new Promise(resolve=>setTimeout(resolve,60));assert.equal(slow.databasesMap.get('catimba-domain-migration').table.get('archives').size,0);
  });
  console.log(`Domain backup QA passed: ${cases} scenarios. No browser or user data accessed.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
