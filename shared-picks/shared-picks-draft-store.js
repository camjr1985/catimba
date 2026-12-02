/** Explicit local durability for the frozen shared-picks core. No globals/network. */
export const SHARED_DRAFT_PREFIX='catimba:shared-picks:drafts:v1:';
const people=new Set(['carlinhos','tiba']);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const validRoom=value=>typeof value==='string'&&/^[a-z][a-z0-9-]{0,79}$/.test(value)&&!['constructor','prototype'].includes(value);
const validUid=value=>typeof value==='string'&&value.length>0&&value.length<=128&&value.trim()===value&&!/[\u0000-\u001f\u007f]/.test(value);
const invalid=()=>new Error('invalid-local-drafts');
export function sharedDraftStorageKey({uid,roomId,participantId}={}){
 if(!validUid(uid)||!validRoom(roomId)||!people.has(participantId))throw new TypeError('Invalid draft scope.');
 let encoded;try{encoded=encodeURIComponent(uid);}catch{throw new TypeError('Invalid UID encoding.');}
 return SHARED_DRAFT_PREFIX+encoded+':'+roomId+':'+participantId;
}
function scopedValue(value,scope){
 return exact(value,['version','roomId','participantId','uid','drafts','pending'])&&value.version===1&&value.uid===scope.uid&&value.roomId===scope.roomId&&value.participantId===scope.participantId&&Array.isArray(value.drafts)&&(value.pending===null||object(value.pending));
}
export function createSharedPicksDraftStore({storage,maxBytes=5_000_000}={}){
 if(!storage||['getItem','setItem'].some(name=>typeof storage[name]!=='function')||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>5_000_000)throw new TypeError('Explicit storage and a supported byte limit are required.');
 const seen=new Map(),blocked=new Set();
 function read(scope){
  const key=sharedDraftStorageKey(scope);let raw;
  try{raw=storage.getItem(key);}catch(error){blocked.add(key);throw error;}
  seen.set(key,raw);
  if(raw===null)return null;
  try{
   if(typeof raw!=='string'||new TextEncoder().encode(raw).length>maxBytes)throw invalid();
   const value=JSON.parse(raw,(name,value)=>{if(['__proto__','constructor','prototype'].includes(name))throw invalid();return value;});
   if(!scopedValue(value,scope))throw invalid();
   return value; // The core validates every draft, fixture, generation and pending envelope.
  }catch{blocked.add(key);throw invalid();}
 }
 function write(scope){
  const key=sharedDraftStorageKey(scope);
  if(blocked.has(key)||!scopedValue(scope.value,scope))return false;
  if(!seen.has(key))read(scope);
  if(blocked.has(key))return false;
  let serialized;try{serialized=JSON.stringify(scope.value);}catch{return false;}
  if(new TextEncoder().encode(serialized).length>maxBytes)return false;
  // Refuse to silently replace another tab's newer draft bucket.
  if(storage.getItem(key)!==seen.get(key))throw new Error('draft-store-concurrent-change');
  storage.setItem(key,serialized);
  if(storage.getItem(key)!==serialized)throw new Error('draft-store-readback-failed');
  seen.set(key,serialized);return true;
 }
 return{read,write}; // No remove/clear API: signout and cleanup preserve author data.
}
