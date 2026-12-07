export const JORNAL_EXPRESSO_VIDEO_ID='LA5RKz6Tk0c';
export const JORNAL_EXPRESSO_WATCH_URL='https://www.youtube.com/watch?v=LA5RKz6Tk0c';
export const JORNAL_EXPRESSO_EMBED_URL='https://www.youtube-nocookie.com/embed/LA5RKz6Tk0c?rel=0';

/** Updates the audio link independently; an active video and focus stay untouched. */
export function updateSpotifyEdition(section,value,{now=Date.now()}={}){
 const row=validateSpotifyEpisode(value,{now});if(!row)return false;
 const container=section.querySelector('[data-jornal-spotify]'),link=section.querySelector('[data-jornal-spotify-episode]'),title=section.querySelector('[data-jornal-spotify-headline]'),time=section.querySelector('[data-jornal-spotify-date]');
 if(!container||!link||!title||!time)return false;
 const current=jornalUtcInstant(container.getAttribute('data-jornal-spotify-published-at')),id=link.getAttribute('href')?.match(/^https:\/\/open\.spotify\.com\/episode\/([A-Za-z0-9]{22})$/)?.[1];
 const date=Date.parse(row.publishedAt);
 if(current!==null&&(date<current||date===current&&id!==row.episodeId||id===row.episodeId&&date!==current))return false;
 if(current===date&&id===row.episodeId&&title.textContent===row.title)return false;
 const label=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric'}).format(date);
 title.textContent=row.title;time.textContent='Edição de '+label;time.setAttribute('datetime',row.publishedAt);container.setAttribute('data-jornal-spotify-published-at',row.publishedAt);link.setAttribute('href',row.episodeUrl);link.setAttribute('aria-label','Ouvir '+row.title+' no Spotify (nova aba)');return true;
}

