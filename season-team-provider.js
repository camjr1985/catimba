/** Championship selections. SDK/session are injected; importing performs no I/O. */
export const SEASON_TEAM_ROOM='brasileirao-2026';
export const SEASON_TEAM_PEOPLE=Object.freeze(['carlinhos','tiba']);
export const SEASON_TEAM_FORMATIONS=Object.freeze(['4-3-3','4-4-2','3-5-2']);
const MAX_REVISION=Number.MAX_SAFE_INTEGER-1;
const own=(v,k)=>Object.hasOwn(v,k);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>own(v,k));
const person=v=>SEASON_TEAM_PEOPLE.includes(v);
const revision=v=>Number.isSafeInteger(v)&&v>=0&&v<=MAX_REVISION;
const mutation=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(v);
const identity=v=>exact(v,['uid','participantId'])&&typeof v.uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v.uid)&&person(v.participantId);
const sameIdentity=(a,b)=>identity(a)&&identity(b)&&a.uid===b.uid&&a.participantId===b.participantId;
const text=(v,max,empty=false)=>typeof v==='string'&&v.length<=max&&(empty&&v===''||v.length>0&&v.trim()===v&&!/[\x00-\x1f\x7f<>]/.test(v)&&!/[ ]{2,}/.test(v));
const clone=v=>JSON.parse(JSON.stringify(v));
const equal=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((row,i)=>row.name===b[i]?.name&&row.club===b[i]?.club);
const failed=code=>Object.assign(new Error(code),{name:'SeasonTeamError',code});
const safeCode=value=>['conflict','forbidden','session-changed','invalid-selection','provider-timeout','invalid-server-data','unavailable','room-closed','invalid-unsubscribe'].includes(value?.code)?value.code:value?.code==='permission-denied'?'forbidden':'unavailable';
const fresh=s=>s?.metadata?.fromCache===false&&s.metadata.hasPendingWrites===false;
function timed(task,ms){let timer;return Promise.race([Promise.resolve().then(task),new Promise((_,reject)=>{timer=setTimeout(()=>reject(failed('provider-timeout')),ms);})]).finally(()=>clearTimeout(timer));}
export function validSeasonTeamSelection(value){
 if(!exact(value,['formation','players'])||!SEASON_TEAM_FORMATIONS.includes(value.formation)||!Array.isArray(value.players)||value.players.length!==11)return false;
 if(value.players.some(row=>!exact(row,['name','club'])||!text(row.name,60)||!text(row.club,80,true)))return false;
 return new Set(value.players.map(row=>row.name.toLowerCase())).size===11;
}
function record(snapshot,participantId){
 if(!fresh(snapshot))throw failed('invalid-server-data');
 if(!snapshot.exists())return null;
 const v=snapshot.data();
 if(!exact(v,['schemaVersion','formation','players','revision','mutationId','updatedAt'])||v.schemaVersion!==1||!validSeasonTeamSelection({formation:v.formation,players:v.players})||!revision(v.revision)||v.revision<1||!mutation(v.mutationId)||typeof v.updatedAt?.toDate!=='function')throw failed('invalid-server-data');
 const date=v.updatedAt.toDate();if(!(date instanceof Date)||!Number.isFinite(date.getTime()))throw failed('invalid-server-data');
 return {participantId,schemaVersion:1,formation:v.formation,players:clone(v.players),revision:v.revision,mutationId:v.mutationId,updatedAt:date.toISOString()};
}
function room(snapshot){
 if(!snapshot.exists())throw failed('room-closed');
 const v=snapshot.data();if(v?.schemaVersion!==1||v.published!==true||typeof v.enabled!=='boolean')throw failed('room-closed');return v;
}
/** Authorizes only with the existing server-verified session; Rules remain authoritative. */
export function createSeasonTeamProvider({sdk,db,session,timeoutMs=15000}={}){
 if(!db||!session||typeof session.getIdentity!=='function'||!sdk||['doc','getDocFromServer','onSnapshot','runTransaction','serverTimestamp'].some(k=>typeof sdk[k]!=='function')||!Number.isFinite(timeoutMs)||timeoutMs<1||timeoutMs>120000)throw TypeError('Injected Firestore and verified session required.');
 const ref=id=>sdk.doc(db,'rooms',SEASON_TEAM_ROOM,'seasonTeams',id),roomRef=sdk.doc(db,'rooms',SEASON_TEAM_ROOM);
 async function current(expected){const value=await session.getIdentity();if(!sameIdentity(value,expected))throw failed('session-changed');return value;}
 async function load(){
  try{const rows=await timed(()=>Promise.all(SEASON_TEAM_PEOPLE.map(id=>sdk.getDocFromServer(ref(id)))),timeoutMs);return Object.fromEntries(rows.map((s,i)=>[SEASON_TEAM_PEOPLE[i],record(s,SEASON_TEAM_PEOPLE[i])]));}catch(error){throw failed(safeCode(error));}
 }
 function subscribe(next,onError){
  if(typeof next!=='function'||typeof onError!=='function')throw TypeError('Both subscription callbacks are required.');
  let active=true;const values=new Map(),stops=[];
  const stop=()=>{if(!active)return;active=false;values.clear();for(const unsubscribe of stops)try{unsubscribe();}catch{}};
  try{for(const id of SEASON_TEAM_PEOPLE){const unsubscribe=sdk.onSnapshot(ref(id),{includeMetadataChanges:true},snapshot=>{
   if(!active)return;
   // Never publish an offline or locally pending snapshot as confirmed online.
   if(!fresh(snapshot)){values.delete(id);return;}
   try{values.set(id,record(snapshot,id));if(values.size===2)next(Object.fromEntries(SEASON_TEAM_PEOPLE.map(key=>[key,clone(values.get(key))])));}catch(error){stop();onError(failed(safeCode(error)));}
  },error=>{if(active){stop();onError(failed(safeCode(error)));}});
  if(typeof unsubscribe!=='function')throw failed('invalid-unsubscribe');
  if(!active){try{unsubscribe();}catch{}break;}stops.push(unsubscribe);}
  }catch(error){stop();onError(failed(safeCode(error)));}
  return stop;
 }
 async function save(envelope){
  if(!exact(envelope,['identity','expectedRevision','mutationId','formation','players'])||!identity(envelope.identity)||!revision(envelope.expectedRevision)||envelope.expectedRevision>=MAX_REVISION||!mutation(envelope.mutationId)||!validSeasonTeamSelection({formation:envelope.formation,players:envelope.players}))throw failed('invalid-selection');
  // Capture an immutable envelope before any await. Editing the view cannot alter it.
  const desired=clone(envelope),who=desired.identity,target=ref(who.participantId);let replayed=false;
  try{
   await timed(()=>current(who),timeoutMs);
   await timed(()=>sdk.runTransaction(db,async tx=>{
    await current(who);
    const [roomSnapshot,previousSnapshot]=await Promise.all([tx.get(roomRef),tx.get(target)]),r=room(roomSnapshot);
    // Transaction reads are server-backed; provide the same metadata proof as SDK snapshots.
    const previous=record(previousSnapshot,who.participantId);
    if(previous?.mutationId===desired.mutationId){
     if(previous.revision!==desired.expectedRevision+1||previous.formation!==desired.formation||!equal(previous.players,desired.players))throw failed('conflict');
     replayed=true;return;
    }
    if((previous?.revision||0)!==desired.expectedRevision)throw failed('conflict');
    if(!r.enabled)throw failed('room-closed');
    tx.set(target,{schemaVersion:1,formation:desired.formation,players:clone(desired.players),revision:desired.expectedRevision+1,mutationId:desired.mutationId,updatedAt:sdk.serverTimestamp()});
   }),timeoutMs);
   await timed(()=>current(who),timeoutMs);
   const confirmed=record(await timed(()=>sdk.getDocFromServer(target),timeoutMs),who.participantId);
   await timed(()=>current(who),timeoutMs);
   if(!confirmed||confirmed.mutationId!==desired.mutationId||confirmed.revision!==desired.expectedRevision+1||confirmed.formation!==desired.formation||!equal(confirmed.players,desired.players))throw failed('conflict');
   return {ok:true,record:confirmed,replayed};
  }catch(error){throw failed(safeCode(error));}
 }
 return Object.freeze({load,subscribe,save});
}
