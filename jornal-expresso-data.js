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
export const SPOTIFY_JORNAL_SHOW_ID='0JcLaZgQ1IqqD2mOlOiLI1';
export function validateSpotifyEpisode(value,{now=Date.now()}={}){
 if(!Number.isFinite(now)||!exact(value,['showId','episodeId','title','publishedAt','episodeUrl'])||value.showId!==SPOTIFY_JORNAL_SHOW_ID||typeof value.episodeId!=='string'||!/^[A-Za-z0-9]{22}$/.test(value.episodeId)||typeof value.title!=='string'||value.title.trim()!==value.title||!value.title||value.title.length>300||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/u.test(value.title)||value.episodeUrl!=='https://open.spotify.com/episode/'+value.episodeId)return null;
 const published=jornalUtcInstant(value.publishedAt);if(published===null||published>now)return null;
 return Object.freeze({...value,publishedAt:new Date(published).toISOString()});
}
function programmeValid(value,video){return exact(value,['sourceUrl','videoId','publishedAt','kind','descriptionSha256'])&&value.sourceUrl==='https://www.youtube.com/feeds/videos.xml?channel_id='+JORNAL_CHANNEL_ID&&value.videoId===video.id&&value.publishedAt===video.publishedAt&&['content-description','producer-description'].includes(value.kind)&&/^[a-f0-9]{64}$/.test(value.descriptionSha256);}
/** Fixed channel, exact shape and canonical URLs. No untrusted HTML is produced. */
export function validateJornalSnapshot(value,{now=Date.now()}={}){
 const keys=['version','channelId','channelUrl','video','updatedAt'];if(object(value)&&Object.hasOwn(value,'programme'))keys.push('programme');if(object(value)&&Object.hasOwn(value,'spotify'))keys.push('spotify');
 if(!Number.isFinite(now)||!exact(value,keys)||value.version!==1||value.channelId!==JORNAL_CHANNEL_ID||value.channelUrl!==JORNAL_CHANNEL_URL||!exact(value.video,['id','title','publishedAt','watchUrl','thumbnailUrl']))return null;
 const video=value.video,published=jornalUtcInstant(video.publishedAt),updated=jornalUtcInstant(value.updatedAt);
 if(typeof video.id!=='string'||!VIDEO_ID.test(video.id)||typeof video.title!=='string'||video.title.length<1||video.title.length>200||video.title!==video.title.trim()||/[\u0000-\u001f\u007f]/u.test(video.title)||published===null||updated===null||published>now||updated>now+300000||updated<published||video.watchUrl!==jornalWatchUrl(video.id)||video.thumbnailUrl!==jornalThumbnailUrl(video.id))return null;
 const spotify=value.spotify===undefined?null:validateSpotifyEpisode(value.spotify,{now});
 if(value.programme!==undefined&&!programmeValid(value.programme,video)||value.spotify!==undefined&&(!spotify||Date.parse(spotify.publishedAt)>updated))return null;
 return Object.freeze({...(value.programme?{programme:Object.freeze({...value.programme})}:{}),...(spotify?{spotify}:{}),version:1,channelId:JORNAL_CHANNEL_ID,channelUrl:JORNAL_CHANNEL_URL,video:Object.freeze({id:video.id,title:video.title,publishedAt:new Date(published).toISOString(),watchUrl:jornalWatchUrl(video.id),thumbnailUrl:jornalThumbnailUrl(video.id)}),updatedAt:new Date(updated).toISOString()});
}
/** Publication time wins. A collection timestamp cannot promote an older video. */
export function pickNewestJornalSnapshot(values,{now=Date.now()}={}){
 if(!Array.isArray(values))return null;let selected=null;
 for(const value of values){const row=validateJornalSnapshot(value,{now});if(!row)continue;if(!selected||Date.parse(row.video.publishedAt)>Date.parse(selected.video.publishedAt)||row.video.id===selected.video.id&&row.video.publishedAt===selected.video.publishedAt&&Date.parse(row.updatedAt)>Date.parse(selected.updatedAt))selected=row;}
 if(!selected)return null;
 let spotify=selected.spotify||null,updated=Date.parse(selected.updatedAt);
 for(const value of values){const row=validateJornalSnapshot(value,{now});if(!row)continue;updated=Math.max(updated,Date.parse(row.updatedAt));const next=row.spotify;if(next&&(!spotify||Date.parse(next.publishedAt)>Date.parse(spotify.publishedAt)&&next.episodeId!==spotify.episodeId))spotify=next;}
 return validateJornalSnapshot({...selected,...(spotify?{spotify}:{}),updatedAt:new Date(updated).toISOString()},{now});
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
