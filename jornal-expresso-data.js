export const JORNAL_CHANNEL_ID='UC1PWCYHFa-T7z7SuWGU8ENw';
export const JORNAL_CHANNEL_URL='https://www.youtube.com/@ResenhaEsportesmais';
export const JORNAL_LOCAL_DATA_URL='./jornal-expresso-data.json';
export const JORNAL_REMOTE_DATA_URL='https://raw.githubusercontent.com/camjr1985/catimba/codex/jornal-expresso-feed/jornal-expresso-data.json';
export const JORNAL_DATA_MAX_CHARACTERS=16000;
const VIDEO_ID=/^[A-Za-z0-9_-]{11}$/;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(key=>Object.hasOwn(v,key));
export function jornalUtcInstant(value){
 if(typeof value!=='string'||!/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value))return null;
 const ms=Date.parse(value);if(!Number.isFinite(ms))return null;const normalized=new Date(ms).toISOString();
 return normalized===value||normalized.replace('.000Z','Z')===value?ms:null;
}
export const jornalWatchUrl=id=>typeof id==='string'&&VIDEO_ID.test(id)?`https://www.youtube.com/watch?v=${id}`:null;
export const jornalThumbnailUrl=id=>typeof id==='string'&&VIDEO_ID.test(id)?`https://i.ytimg.com/vi/${id}/mqdefault.jpg`:null;
export const jornalEmbedUrl=id=>typeof id==='string'&&VIDEO_ID.test(id)?`https://www.youtube-nocookie.com/embed/${id}?rel=0`:null;
export function jornalVideoIdFromWatchUrl(value){
 if(typeof value!=='string')return null;const id=value.match(/^https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})$/)?.[1];return id||null;
}
/** Fixed channel, exact shape and canonical URLs. No untrusted HTML is produced. */
export function validateJornalSnapshot(value,{now=Date.now()}={}){
 if(!Number.isFinite(now)||!exact(value,['version','channelId','channelUrl','video','updatedAt'])||value.version!==1||value.channelId!==JORNAL_CHANNEL_ID||value.channelUrl!==JORNAL_CHANNEL_URL||!exact(value.video,['id','title','publishedAt','watchUrl','thumbnailUrl']))return null;
 const video=value.video,published=jornalUtcInstant(video.publishedAt),updated=jornalUtcInstant(value.updatedAt);
 if(typeof video.id!=='string'||!VIDEO_ID.test(video.id)||typeof video.title!=='string'||video.title.length<1||video.title.length>200||video.title!==video.title.trim()||/[\u0000-\u001f\u007f]/u.test(video.title)||published===null||updated===null||published>now||updated>now+300000||updated<published||video.watchUrl!==jornalWatchUrl(video.id)||video.thumbnailUrl!==jornalThumbnailUrl(video.id))return null;
 return Object.freeze({version:1,channelId:JORNAL_CHANNEL_ID,channelUrl:JORNAL_CHANNEL_URL,video:Object.freeze({id:video.id,title:video.title,publishedAt:new Date(published).toISOString(),watchUrl:jornalWatchUrl(video.id),thumbnailUrl:jornalThumbnailUrl(video.id)}),updatedAt:new Date(updated).toISOString()});
}
/** Publication time wins. A collection timestamp cannot promote an older video. */
export function pickNewestJornalSnapshot(values,{now=Date.now()}={}){
 if(!Array.isArray(values))return null;let selected=null;
 for(const value of values){const row=validateJornalSnapshot(value,{now});if(!row)continue;if(!selected||Date.parse(row.video.publishedAt)>Date.parse(selected.video.publishedAt)||row.video.id===selected.video.id&&row.video.publishedAt===selected.video.publishedAt&&Date.parse(row.updatedAt)>Date.parse(selected.updatedAt))selected=row;}
 return selected;
}
/** Two fixed JSON sources; bounded request/body timeout and caller cancellation. */
export function createJornalDataLoader({fetcher,now=Date.now,timeoutMs=8000,baseUrl=import.meta.url}={}){
 if(typeof fetcher!=='function'||typeof now!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)throw TypeError('A fetcher, clock and bounded timeout are required.');
 let local;try{local=new URL(JORNAL_LOCAL_DATA_URL,baseUrl).href;}catch{throw TypeError('A base URL is required.');}
 const urls=Object.freeze([local,JORNAL_REMOTE_DATA_URL]);
 async function read(address,signal){
  if(signal?.aborted)return null;
  const controller=typeof AbortController==='function'?new AbortController():null;let timeout,rejectDeadline;
  const deadline=new Promise((_,reject)=>{rejectDeadline=reject;timeout=setTimeout(()=>{controller?.abort();reject(Error('timeout'));},timeoutMs);});
  const abort=()=>{controller?.abort();rejectDeadline(Error('cancelled'));};
  signal?.addEventListener?.('abort',abort,{once:true});
  try{
   if(signal?.aborted)return null;
   const response=await Promise.race([Promise.resolve().then(()=>fetcher(address,{cache:'no-cache',credentials:'omit',...(controller?{signal:controller.signal}:{})})),deadline]);
   if(response?.ok!==true||signal?.aborted)return null;
   if(response.url){let returned;try{returned=new URL(response.url);}catch{return null;}if(returned.href!==address)return null;}
   const length=Number(response.headers?.get?.('content-length'));if(Number.isFinite(length)&&length>JORNAL_DATA_MAX_CHARACTERS)return null;
   const text=await Promise.race([response.text(),deadline]);if(signal?.aborted||typeof text!=='string'||text.length>JORNAL_DATA_MAX_CHARACTERS)return null;
   return validateJornalSnapshot(JSON.parse(text),{now:Number(now())});
  }catch{return null;}finally{clearTimeout(timeout);signal?.removeEventListener?.('abort',abort);controller?.abort();}
 }
 return Object.freeze({async load({signal}={}){if(signal?.aborted)return null;const rows=await Promise.all(urls.map(url=>read(url,signal)));return signal?.aborted?null:pickNewestJornalSnapshot(rows,{now:Number(now())});}});
}