const mounted=new WeakMap();
/** Enhance the editorial highlight. No player exists before a click. */
export function mountJornalExpresso(section,{fetcher,now=Date.now,intervalMs=1200000,timeoutMs=8000}={}){
 if(!section||section.id!=='jornal-expresso'||!section.ownerDocument?.createElement||typeof section.querySelector!=='function')throw TypeError('Jornal Expresso section required.');
 if(mounted.has(section))return mounted.get(section);
 const media=section.querySelector('[data-jornal-expresso-media]'),poster=section.querySelector('[data-jornal-expresso-poster]'),play=section.querySelector('[data-jornal-expresso-play]'),link=section.querySelector('[data-jornal-expresso-youtube]'),close=section.querySelector('[data-jornal-expresso-close]'),status=section.querySelector('[data-jornal-expresso-status]'),headline=section.querySelector('[data-jornal-expresso-headline]');
 const initialId=link&&jornalVideoIdFromWatchUrl(link.getAttribute('href'));
 if(!media||!poster||!play||!link||!close||!status||!initialId)throw TypeError('Fixed highlight markup required.');
 if(fetcher!==undefined&&typeof fetcher!=='function'||typeof now!=='function'||!Number.isInteger(intervalMs)||intervalMs<1||intervalMs>86400000||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)throw TypeError('A bounded refresh policy is required.');
 const doc=section.ownerDocument,view=doc.defaultView;
 const request=fetcher||(typeof view?.fetch==='function'?view.fetch.bind(view):null);
 const baseUrl=doc.baseURI||view?.location?.href||import.meta.url;
 const loader=request&&headline?createJornalDataLoader({fetcher:request,now,timeoutMs,baseUrl}):null;
 const repeat=typeof view?.setInterval==='function'?view.setInterval.bind(view):globalThis.setInterval?.bind(globalThis),cancelRepeat=typeof view?.clearInterval==='function'?view.clearInterval.bind(view):globalThis.clearInterval?.bind(globalThis);
 let destroyed=false,frame=null,observer=null,loaded=false,currentId=initialId,publishedAt=jornalUtcInstant(section.getAttribute('data-jornal-expresso-published-at')),updatedAt=null,pending=null,poll=null,wasVisible=false,loading=null,requestEpoch=0,controller=null;
 updatedAt=publishedAt;
 const isHidden=()=>section.hidden||section.getAttribute('hidden')!==null||doc.body?.classList?.contains('is-broadcast')===true;
 const isVisible=()=>!destroyed&&!isHidden()&&doc.hidden!==true;
 const updateState=()=>{section.dataset.jornalExpressoLoaded=String(loaded);close.hidden=!loaded;};
 const announce=text=>{status.textContent=text;status.hidden=!text;};
 function posterFailed(){if(destroyed)return;poster.hidden=true;section.dataset.jornalExpressoPoster='unavailable';if(!loaded)announce('A capa está indisponível. Você pode assistir pelo player ou abrir no YouTube.');}
 function frameLoaded(){if(!destroyed&&loaded)announce('Use os controles do YouTube para reproduzir o jornal.');}
 function frameFailed(){if(!destroyed&&loaded)announce('Não foi possível abrir o player aqui. Use Abrir no YouTube.');}
 function detachFrame(){if(!frame)return;frame.removeEventListener('load',frameLoaded);frame.removeEventListener('error',frameFailed);frame.remove();frame=null;}
 function newer(row,other){
  const publication=Date.parse(row.video.publishedAt),reference=other?Date.parse(other.video.publishedAt):publishedAt;
  if(reference===null)return row.video.id===currentId;
  if(publication!==reference)return publication>reference;
  const id=other?.video.id||currentId,updated=other?Date.parse(other.updatedAt):updatedAt;
  return row.video.id===id&&Date.parse(row.updatedAt)>(updated??reference);
 }
 function apply(row){
  if(destroyed||loaded||!isVisible()||!newer(row))return false;
  currentId=row.video.id;publishedAt=Date.parse(row.video.publishedAt);updatedAt=Date.parse(row.updatedAt);
  headline.textContent=row.video.title;headline.setAttribute('title',row.video.title);link.setAttribute('href',row.video.watchUrl);poster.hidden=false;poster.setAttribute('src',row.video.thumbnailUrl);delete section.dataset.jornalExpressoPoster;section.setAttribute('data-jornal-expresso-published-at',row.video.publishedAt);return true;
 }
 function offer(value){
  const row=validateJornalSnapshot(value,{now:Number(now())});if(!row)return false;const audio=updateSpotifyEdition(section,row.spotify,{now:Number(now())});if(!newer(row)||pending&&!newer(row,pending))return audio;
  if(loaded){pending=row;return false;}pending=null;return apply(row);
 }
 function applyPending(){if(pending&&!loaded&&isVisible()){const row=pending;pending=null;return apply(row);}return false;}
 function restore({focus=false,applyUpdate=true}={}){
  if(destroyed||!loaded)return;detachFrame();loaded=false;media.replaceChildren(poster,play);updateState();announce('');if(applyUpdate)applyPending();if(focus)play.focus?.({preventScroll:true});
 }
 function start(){
  if(destroyed||loaded||isHidden())return;
  // The official embedded player requires at least 200px in each dimension.
  // At exceptionally narrow widths keep the normal external link available.
  if(typeof view?.getComputedStyle==='function'){
   const style=view.getComputedStyle(section),available=Number(section.clientWidth)-parseFloat(style.paddingLeft||'0')-parseFloat(style.paddingRight||'0');
   if(Number.isFinite(available)&&available>0&&available<200){announce('Nesta largura, use Abrir no YouTube para assistir ao jornal.');link.focus?.({preventScroll:true});return;}
  }
  loaded=true;frame=doc.createElement('iframe');frame.className='jornal-expresso__frame';frame.title='Jornal Expresso do Resenha no YouTube';frame.src=jornalEmbedUrl(currentId);frame.width='1280';frame.height='720';frame.loading='eager';frame.referrerPolicy='strict-origin-when-cross-origin';frame.allow='accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share';frame.allowFullscreen=true;frame.setAttribute('allowfullscreen','');frame.tabIndex=0;frame.addEventListener('load',frameLoaded);frame.addEventListener('error',frameFailed);media.replaceChildren(frame);updateState();announce('Player do YouTube aberto. Use os controles para assistir.');frame.focus?.({preventScroll:true});
 }
 function cancelRequest(){requestEpoch++;controller?.abort();controller=null;loading=null;}
 function stopPolling(){if(poll!==null){cancelRepeat?.(poll);poll=null;}}
 function refresh(){
  if(!loader||!isVisible())return Promise.resolve(false);if(loading)return loading;
  const epoch=++requestEpoch;controller=typeof AbortController==='function'?new AbortController():null;const ownController=controller;
  loading=Promise.resolve().then(()=>destroyed||epoch!==requestEpoch||!isVisible()?null:loader.load({signal:ownController?.signal})).then(value=>{if(destroyed||epoch!==requestEpoch||!isVisible()||!value)return false;return offer(value);}).catch(()=>false).finally(()=>{if(epoch===requestEpoch){loading=null;controller=null;}});
  return loading;
 }
 function syncVisibility(force=false){
  if(destroyed)return;
  if(!isVisible()){if(wasVisible||loading)cancelRequest();stopPolling();wasVisible=false;restore({applyUpdate:false});return;}
  const returned=!wasVisible;wasVisible=true;applyPending();
  if(loader&&poll===null&&repeat&&cancelRepeat)poll=repeat(()=>{if(isVisible())void refresh();else syncVisibility();},intervalMs);
  if(returned||force)void refresh();
 }
 const onReturn=()=>syncVisibility(true);
 const collapse=()=>restore({focus:true});
 play.addEventListener('click',start);close.addEventListener('click',collapse);poster.addEventListener('error',posterFailed);play.hidden=false;updateState();
 if(typeof view?.MutationObserver==='function'){observer=new view.MutationObserver(()=>syncVisibility());observer.observe(section,{attributes:true,attributeFilter:['hidden']});if(doc.body)observer.observe(doc.body,{attributes:true,attributeFilter:['class']});}
 doc.addEventListener?.('visibilitychange',onReturn);view?.addEventListener?.('focus',onReturn);view?.addEventListener?.('pageshow',onReturn);
 if(poster.complete===true&&poster.naturalWidth===0)posterFailed();
 const result={get loaded(){return loaded;},refresh,destroy(){if(destroyed)return;restore({applyUpdate:false});destroyed=true;cancelRequest();stopPolling();pending=null;observer?.disconnect();doc.removeEventListener?.('visibilitychange',onReturn);view?.removeEventListener?.('focus',onReturn);view?.removeEventListener?.('pageshow',onReturn);play.removeEventListener('click',start);close.removeEventListener('click',collapse);poster.removeEventListener('error',posterFailed);play.hidden=true;close.hidden=true;announce('');mounted.delete(section);}};
 mounted.set(section,result);syncVisibility();return result;
}

if(typeof document!=='undefined'){
 const section=document.getElementById('jornal-expresso');
 if(section)try{mountJornalExpresso(section);}catch{/* The ordinary YouTube link stays usable if enhancement fails. */}
}
import {createJornalDataLoader,validateJornalSnapshot,validateSpotifyEpisode,jornalUtcInstant,jornalVideoIdFromWatchUrl,jornalEmbedUrl} from './jornal-expresso-data.js?v=20261207-jornal-1';

